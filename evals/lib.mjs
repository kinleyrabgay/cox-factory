// Pure helpers for the eval runner (scripts/eval.mjs). No dependencies, so they are easy to test.

import { globToRegExp } from '../hooks/guard.mjs';

export const ARMS = ['baseline', 'factory'];

/** What every run is told on top of the task, so both arms work unattended and stop at the same place. */
export const UNATTENDED =
  'This is an unattended evaluation run. Nobody will answer questions: treat your plan as approved, decide anything open yourself and note it, ' +
  'run the project checks, and commit your work on a new branch. Do not push and do not open a pull request.';

/** The prompt one arm sends to `claude -p`. The factory arm goes through /cox-mode with the task's playbook. */
export function buildPrompt(task, arm) {
  const body = `${task.prompt.trim()}\n\n${UNATTENDED}`;
  if (arm === 'baseline') return body;
  if (arm === 'factory') return `/cox-factory:cox-mode ${task.playbook ? `${task.playbook} ` : ''}${body}`;
  throw new Error(`unknown arm: ${arm}`);
}

/**
 * The CLI arguments for one run. Both arms load only project settings and no MCP servers, so a
 * plugin the person installed globally (cox-factory included) can't leak into the baseline.
 */
export function claudeArgs(task, arm, { pluginDir, model, budgetUsd, extra = [] }) {
  const args = ['-p', buildPrompt(task, arm), '--output-format', 'json', '--permission-mode', 'bypassPermissions', '--no-session-persistence', '--setting-sources', 'project', '--strict-mcp-config'];
  const budget = task.maxBudgetUsd ?? budgetUsd;
  if (budget) args.push('--max-budget-usd', String(budget));
  if (model) args.push('--model', model);
  if (arm === 'factory') args.push('--plugin-dir', pluginDir);
  return [...args, ...extra];
}

/** Pull cost, time and turns out of `claude -p --output-format json` (the last JSON value on stdout). */
export function parseClaudeJson(stdout) {
  const text = String(stdout ?? '').trim();
  let obj = null;
  try {
    obj = JSON.parse(text);
  } catch {
    for (const line of text.split('\n').reverse()) {
      try { obj = JSON.parse(line); break; } catch { /* keep looking */ }
    }
  }
  if (Array.isArray(obj)) obj = [...obj].reverse().find((e) => e?.type === 'result') ?? obj[obj.length - 1];
  if (!obj || typeof obj !== 'object') return { ok: false, costUsd: 0, durationMs: 0, turns: 0 };
  return {
    ok: !obj.is_error && !String(obj.subtype ?? '').startsWith('error'),
    costUsd: Number(obj.total_cost_usd ?? obj.cost_usd ?? 0),
    durationMs: Number(obj.duration_ms ?? 0),
    turns: Number(obj.num_turns ?? 0),
    subtype: obj.subtype,
  };
}

/** `git diff --numstat` → files changed and lines added + removed. */
export function parseNumstat(out) {
  const files = [];
  const perFile = {};
  let lines = 0;
  for (const l of String(out).split('\n')) {
    const m = l.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
    if (!m) continue;
    const n = (m[1] === '-' ? 0 : Number(m[1])) + (m[2] === '-' ? 0 : Number(m[2]));
    files.push(m[3]);
    perFile[m[3]] = n;
    lines += n;
  }
  return { files, lines, perFile };
}

/** Paths that are the run's notes, not its change: the plan folder and Cox state. */
const notesGlobs = (task) => ['.plan/**', '.cox/**', ...(task.ignore ?? [])];

/** Diff lines in code only (plan folders and ignored paths left out), so notes don't read as a bigger change. */
export function codeLines(diff, task = {}) {
  const ignore = notesGlobs(task);
  return diff.files.filter((f) => !ignore.some((g) => globToRegExp(g).test(f))).reduce((a, f) => a + (diff.perFile?.[f] ?? 0), 0);
}

