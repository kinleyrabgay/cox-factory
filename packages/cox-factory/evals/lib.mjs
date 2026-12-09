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
  const args = ['-p', buildPrompt(task, arm), '--output-format', 'stream-json', '--verbose', '--permission-mode', 'bypassPermissions', '--no-session-persistence', '--setting-sources', 'project', '--strict-mcp-config'];
  const budget = task.maxBudgetUsd ?? budgetUsd;
  if (budget) args.push('--max-budget-usd', String(budget));
  if (model) args.push('--model', model);
  if (arm === 'factory') args.push('--plugin-dir', pluginDir);
  return [...args, ...extra];
}

const jsonLines = (text) =>
  String(text ?? '')
    .split('\n')
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((e) => e && typeof e === 'object' && !Array.isArray(e));

/**
 * Pull cost, time and turns out of `claude -p` output: `--output-format json` (one value) or
 * `stream-json` (one event per line; a run that waits on background agents emits several
 * cumulative `result` events, so cost is the largest and turns add up).
 */
export function parseClaudeJson(stdout) {
  const results = jsonLines(stdout).filter((e) => e.type === 'result');
  if (results.length > 1) {
    const last = results[results.length - 1];
    return {
      ok: !results.some((r) => r.is_error || String(r.subtype ?? '').startsWith('error')),
      costUsd: Math.max(...results.map((r) => Number(r.total_cost_usd ?? 0))),
      durationMs: results.reduce((n, r) => n + Number(r.duration_ms ?? 0), 0),
      turns: results.reduce((n, r) => n + Number(r.num_turns ?? 0), 0),
      subtype: last.subtype,
    };
  }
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

/** Relative token prices per model family ($/MTok in, out); cache write 1.25× and cache read 0.1× input. */
const PRICES = [[/opus/, 5, 25], [/sonnet/, 3, 15], [/haiku/, 1, 5]];
const priceOf = (model) => PRICES.find(([re]) => re.test(String(model ?? ''))) ?? PRICES[0];

/**
 * Where a run's money went, from `stream-json` output: the main agent and each subagent
 * (labelled by its type and description), with share of the run's cost and turn counts.
 * Token cost is estimated per message, then scaled so the parts add up to the reported total.
 */
export function costBreakdown(stdout, totalUsd) {
  const events = jsonLines(stdout);
  const labels = new Map([[null, 'main']]);
  const parts = new Map();
  const seen = new Set();
  for (const e of events) {
    if (e.type !== 'assistant' || !e.message || typeof e.message !== 'object') continue;
    const m = e.message;
    for (const c of Array.isArray(m.content) ? m.content : []) {
      if (c?.type === 'tool_use' && (c.name === 'Agent' || c.name === 'Task')) {
        labels.set(c.id, [c.input?.subagent_type, c.input?.description].filter(Boolean).join(': ') || 'subagent');
      }
    }
    if (!m.usage || seen.has(m.id)) continue;
    seen.add(m.id);
    const [, pin, pout] = priceOf(m.model);
    const u = m.usage;
    const est = ((u.input_tokens ?? 0) * pin + (u.output_tokens ?? 0) * pout + (u.cache_creation_input_tokens ?? 0) * pin * 1.25 + (u.cache_read_input_tokens ?? 0) * pin * 0.1) / 1e6;
    const key = e.parent_tool_use_id ?? null;
    const p = parts.get(key) ?? { est: 0, turns: 0 };
    p.est += est;
    p.turns += 1;
    parts.set(key, p);
  }
  const sum = [...parts.values()].reduce((n, p) => n + p.est, 0);
  const scale = sum > 0 && totalUsd > 0 ? totalUsd / sum : 1;
  return [...parts]
    .map(([key, p]) => ({ agent: labels.get(key) ?? 'subagent', usd: Math.round(p.est * scale * 100) / 100, turns: p.turns }))
    .sort((a, b) => b.usd - a.usd);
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
const notesGlobs = (task) => ['.plans/**', '.plan/**', '.cox/**', ...(task.ignore ?? [])];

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
  const split = results.filter((r) => r.agents?.length > 1);
  if (split.length) {
    lines.push('', '## Where the money went', '');
    for (const r of split) lines.push(`- **${r.task} · ${r.arm} · run ${r.run}** (${usd(r.score.costUsd)}): ${r.agents.map((a) => `${a.agent} ${usd(a.usd)}`).join(' · ')}`);
  }
  return `${lines.join('\n')}\n`;
}
