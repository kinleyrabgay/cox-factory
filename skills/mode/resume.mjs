#!/usr/bin/env node
// cox-factory resume: find the runs that stopped before they shipped (a crash, a rate limit, a closed
// session) and say where each one stands, from what is on disk: the plan folder and git. Read-only.
//
//   node <this folder>/resume.mjs [dir]      # prints JSON; dir defaults to the project folder
//
// A run is listed when its plan folder is new on this branch or has uncommitted files, and its plan
// does not say `Status: shipped`. What to do with the answer: references/resume.md.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Self-contained (no imports from the plugin) so it works wherever the skill folder is copied.

const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return undefined; } };
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const isRow = (l) => /^\s*\|/.test(l);
const isRule = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l);

/** The lines of a `## <name>` section, up to the next `## ` heading. */
function section(text, name) {
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => new RegExp(`^##\\s+${name}\\b`, 'i').test(l));
  if (i < 0) return [];
  const rest = lines.slice(i + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  return end < 0 ? rest : rest.slice(0, end);
}

/** A markdown table as objects keyed by its lower-cased header cells. */
function table(lines) {
  const rows = lines.filter(isRow);
  if (rows.length < 2) return [];
  const head = cells(rows[0]).map((h) => h.toLowerCase());
  return rows.slice(1).filter((l) => !isRule(l)).map((l) => Object.fromEntries(cells(l).map((c, i) => [head[i] ?? `col${i}`, c])));
}

