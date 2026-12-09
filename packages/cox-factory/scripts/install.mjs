#!/usr/bin/env node
// Install cox-factory into a project's .claude/ (or ~/.claude with --global) without the plugin system,
// so the commands are plain /cox-mode and /blueprint. Safe to run again: it updates in place.
//
//   node scripts/install.mjs [project-dir]      # default: current directory
//   node scripts/install.mjs --global           # every project on this machine
//   node scripts/install.mjs --no-hooks [dir]   # skip the guard hook

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const global = args.includes('--global');
const hooks = !args.includes('--no-hooks');
const dir = args.find((a) => !a.startsWith('--'));
const claude = global ? path.join(os.homedir(), '.claude') : path.join(path.resolve(dir ?? process.cwd()), '.claude');

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
};

const settingsFile = path.join(claude, 'settings.json');
let settings = {};
if (hooks && fs.existsSync(settingsFile)) {
  try {
    settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('top level is not an object');
  } catch (e) {
    console.error(`Not installing: ${settingsFile} is not valid JSON (${e.message}).\nFix or remove it, then run this again; nothing was changed.`);
    process.exit(1);
  }
  fs.copyFileSync(settingsFile, `${settingsFile}.bak`);
}

for (const skill of fs.readdirSync(path.join(PKG, 'skills'))) {
  copyDir(path.join(PKG, 'skills', skill), path.join(claude, 'skills', skill));
  console.log(`  + skills/${skill}`);
}
fs.mkdirSync(path.join(claude, 'agents'), { recursive: true });
for (const agent of fs.readdirSync(path.join(PKG, 'agents'))) {
  fs.copyFileSync(path.join(PKG, 'agents', agent), path.join(claude, 'agents', agent));
  console.log(`  + agents/${agent}`);
}

if (hooks) {
  fs.mkdirSync(path.join(claude, 'hooks'), { recursive: true });
  fs.copyFileSync(path.join(PKG, 'hooks', 'guard.mjs'), path.join(claude, 'hooks', 'cox-guard.mjs'));
  const command = global ? `node "${path.join(claude, 'hooks', 'cox-guard.mjs')}"` : 'node "$CLAUDE_PROJECT_DIR"/.claude/hooks/cox-guard.mjs';
  settings.hooks ??= {};
  settings.hooks.PreToolUse ??= [];
  const present = settings.hooks.PreToolUse.some((m) => (m.hooks ?? []).some((h) => String(h.command).includes('cox-guard.mjs')));
  if (!present) {
    settings.hooks.PreToolUse.push({
      matcher: 'Bash|Read|Grep|Glob|Edit|Write|MultiEdit|NotebookEdit',
      hooks: [{ type: 'command', command, timeout: 10 }],
    });
  }
  fs.writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}\n`);
  console.log(`  + hooks/cox-guard.mjs ${present ? '(hook already registered)' : '(registered in settings.json)'}`);
}

console.log(`\n✔ cox-factory installed in ${claude}`);
console.log('  Next: open Claude Code here and run /blueprint init, then /cox-mode <task> (or /cox-lite <task> for small, clear work).');
