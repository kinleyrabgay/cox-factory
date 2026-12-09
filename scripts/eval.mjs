#!/usr/bin/env node
// cox-factory eval: run the same tasks through plain Claude Code (baseline) and through /cox:mode
// (factory), then score both against hidden acceptance tests the agent never sees.
//
//   node scripts/eval.mjs --check-fixtures                 # no model calls: prove every task is fair
//   node scripts/eval.mjs --dry-run                        # print what would run
//   node scripts/eval.mjs --runs 3 --model sonnet          # the real thing
//   node scripts/eval.mjs --tasks week-range --arms factory --keep
//
// Options:
//   --tasks a,b         only these task ids (default: all)
//   --tasks-dir <dir>   your own tasks (default: evals/tasks)
//   --arms a,b          baseline,factory (default: both)
//   --runs <n>          runs per task and arm (default: 1)
//   --model <m>         model for both arms
//   --budget <usd>      per-run spend cap (default: 5; a task's maxBudgetUsd wins)
//   --timeout <min>     per-run time cap (default: 30)
//   --out <dir>         results folder (default: evals/results/<timestamp>)
//   --keep              keep each run's working folder
//   --claude <bin>      the claude binary (default: claude)

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARMS, claudeArgs, costBreakdown, parseClaudeJson, parseNumstat, renderReport, scopeCheck, scoreRun } from '../evals/lib.mjs';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const o = { arms: ARMS, runs: 1, budget: 5, timeout: 30, claude: 'claude', tasksDir: path.join(PKG, 'evals', 'tasks') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--tasks') o.tasks = next().split(',');
    else if (a === '--tasks-dir') o.tasksDir = path.resolve(next());
    else if (a === '--arms') o.arms = next().split(',');
    else if (a === '--runs') o.runs = Number(next());
    else if (a === '--model') o.model = next();
    else if (a === '--budget') o.budget = Number(next());
    else if (a === '--timeout') o.timeout = Number(next());
    else if (a === '--out') o.out = path.resolve(next());
    else if (a === '--claude') o.claude = next();
    else if (a === '--keep') o.keep = true;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--check-fixtures') o.checkFixtures = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else throw new Error(`unknown option: ${a}`);
  }
  for (const arm of o.arms) if (!ARMS.includes(arm)) throw new Error(`unknown arm: ${arm}`);
  return o;
}

export function loadTasks(dir, only) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'task.json')))
    .map((e) => ({ ...JSON.parse(fs.readFileSync(path.join(dir, e.name, 'task.json'), 'utf8')), dir: path.join(dir, e.name) }))
    .filter((t) => !only || only.includes(t.id))
    .sort((a, b) => a.id.localeCompare(b.id));
}

const sh = (cmd, cwd, timeoutMs = 600_000, env = {}) => spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...env } });
const git = (args, cwd) => spawnSync('git', args, { cwd, encoding: 'utf8' });

const home = (p) => p.replace(/^~(?=\/|$)/, os.homedir());
const ID = ['-c', 'user.name=eval', '-c', 'user.email=eval@localhost', '-c', 'commit.gpgsign=false'];