/** What a plan.md says about its run: status, base, waves and test case counts. */
export function parsePlan(text) {
  const out = { kind: 'full', title: text.match(/^#\s+(.+)$/m)?.[1].trim() };
  // The header line only: `## Test cases` has a "Status:" legend of its own.
  out.status = text.split(/\r?\n/).slice(0, 12).join('\n').match(/\bStatus:\s*([a-z-]+)/i)?.[1].toLowerCase();
  out.playbook = text.match(/\bPlaybook:\s*([^·\n]+)/)?.[1].trim();
  if (/^Mode:\s*cox:lite/m.test(text)) out.kind = 'lite';
  else if (/fast lane/.test(text.split('\n').slice(0, 4).join('\n'))) out.kind = 'fast-lane';
  const base = text.match(/\bBase:\s*(?:([^\s@·]+)@)?([0-9a-f]{7,40})\b/);
  if (base) { out.base = base[2]; if (base[1]) out.baseBranch = base[1]; }
  out.waves = table(section(text, 'Waves'))
    .filter((r) => /^\d+$/.test(r.wave ?? ''))
    .map((r) => {
      const task = (r['task (phase)'] ?? r.task ?? '').match(/[\w.-]+/)?.[0] ?? '';
      const w = { wave: Number(r.wave), task, files: [...(r.files ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1]), review: /^task\b/i.test(r.review ?? '') ? 'task' : 'final' };
      if (r.repo) w.repo = r.repo;
      return w;
    });
  const cases = { total: 0 };
  for (const r of table(section(text, 'Test cases'))) {
    if (!r.status || !/^[A-Za-z0-9-]*TC\d+/i.test(r.id ?? '')) continue;
    cases.total++;
    cases[r.status] = (cases[r.status] ?? 0) + 1;
  }
  out.cases = cases;
  return out;
}

/** Task ids the ledger marks complete: `Task <n>: complete (commits a..b, …)`. */
export function doneTasks(decisions = '') {
  return [...decisions.matchAll(/^Task\s+([\w.-]+):\s*complete\b(?:\s*\(commits\s+([0-9a-f]+)\.\.([0-9a-f]+))?/gm)].map((m) => ({ task: m[1], from: m[2], to: m[3] }));
}

/** timing.txt lines (`<time> <stage> start|end`) → the stages still open and the last line. */
export function parseTiming(text = '') {
  const open = [];
  let last;
  for (const l of text.split(/\r?\n/)) {
    const m = l.match(/^(\S+)\s+(.+?)\s+(start|end)\s*$/);
    if (!m) continue;
    last = { at: m[1], stage: m[2], edge: m[3] };
    const i = open.lastIndexOf(m[2]);
    if (m[3] === 'start') open.push(m[2]);
    else if (i >= 0) open.splice(i, 1);
  }
  return { open, last };
}

/** Where a run stands and the next step, from the parsed facts. */
export function nextStep(run) {
  const { plan, done, timing, evidence, dirty } = run;
  const left = dirty?.length ? ` ${dirty.length} changed file(s) are not committed: an interrupted builder's work, see resume.md.` : '';
  if (!plan) return { stage: 'intake', next: `No plan.md yet${run.files.includes('brief.md') ? ' (brief.md is kept)' : ''}: start again from the scout.` };
  if (plan.kind !== 'full') {
    const has = (f) => evidence.includes(f);
    if (!plan.base) return { stage: 'plan', next: 'The plan is written and the build has not started: show the plan again, unless it was approved in this conversation.' };
    if (!has('checks.txt')) return { stage: 'build', next: `Build was under way: read the diff since ${plan.base.slice(0, 7)}, finish the open test cases, run the checks.${left}` };
    if (!has('risk.json')) return { stage: 'risk', next: 'Checks ran: run them again (reused when nothing changed), then risk.mjs.' };
    if (!has('diff.patch')) return { stage: 'review', next: 'Risk is computed: run the passes it asks for, then the review.' };
    return { stage: 'review', next: 'A review was started: write the diff again and start a fresh reviewer, then ship.' };
  }
  if (!plan.status || plan.status === 'planning') return { stage: 'approve', next: 'The plan is written and not approved: show it and wait for the answer.' };
  const complete = new Set(done.map((d) => d.task));
  const todo = plan.waves.filter((w) => !complete.has(w.task));
  if (todo.length) {
    const wave = Math.min(...todo.map((w) => w.wave));
    const tasks = todo.filter((w) => w.wave === wave).map((w) => w.task);
    return { stage: 'build', wave, tasks, next: `Build wave ${wave}: task(s) ${tasks.join(', ')} not complete (${complete.size} of ${plan.waves.length} done).${left}` };
  }
  const opened = (re) => timing.open.some((s) => re.test(s)) || (timing.last && re.test(timing.last.stage));
  if (opened(/ship|docs/i)) return { stage: 'ship', next: `Every task is complete and ship had started: run the checks (reused when nothing changed), then follow pr-body.md.${left}` };
  if (opened(/verify|fix/i) || evidence.some((f) => /^risk\.json$/.test(f))) return { stage: 'verify', next: `Verify was under way: freeze the diff again and start every pass that has no result on this code.${left}` };
  if (!plan.waves.length) return { stage: 'build', next: `The plan has no readable ## Waves table: read plan.md's Build log and the commits since the base to see which tasks are built.${left}` };
  return { stage: 'verify', next: `Every task is complete: freeze the diff and start verify.${left}` };
}

const git = (args, cwd) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout.replace(/\n$/, '') : null;
};

const listFiles = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort(); } catch { return []; } };

/** Everything known about one plan folder. `repo` holds git facts, or is null outside a git repo. */
function readRun(dir, slug, repo) {
  const folder = path.join(dir, '.plans', slug);
  const planText = read(path.join(folder, 'plan.md'));
  const copy = read(path.join(folder, '.agent-copy.md'));
  const plan = planText === undefined ? undefined : parsePlan(planText);
  const run = {
    slug,
    folder: path.join('.plans', slug),
    files: listFiles(folder),
    plan,
    edited: planText !== undefined && copy !== undefined && planText !== copy,
    done: doneTasks(read(path.join(folder, 'decisions.md'))),
    timing: parseTiming(read(path.join(folder, 'evidence', 'timing.txt'))),
    evidence: listFiles(path.join(folder, 'evidence')),
    dirty: repo?.dirty ?? null,
  };
  if (repo && plan?.base) {
    const n = git(['rev-list', '--count', `${plan.base}..HEAD`], dir);
    run.commitsSinceBase = n === null ? null : Number(n);
  }
  Object.assign(run, nextStep(run));
  return run;
}

