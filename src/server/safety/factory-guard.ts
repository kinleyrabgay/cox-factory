import fs from 'node:fs';
import path from 'node:path';
import { decide, type GuardDecision } from '../../../packages/cox-factory/hooks/guard.mjs';
import { BLUEPRINT_DIR, BLUEPRINT_FILE } from '../../core/blueprint/blueprint.js';

/**
 * cox-factory's guard (the same code as the Claude Code hook) applied to Cox bots' tool calls:
 * no --no-verify, no force-push or push to the base branch, no rm -r outside the working folder,
 * no secret files, no edits to generated files, no key literals; protected paths need the human.
 *
 * `cwd` is the folder the bot works in (a goal's worktree or the project); the blueprint is read
 * from `blueprintRoot` (the project), so the person's latest rules apply.
 */
export function factoryGuard(tool: string, input: Record<string, unknown>, cwd: string, blueprintRoot = cwd): GuardDecision {
  let yaml = '';
  try {
    yaml = fs.readFileSync(path.join(blueprintRoot, BLUEPRINT_DIR, BLUEPRINT_FILE), 'utf8');
  } catch {
    /* no blueprint: built-in guards only */
  }
  try {
    return decide({ tool_name: tool, tool_input: input }, cwd, yaml);
  } catch (err) {
    console.warn('[cox] factory guard failed:', (err as Error).message);
    return null;
  }
}