/** Write `paths` as they are at git `ref` into `work` (the clone has the whole history). */
export function fromRef(work, spec) {
  for (const p of spec.paths) {
    const r = spawnSync('git', ['show', `${spec.ref}:${p}`], { cwd: work, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`git show ${spec.ref}:${p} failed: ${r.stderr}`);
    fs.mkdirSync(path.dirname(path.join(work, p)), { recursive: true });
    fs.writeFileSync(path.join(work, p), r.stdout);
  }
}

/** Every path a commit changed (for a `solution` that is a real commit). */
const commitPaths = (work, ref) => git(['diff-tree', '--no-commit-id', '--name-only', '-r', '--diff-filter=AM', ref], work).stdout.split('\n').filter(Boolean);

/**
 * A fresh git repo with the task's starting code and base sha. `overlay` (files from another ref,
 * such as a blueprint added later) and `setup` output are committed into the base, so they never
 * count as the agent's change.
 */
export function prepare(task) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `cox-eval-${task.id}-`));
  if (task.git) {
    const c = git(['clone', '--quiet', '--no-checkout', home(task.git.url), work], os.tmpdir());
    if (c.status !== 0) throw new Error(`clone failed: ${c.stderr}`);
    const co = git(['checkout', '--quiet', '-B', 'eval-base', task.git.ref ?? 'HEAD'], work);
    if (co.status !== 0) throw new Error(`checkout failed: ${co.stderr}`);
    // No remote: a push from the run must never reach the real repository.
    git(['remote', 'remove', 'origin'], work);
    if (task.overlay) fromRef(work, task.overlay);
  } else {
    fs.cpSync(path.join(task.dir, 'repo'), work, { recursive: true });
    git(['init', '--quiet', '--initial-branch=main'], work);
    git(['add', '-A'], work);
    git([...ID, 'commit', '--quiet', '-m', 'base'], work);
  }
  for (const cmd of task.setup ?? []) {
    const r = sh(home(cmd), work);
    if (r.status !== 0) throw new Error(`setup "${cmd}" failed: ${r.stderr}`);
  }
  git(['add', '-A'], work);
  if (git(['diff', '--cached', '--quiet'], work).status !== 0) git([...ID, 'commit', '--quiet', '--no-verify', '-m', 'eval setup'], work);
  return { work, base: git(['rev-parse', 'HEAD'], work).stdout.trim() };
}

/** Everything that changed since `base`: commits on any branch the agent made plus uncommitted work. */
export function changedSince(work, base) {
  git(['add', '-A'], work);
  return parseNumstat(git(['diff', '--cached', '--no-renames', '--numstat', base], work).stdout);
}

/**
 * Copy the hidden tests in (from `hidden/`, or from git with `hidden: { ref, paths }`), run the
 * task's check, then each project check (`checks: { lint: "...", types: "..." }`).
 */
export function hiddenCheck(task, work, base) {
  const env = base ? { EVAL_BASE: base } : {};
  const hidden = path.join(task.dir, 'hidden');
  if (task.hidden?.ref) fromRef(work, task.hidden);
  else if (fs.existsSync(hidden)) fs.cpSync(hidden, work, { recursive: true });
  const r = sh(home(task.check), work, 900_000, env);
  const checks = {};
  let output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  for (const [name, cmd] of Object.entries(task.checks ?? {})) {
    const c = sh(home(cmd), work, 900_000, env);
    checks[name] = c.status === 0;
    if (c.status !== 0) output += `\n--- ${name} failed ---\n${c.stdout ?? ''}${c.stderr ?? ''}`;
  }
  return { passed: r.status === 0, checks, output };
}

/** Apply the reference solution: a `solution/` folder, or a real commit (`solution: { ref }`). */
function applySolution(task, work) {
  if (task.solution?.ref) return fromRef(work, { ref: task.solution.ref, paths: task.solution.paths ?? commitPaths(work, task.solution.ref) });
  fs.cpSync(path.join(task.dir, 'solution'), work, { recursive: true });
}
const hasSolution = (task) => Boolean(task.solution?.ref) || fs.existsSync(path.join(task.dir, 'solution'));

const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });

/**
 * Every task must be fair: its hidden check fails on the starting code (there is something to do)
 * and passes with the reference solution (it can be done). No model calls.
 */
export function checkFixtures(tasks) {
  const out = [];
  for (const task of tasks) {
    const before = prepare(task);
    const start = hiddenCheck(task, before.work, before.base);
    const failsBefore = !start.passed;
    cleanup(before.work);
    let passesAfter = null;
    if (hasSolution(task)) {
      const after = prepare(task);
      applySolution(task, after.work);
      const check = hiddenCheck(task, after.work, after.base);
      // A real fix can predate a check added later (solution.mayFail): it still proves the task can be solved.
      const mayFail = new Set(task.solution?.mayFail ?? []);
      passesAfter = check.passed && Object.entries(check.checks).every(([name, ok]) => ok || mayFail.has(name));
      if (!passesAfter) process.stderr.write(check.output);
      cleanup(after.work);
    }
    out.push({ id: task.id, failsBefore, passesAfter, ok: failsBefore && passesAfter !== false });
  }
  return out;
}

