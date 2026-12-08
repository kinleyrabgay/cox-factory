#!/usr/bin/env node
// cox-factory guard: a PreToolUse hook for Claude Code. No dependencies.
// Blocks (exit 2) or asks (JSON decision) before risky tool calls, and enforces the
// blueprint's `protected` and `generated` paths. Reads the hook payload from stdin.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BLUEPRINT = path.join('.cox', 'blueprint', 'blueprint.yaml');

/** Pull top-level list values out of blueprint.yaml without a YAML library: `key: [a, b]` or `key:\n  - a`. */
export function readList(yaml, key) {
  const lines = yaml.split(/\r?\n/);
  const i = lines.findIndex((l) => new RegExp(`^${key}\\s*:`).test(l));
  if (i < 0) return [];
  const unquote = (s) => s.trim().replace(/^['"]|['"]$/g, '');
  const inline = lines[i].replace(/#.*$/, '').match(/:\s*\[(.*)\]\s*$/);
  if (inline) return inline[1].split(',').map(unquote).filter(Boolean);
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (/^\s*(#.*)?$/.test(l)) continue;
    const m = l.match(/^\s+-\s+(.+?)\s*(#.*)?$/);
    if (!m) break;
    out.push(unquote(m[1]));
  }
  return out;
}

/** Read a nested scalar like `git.base` (one level deep). */
export function readScalar(yaml, parent, key) {
  const m = yaml.match(new RegExp(`^${parent}\\s*:\\s*\\n((?:[ \\t]+.*\\n?)*)`, 'm'));
  const kv = m?.[1].match(new RegExp(`^\\s+${key}\\s*:\\s*['"]?([^'"#\\n]+)`, 'm'));
  return kv ? kv[1].trim() : undefined;
}

/** gitignore-style glob → RegExp. A pattern without a slash matches the basename anywhere. */
export function globToRegExp(glob) {
  let g = glob.replace(/^\.\//, '');
  const anchored = g.includes('/');
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(anchored ? `^${re}$` : `(?:^|/)${re}$`);
}

export const matchesAny = (rel, globs) => globs.some((g) => globToRegExp(g).test(rel));

const SECRET_FILE = /(^|\/)(\.env(\.[\w-]+)?|.*\.pem|.*\.key|id_(rsa|ed25519|ecdsa)|\.npmrc|\.pypirc|credentials(\.json)?)$/;
const SECRET_OK = /\.(example|sample|template|dist)$/;
const KEY_LITERALS = [
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub token'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/, 'API secret key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'],
];

const isSecretPath = (p) => SECRET_FILE.test(p) && !SECRET_OK.test(p);

/**
 * Decide on one tool call. Returns null (allow), { block: reason } or { ask: reason }.
 * `root` is the project directory; `yaml` is the blueprint text ('' when there is none).
 */
export function decide(input, root, yaml = '') {
  const tool = input.tool_name;
  const ti = input.tool_input ?? {};
  const protectedGlobs = readList(yaml, 'protected');
  const generatedGlobs = readList(yaml, 'generated');
  const base = readScalar(yaml, 'git', 'base') ?? 'main';
  const rel = (p) => path.relative(root, path.resolve(root, p)).split(path.sep).join('/');

  if (tool === 'Bash') {
    const cmd = String(ti.command ?? '');
    if (/\bgit\b[^;&|]*\s--no-verify\b/.test(cmd) || /\bgit\s+commit\b[^;&|]*\s-n\b/.test(cmd))
      return { block: 'Hooks must not be skipped (--no-verify). Fix what the hook reports and commit again.' };
    if (/\bgit\s+push\b/.test(cmd)) {
      if (/\s(--force|-f)(\s|$)/.test(cmd) && !/--force-with-lease/.test(cmd))
        return { block: 'Force-push is not allowed. Use --force-with-lease on your own branch, and only if your brief says so.' };
      const bases = new Set([base, 'main', 'master']);
      const target = cmd.match(/\bgit\s+push\b(?:\s+-\S+)*\s+\S+\s+(?:\S+:)?([^\s;&|]+)/)?.[1];
      if (target && bases.has(target.replace(/^refs\/heads\//, '')))
        return { block: `Pushing to ${target} is not allowed. Push a feature branch and open a PR.` };
      if (/--force-with-lease/.test(cmd)) return { ask: 'Force-push with lease rewrites the remote branch.' };
    }
    if (/\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--\s+\.|restore\s+--source)/.test(cmd))
      return { ask: 'This discards local changes and cannot be undone.' };
    const rm = cmd.match(/\brm\s+(-[a-zA-Z]*[rR][a-zA-Z]*)\s+(.+)/);
    if (rm) {
      for (const target of rm[2].split(/\s+/).filter((t) => t && !t.startsWith('-'))) {
        const t = target.replace(/^['"]|['"]$/g, '');
        if (t === '/' || t === '~' || t.startsWith('~/') || t.startsWith('$HOME')) return { block: `rm -r on ${t} is not allowed.` };
        const r = rel(t);
        if (r === '' || r.startsWith('..')) return { block: `rm -r outside the project (${t}) is not allowed.` };
      }
    }
    for (const tok of cmd.split(/[\s'"<>|;&]+/))
      if (tok && isSecretPath(tok) && /\b(cat|less|more|head|tail|grep|rg|sed|awk|bat|cp|scp|curl)\b/.test(cmd))
        return { block: `Reading secret files (${tok}) is not allowed. Ask the person for the value you need.` };
    return null;
  }

  if (tool === 'Read' || tool === 'Grep' || tool === 'Glob') {
    const p = String(ti.file_path ?? ti.path ?? '');
    if (p && isSecretPath(p)) return { block: `Reading secret files (${p}) is not allowed. Ask the person for the value you need.` };
    return null;
  }

  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    const p = String(ti.file_path ?? ti.notebook_path ?? '');
    const r = p ? rel(p) : '';
    if (r && isSecretPath(r)) return { block: `Editing secret files (${r}) is not allowed.` };
    if (r && matchesAny(r, generatedGlobs)) return { block: `${r} is generated (blueprint "generated"). Regenerate it with commands.generate instead of editing it.` };
    const text = [ti.content, ti.new_string, ti.new_source, ...(ti.edits ?? []).map((e) => e.new_string)].filter(Boolean).join('\n');
    for (const [re, what] of KEY_LITERALS) if (re.test(text)) return { block: `This change contains what looks like a ${what}. Use an environment variable or secret store instead.` };
    if (r && matchesAny(r, protectedGlobs)) return { ask: `${r} is protected in the blueprint. Edit it only if the task needs it.` };
    return null;
  }

  return null;
}

function main() {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf8'); } catch { return; }
  let input;
  try { input = JSON.parse(raw); } catch { return; }
  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  let yaml = '';
  try { yaml = fs.readFileSync(path.join(root, BLUEPRINT), 'utf8'); } catch { /* no blueprint: built-in guards only */ }
  const d = decide(input, root, yaml);
  if (!d) return;
  if (d.block) {
    process.stderr.write(`cox-factory guard: ${d.block}\n`);
    process.exit(2);
  }
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `cox-factory guard: ${d.ask}` },
  }));
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
// Run only as the hook script itself, never when bundled into another program (e.g. the Cox server).
const self = fileURLToPath(import.meta.url);
if (/guard\.mjs$/.test(self) && process.argv[1] && real(process.argv[1]) === real(self)) main();
