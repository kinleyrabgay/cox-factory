#!/usr/bin/env node
// SessionStart hook (startup, clear, compact): a few lines so Claude knows the cox plugin is here and
// where to start. Re-runs after compaction, when the model has forgotten the skills it read.
// Fail-open: any problem prints nothing and exits 0, so a session never breaks because of it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The context lines for a project folder. */
export function sessionContext(projectDir) {
  const has = (p) => fs.existsSync(path.join(projectDir, p));
  const lines = ['The cox plugin is installed. For engineering work start with /cox:mode <task>; it routes to the right playbook or skill (tasks, sentry-triage, test-cases, regression, pr-review…).'];
  if (has('.cox/blueprint/blueprint.yaml')) {
    lines.push('This repo has a blueprint: read .cox/blueprint/blueprint.yaml (commands, rules by id, surfaces) before changing code, and follow its rules.');
  } else {
    lines.push('This repo has no .cox/blueprint/ yet. Before a cox run, suggest /cox:setup (it drafts the blueprint from the repo and asks before writing).');
  }
  if (has('.cox/links.json')) lines.push('Project links (board, Sentry) are in .cox/links.json.');
  if (has('.plans')) lines.push('Work in progress lives in .plans/<slug>/ (brief.md, plan.md, decisions.md); the person\'s edits to plan.md win.');
  return lines.join('\n');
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
