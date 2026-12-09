#!/usr/bin/env node
// Publish packages/cox-factory to its standalone repo (github.com/kinleyrabgay/cox-factory) in one step.
//
//   node packages/cox-factory/scripts/publish.mjs            # dry run: sync into a scratch clone, scan, show the diff
//   node packages/cox-factory/scripts/publish.mjs --push     # ...then commit, tag v<plugin version> and push
//
// Options:
//   --repo <url|path>   standalone repo (default: https://github.com/kinleyrabgay/cox-factory.git)
//   --ref <rev>         what to publish (default: HEAD; only committed files are copied)
//   --deny <a,b>        extra private strings that must not appear
//
// Private strings also come from $COX_FACTORY_DENY (comma-separated) and ~/.config/cox-factory/deny
// (one per line). Keep client names there, never in this file: both repos are public.
//
// Only committed content is copied (git archive), the standalone repo's history is kept, and files
// removed from the package are removed there too. The scan refuses to publish if a file mentions a
// private string (client names, home paths); add your own with --deny.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_REPO = 'https://github.com/kinleyrabgay/cox-factory.git';
/** Strings that must never reach the public repo (case-insensitive). Client names go in the local deny file. */
// Built from parts so this line doesn't match its own scan.
export const DEFAULT_DENY = ['/' + 'Users/', '/' + 'home/'];
export const DENY_FILE = path.join(os.homedir(), '.config', 'cox-factory', 'deny');

/** Lines of the local deny file, without blanks and # comments. */
export function readDenyFile(file = DENY_FILE) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function parseArgs(argv) {
  const o = { push: false, repo: DEFAULT_REPO, ref: 'HEAD', deny: [...DEFAULT_DENY, ...readDenyFile(), ...String(process.env.COX_FACTORY_DENY ?? '').split(',').filter(Boolean)] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--push') o.push = true;
    else if (a === '--repo') o.repo = next();
    else if (a === '--ref') o.ref = next();
    else if (a === '--deny') o.deny.push(...next().split(',').filter(Boolean));
    else if (a === '-h' || a === '--help') o.help = true;
    else throw new Error(`unknown option ${a}`);
  }
  return o;
}

/** Lines in `files` (relative to `dir`) that contain a denied string: [{ file, line, word }]. */
export function scanPrivate(dir, files, deny) {
  const hits = [];
  const words = deny.map((w) => w.toLowerCase());
  for (const f of files) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, f), 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\u0000')) continue; // binary
    text.split('\n').forEach((l, i) => {
      const low = l.toLowerCase();
      for (const w of words) if (low.includes(w)) hits.push({ file: f, line: i + 1, word: w });
    });
  }
  return hits;
}

const run = (cmd, args, cwd, input) => {
  const r = spawnSync(cmd, args, { cwd, encoding: input === undefined ? 'utf8' : undefined, input, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed:\n${r.stderr?.toString() ?? ''}`);
  return typeof r.stdout === 'string' ? r.stdout : r.stdout.toString();
};

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 17).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  const top = run('git', ['rev-parse', '--show-toplevel'], PKG).trim();
  const prefix = path.relative(top, PKG);
  const sha = run('git', ['rev-parse', '--short', o.ref], top).trim();
  if (run('git', ['status', '--porcelain', '--', prefix], top).trim()) console.warn(`! uncommitted changes in ${prefix} are not published (only ${o.ref} is)`);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-factory-publish-'));
  const clone = path.join(work, 'repo');
  run('git', ['clone', '--quiet', o.repo, clone], work);

  // Replace everything but .git with the package at <ref>.
  for (const f of fs.readdirSync(clone)) if (f !== '.git') fs.rmSync(path.join(clone, f), { recursive: true, force: true });
  const tar = spawnSync('git', ['archive', '--format=tar', `${o.ref}:${prefix}`], { cwd: top, maxBuffer: 256 * 1024 * 1024 });
  if (tar.status !== 0) throw new Error(`git archive failed: ${tar.stderr}`);
  run('tar', ['-x', '-C', clone], work, tar.stdout);

  run('git', ['add', '-A'], clone);
  const files = run('git', ['ls-files'], clone).split('\n').filter(Boolean);
  const hits = scanPrivate(clone, files, o.deny);
  if (hits.length) {
    console.error(`✗ private strings found; nothing published:\n${hits.map((h) => `  ${h.file}:${h.line}  "${h.word}"`).join('\n')}`);
    process.exit(1);
  }
  const version = JSON.parse(fs.readFileSync(path.join(clone, '.claude-plugin', 'plugin.json'), 'utf8')).version;
  const stat = run('git', ['diff', '--cached', '--stat'], clone).trim();
  if (!stat) {
    console.log(`✓ standalone repo already matches ${prefix}@${sha} (v${version}). Nothing to publish.`);
    return;
  }
  console.log(`Changes for ${o.repo} (from ${prefix}@${sha}, v${version}):\n${stat}\n`);
  const tagged = run('git', ['tag', '--list', `v${version}`], clone).trim() !== '';
  if (!o.push) {
    console.log(`Dry run. Scratch clone: ${clone}\nPublish with: node ${path.relative(process.cwd(), fileURLToPath(import.meta.url))} --push`);
    if (tagged) console.log(`Note: tag v${version} already exists there; bump .claude-plugin/plugin.json to tag this release.`);
    return;
  }
  run('git', ['commit', '--quiet', '-m', `Sync from coxswain ${sha} (v${version})`], clone);
  if (!tagged) run('git', ['tag', `v${version}`], clone);
  run('git', ['push', '--quiet', 'origin', 'HEAD', ...(tagged ? [] : [`v${version}`])], clone);
  console.log(`✓ pushed v${version}${tagged ? ' (tag already existed; not re-tagged)' : ' and tagged it'}. Update the plugin with: claude plugin update cox-factory`);
  fs.rmSync(work, { recursive: true, force: true });
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (err) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }
}
