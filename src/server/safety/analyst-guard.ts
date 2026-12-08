import path from 'node:path';
import type { GuardDecision } from '../../../packages/cox-factory/hooks/guard.mjs';
import { ToolName } from '../../shared/enums.js';

/** Folders a business analyst may write in (relative to the folder it works in). */
export const ANALYST_WRITABLE = ['.plan', path.join('.cox', 'requirements')] as const;

const WRITES = new Set<string>([ToolName.Write, ToolName.Edit, ToolName.MultiEdit, ToolName.NotebookEdit]);

/**
 * Business analysts don't develop: no shell, and writes only to requirement documents
 * (`.plan/**`, `.cox/requirements/**`). Enforced on every tool call, whatever the bot's prompt or tools say.
 * `roots` are the folders the analyst may work in (the goal's folder and the project).
 */
export function analystGuard(tool: string, input: Record<string, unknown>, roots: readonly string[]): GuardDecision {
  if (tool === ToolName.Bash) return { block: 'business analysts do not run shell commands. Describe what should be checked; QA or a developer runs it.' };
  if (!WRITES.has(tool)) return null;
  const target = String(input.file_path ?? input.notebook_path ?? input.path ?? '');
  if (!target) return { block: 'business analysts only write requirement documents (.plan/ or .cox/requirements/).' };
  const ok = roots.some((root) => {
    const abs = path.resolve(root, target);
    return ANALYST_WRITABLE.some((dir) => {
      const rel = path.relative(path.join(root, dir), abs);
      return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
    });
  });
  return ok ? null : { block: `business analysts only write requirement documents under .plan/ or .cox/requirements/, not ${target}. Put code changes in the requirements as a story for the developer.` };
}
