#!/usr/bin/env node
// Check a repo's cox-factory setup without Claude: the blueprint, the links and that no secrets
// sit in .cox/. Plain Node, no dependencies, so it also runs in CI.
//
//   node <plugin>/scripts/lint.mjs [repo-dir]          # human-readable, exit 1 on errors
//   node <plugin>/scripts/lint.mjs --json [repo-dir]   # machine-readable
//
// The /cox:blueprint lint skill goes further (runs the commands, judges the rules); this
// is the fast, deterministic part.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { globToRegExp, readList, readScalar } from '../hooks/guard.mjs';
import { readWorkspace, repoFacts, WORKSPACE_FILE } from '../skills/mode/workspace.mjs';

/** Strings that look like credentials. `.cox/` holds rules and links only. */
export const SECRET = /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9-]{20,}|sntry[su]_[A-Za-z0-9+/=_-]{20,}|xox[abpr]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

/** Top-level scalar (`stack: react  # comment` → `react`). */
export function topScalar(yaml, key) {
  const m = yaml.match(new RegExp(`^${key}\\s*:\\s*['"]?([^'"#\\n]*?)['"]?\\s*(#.*)?$`, 'm'));
  return m && m[1] ? m[1].trim() : undefined;
}

/** Whether a top-level block (`surfaces:` with indented children) has at least one child. */
export function hasBlock(yaml, key) {
  return new RegExp(`^${key}\\s*:\\s*\\n[ \\t]+\\S`, 'm').test(yaml);
}

