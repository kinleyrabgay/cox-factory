#!/usr/bin/env node
// cox-factory guard: a PreToolUse hook for Claude Code. No dependencies.
// Blocks (exit 2) or asks (JSON decision) before risky tool calls, and enforces the
// blueprint's `protected` and `generated` paths. Reads the hook payload from stdin.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BLUEPRINT = path.join('.cox', 'blueprint', 'blueprint.yaml');

/** Split on commas outside `{…}`, so a brace group like `{ts,tsx}` stays in one glob. */
function splitOutsideBraces(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const c of s) {
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

/** Pull top-level list values out of blueprint.yaml without a YAML library: `key: [a, b]` or `key:\n  - a`. */
export function readList(yaml, key) {
  const lines = yaml.split(/\r?\n/);
  const i = lines.findIndex((l) => new RegExp(`^${key}\\s*:`).test(l));
  if (i < 0) return [];
  const unquote = (s) => s.trim().replace(/^['"]|['"]$/g, '');
  const inline = lines[i].replace(/#.*$/, '').match(/:\s*\[(.*)\]\s*$/);
  if (inline) return splitOutsideBraces(inline[1]).map(unquote).filter(Boolean);
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (/^\s*(#.*)?$/.test(l)) continue;
    const m = l.match(/^\s*-\s+(.+?)\s*(#.*)?$/);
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
  const g = glob.replace(/^\.\//, '');
  return new RegExp(g.includes('/') ? `^${globBody(g)}$` : `(?:^|/)${globBody(g)}$`);
}

function globBody(g) {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '{') {
      let depth = 0, end = -1;
      for (let j = i; j < g.length && end < 0; j++) {
        if (g[j] === '{') depth++;
        else if (g[j] === '}' && --depth === 0) end = j;
      }
      if (end > 0) { re += `(?:${splitOutsideBraces(g.slice(i + 1, end)).map(globBody).join('|')})`; i = end; continue; }
    }
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return re;
}

export const matchesAny = (rel, globs) => globs.some((g) => globToRegExp(g).test(rel));

const SECRET_FILE = /(^|\/)(\.env(\.[\w.-]+)?|.*\.pem|.*\.key|id_(rsa|ed25519|ecdsa)|\.npmrc|\.pypirc|credentials(\.json)?)$/;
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

// ---------------------------------------------------------------------------
// Shell parsing. Not a full shell: enough to see every command in a line the way bash would split it
// (quotes, escapes, ; && || | &, subshells, $(…) and `…`, redirects), so flag order, wrappers like
// `sudo`/`env`/`bash -c`/`eval` and chained `cd` can't hide a command from the rules below.
// ---------------------------------------------------------------------------

/** Text between a `(` already consumed at `i` and its matching `)`, skipping quoted parts. */
function grabParen(s, i) {
  let depth = 1, j = i;
  const heredocs = [];
  while (j < s.length && depth > 0) {
    const c = s[j];
    if (c === '<' && s[j + 1] === '<' && s[j + 2] !== '<') {
      let k = j + 2;
      const strip = s[k] === '-';
      if (strip) k++;
      while (s[k] === ' ' || s[k] === '\t') k++;
      let e = k; while (e < s.length && !/[\s;&|<>()]/.test(s[e])) e++;
      heredocs.push({ delim: s.slice(k, e).replace(/['"\\]/g, ''), strip });
      j = e; continue;
    }
    if (c === '\n' && heredocs.length) {
      let at = j + 1;
      for (const h of heredocs) {
        while (at < s.length) {
          const nl = s.indexOf('\n', at);
          const line = s.slice(at, nl < 0 ? s.length : nl);
          const done = (h.strip ? line.replace(/^\t+/, '') : line) === h.delim;
          at = nl < 0 ? s.length : nl;
          if (done) break;
          at++;
        }
      }
      heredocs.length = 0; j = at; continue;
    }
    if (c === "'") { const k = s.indexOf("'", j + 1); j = k < 0 ? s.length : k + 1; continue; }
    if (c === '"') { let k = j + 1; while (k < s.length && s[k] !== '"') k += s[k] === '\\' ? 2 : 1; j = k + 1; continue; }
    if (c === '\\') { j += 2; continue; }
    if (c === '(') depth++;
    else if (c === ')') depth--;
    j++;
  }
  return { body: s.slice(i, Math.max(i, j - 1)), end: j };
}

/**
 * Split a command line into simple commands (arrays of words, quotes removed) plus the bodies of
 * command substitutions, which run too. Redirect operators stay as their own words (`>`, `>>`, `<`).
 */
export function parseShell(cmd) {
  const segments = [];
  const nested = [];
  let words = [];
  let cur = '';
  let has = false;
  const heredocs = [];
  const endWord = () => { if (has) words.push(cur); cur = ''; has = false; };
  const endSeg = () => { endWord(); if (words.length) segments.push(words); words = []; };
  const sub = (from) => { const { body, end } = grabParen(cmd, from); nested.push(body); return end; };
  const tick = (from) => { const k = cmd.indexOf('`', from); const e = k < 0 ? cmd.length : k; nested.push(cmd.slice(from, e)); return e + 1; };
  let i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (c === "'") {
      const k = cmd.indexOf("'", i + 1); const e = k < 0 ? cmd.length : k;
      cur += cmd.slice(i + 1, e); has = true; i = e + 1; continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < cmd.length && cmd[j] !== '"') {
        if (cmd[j] === '\\' && j + 1 < cmd.length) { cur += cmd[j + 1]; j += 2; continue; }
        if (cmd[j] === '$' && cmd[j + 1] === '(') { j = sub(j + 2); cur += '$(…)'; continue; }
        if (cmd[j] === '`') { j = tick(j + 1); continue; }
        cur += cmd[j]; j++;
      }
      has = true; i = j + 1; continue;
    }
    if (c === '\\' && i + 1 < cmd.length) { if (cmd[i + 1] !== '\n') { cur += cmd[i + 1]; has = true; } i += 2; continue; }
    if (c === '$' && cmd[i + 1] === '(') { i = sub(i + 2); cur += '$(…)'; has = true; continue; }
    if (c === '`') { i = tick(i + 1); cur += '`…`'; has = true; continue; }
    if (c === '$' && cmd[i + 1] === '{') {
      const k = cmd.indexOf('}', i);
      const e = k < 0 ? cmd.length : k + 1;
      cur += cmd.slice(i, e); has = true; i = e; continue;
    }
    if (c === '#' && !has) { const k = cmd.indexOf('\n', i); i = k < 0 ? cmd.length : k; continue; }
    if (c === '>' || c === '<') {
      endWord();
      let j = i; while (cmd[j] === '>' || cmd[j] === '<' || cmd[j] === '&' || cmd[j] === '|' || (cmd[j] === '-' && cmd[j - 1] === '<')) j++;
      const op = cmd.slice(i, j);
      if (op === '<<' || op === '<<-') {
        // Heredoc: its body is data for the command, not more commands. Remember the delimiter.
        while (cmd[j] === ' ' || cmd[j] === '\t') j++;
        let k = j; while (k < cmd.length && !/[\s;&|<>()]/.test(cmd[k])) k++;
        heredocs.push({ delim: cmd.slice(j, k).replace(/['"\\]/g, ''), strip: op === '<<-' });
        i = k; continue;
      }
      words.push(op.replace(/[&|]/g, '')); i = j; continue;
    }
    if (c === '\n' && heredocs.length) {
      endSeg();
      let at = i + 1;
      for (const h of heredocs) {
        for (;;) {
          if (at >= cmd.length) break;
          const nl = cmd.indexOf('\n', at);
          const line = cmd.slice(at, nl < 0 ? cmd.length : nl);
          at = nl < 0 ? cmd.length : nl + 1;
          if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) break;
        }
      }
      heredocs.length = 0; i = at; continue;
    }
    if (';&|\n(){}'.includes(c)) { endSeg(); i++; continue; }
    if (/\s/.test(c)) { endWord(); i++; continue; }
    cur += c; has = true; i++;
  }
  endSeg();
  return { segments, nested };
}

const WRAPPERS = new Set(['sudo', 'doas', 'env', 'command', 'builtin', 'exec', 'nohup', 'time', 'nice', 'ionice', 'stdbuf', 'caffeinate']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish']);
/** Commands that may name a secret file without reading or sending its contents. */
const NAMES_ONLY = new Set(['echo', 'printf', 'ls', 'touch', 'test', '[', 'stat', 'chmod', 'chown', 'mkdir', 'which', 'file', 'docker', 'docker-compose', 'podman']);
const GIT_NAMES_ONLY = new Set(['rm', 'check-ignore', 'ls-files', 'status', 'mv', 'restore']);

/** Drop wrappers (`sudo -u x`, `env A=1`, `timeout 5`, `xargs -0`, `VAR=1`) to reach the real command. */
function unwrap(words) {
  let w = words;
  for (;;) {
    if (!w.length) return w;
    const head = w[0].split('/').pop();
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) { w = w.slice(1); continue; }
    if (WRAPPERS.has(head)) {
      let k = 1;
      while (k < w.length && (w[k].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[k]))) k += /^-(u|g|n|C)$/.test(w[k]) ? 2 : 1;
      w = w.slice(k); continue;
    }
    if (head === 'timeout') { let k = 1; while (k < w.length && w[k].startsWith('-')) k += /^(-s|-k|--signal|--kill-after)$/.test(w[k]) ? 2 : 1; w = w.slice(k + 1); continue; }
    if (head === 'xargs') { let k = 1; while (k < w.length && w[k].startsWith('-')) k += /^-[IdLnPsE]$/.test(w[k]) ? 2 : 1; w = w.slice(k); continue; }
    return [head, ...w.slice(1)];
  }
}

/** Every path-like piece inside a word: `open('.env')` → `open`, `.env`; `--file=@.env` → `.env`. */
const pieces = (word) => word.split(/[\s=:@,()'"`;<>|&$[\]{}]+/).filter(Boolean);

/** The branch checked out in `dir` (reads .git/HEAD, following a worktree's `gitdir:`), or undefined. */
export function currentBranch(dir) {
  try {
    let git = path.join(dir, '.git');
    if (fs.statSync(git).isFile()) {
      const m = fs.readFileSync(git, 'utf8').match(/^gitdir:\s*(.+)$/m);
      if (!m) return undefined;
      git = path.resolve(dir, m[1].trim());
    }
    return fs.readFileSync(path.join(git, 'HEAD'), 'utf8').match(/^ref:\s*refs\/heads\/(.+)$/m)?.[1].trim();
  } catch {
    return undefined;
  }
}

/**
 * The repo a path belongs to: the nearest folder from `dir` up to `root` that holds `.git`, else `root`.
 * In a workspace (a folder holding several repos) each repo has its own branch and blueprint, so the
 * rules for a command or an edit come from the repo it lands in, not from the folder the session started in.
 */
export function repoRootFor(dir, root) {
  const top = path.resolve(root);
  let d = path.resolve(dir);
  const within = (x) => { const r = path.relative(top, x); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  if (!within(d)) return top;
  for (;;) {
    if (d === top) return top;
    if (fs.existsSync(path.join(d, '.git'))) return d;
    const up = path.dirname(d);
    if (up === d) return top;
    d = up;
  }
}

/** The blueprint text of a repo folder, or '' when it has none. */
function blueprintOf(dir) {
  try { return fs.readFileSync(path.join(dir, BLUEPRINT), 'utf8'); } catch { return ''; }
}

/** Value-taking options to skip so their values aren't read as flags (`-m "-n"`). */
const GIT_COMMIT_VALUE = new Set(['-m', '--message', '-F', '--file', '-C', '-c', '--author', '--date', '-t', '--template', '--fixup', '--squash', '--trailer']);

function checkGit(args, ctx) {
  // Skip global options: git -C dir -c k=v --no-pager <sub> …
  let k = 0;
  let dir = ctx.cwd;
  while (k < args.length && args[k].startsWith('-')) {
    const takesValue = /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(args[k]);
    if (args[k] === '-C' && args[k + 1] !== undefined) dir = path.resolve(dir, args[k + 1]);
    k += takesValue ? 2 : 1;
  }
  const sub = args[k];
  const rest = args.slice(k + 1);
  const flags = [];
  const pos = [];
  for (let j = 0; j < rest.length; j++) {
    const a = rest[j];
    if (a === '--') { pos.push(...rest.slice(j + 1)); break; }
    if (sub === 'commit' && GIT_COMMIT_VALUE.has(a)) { j++; continue; }
    if (a.startsWith('-')) flags.push(a); else pos.push(a);
  }
  const short = (ch) => flags.some((f) => /^-[a-zA-Z]+$/.test(f) && f.includes(ch));
  const long = (...names) => flags.some((f) => names.includes(f.split('=')[0]));

  if (long('--no-verify') || (sub === 'commit' && short('n')))
    return { block: 'Hooks must not be skipped (--no-verify). Fix what the hook reports and commit again.' };

  if (sub === 'push') {
    const { bases, branch } = ctx.repoAt(dir);
    if (long('--mirror', '--all')) return { block: 'git push --all/--mirror also pushes the base branch. Push your feature branch by name.' };
    const lease = long('--force-with-lease', '--force-if-includes');
    if (long('--force') || short('f') || pos.slice(1).some((r) => r.startsWith('+')))
      return { block: 'Force-push is not allowed. Use --force-with-lease on your own branch, and only if your brief says so.' };
    const deleting = long('--delete') || short('d');
    const refspecs = pos.slice(1);
    const targets = refspecs.length
      ? refspecs.map((r) => {
          const dst = r.includes(':') ? r.slice(r.indexOf(':') + 1) || r.slice(0, r.indexOf(':')) : r;
          const name = dst.replace(/^\+/, '').replace(/^refs\/heads\//, '');
          return name === 'HEAD' ? branch : name;
        })
      : [branch];
    for (const t of targets) {
      if (t && bases.has(t)) {
        if (deleting || refspecs.some((r) => r.startsWith(':'))) return { block: `Deleting ${t} on the remote is not allowed.` };
        return { block: `Pushing to ${t} is not allowed${refspecs.length ? '' : ` (you are on ${t})`}. Push a feature branch and open a PR.` };
      }
    }
    if (lease) return { ask: 'Force-push with lease rewrites the remote branch.' };
    return null;
  }

  const discard = 'This discards local changes and cannot be undone.';
  if (sub === 'reset' && long('--hard')) return { ask: discard };
  if (sub === 'clean' && (short('f') || long('--force'))) return { ask: discard };
  if ((sub === 'checkout' || sub === 'switch') && (short('f') || long('--force', '--discard-changes'))) return { ask: discard };
  if (sub === 'checkout' && (pos.includes('.') || (rest.includes('--') && pos.length))) return { ask: discard };
  if (sub === 'restore' && !long('--staged') && (pos.length || long('--source'))) return { ask: discard };
  if (sub === 'stash' && (pos[0] === 'clear' || pos[0] === 'drop')) return { ask: 'This deletes stashed work for good.' };
  if (sub === 'branch' && (short('D') || (long('--delete') && long('--force')))) return { ask: 'This deletes a branch even if it is not merged.' };
  return null;
}

/** Is `target` (as typed, relative to `cwd`) a dangerous thing to delete recursively? */
function deleteTarget(target, ctx) {
  const t = target;
  if (t === '/' || t === '~' || (t === '*' && ctx.rel(ctx.cwd) === '') || /^(~|\$HOME|\$\{HOME\})(\/|$)/.test(t)) return { block: `rm -r on ${t} is not allowed.` };
  const bare = /^[*?.[\]!^]+$/.test(path.basename(t)) && /[*?[]/.test(path.basename(t));
  const r = ctx.rel(path.resolve(ctx.cwd, bare ? path.dirname(t) : t));
  if (r === '') return { block: `rm -r on the project root (${t}) is not allowed.` };
  if (r.startsWith('..') || path.isAbsolute(r)) return { block: `rm -r outside the project (${t}) is not allowed.` };
  if (r === '.git' || r.startsWith('.git/') || r.endsWith('/.git') || r.includes('/.git/')) return { block: 'Deleting .git is not allowed.' };
  if (!bare && fs.existsSync(path.join(path.resolve(ctx.cwd, t), '.git'))) return { ask: `rm -r on ${t} deletes a whole git repository.` };
  return null;
}

const MESSAGE_FLAGS = new Set(['-m', '--message', '--body', '--title']);
/** Options that take a value, per pattern-first command (grep, rg, sed, awk, jq): their value is never the pattern. */
const PATTERN_VALUE_FLAGS = {
  grep: /^-[ABCmdD]$|^--(max-count|include|exclude|exclude-dir|context|after-context|before-context)$/,
  rg: /^-[ABCmgtTjMrE]$|^--(max-count|glob|type|type-not|context|after-context|before-context|threads)$/,
  sed: /^-[l]$/,
  awk: /^-[vF]$/,
  jq: /^--(arg|argjson|indent|tab)$/,
};
const PATTERN_SCRIPT_FLAG = /^-[a-zA-Z]*[ef]$|^--(regexp|file|from-file)$/;

/** Indexes of words that are message text, search patterns or jq/sed/awk programs, not file paths. */
function textWords(w, name) {
  const skip = new Set();
  for (let j = 1; j < w.length; j++) {
    if (MESSAGE_FLAGS.has(w[j]) || (name === 'gh' && /^-[bt]$/.test(w[j]))) skip.add(j + 1);
    else if (/^--(message|body|title)=/.test(w[j])) skip.add(j);
  }
  const valueFlag = PATTERN_VALUE_FLAGS[name];
  if (valueFlag) {
    let scripted = false;
    for (let j = 1; j < w.length; j++) {
      if (w[j] === '--') break;
      if (!w[j].startsWith('-') || w[j] === '-') continue;
      if (/^[<>]+$/.test(w[j])) { j++; continue; }
      if (name !== 'jq' && PATTERN_SCRIPT_FLAG.test(w[j])) { scripted = true; if (/^-[a-zA-Z]*e$|^--regexp$/.test(w[j])) skip.add(j + 1); j++; continue; }
      if (valueFlag.test(w[j])) j += w[j] === '--arg' || w[j] === '--argjson' ? 2 : 1;
    }
    if (!scripted) {
      for (let j = 1; j < w.length; j++) {
        if (/^[<>]+$/.test(w[j - 1] ?? '')) continue;
        if (w[j].startsWith('-') && w[j] !== '-') { if (valueFlag.test(w[j])) j += w[j] === '--arg' || w[j] === '--argjson' ? 2 : 1; continue; }
        skip.add(j); break;
      }
    }
  }
  return skip;
}

function checkSimple(words, ctx, depth) {
  const w = unwrap(words);
  if (!w.length) return null;
  const [name, ...args] = w;

  // Shell-in-a-shell: check the inner script with the same rules.
  if (SHELLS.has(name)) {
    const c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
    if (c >= 0 && args[c + 1] !== undefined) return checkCommand(args[c + 1], ctx, depth + 1);
  }
  if (name === 'eval') return checkCommand(args.join(' '), ctx, depth + 1);

  if (name === 'cd') {
    const to = args.find((a) => !a.startsWith('-'));
    ctx.cwd = !to || to === '~' ? (process.env.HOME ?? ctx.cwd) : path.resolve(ctx.cwd, to.replace(/^~(?=\/)/, process.env.HOME ?? '~'));
    return null;
  }

  // Secrets: any piece of any word in a path position, unless the command only names it.
  const namesOnly = NAMES_ONLY.has(name) || (name === 'git' && GIT_NAMES_ONLY.has(args.find((a) => !a.startsWith('-')) ?? ''));
  const text = textWords(w, name);
  for (let j = 0; j < w.length; j++) {
    const isRedirectTarget = j > 0 && /^[<>]+$/.test(w[j - 1]);
    if (text.has(j) && !isRedirectTarget) continue;
    if (namesOnly && !isRedirectTarget) continue;
    for (const p of pieces(w[j])) {
      if (!isSecretPath(p)) continue;
      if (isRedirectTarget && w[j - 1].includes('>')) return { block: `Writing to secret files (${p}) is not allowed.` };
      if (name === 'git') return { block: `Adding secret files (${p}) to git is not allowed. Keep them in .gitignore.` };
      return { block: `Reading secret files (${p}) is not allowed. Ask the person for the value you need.` };
    }
  }

  if (name === 'git') return checkGit(args, ctx);

  if (name === 'rm') {
    let opts = true;
    const flags = [];
    const targets = [];
    for (const a of args) {
      if (opts && a === '--') { opts = false; continue; }
      if (opts && a.startsWith('-') && a !== '-') flags.push(a); else targets.push(a);
    }
    const recursive = flags.some((f) => /^-[a-zA-Z]*[rR]/.test(f) || f === '--recursive');
    if (recursive && !targets.length) return { ask: 'rm -r on paths read from input (xargs) cannot be checked.' };
    if (recursive) for (const t of targets) { const d = deleteTarget(t, ctx); if (d) return d; }
    return null;
  }

  if (name === 'find') {
    const destructive = args.includes('-delete') || args.some((a, j) => /^-(exec|execdir|ok)$/.test(a) && /^(rm|shred|unlink)$/.test((args[j + 1] ?? '').split('/').pop()));
    if (!destructive) return null;
    const roots = [];
    for (const a of args) { if (a.startsWith('-') || a === '!' || a === '(') break; roots.push(a); }
    for (const r of roots.length ? roots : ['.']) {
      const rel = ctx.rel(path.resolve(ctx.cwd, r.replace(/^~(?=\/|$)/, process.env.HOME ?? '~')));
      if (rel.startsWith('..') || path.isAbsolute(rel) || r === '/' || r.startsWith('~')) return { block: `find -delete outside the project (${r}) is not allowed.` };
    }
    return null;
  }

  if (name === 'shred' || name === 'mkfs' || name.startsWith('mkfs.')) return { block: `${name} is not allowed.` };
  if (name === 'dd' && args.some((a) => /^of=\/dev\//.test(a))) return { block: 'Writing to a device with dd is not allowed.' };
  if (name === 'chmod' && args.some((a) => /^-[a-zA-Z]*R/.test(a)) && args.some((a) => a === '/' || /^(~|\$HOME)/.test(a))) return { block: 'Recursive chmod outside the project is not allowed.' };
  return null;
}

/** Check a whole command line: every simple command and every substitution in it. First block wins. */
function checkCommand(cmd, ctx, depth = 0) {
  if (depth > 4) return { ask: 'This command nests shells too deeply to check.' };
  const { segments, nested } = parseShell(cmd);
  let ask = null;
  for (const body of nested) {
    const d = checkCommand(body, { ...ctx }, depth + 1);
    if (d?.block) return d;
    ask ??= d;
  }
  for (const words of segments) {
    const d = checkSimple(words, ctx, depth);
    if (d?.block) return d;
    ask ??= d;
  }
  return ask;
}

/**
 * Decide on one tool call. Returns null (allow), { block: reason } or { ask: reason }.
 * `root` is the project directory; `yaml` is the blueprint text ('' when there is none);
 * `opts.branch` is the checked-out branch (read from `root` when not given) and `opts.cwd`
 * the shell's working directory (defaults to `root`).
 *
 * This is a seatbelt for honest mistakes, not a sandbox: it parses commands the way a shell
 * would, but code an agent writes and then runs (a script file) is not inspected.
 */
export function decide(input, root, yaml = '', opts = {}) {
  const tool = input.tool_name;
  const ti = input.tool_input ?? {};
  const protectedGlobs = readList(yaml, 'protected');
  const generatedGlobs = readList(yaml, 'generated');
  const base = readScalar(yaml, 'git', 'base') ?? 'main';
  const rel = (p) => path.relative(root, path.resolve(root, p)).split(path.sep).join('/');

  if (tool === 'Bash') {
    // The branch and base of the repo a git command runs in (`cd` and `git -C` move it): in a
    // workspace that is the nested repo, with its own blueprint's `git.base`.
    const repoAt = (dir) => {
      const repo = repoRootFor(dir, root);
      const bases = new Set([base, 'main', 'master']);
      if (repo !== path.resolve(root)) bases.add(readScalar(blueprintOf(repo), 'git', 'base') ?? 'main');
      return { bases, branch: 'branch' in opts ? opts.branch : currentBranch(repo) };
    };
    const ctx = { cwd: opts.cwd ?? input.cwd ?? root, rel, repoAt };
    return checkCommand(String(ti.command ?? ''), ctx);
  }

  if (tool === 'Read' || tool === 'Grep' || tool === 'Glob') {
    const p = String(ti.file_path ?? ti.path ?? '');
    const g = String(ti.glob ?? '');
    if (g && tool === 'Grep' && /(^|[/{,])\.env|\.pem|\.key|id_rsa|credentials/.test(g) && !SECRET_OK.test(g)) return { block: `Searching secret files (${g}) is not allowed. Ask the person for the value you need.` };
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
    // A file inside a nested repo (a workspace) also follows that repo's own blueprint.
    const abs = p ? path.resolve(root, p) : '';
    const repo = abs ? repoRootFor(path.dirname(abs), root) : path.resolve(root);
    if (repo !== path.resolve(root)) {
      const own = blueprintOf(repo);
      const inRepo = path.relative(repo, abs).split(path.sep).join('/');
      if (matchesAny(inRepo, readList(own, 'generated'))) return { block: `${r} is generated (blueprint "generated" of ${rel(repo)}). Regenerate it with commands.generate instead of editing it.` };
      if (matchesAny(inRepo, readList(own, 'protected'))) return { ask: `${r} is protected in the blueprint of ${rel(repo)}. Edit it only if the task needs it.` };
    }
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
  const d = decide(input, root, yaml, { cwd: input.cwd });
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
