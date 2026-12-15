#!/usr/bin/env node
// cox-factory checks: run the blueprint's check commands (lint, types, test, build) once per state of
// the code. A command that already passed on exactly this code is not run again; it is reported as
// `reused`, with the time it ran. Changing any file that is not ignored (outside .plans/) makes it run again.
//
//   node <this folder>/checks.mjs [--set full|fast] [--repo <path>] [--out <file>] [--only lint,test]
//                                 [--base <ref>] [--fresh] [--max-age <minutes>]
//   node <this folder>/checks.mjs --tree [--repo <path>]     # print the id of the code's current state
//
// Blueprint keys (under `commands:`):
//   lint, types, test, build            the full set
//   lint_fast, types_fast, test_fast    optional quicker variants, used between build waves (`--set fast`)
//   build_fast                          optional; without it the fast set has no build
// `{files}` in a command is replaced by the files changed since the base (git.base, else main).
//
// Exit: 0 green · 1 a command failed · 2 nothing to run (no blueprint commands, bad arguments).

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Self-contained (no imports from the plugin) so it works wherever the skill folder is copied.

export const CHECKS = ['lint', 'types', 'test', 'build'];
export const SETS = ['full', 'fast'];
/** A passing result older than this is run again: tools, services and ignored files drift. */
export const MAX_AGE_MINUTES = 240;
const STORE = 'cox-checks.json';
const KEEP = 60;
const PLAN_PATH = /(^|\/)\.plans?\//;