/** Files changed outside the task's `scope` globs (scope creep) and inside its `forbidden` globs (broke a rule). */
export function scopeCheck(files, task) {
  const ignore = notesGlobs(task);
  const real = files.filter((f) => !ignore.some((g) => globToRegExp(g).test(f)));
  const outOfScope = task.scope ? real.filter((f) => !task.scope.some((g) => globToRegExp(g).test(f))) : [];
  const forbidden = real.filter((f) => (task.forbidden ?? []).some((g) => globToRegExp(g).test(f)));
  return { outOfScope, forbidden };
}

/**
 * One run's score. It passes only when the hidden acceptance check passes, every project check
 * (lint, types, the existing tests: `task.checks`) passes, and no forbidden file changed.
 */
export function scoreRun({ checkPassed, checks = {}, claude, diff, scope, task = {} }) {
  const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
  return {
    passed: Boolean(checkPassed) && failedChecks.length === 0 && scope.forbidden.length === 0,
    checkPassed: Boolean(checkPassed),
    checks,
    failedChecks,
    forbidden: scope.forbidden.length,
    outOfScope: scope.outOfScope.length,
    diffLines: diff.perFile ? codeLines(diff, task) : diff.lines,
    filesChanged: diff.files.length,
    costUsd: claude.costUsd,
    minutes: Math.round((claude.durationMs / 60000) * 10) / 10,
    turns: claude.turns,
    finished: claude.ok,
  };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Per-arm totals over results [{ task, arm, run, score }]. */
export function summarize(results) {
  const out = {};
  for (const arm of [...new Set(results.map((r) => r.arm))]) {
    const rs = results.filter((r) => r.arm === arm).map((r) => r.score);
    out[arm] = {
      runs: rs.length,
      passRate: rs.length ? rs.filter((s) => s.passed).length / rs.length : 0,
      hiddenPassRate: rs.length ? rs.filter((s) => s.checkPassed).length / rs.length : 0,
      projectChecksFailed: rs.reduce((a, s) => a + (s.failedChecks?.length ?? 0), 0),
      forbidden: rs.reduce((a, s) => a + s.forbidden, 0),
      outOfScope: rs.reduce((a, s) => a + s.outOfScope, 0),
      meanCostUsd: mean(rs.map((s) => s.costUsd)),
      medianMinutes: Math.round(median(rs.map((s) => s.minutes)) * 10) / 10,
      medianDiffLines: Math.round(median(rs.map((s) => s.diffLines))),
    };
  }
  return out;
}

const pct = (x) => `${Math.round(x * 100)}%`;
const usd = (x) => `$${x.toFixed(2)}`;

/** A markdown report: per-arm summary, then each run. */
export function renderReport(results, meta = {}) {
  const sum = summarize(results);
  const lines = [`# cox-factory eval · ${meta.date ?? new Date().toISOString().slice(0, 10)}`, ''];
  if (meta.model || meta.runs) lines.push(`Model: ${meta.model ?? 'default'} · runs per task: ${meta.runs ?? 1}`, '');
  lines.push('| Arm | Runs | Pass | Hidden tests | Project checks failed | Forbidden edits | Out-of-scope files | Mean cost | Median min | Median diff lines |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const [arm, s] of Object.entries(sum))
    lines.push(`| ${arm} | ${s.runs} | ${pct(s.passRate)} | ${pct(s.hiddenPassRate)} | ${s.projectChecksFailed} | ${s.forbidden} | ${s.outOfScope} | ${usd(s.meanCostUsd)} | ${s.medianMinutes} | ${s.medianDiffLines} |`);
  lines.push('', '## By run', '', '| Task | Arm | Run | Pass | Hidden tests | Project checks | Forbidden | Out of scope | Cost | Min | Diff |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of results) {
    const s = r.score;
    const checks = Object.entries(s.checks ?? {}).map(([n, ok]) => `${n} ${ok ? '✓' : '✗'}`).join(' ') || '–';
    lines.push(`| ${r.task} | ${r.arm} | ${r.run} | ${s.passed ? '✅' : '❌'} | ${s.checkPassed ? 'pass' : 'fail'} | ${checks} | ${s.forbidden} | ${s.outOfScope} | ${usd(s.costUsd)} | ${s.minutes} | ${s.diffLines} |`);
  }
  return `${lines.join('\n')}\n`;
}
