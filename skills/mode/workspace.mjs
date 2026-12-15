#!/usr/bin/env node
// cox-factory workspace: one task across several repos (an API, an app, an admin panel…).
// A workspace is a folder that holds the repos, with `.cox/workspace.json` listing them.
// This script reads that file and reports facts the Lead should not guess: which repos exist,
// their branch, whether they are clean, whether they have a blueprint, and the build order.
// Plain Node, no dependencies and no imports from the plugin, so it works wherever the skill folder is copied.
//
//   node <this folder>/workspace.mjs [dir]              # status as JSON; dir defaults to the current folder
//   node <this folder>/workspace.mjs --discover [dir]   # git repos found under dir (for /cox:setup)
//
// `.cox/workspace.json`:
//   { "repos": [
//       { "name": "api", "path": "api", "provides": "GraphQL schema, src/schema.gql" },
//       { "name": "app", "path": "mobile", "consumes": ["api"] },
//       { "name": "infra", "path": "infra", "mode": "read-only" } ] }

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKSPACE_FILE = path.join('.cox', 'workspace.json');
export const MODES = ['build', 'read-only'];

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'vendor', 'target', '.git', '.cox', '.plans']);

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const posix = (p) => p.split(path.sep).join('/');

/** Nearest folder at or above `start` that holds `.cox/workspace.json`, or undefined. */
export function findWorkspace(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, WORKSPACE_FILE))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

/**
 * Check a parsed workspace.json. Returns { repos, problems }: `repos` holds every entry that is
 * usable, with defaults filled in; `problems` are plain sentences a person can act on.
 */
export function validateWorkspace(value, root) {
  const problems = [];
  const repos = [];
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.repos)) {
    return { repos, problems: ['must be a JSON object with a `repos` list.'] };
  }
  if (!value.repos.length) problems.push('`repos` is empty.');
  const seen = new Set();
  const paths = new Map();
  for (const [i, r] of value.repos.entries()) {
    const label = r && typeof r.name === 'string' && r.name ? r.name : `repos[${i}]`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) { problems.push(`${label}: must be an object.`); continue; }
    if (typeof r.name !== 'string' || !NAME.test(r.name)) { problems.push(`${label}: \`name\` must be lowercase letters, digits and dashes.`); continue; }
    if (seen.has(r.name)) { problems.push(`${r.name}: duplicate name.`); continue; }
    if (typeof r.path !== 'string' || !r.path) { problems.push(`${r.name}: no \`path\`.`); continue; }
    const rel = posix(path.relative(root, path.resolve(root, r.path)));
    if (rel.startsWith('..') || path.isAbsolute(rel)) { problems.push(`${r.name}: path "${r.path}" is outside the workspace folder.`); continue; }
    if (paths.has(rel)) { problems.push(`${r.name}: same path as ${paths.get(rel)}.`); continue; }
    const mode = r.mode ?? 'build';
    if (!MODES.includes(mode)) { problems.push(`${r.name}: \`mode\` must be ${MODES.join(' or ')}.`); continue; }
    if (r.consumes !== undefined && (!Array.isArray(r.consumes) || r.consumes.some((c) => typeof c !== 'string'))) { problems.push(`${r.name}: \`consumes\` must be a list of repo names.`); continue; }
    seen.add(r.name);
    paths.set(rel, r.name);
    repos.push({ name: r.name, path: rel || '.', mode, consumes: [...new Set(r.consumes ?? [])], ...(typeof r.provides === 'string' ? { provides: r.provides } : {}) });
  }
  for (const r of repos) {
    for (const c of r.consumes) {
      if (c === r.name) problems.push(`${r.name}: consumes itself.`);
      else if (!seen.has(c)) problems.push(`${r.name}: consumes "${c}", which is not a repo in this workspace.`);
    }
  }
  return { repos, problems };
}

/**
 * Build order from `consumes`: a list of groups. A repo comes after every repo it consumes;
 * repos in one group do not depend on each other. `only` limits it to the repos a task touches
 * (a provider outside `only` is treated as already built). A cycle is returned in `cycle`.
 */
export function buildOrder(repos, only) {
  const names = new Set((only ? repos.filter((r) => only.includes(r.name)) : repos).map((r) => r.name));
  const needs = new Map([...names].map((n) => [n, new Set((repos.find((r) => r.name === n)?.consumes ?? []).filter((c) => names.has(c) && c !== n))]));
  const order = [];
  const done = new Set();
  while (done.size < names.size) {
    const group = [...names].filter((n) => !done.has(n) && [...needs.get(n)].every((c) => done.has(c))).sort();
    if (!group.length) return { order, cycle: [...names].filter((n) => !done.has(n)).sort() };
    order.push(group);
    for (const n of group) done.add(n);
  }
  return { order, cycle: [] };
}

