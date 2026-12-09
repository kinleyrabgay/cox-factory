import { PROJECT_DIR } from '../shared/constants.js';
import { Project } from '../core/project.js';
import type { ProjectMode } from '../shared/types/index.js';

/** `--mode`: dev (default) or ba. */
export function parseMode(value: unknown): ProjectMode | undefined {
  if (value === undefined) return undefined;
  const v = String(value).toLowerCase();
  if (v === 'dev' || v === 'ba') return v;
  throw new Error(`--mode is dev or ba, not "${value}".`);
}

export const currentProject = () => new Project(process.cwd());

/** Scaffold `.cox/` on first use so every command just works. */
export function ensureInitialized(project: Project, opts: { private?: boolean; mode?: ProjectMode } = {}) {
  if (project.exists()) {
    // A mode on an existing project must match it; switching is `cox mode`.
    if (opts.mode && opts.mode !== project.mode()) project.init({ mode: opts.mode });
    return;
  }
  const created = project.init(opts);
  console.log(`✔ Created ${PROJECT_DIR}/ (${created.length} files)${opts.mode === 'ba' ? ' · business analysis' : ''}${opts.private ? ' · private: kept out of git for you only' : ''}`);
}
