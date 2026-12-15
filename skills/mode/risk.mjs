#!/usr/bin/env node
// cox-factory risk: decide from the diff, not from judgement, whether a change needs the security
// pass and the adversary (interrogate) pass, and whether it fits the bug-fix fast lane or /cox:lite.
//
//   node <this folder>/risk.mjs [base]                  # prints JSON; base defaults to the blueprint's git.base or main
//   node <this folder>/risk.mjs --repo <path> [base]    # the same for another repo (one repo of a workspace)
//
// Blueprint keys (top-level lists, gitignore-style globs):
//   security_paths:  [...]   a change touching these always gets the security pass
//   high_risk_paths: [...]   ... and these always get the adversary pass (money, auth, data loss)
// Built-in triggers apply with or without a blueprint.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Self-contained (no imports from the plugin) so it works wherever the skill folder is copied:
// the plugin, a project's .claude/skills, or Cox's skill library.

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

/** Top-level list values from blueprint.yaml: `key: [a, b]` or `key:` followed by `  - a` lines. */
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

const readScalar = (yaml, parent, key) =>
  yaml.match(new RegExp(`^${parent}\\s*:\\s*\\n((?:[ \\t]+.*\\n?)*)`, 'm'))?.[1].match(new RegExp(`^\\s+${key}\\s*:\\s*['"]?([^'"#\\n]+)`, 'm'))?.[1].trim();