/** Read and check `<root>/.cox/workspace.json`. Returns undefined when the file does not exist. */
export function readWorkspace(root) {
  const file = path.join(root, WORKSPACE_FILE);
  if (!fs.existsSync(file)) return undefined;
  let value;
  try { value = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) {
    return { root, repos: [], problems: [`not valid JSON: ${err.message}`] };
  }
  const { repos, problems } = validateWorkspace(value, root);
  const { cycle } = buildOrder(repos);
  if (cycle.length) problems.push(`\`consumes\` forms a cycle: ${cycle.join(', ')}.`);
  return { root, repos, problems };
}

const git = (dir, args) => {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : undefined;
};

/** `git.base` from a blueprint, without a YAML library. */
function blueprintBase(dir) {
  try {
    const yaml = fs.readFileSync(path.join(dir, '.cox', 'blueprint', 'blueprint.yaml'), 'utf8');
    return yaml.match(/^git\s*:\s*\n((?:[ \t]+.*\n?)*)/m)?.[1].match(/^\s+base\s*:\s*['"]?([^'"#\n]+)/m)?.[1].trim();
  } catch {
    return undefined;
  }
}

/** Facts about one repo folder: is it there, is it a git repo, its branch, uncommitted files, blueprint. */
export function repoFacts(dir) {
  if (!isDir(dir)) return { exists: false, git: false, blueprint: false };
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  const isRepo = top !== undefined && real(top) === real(dir);
  const base = blueprintBase(dir) ?? 'main';
  const facts = { exists: true, git: isRepo, blueprint: fs.existsSync(path.join(dir, '.cox', 'blueprint', 'blueprint.yaml')) };
  if (!isRepo) return facts;
  const branch = git(dir, ['symbolic-ref', '--short', '-q', 'HEAD']);
  const dirty = (git(dir, ['status', '--porcelain']) ?? '').split('\n').filter(Boolean).length;
  return { ...facts, branch: branch ?? null, base, onBase: branch !== undefined && [base, 'main', 'master'].includes(branch), dirty, remote: git(dir, ['remote', 'get-url', 'origin']) ?? null };
}

/**
 * The whole picture for a folder: `none` (no workspace above it), `workspace` (the folder is the
 * workspace root) or `member` (the folder is inside one of the workspace's repos).
 */
export function status(start) {
  const from = path.resolve(start);
  const root = findWorkspace(from);
  if (!root) return { kind: 'none' };
  const ws = readWorkspace(root);
  const problems = [...ws.problems];
  const repos = ws.repos.map((r) => {
    const abs = path.resolve(root, r.path);
    const facts = repoFacts(abs);
    if (!facts.exists) problems.push(`${r.name}: folder "${r.path}" does not exist.`);
    else if (!facts.git) problems.push(`${r.name}: "${r.path}" is not the root of a git repo.`);
    return { ...r, abs, ...facts };
  });
  const inside = (abs) => { const rel = path.relative(real(abs), real(from)); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
  const member = real(from) === real(root) ? undefined : repos.filter((r) => r.path !== '.' && inside(r.abs)).sort((a, b) => b.abs.length - a.abs.length)[0]?.name;
  return { kind: member ? 'member' : 'workspace', root, ...(member ? { member } : {}), repos, order: buildOrder(ws.repos).order, problems };
}

/** Git repos under `dir`, two levels deep at most: what /cox:setup offers as workspace repos. */
export function discoverRepos(dir, depth = 2) {
  const root = path.resolve(dir);
  const found = [];
  const visit = (d, left) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name) || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (fs.existsSync(path.join(p, '.git'))) found.push({ path: posix(path.relative(root, p)), ...repoFacts(p) });
      else if (left > 1) visit(p, left - 1);
    }
  };
  visit(root, depth);
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

const USAGE = `Usage: node workspace.mjs [--discover] [dir]

Without flags: prints the workspace status for dir (default: the current folder) as JSON.
  kind      none | workspace (dir is the workspace root) | member (dir is inside one of its repos)
  repos     name, path, abs, mode, consumes, exists, git, branch, base, onBase, dirty, blueprint
  order     build order from \`consumes\`: groups that can build at the same time, providers first
  problems  what to fix in .cox/workspace.json or on disk
--discover: prints the git repos found under dir, for /cox:setup.
Exit code 1 when the workspace file has problems.`;

function main() {
  const args = process.argv.slice(2);
  if (args.includes('-h') || args.includes('--help')) { console.log(USAGE); return; }
  const unknown = args.find((a) => a.startsWith('-') && a !== '--discover');
  if (unknown) { console.error(`workspace.mjs: unknown option ${unknown}\n\n${USAGE}`); process.exitCode = 1; return; }
  const dir = path.resolve(args.find((a) => !a.startsWith('-')) ?? process.cwd());
  if (args.includes('--discover')) {
    console.log(JSON.stringify({ dir, isRepo: fs.existsSync(path.join(dir, '.git')), workspace: fs.existsSync(path.join(dir, WORKSPACE_FILE)), repos: discoverRepos(dir) }, null, 2));
    return;
  }
  const s = status(dir);
  console.log(JSON.stringify(s, null, 2));
  if (s.kind !== 'none' && s.problems.length) process.exitCode = 1;
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) main();