/**
 * The unfinished runs in `dir`: { dir, git, runs }. Never throws; a folder with no `.plans/` has no runs.
 */
export function unfinished(dir) {
  const plans = path.join(dir, '.plans');
  let slugs = [];
  try { slugs = fs.readdirSync(plans, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { /* none */ }
  const out = { dir, git: null, runs: [] };
  if (!slugs.length) return out;

  let live = null; // slugs with uncommitted files, and slugs added on this branch
  if (git(['rev-parse', '--git-dir'], dir) !== null) {
    const status = (git(['status', '--porcelain', '--untracked-files=all'], dir) ?? '').split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
    const yaml = read(path.join(dir, '.cox', 'blueprint', 'blueprint.yaml')) ?? '';
    const base = yaml.match(/^git\s*:\s*\n(?:[ \t]+.*\n)*?[ \t]+base\s*:\s*['"]?([^'"#\n]+)/m)?.[1].trim() ?? 'main';
    const mb = git(['merge-base', base, 'HEAD'], dir) ?? git(['merge-base', `origin/${base}`, 'HEAD'], dir);
    const onBranch = mb ? (git(['diff', '--name-only', '--relative', mb, 'HEAD', '--', '.plans'], dir) ?? '').split('\n').filter(Boolean) : [];
    const slugOf = (p) => p.match(/(?:^|\/)\.plans\/([^/]+)\//)?.[1];
    const uncommitted = new Set(status.filter((p) => !/\.agent-copy\.md$/.test(p)).map(slugOf).filter(Boolean));
    live = { uncommitted, branch: new Set(onBranch.map(slugOf).filter(Boolean)) };
    out.git = {
      branch: git(['rev-parse', '--abbrev-ref', 'HEAD'], dir),
      head: git(['rev-parse', '--short', 'HEAD'], dir),
      dirty: status.filter((p) => !/(^|\/)\.plans?\//.test(p)),
    };
  }

  for (const slug of slugs) {
    const run = readRun(dir, slug, out.git);
    // Plans written before the status line was kept current still end their timing with `ship end`.
    const shipped = run.plan?.status === 'shipped' || (run.timing.last?.edge === 'end' && /ship/i.test(run.timing.last.stage));
    if (shipped) continue;
    if (live) {
      // A short run (lite, fast lane) commits its folder only when it ships; a full run is open until `shipped`.
      const short = run.plan && run.plan.kind !== 'full';
      if (!live.uncommitted.has(slug) && (short || !run.plan?.status || !live.branch.has(slug))) continue;
    } else if (!run.plan?.status) continue;
    out.runs.push(run);
  }
  return out;
}

/** One line per unfinished run, for the session start note. */
export function summaryLines(dir) {
  return unfinished(dir).runs.map((r) => `${r.folder} (${r.plan?.kind === 'full' ? r.plan.status ?? 'no status' : r.plan?.kind ?? 'no plan'}, at ${r.stage}${r.wave ? ` wave ${r.wave}` : ''})`);
}

function main() {
  const arg = process.argv[2];
  if (arg === '-h' || arg === '--help') {
    console.log('Usage: node resume.mjs [dir]\n\nLists the cox runs in <dir>/.plans/ that stopped before they shipped, each with its stage and next step, as JSON. Read-only.');
    return;
  }
  const dir = arg ? path.resolve(arg) : process.env.CLAUDE_PROJECT_DIR || process.cwd();
  console.log(JSON.stringify(unfinished(dir), null, 2));
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) main();
