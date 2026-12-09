import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { PROJECT_DIR } from '../../shared/constants.js';
import type { ProjectConfig } from './workspaces.js';

/**
 * The project as the team shares it: `.cox/project.json` in the primary repo, committed with the
 * rest of `.cox/`. Your own copy (`~/.cox/workspaces/<ws>/projects/<name>.json`) holds absolute
 * paths for this machine; the shared one names each repo by its git remote and its path relative
 * to the primary repo, so a teammate who clones the primary repo gets the whole project.
 */

export const SHARED_PROJECT_FILE = 'project.json';
/** Same rules as local project and workspace names (kept here so this file has no runtime import of workspaces.ts). */
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A remote `git clone` may be given: never an option (`--upload-pack=…`) or a command transport (`ext::…`). */
export function safeRemote(remote: string): boolean {
  const r = remote.trim();
  return !!r && !r.startsWith('-') && !/^ext::/i.test(r) && !/[\0\r\n]/.test(r);
}

export const SharedRepoSchema = z.object({
  id: z.string().regex(NAME),
  /** Path relative to the primary repo, with forward slashes (`.` for the primary, `../api` for a sibling). */
  path: z.string().min(1).refine((p) => !p.includes('\0'), 'Bad path.'),
  /** `origin` of the repo, used to find or clone it on another machine. */
  remote: z.string().refine(safeRemote, 'Not a safe git remote.').optional(),
  devCommand: z.string().max(300).optional(),
  url: z.string().max(300).optional(),
});

export const SharedProjectSchema = z.object({
  version: z.literal(1),
  name: z.string().regex(NAME),
  workspace: z.string().regex(NAME),
  primary: z.string().regex(NAME),
  repos: z.array(SharedRepoSchema).min(1).max(8),
});

export type SharedRepo = z.infer<typeof SharedRepoSchema>;
export type SharedProject = z.infer<typeof SharedProjectSchema>;

export const sharedProjectFile = (root: string) => path.join(root, PROJECT_DIR, SHARED_PROJECT_FILE);

/** `origin` of a repo folder, or null (no git, no remote). */
export function gitRemote(dir: string): string | null {
  try {
    return execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null;
  } catch {
    return null;
  }
}

/** `git@github.com:org/api.git`, `https://github.com/org/api` and `ssh://git@github.com/org/api.git` are the same repo. */
export function normalizeRemote(remote: string): string {
  return remote
    .trim()
    .replace(/\.git\/?$/, '')
    .replace(/\/+$/, '')
    .replace(/^[a-z+]+:\/\//i, '')
    .replace(/^[^@/]+@/, '')
    .replace(/^([^/:]+):(?!\d+\/)/, '$1/')
    .toLowerCase();
}

export const sameRemote = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && normalizeRemote(a) === normalizeRemote(b);

const posix = (p: string) => p.split(path.sep).join('/');

/** The shared form of a local project (paths relative to its primary repo). */
export function toShared(p: ProjectConfig, remoteOf: (dir: string) => string | null = gitRemote): SharedProject {
  const primary = p.repos.find((r) => r.id === p.primary) ?? p.repos[0]!;
  return {
    version: 1,
    name: p.name,
    workspace: p.workspace,
    primary: primary.id,
    repos: p.repos.map((r) => {
      const remote = remoteOf(r.path);
      return {
        id: r.id,
        path: posix(path.relative(primary.path, r.path)) || '.',
        ...(remote ? { remote } : {}),
        ...(r.devCommand ? { devCommand: r.devCommand } : {}),
        ...(r.url ? { url: r.url } : {}),
      };
    }),
  };
}

const serialize = (s: SharedProject) => JSON.stringify(s, null, 2) + '\n';

/** Read a repo's shared project file; null when there is none. Throws when it exists but is broken. */
export function readShared(root: string): SharedProject | null {
  const file = sharedProjectFile(root);
  if (!fs.existsSync(file)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`${file} isn't valid JSON: ${(err as Error).message}`);
  }
  const parsed = SharedProjectSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${file} is invalid: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return parsed.data;
}

/**
 * Write the shared file into the primary repo, when that repo has a `.cox/` folder. Unchanged
 * content is not rewritten (no git noise). When the primary moved, the file in the old primary is
 * removed so there is one source. Returns true when a file changed.
 */
export function writeShared(p: ProjectConfig, prev?: ProjectConfig | null, remoteOf?: (dir: string) => string | null): boolean {
  const shared = toShared(p, remoteOf);
  const primaryRoot = p.repos.find((r) => r.id === shared.primary)!.path;
  let changed = false;
  const oldRoot = prev ? (prev.repos.find((r) => r.id === prev.primary) ?? prev.repos[0])?.path : undefined;
  if (oldRoot && oldRoot !== primaryRoot) {
    const old = sharedProjectFile(oldRoot);
    try {
      const was = fs.existsSync(old) ? readShared(oldRoot) : null;
      if (was && was.name === prev!.name && was.workspace === prev!.workspace) {
        fs.rmSync(old);
        changed = true;
      }
    } catch {
      /* a broken file there isn't ours to delete */
    }
  }
  if (!fs.existsSync(path.join(primaryRoot, PROJECT_DIR))) return changed;
  const file = sharedProjectFile(primaryRoot);
  const next = serialize(shared);
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === next) return changed;
  fs.writeFileSync(file, next);
  return true;
}
