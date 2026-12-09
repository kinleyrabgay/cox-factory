import path from 'node:path';
import type { GuardDecision } from '../../../packages/cox-factory/hooks/guard.mjs';
import { ToolName } from '../../shared/enums.js';

/** Folders a business analyst may write in (relative to the folder it works in). */
/** `.plan` is the folder's old name, still written in projects that started before the rename. */
export const ANALYST_WRITABLE: readonly string[] = ['.plans', '.plan', path.join('.cox', 'requirements')];
/** In a business-analysis project (`mode: ba`) the BA also keeps the product notes and the wiki clones. */
export const BA_PROJECT_WRITABLE: readonly string[] = [...ANALYST_WRITABLE, path.join('.cox', 'blueprint'), path.join('.cox', 'wiki')];

const WRITES = new Set<string>([ToolName.Write, ToolName.Edit, ToolName.MultiEdit, ToolName.NotebookEdit]);

/**
 * Business analysts don't develop: no shell, and writes only to requirement documents
 * (`.plans/**`, `.cox/requirements/**`). Enforced on every tool call, whatever the bot's prompt or tools say.
 * `roots` are the folders the analyst may work in (the goal's folder and the project).
 */
export function analystGuard(tool: string, input: Record<string, unknown>, roots: readonly string[], writable: readonly string[] = ANALYST_WRITABLE): GuardDecision {
  if (tool === ToolName.Bash) return { block: 'business analysts do not run shell commands. Describe what should be checked; QA or a developer runs it.' };
  if (!WRITES.has(tool)) return null;
  const target = String(input.file_path ?? input.notebook_path ?? input.path ?? '');
  if (!target) return { block: 'business analysts only write requirement documents (.plans/ or .cox/requirements/).' };
  const ok = roots.some((root) => {
    const abs = path.resolve(root, target);
    return writable.some((dir) => {
      const rel = path.relative(path.join(root, dir), abs);
      return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
    });
  });
  return ok ? null : { block: `business analysts only write requirement documents under ${writable.map((d) => `${d}/`).join(', ')}, not ${target}. Put code changes in the requirements as a story for the developer.` };
}