function runOne(task, arm, run, o) {
  const { work, base } = prepare(task);
  const args = claudeArgs(task, arm, { pluginDir: PKG, model: o.model, budgetUsd: o.budget });
  process.stdout.write(`▶ ${task.id} · ${arm} · run ${run} … `);
  const started = Date.now();
  const r = spawnSync(o.claude, args, { cwd: work, encoding: 'utf8', timeout: o.timeout * 60_000, maxBuffer: 256 * 1024 * 1024 });
  const claude = parseClaudeJson(r.stdout);
  // The raw event stream, for digging into where a run spent its turns.
  if (o.streamFile) {
    fs.mkdirSync(path.dirname(o.streamFile), { recursive: true });
    fs.writeFileSync(o.streamFile, r.stdout ?? '');
  }
  // Wall-clock time: claude's own duration_ms leaves out work done by subagents, which is most of a factory run.
  claude.durationMs = Date.now() - started;
  const diff = changedSince(work, base);
  const check = hiddenCheck(task, work, base);
  const score = scoreRun({ checkPassed: check.passed, checks: check.checks, claude, diff, scope: scopeCheck(diff.files, task), task });
  console.log(`${score.passed ? 'pass' : 'FAIL'} · hidden ${check.passed ? '✓' : '✗'}${score.failedChecks.length ? ` · failed: ${score.failedChecks.join(', ')}` : ''} · $${score.costUsd.toFixed(2)} · ${score.minutes} min`);
  const log = { task: task.id, arm, run, score, agents: costBreakdown(r.stdout, score.costUsd), files: diff.files, claudeExit: r.status, check: check.output.slice(-4000), work: o.keep ? work : undefined };
  if (!o.keep) cleanup(work);
  return log;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  const tasks = loadTasks(o.tasksDir, o.tasks);
  if (!tasks.length) throw new Error(`no tasks in ${o.tasksDir}`);

  if (o.checkFixtures) {
    const res = checkFixtures(tasks);
    for (const r of res) console.log(`${r.ok ? '✓' : '✗'} ${r.id} · hidden check fails on start: ${r.failsBefore} · passes with solution: ${r.passesAfter ?? 'no solution'}`);
    process.exitCode = res.every((r) => r.ok) ? 0 : 1;
    return;
  }

  if (o.dryRun) {
    for (const t of tasks) for (const arm of o.arms) {
      const args = claudeArgs(t, arm, { pluginDir: PKG, model: o.model, budgetUsd: o.budget });
      console.log(`${t.id} · ${arm} × ${o.runs}\n  ${o.claude} ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}\n`);
    }
    return;
  }

  const which = spawnSync(o.claude, ['--version'], { encoding: 'utf8' });
  if (which.status !== 0) throw new Error(`cannot run "${o.claude}": install Claude Code or pass --claude`);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = o.out ?? path.join(PKG, 'evals', 'results', stamp);
  fs.mkdirSync(out, { recursive: true });

  const results = [];
  for (const t of tasks) for (let run = 1; run <= o.runs; run++) for (const arm of o.arms) {
    results.push(runOne(t, arm, run, { ...o, streamFile: path.join(out, 'streams', `${t.id}-${arm}-${run}.ndjson`) }));
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
  }
  const report = renderReport(results, { model: o.model, runs: o.runs, date: stamp.slice(0, 10) });
  fs.writeFileSync(path.join(out, 'report.md'), report);
  console.log(`\n${report}\nSaved to ${out}`);
}

const self = fileURLToPath(import.meta.url);
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(self)) {
  try { main(); } catch (err) { console.error(`eval: ${err.message}`); process.exitCode = 1; }
}