/** gitignore-style glob → RegExp; a pattern without a slash matches the basename anywhere. */
function globToRegExp(glob) {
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
const matchesAny = (p, globs) => globs.some((g) => globToRegExp(g).test(p));

/** Paths that always mean security-relevant work, in any stack. */
export const BUILTIN_SECURITY_PATHS = [
  '**/auth/**', '**/*auth*.*', '**/*login*.*', '**/*session*.*', '**/*token*.*', '**/*permission*.*', '**/*guard*.*',
  '**/*interceptor*.*', '**/middleware/**', '**/*middleware*.*', '**/api/**', '**/routes/**', '**/*.routes.*', '**/*controller*.*',
  '**/*upload*.*', '**/*download*.*', '**/*export*.*', '**/*.sql', '**/migrations/**',
  'package.json', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'requirements*.txt', 'pyproject.toml', 'pubspec.yaml',
  '.github/workflows/**', 'Dockerfile', '**/*.env*', '**/AndroidManifest.xml', '**/Info.plist',
];

/** Paths that always mean the adversary pass: money, identity, deletion. */
export const BUILTIN_HIGH_RISK_PATHS = [
  '**/*payment*.*', '**/*billing*.*', '**/*invoice*.*', '**/*price*.*', '**/*pricing*.*', '**/*refund*.*',
  '**/auth/**', '**/*auth*.*', '**/*permission*.*', '**/migrations/**',
];

/** Added lines that mean security-relevant code, whatever the path. */
export const SECURITY_PATTERNS = [
  [/innerHTML|dangerouslySetInnerHTML|bypassSecurityTrust|v-html|\|\s*safe\b|mark_safe/, 'raw HTML'],
  [/\beval\(|new Function\(|child_process|subprocess|os\.system|execSync|execFile/, 'code or command execution'],
  [/\$queryRawUnsafe|\.raw\(|execute\(\s*[`'"].*\$\{|cursor\.execute\(.*%/, 'raw query'],
  [/fetch\(|axios\.|HttpClient|requests\.(get|post)|http\.request/, 'outbound request'],
  [/localStorage|sessionStorage|document\.cookie|SharedPreferences|AsyncStorage/, 'client storage'],
  [/\b(password|passwd|secret|apiKey|api_key|credentials?|accessToken|refreshToken|bearer)\b/i, 'credential handling'],
  [/cors\(|Access-Control-Allow|withCredentials/, 'CORS or credentials'],
];

/** Money words in added lines: the adversary pass looks for rounding, sign and limit bugs. */
export const MONEY_PATTERNS = /[Pp]ric(e|ing)|PRICE|[Aa]mount|[Dd]iscount|[Rr]efund|[Cc]urrency|[Ii]nvoice|[a-z](Fee|Fees|Vat|Tax|Etf|Mrc|Otc)\b|\b(fee|fees|Fee|vat|tax|Tax|etf|Etf|mrc|otc)\b|(^|[^A-Za-z])(ETF|MRC|OTC|FEE|VAT|TAX|PRICE)(_|\b)/;

/** The fast lane's limits: a bug fix this small skips scout, planner and QA agents (review stays). */
export const FAST_LANE = { maxFiles: 4, maxLines: 80 };

/** The size /cox:lite fits (a modal and its wiring, a small endpoint): bigger work goes to /cox:mode. */
export const LITE = { maxFiles: 12, maxLines: 400 };

/**
 * Decide from a diff. `files` are repo-relative paths with their added lines;
 * `yaml` is the blueprint text ('' when there is none).
 */
export function assess(files, yaml = '') {
  const securityPaths = [...BUILTIN_SECURITY_PATHS, ...readList(yaml, 'security_paths')];
  const highRiskPaths = [...BUILTIN_HIGH_RISK_PATHS, ...readList(yaml, 'high_risk_paths')];
  const security = [];
  const adversary = [];
  let lines = 0;
  for (const f of files) {
    if (/\.(md|txt|snap)$/.test(f.path) || /(^|\/)\.plans?\//.test(f.path)) continue;
    lines += f.added.length + (f.removed ?? 0);
    const isTest = /(\.|_)(spec|test)\.|(^|\/)(__tests__|test|tests)\//.test(f.path);
    if (matchesAny(f.path, securityPaths)) security.push(`${f.path}: security path`);
    if (matchesAny(f.path, highRiskPaths)) adversary.push(`${f.path}: high-risk path`);
    if (isTest) continue;
    for (const [re, what] of SECURITY_PATTERNS) {
      const hit = f.added.find((l) => re.test(l));
      if (hit) { security.push(`${f.path}: ${what}`); break; }
    }
    // Removed lines count too: deleting a fee rule is as risky as adding one.
    if ([...f.added, ...(f.removedLines ?? [])].some((l) => MONEY_PATTERNS.test(l))) adversary.push(`${f.path}: money logic`);
  }
  const code = files.filter((f) => !/(^|\/)\.plans?\//.test(f.path) && !/\.(md|txt)$/.test(f.path));
  return {
    security: security.length > 0 || adversary.length > 0,
    adversary: adversary.length > 0,
    fastLane: code.length <= FAST_LANE.maxFiles && lines <= FAST_LANE.maxLines && adversary.length === 0,
    lite: code.length <= LITE.maxFiles && lines <= LITE.maxLines && adversary.length === 0,
    files: code.length,
    lines,
    reasons: { security, adversary },
  };
}

/** Parse `git diff --unified=0 --src-prefix=a/ --dst-prefix=b/` into [{ path, added, removed }]; deleted files count under their old path. */
export function parseDiff(text) {
  const out = [];
  let cur = null;
  let header = false;
  let oldPath = null;
  for (const l of String(text).split('\n')) {
    const g = l.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (g) { cur = { path: g[2], added: [], removed: 0, removedLines: [] }; out.push(cur); header = true; oldPath = null; continue; }
    if (header) {
      if (l.startsWith('@@')) { header = false; continue; }
      const o = l.match(/^--- a\/(.+)$/);
      if (o) { oldPath = o[1]; continue; }
      const n = l.match(/^\+\+\+ (?:b\/(.+)|\/dev\/null)$/);
      if (n) cur.path = n[1] ?? oldPath ?? cur.path;
      continue;
    }
    if (!cur) {
      const m = l.match(/^\+\+\+ b\/(.+)$/);
      if (m) { cur = { path: m[1], added: [], removed: 0, removedLines: [] }; out.push(cur); }
      continue;
    }
    if (l.startsWith('+')) cur.added.push(l.slice(1));
    else if (l.startsWith('-')) { cur.removed++; cur.removedLines.push(l.slice(1)); }
  }
  return out;
}

const USAGE = `Usage: node risk.mjs [--repo <path>] [base]

Reads the diff since <base> (default: the blueprint's git.base, else main) and prints JSON.
--repo <path>: the repo to read (default: the project folder). In a workspace, run it once per repo.

  security   run the security pass      adversary  run the adversary pass
  fastLane   fits the bug-fix fast lane (<= ${FAST_LANE.maxFiles} files, ${FAST_LANE.maxLines} lines, no money/auth/data-loss code)
  lite       fits /cox:lite (<= ${LITE.maxFiles} files, ${LITE.maxLines} lines, no money/auth/data-loss code)
Not counted: .plans/** (and an old .plan/**), *.md, *.txt; *.snap counts as a file but not its lines.`;

/** Command-line arguments: `[--repo <path>] [base]`. Anything else is `help` (asked for) or `bad`. */
export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') return { help: true };
    if (a === '--repo' && argv[i + 1] && !argv[i + 1].startsWith('-')) out.repo = argv[++i];
    else if (a.startsWith('--repo=') && a.length > 7) out.repo = a.slice(7);
    else if (a.startsWith('-') || out.base !== undefined) return { bad: true };
    else out.base = a;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.bad) {
    console.log(USAGE);
    process.exit(args.help ? 0 : 1);
  }
  const root = args.repo ? path.resolve(args.repo) : process.env.CLAUDE_PROJECT_DIR || process.cwd();

  let yaml = '';
  try { yaml = fs.readFileSync(path.join(root, '.cox', 'blueprint', 'blueprint.yaml'), 'utf8'); } catch { /* none */ }
  const base = args.base ?? readScalar(yaml, 'git', 'base') ?? 'main';
  const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (git(['rev-parse', '--git-dir']).status !== 0) {
    process.stderr.write(`risk.mjs: ${root} is not inside a git repo.${args.repo ? '' : ' In a workspace, pass --repo <path> for each repo.'}\n`);
    process.exit(1);
  }
  const must = (args, ok = [0]) => {
    const r = git(args);
    if (!ok.includes(r.status)) {
      process.stderr.write(`risk.mjs: git ${args.join(' ')} failed${r.error ? `: ${r.error.message}` : `:\n${r.stderr}`}\n`);
      process.exit(1);
    }
    return r.stdout;
  };
  const exists = (ref) => git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0;
  const start = exists(base) || !exists(`origin/${base}`) ? base : `origin/${base}`;
  const mb = must(['merge-base', start, 'HEAD']).trim();
  const P = ['--src-prefix=a/', '--dst-prefix=b/', '--unified=0'];
  // Committed work since the base, uncommitted edits, and new files (without touching the index).
  let diff = must(['diff', ...P, mb]);
  for (const f of must(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean))
    diff += must(['diff', '--no-index', ...P, '/dev/null', f], [0, 1]).replace(/^\+\+\+ b\/(\.\/)?/m, '+++ b/');
  // Say what is not counted, so nobody has to read this file to trust the numbers.
  console.log(JSON.stringify({ repo: root, base: mb, ...assess(parseDiff(diff), yaml), notCounted: ['.plans/** (and an old .plan/**)', '*.md', '*.txt', '*.snap (lines only)'] }, null, 2));
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) main();
