#!/usr/bin/env node
// Refuse to push private strings to this public repo: scans every tracked file for your home path and
// the strings in your local deny file (client names, internal hosts). Run it before every push.
//
//   node scripts/scan-private.mjs                 # exit 1 and list the hits, if any
//   node scripts/scan-private.mjs --deny acme,foo # extra strings for this run
//
// Local deny file (never committed): ~/.config/cox-factory/deny, one string per line, # comments.
// COX_FACTORY_DENY=a,b also works.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/**
 * Strings that must never reach the public repo (case-insensitive): your own home folder path.
 * Client names and internal hosts go in the local deny file.
 */
export const DEFAULT_DENY = [os.homedir()].filter((h) => h && h !== '/');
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
  const o = { deny: [...DEFAULT_DENY, ...readDenyFile(), ...String(process.env.COX_FACTORY_DENY ?? '').split(',').filter(Boolean)] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--deny') o.deny.push(...String(argv[++i] ?? '').split(',').filter(Boolean));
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

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) {
    console.log('node scripts/scan-private.mjs [--deny a,b]  — scan tracked files for private strings');
  } else {
    const ls = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
    const files = ls.stdout.split('\n').filter(Boolean).filter((f) => !f.startsWith('evals/tasks/'));
    const hits = scanPrivate(ROOT, files, o.deny);
    if (!hits.length) console.log(`✔ no private strings in ${files.length} tracked files (${o.deny.length} checked)`);
    else {
      for (const h of hits) console.log(`✖ ${h.file}:${h.line} contains "${h.word}"`);
      process.exitCode = 1;
    }
  }
}
