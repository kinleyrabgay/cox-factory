#!/usr/bin/env node
// SessionStart hook (startup, clear, compact): a few lines so Claude knows the cox plugin is here and
// where to start. Re-runs after compaction, when the model has forgotten the skills it read.
// Fail-open: any problem prints nothing and exits 0, so a session never breaks because of it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summaryLines } from '../skills/mode/resume.mjs';
import { findWorkspace, readWorkspace } from '../skills/mode/workspace.mjs';

/** The context lines for a project folder. */
export function sessionContext(projectDir) {
  const has = (p) => fs.existsSync(path.join(projectDir, p));
  const lines = ['The cox plugin is installed. For engineering work start with /cox:mode <task>; it routes to the right playbook or skill (tasks, sentry-triage, test-cases, regression, pr-review…).'];
  const ws = workspaceLines(projectDir);
  lines.push(...ws);
  if (ws.length && !has('.cox/blueprint/blueprint.yaml') && !has('.git')) {
    // A folder that only holds repos: the blueprints live in the repos.
  } else if (has('.cox/blueprint/blueprint.yaml')) {
    lines.push('This repo has a blueprint: read .cox/blueprint/blueprint.yaml (commands, rules by id, surfaces) before changing code, and follow its rules.');
  } else {
    lines.push('This repo has no .cox/blueprint/ yet. Before a cox run, suggest /cox:setup (it drafts the blueprint from the repo and asks before writing).');
  }
  if (has('.cox/links.json')) lines.push('Project links (board, Sentry) are in .cox/links.json.');
  if (has('.plans')) lines.push('Work in progress lives in .plans/<slug>/ (brief.md, plan.md, decisions.md); the person\'s edits to plan.md win.');
  try {
    const open = summaryLines(projectDir);
    if (open.length) lines.push(`Unfinished cox run${open.length > 1 ? 's' : ''}: ${open.slice(0, 3).join('; ')}. "/cox:mode continue" picks one up where it stopped (references/resume.md of the mode skill); do not start it over.`);
  } catch { /* the note is a bonus */ }
  return lines.join('\n');
}

/** Lines about the workspace this folder is, or belongs to; none when there is no workspace. */
function workspaceLines(projectDir) {
  const root = findWorkspace(projectDir);
  if (!root) {
    // Not a repo, but repos sit right below it: a workspace waiting to be set up.
    if (fs.existsSync(path.join(projectDir, '.git'))) return [];
    let kids = [];
    try { kids = fs.readdirSync(projectDir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(projectDir, e.name, '.git'))).map((e) => e.name); } catch { /* unreadable */ }
    return kids.length >= 2 ? [`This folder holds ${kids.length} git repos (${kids.slice(0, 5).join(', ')}${kids.length > 5 ? ', …' : ''}). /cox:setup here makes it a workspace, so one /cox:mode run can change several repos together.`] : [];
  }
  const ws = readWorkspace(root);
  const names = ws.repos.map((r) => `${r.name} (${r.path}${r.mode === 'read-only' ? ', read-only' : ''})`).join(', ');
  const out = [];
  if (path.resolve(root) === path.resolve(projectDir)) {
    out.push(`This folder is a cox workspace: ${names || 'no usable repos'}. Each repo has its own .cox/blueprint/ and its rules apply only inside it. A /cox:mode run from here may change several repos; it follows references/workspace.md of the mode skill.`);
    const missing = ws.repos.filter((r) => r.mode !== 'read-only' && !fs.existsSync(path.join(root, r.path, '.cox/blueprint/blueprint.yaml'))).map((r) => r.name);
    if (missing.length) out.push(`No blueprint yet in: ${missing.join(', ')}. Suggest /cox:setup before a cox run.`);
  } else {
    out.push(`This repo belongs to the cox workspace at ${root}: ${names}. A run from here changes this repo only; for work across repos, start /cox:mode from the workspace folder.`);
  }
  if (ws.problems.length) out.push(`.cox/workspace.json has problems: ${ws.problems.join(' ')}`);
  return out;
}

export function main(env = process.env) {
  const dir = env.CLAUDE_PROJECT_DIR || process.cwd();
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: sessionContext(dir) } });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try {
    process.stdout.write(main());
  } catch {
    // fail-open
  }
}