/** The direct children of `commands:` in blueprint.yaml, as { name: command }. */
export function readCommands(yaml) {
  const lines = String(yaml).split(/\r?\n/);
  const start = lines.findIndex((l) => /^commands\s*:\s*(#.*)?$/.test(l));
  const out = {};
  if (start < 0) {
    // The one-line form: `commands: { lint: "pnpm lint", test: pnpm test }`.
    const flow = String(yaml).match(/^commands\s*:\s*\{(.*)\}\s*(#.*)?$/m)?.[1];
    for (const m of (flow ?? '').matchAll(/([A-Za-z0-9_-]+)\s*:\s*(?:"([^"]*)"|'([^']*)'|([^,]*))/g)) {
      const value = (m[2] ?? m[3] ?? m[4] ?? '').trim();
      if (value) out[m[1]] = value;
    }
    return out;
  }
  let indent = null;
  for (const l of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(l)) continue;
    const m = l.match(/^(\s+)([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!l.startsWith(' ') && !l.startsWith('\t')) break;
    if (!m) continue;
    indent ??= m[1].length;
    if (m[1].length !== indent) continue;
    const value = m[3].replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
    if (value) out[m[2]] = value;
  }
  return out;
}

/** The commands of a set, in order: [{ name, key, cmd }]. `skip` as a `_fast` value leaves a check out. */
export function planChecks(commands, set = 'full', only) {
  const out = [];
  for (const name of CHECKS) {
    if (only?.length && !only.includes(name)) continue;
    const fastKey = `${name}_fast`;
    let key = name;
    if (set === 'fast') {
      if (commands[fastKey]) key = fastKey;
      else if (name === 'build') continue;
    }
    const cmd = commands[key];
    if (!cmd || cmd === 'skip') continue;
    out.push({ name, key, cmd });
  }
  return out;
}

const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** Replace `{files}` with the quoted file list; null when the command needs files and there are none. */
export function expandFiles(cmd, files) {
  if (!cmd.includes('{files}')) return cmd;
  if (!files.length) return null;
  return cmd.replaceAll('{files}', files.map(quote).join(' '));
}

const run = (cmd, args, cwd, env) => spawnSync(cmd, args, { cwd, env: env ?? process.env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const git = (args, cwd, env) => run('git', args, cwd, env);
const gitOut = (args, cwd) => { const r = git(args, cwd); return r.status === 0 ? r.stdout.trim() : null; };

/**
 * An id for the code as it is on disk right now: every tracked and untracked file that is not ignored,
 * outside the plan folders. Committing does not change it; editing a file does. Null outside a git repo.
 * It uses a scratch index, so the real index and working tree are left alone.
 */
export function treeId(dir) {
  const top = gitOut(['rev-parse', '--show-toplevel'], dir);
  if (!top) return null;
  const index = gitOut(['rev-parse', '--git-path', 'index'], top);
  const tmp = path.join(os.tmpdir(), `cox-index-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  try {
    const real = index && path.resolve(top, index);
    if (real && fs.existsSync(real)) fs.copyFileSync(real, tmp);
    const env = { ...process.env, GIT_INDEX_FILE: tmp };
    if (git(['add', '-A', '--', '.'], top, env).status !== 0) return null;
    const ls = git(['ls-files', '-s'], top, env);
    if (ls.status !== 0) return null;
    const kept = ls.stdout.split('\n').filter((l) => l && !PLAN_PATH.test(l.slice(l.indexOf('\t') + 1)));
    return crypto.createHash('sha256').update(kept.join('\n')).digest('hex').slice(0, 16);
  } catch {
    return null;
  } finally {
    try { fs.rmSync(tmp, { force: true }); fs.rmSync(`${tmp}.lock`, { force: true }); } catch { /* nothing to clean */ }
  }
}

/** Files changed since the base (committed, uncommitted and new), relative to `dir`, without plan folders. */
export function changedFiles(dir, base) {
  const exists = (ref) => git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], dir).status === 0;
  const start = exists(base) || !exists(`origin/${base}`) ? base : `origin/${base}`;
  const mb = gitOut(['merge-base', start, 'HEAD'], dir);
  const names = new Set();
  if (mb) for (const f of (gitOut(['diff', '--name-only', '--relative', '--diff-filter=d', mb], dir) ?? '').split('\n')) names.add(f);
  for (const f of (gitOut(['ls-files', '--others', '--exclude-standard'], dir) ?? '').split('\n')) names.add(f);
  return [...names].filter((f) => f && !PLAN_PATH.test(f) && fs.existsSync(path.join(dir, f))).sort();
}

function storePath(dir) {
  const top = gitOut(['rev-parse', '--show-toplevel'], dir);
  const p = top && gitOut(['rev-parse', '--git-path', STORE], top);
  return p ? path.resolve(top, p) : null;
}

function readStore(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(v.entries) ? v.entries : [];
  } catch { return []; }
}

/** A kept passing result for this exact code, command and folder, young enough to trust; else undefined. */
export function findReusable(entries, { tree, cmd, cwd }, now = Date.now(), maxAgeMinutes = MAX_AGE_MINUTES) {
  if (!tree) return undefined;
  return entries.findLast((e) => e.tree === tree && e.cmd === cmd && e.cwd === cwd && e.exit === 0 && now - Date.parse(e.at) <= maxAgeMinutes * 60_000 && now >= Date.parse(e.at));
}

const tail = (text, n = 40) => text.split('\n').filter((l) => l.trim()).slice(-n).join('\n');

/**
 * Run a set of checks in `root`. Returns the summary that the command line prints.
 * `opts`: { set, only, base, out, fresh, maxAge, now }.
 */
export function runChecks(root, opts = {}) {
  const set = opts.set ?? 'full';
  let yaml = '';
  try { yaml = fs.readFileSync(path.join(root, '.cox', 'blueprint', 'blueprint.yaml'), 'utf8'); } catch { /* none */ }
  const plan = planChecks(readCommands(yaml), set, opts.only);
  if (!plan.length) return { repo: root, set, green: false, nothing: true, results: [], note: yaml ? 'The blueprint has no lint, types, test or build command for this set.' : 'No .cox/blueprint/blueprint.yaml here. Run the stack preset\'s commands yourself, or /cox:setup.' };

  const base = opts.base ?? yaml.match(/^git\s*:\s*\n(?:[ \t]+.*\n)*?[ \t]+base\s*:\s*['"]?([^'"#\n]+)/m)?.[1].trim() ?? 'main';
  const before = treeId(root);
  const store = storePath(root);
  const entries = store ? readStore(store) : [];
  const cwd = fs.realpathSync(root);
  const needFiles = plan.some((p) => p.cmd.includes('{files}'));
  const files = needFiles ? changedFiles(root, base) : [];
  const now = () => opts.now ?? Date.now();

  const log = opts.out ? path.resolve(opts.out) : path.join(os.tmpdir(), `cox-checks-${process.pid}.txt`);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, `# checks · ${set} · ${new Date(now()).toISOString()} · code ${before ?? 'unknown (not a git repo)'} · ${root}\n`);

  const results = [];
  const fresh = [];
  for (const p of plan) {
    const cmd = expandFiles(p.cmd, files);
    if (cmd === null) {
      results.push({ name: p.name, cmd: p.cmd, status: 'skipped', note: 'no changed files' });
      fs.appendFileSync(log, `\n## ${p.name}: ${p.cmd} → skipped (no changed files)\n`);
      continue;
    }
    const kept = opts.fresh ? undefined : findReusable(entries, { tree: before, cmd, cwd }, now(), opts.maxAge);
    if (kept) {
      results.push({ name: p.name, cmd, status: 'reused', exit: 0, seconds: kept.seconds, at: kept.at });
      fs.appendFileSync(log, `\n## ${p.name}: ${cmd} → reused: passed at ${kept.at} on the same code (${before}), took ${kept.seconds}s\n`);
      continue;
    }
    const part = `${log}.part`;
    const fd = fs.openSync(part, 'w');
    const t0 = Date.now();
    const r = spawnSync(cmd, { cwd: root, shell: true, stdio: ['ignore', fd, fd] });
    fs.closeSync(fd);
    const seconds = Math.round((Date.now() - t0) / 100) / 10;
    const exit = r.status ?? 1;
    const output = fs.readFileSync(part, 'utf8');
    fs.rmSync(part, { force: true });
    fs.appendFileSync(log, `\n## ${p.name}: ${cmd} → ${exit === 0 ? 'pass' : `FAIL (exit ${exit})`} (${seconds}s)\n${output}`);
    const res = { name: p.name, cmd, status: exit === 0 ? 'pass' : 'fail', exit, seconds };
    if (exit !== 0) res.tail = tail(output);
    results.push(res);
    fresh.push({ tree: before, name: p.name, cmd, cwd, exit, seconds, at: new Date(now()).toISOString() });
  }

  const summary = { repo: root, set, code: before, green: results.every((r) => r.status !== 'fail'), ran: results.filter((r) => r.status === 'pass' || r.status === 'fail').length, reused: results.filter((r) => r.status === 'reused').length, results, log };
  // A command that rewrites files (a fixer, a generator) leaves other code than it checked: keep nothing.
  const after = fresh.length ? treeId(root) : before;
  if (before && after !== before) summary.note = 'A command changed files while it ran, so these results are not kept for reuse.';
  else if (store && before && fresh.length) {
    try { fs.writeFileSync(store, JSON.stringify({ version: 1, entries: [...entries, ...fresh].slice(-KEEP) }, null, 1)); } catch { /* reuse is a bonus */ }
  }
  return summary;
}

const USAGE = `Usage: node checks.mjs [--set full|fast] [--repo <path>] [--out <file>] [--only lint,types,test,build]
                         [--base <ref>] [--fresh] [--max-age <minutes>]
       node checks.mjs --tree [--repo <path>]

Runs the blueprint's check commands and prints JSON. A command that already passed on exactly this
code (same files, outside .plans/) within ${MAX_AGE_MINUTES} minutes is not run again: status "reused".

  --set fast   between build waves: lint_fast / types_fast / test_fast when the blueprint has them, else the
               normal command; build only when build_fast is set. Default: full (lint, types, test, build).
  --repo       the repo to check (default: the project folder). In a workspace, once per repo.
  --out        where the full output goes (default: a temp file; its path is in the JSON as "log").
  --fresh      run everything again, whatever is kept.
  --tree       print the id of the code's current state and exit.
Exit: 0 green · 1 a command failed · 2 nothing to run.`;

/** Command-line arguments. Anything unknown is `bad`. */
export function parseArgs(argv) {
  const out = {};
  const value = (i) => (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') return { help: true };
    if (a === '--fresh') out.fresh = true;
    else if (a === '--tree') out.tree = true;
    else if (['--set', '--repo', '--out', '--only', '--base', '--max-age'].includes(a)) {
      const v = value(i);
      if (v === undefined) return { bad: true };
      i++;
      if (a === '--set') { if (!SETS.includes(v)) return { bad: true }; out.set = v; }
      else if (a === '--only') { out.only = v.split(',').map((s) => s.trim()).filter(Boolean); if (out.only.some((n) => !CHECKS.includes(n))) return { bad: true }; }
      else if (a === '--max-age') { out.maxAge = Number(v); if (!(out.maxAge >= 0)) return { bad: true }; }
      else out[a.slice(2)] = v;
    } else return { bad: true };
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.bad) { console.log(USAGE); process.exit(args.help ? 0 : 2); }
  const root = args.repo ? path.resolve(args.repo) : process.env.CLAUDE_PROJECT_DIR || process.cwd();
  if (args.tree) { const id = treeId(root); console.log(id ?? 'unknown'); process.exit(id ? 0 : 2); }
  const summary = runChecks(root, args);
  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.nothing ? 2 : summary.green ? 0 : 1);
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) main();