/** The `rules:` list as [{ id, level, rule }]; missing fields stay undefined. */
export function readRules(yaml) {
  const m = yaml.match(/^rules\s*:\s*\n((?:[ \t]+.*\n?|\s*\n)*)/m);
  if (!m) return [];
  const rules = [];
  for (const line of m[1].split(/\r?\n/)) {
    const start = line.match(/^\s*-\s+(\w+)\s*:\s*(.*)$/);
    const field = line.match(/^\s+(\w+)\s*:\s*(.*)$/);
    const kv = start ?? field;
    if (start) rules.push({});
    if (!kv || !rules.length) continue;
    const value = kv[2].replace(/\s+#.*$/, '').trim().replace(/^['"]|['"]$/g, '');
    if (['id', 'level', 'rule'].includes(kv[1])) rules[rules.length - 1][kv[1]] = value;
  }
  return rules;
}

/** `key: value` entries of a top-level block, as [name, value]. */
function readPairs(yaml, key) {
  const m = yaml.match(new RegExp(`^${key}\\s*:\\s*\\n((?:[ \\t]+.*\\n?)*)`, 'm'));
  if (!m) return [];
  return [...m[1].matchAll(/^\s+([\w-]+)\s*:\s*['"]?([^'"#\n]+?)['"]?\s*(#.*)?$/gm)].map((x) => [x[1], x[2].trim()]);
}

/** `mirror:` entries as [name, path]. */
export const readMirror = (yaml) => readPairs(yaml, 'mirror');

/** `models:` entries as [role, model]. */
export const readModels = (yaml) => readPairs(yaml, 'models');

/** Roles `models:` may set, one per factory agent. */
export const MODEL_ROLES = ['scout', 'planner', 'builder', 'reviewer', 'qa', 'security', 'adversary', 'writer'];

/** A model alias Claude Code knows, `inherit`, or a full model id such as claude-sonnet-5-5. */
export const isModel = (m) => /^(opus|sonnet|haiku|fable|inherit)$/.test(m) || /^claude-[a-z0-9-]+$/.test(m);

function trackedFiles(root) {
  try {
    return execFileSync('git', ['ls-files'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).toString().split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/**
 * All checks. Each issue: { level: 'error' | 'warn', where, message }.
 * A workspace root (`.cox/workspace.json`) is checked as a workspace: the file itself, then every
 * repo it lists, with that repo's name in front of each issue.
 */
export function lint(root) {
  const issues = [];
  const add = (level, where, message) => issues.push({ level, where, message });
  const cox = path.join(root, '.cox');
  const bpFile = path.join(cox, 'blueprint', 'blueprint.yaml');
  const ws = readWorkspace(root);

  if (ws) {
    const where = WORKSPACE_FILE.split(path.sep).join('/');
    for (const p of ws.problems) add('error', where, p);
    for (const r of ws.repos) {
      if (r.path === '.') continue;
      const abs = path.join(root, r.path);
      const facts = repoFacts(abs);
      if (!facts.exists) { add('error', where, `${r.name}: folder "${r.path}" does not exist.`); continue; }
      if (!facts.git) add('error', where, `${r.name}: "${r.path}" is not the root of a git repo.`);
      for (const i of lint(abs)) {
        // A repo the factory only reads needs no blueprint of its own.
        const level = r.mode === 'read-only' && i.where === '.cox/blueprint/blueprint.yaml' && /^missing/.test(i.message) ? 'warn' : i.level;
        add(level, `${r.path}/${i.where}`, i.message);
      }
    }
  }

  const rootIsRepo = !ws || ws.repos.some((r) => r.path === '.');
  if (!fs.existsSync(bpFile)) {
    if (rootIsRepo) add('error', '.cox/blueprint/blueprint.yaml', 'missing. Run /cox:setup in Claude Code.');
  } else {
    const yaml = fs.readFileSync(bpFile, 'utf8');
    const where = '.cox/blueprint/blueprint.yaml';
    if (!topScalar(yaml, 'stack')) add('error', where, 'no `stack`.');
    if (!readScalar(yaml, 'commands', 'lint') && !readScalar(yaml, 'commands', 'test')) add('error', where, 'needs `commands.lint` or `commands.test`.');
    if (!hasBlock(yaml, 'surfaces')) add('error', where, 'needs at least one entry under `surfaces`.');
    if (/Started from the "[^"]+" preset/.test(yaml)) add('warn', where, 'still the preset skeleton. Fill it in with /cox:setup.');

    const seen = new Set();
    for (const [i, r] of readRules(yaml).entries()) {
      const label = r.id ?? `rule #${i + 1}`;
      if (!r.id) add('error', where, `${label}: no \`id\`.`);
      else if (seen.has(r.id)) add('error', where, `${r.id}: duplicate id.`);
      else seen.add(r.id);
      if (r.level !== 'block' && r.level !== 'warn') add('error', where, `${label}: \`level\` must be block or warn.`);
      if (!r.rule) add('error', where, `${label}: no \`rule\` text.`);
    }

    const files = trackedFiles(root);
    if (files) {
      for (const glob of readList(yaml, 'protected')) {
        const re = globToRegExp(glob);
        if (!files.some((f) => re.test(f))) add('warn', where, `protected "${glob}" matches no tracked file.`);
      }
    }
    for (const [name, p] of readMirror(yaml)) {
      if (!fs.existsSync(path.join(root, p))) add('warn', where, `mirror.${name} "${p}" does not exist.`);
    }
    for (const [role, model] of readModels(yaml)) {
      if (!MODEL_ROLES.includes(role)) add('error', where, `models.${role}: unknown role. Use one of ${MODEL_ROLES.join(', ')}.`);
      else if (!isModel(model)) add('error', where, `models.${role}: "${model}" is not a model. Use opus, sonnet, haiku, inherit or a full model id.`);
    }
    if (!fs.existsSync(path.join(cox, 'blueprint', 'ARCHITECTURE.md'))) add('warn', '.cox/blueprint/ARCHITECTURE.md', 'missing.');
    if (!fs.existsSync(path.join(cox, 'blueprint', 'PRODUCT.md'))) add('warn', '.cox/blueprint/PRODUCT.md', 'missing.');
  }

  const linksFile = path.join(cox, 'links.json');
  if (fs.existsSync(linksFile)) {
    try {
      const v = JSON.parse(fs.readFileSync(linksFile, 'utf8'));
      if (!v || typeof v !== 'object' || Array.isArray(v)) add('error', '.cox/links.json', 'must be a JSON object.');
    } catch (err) {
      add('error', '.cox/links.json', `not valid JSON: ${err.message}`);
    }
  }

  for (const f of walk(cox)) {
    if (fs.statSync(f).size > 1_000_000) continue;
    if (SECRET.test(fs.readFileSync(f, 'utf8'))) add('error', path.relative(root, f), 'looks like it contains a token or key. Remove it; .cox/ holds links and rules only.');
  }
  return issues;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd());
  const issues = lint(root);
  if (json) console.log(JSON.stringify(issues, null, 2));
  else if (!issues.length) console.log('✔ .cox/ looks good');
  else for (const i of issues) console.log(`${i.level === 'error' ? '✖' : '⚠'} ${i.where}: ${i.message}`);
  if (issues.some((i) => i.level === 'error')) process.exitCode = 1;
}
