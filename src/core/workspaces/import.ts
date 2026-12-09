import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gitRemote, readShared, safeRemote, sameRemote, type SharedProject, type SharedRepo } from './shared.js';
import { formatAddress, isGitRepo, listProjects, projectExists, loadProject, saveLocalProject, type ProjectConfig, type ProjectRepoConfig } from './workspaces.js';

/**
 * Turning the team's `.cox/project.json` into your own project: find each repo on this machine
 * (where the file says, next to the primary repo, or anywhere you already registered it), clone the
 * ones that are missing when asked, and save your copy. Re-run on every `cox start`, so a teammate
 * adding a repo or moving the primary reaches you with a pull.
 */

/** A repo of the shared project that isn't on this machine. */
export interface MissingRepo {
  id: string;
  remote?: string;
  /** Where it would be cloned. */
  expected: string;
}

export interface SyncResult {
  /** The shared project in this repo, null when it has none. */
  shared: SharedProject | null;
  /** Your copy, saved (null when repos are missing or there is no shared file). */
  project: ProjectConfig | null;
  missing: MissingRepo[];
  /** Your copy was created. */
  created: boolean;
  /** Your copy changed to match the team's. */
  updated: boolean;
  /** Repos cloned on this run. */
  cloned: string[];
}

export interface SyncOptions {
  /** Clone missing repos that have a remote. */
  clone?: boolean;
  remoteOf?: (dir: string) => string | null;
  gitClone?: (remote: string, into: string) => void;
}

const defaultClone = (remote: string, into: string) => {
  execFileSync('git', ['clone', '--', remote, into], { stdio: ['ignore', 'ignore', 'pipe'] });
};

/** Where a shared repo lives on this machine, or null. Remotes must agree when both are known. */
function locate(primaryRoot: string, r: SharedRepo, remoteOf: (dir: string) => string | null): string | null {
  const ok = (dir: string) => fs.existsSync(dir) && isGitRepo(dir) && (!r.remote || !remoteOf(dir) || sameRemote(remoteOf(dir), r.remote));
  const candidates = [path.resolve(primaryRoot, r.path), path.join(path.dirname(primaryRoot), path.basename(r.path === '.' ? primaryRoot : r.path))];
  for (const c of candidates) if (ok(c)) return fs.realpathSync(c);
  if (r.remote) {
    for (const p of listProjects()) for (const repo of p.repos) if (fs.existsSync(repo.path) && sameRemote(remoteOf(repo.path), r.remote)) return repo.path;
  }
  return null;
}

/** `dir` is `parent` or inside it. */
const isInside = (parent: string, dir: string) => {
  const rel = path.relative(parent, dir);
  return !rel.startsWith('..') && !path.isAbsolute(rel);
};

const sameRepos = (a: ProjectConfig, b: ProjectConfig) =>
  a.primary === b.primary && JSON.stringify(a.repos.map((r) => [r.id, r.path, r.devCommand ?? '', r.url ?? ''])) === JSON.stringify(b.repos.map((r) => [r.id, r.path, r.devCommand ?? '', r.url ?? '']));

/** Bring your copy of the project in `root` (its primary repo) in line with the team's shared file. */
export function syncFromShared(root: string, opts: SyncOptions = {}): SyncResult {
  const remoteOf = opts.remoteOf ?? gitRemote;
  const primaryRoot = fs.realpathSync(path.resolve(root));
  const shared = readShared(primaryRoot);
  const none: SyncResult = { shared, project: null, missing: [], created: false, updated: false, cloned: [] };
  if (!shared) return none;

  const resolveAll = () => {
    const repos: ProjectRepoConfig[] = [];
    const missing: MissingRepo[] = [];
    for (const r of shared.repos) {
      const at = r.id === shared.primary ? primaryRoot : locate(primaryRoot, r, remoteOf);
      if (at) repos.push({ id: r.id, path: at, ...(r.devCommand ? { devCommand: r.devCommand } : {}), ...(r.url ? { url: r.url } : {}) });
      else missing.push({ id: r.id, ...(r.remote ? { remote: r.remote } : {}), expected: path.resolve(primaryRoot, r.path) });
    }
    return { repos, missing };
  };

  let { repos, missing } = resolveAll();
  const cloned: string[] = [];
  if (missing.length && opts.clone) {
    const clone = opts.gitClone ?? defaultClone;
    for (const m of missing) {
      if (!m.remote || fs.existsSync(m.expected)) continue;
      if (!safeRemote(m.remote)) throw new Error(`Refusing to clone ${m.id}: its remote in .cox/project.json is not a safe git address.`);
      if (!isInside(path.dirname(primaryRoot), m.expected)) throw new Error(`Refusing to clone ${m.id}: its path in .cox/project.json leaves the folder next to this repo.`);
      fs.mkdirSync(path.dirname(m.expected), { recursive: true });
      clone(m.remote, m.expected);
      cloned.push(m.id);
    }
    ({ repos, missing } = resolveAll());
  }
  if (missing.length) return { ...none, missing, cloned };

  const addr = { workspace: shared.workspace, project: shared.name };
  const next: ProjectConfig = { name: shared.name, workspace: shared.workspace, repos, primary: shared.primary, createdAt: new Date().toISOString() };
  if (!projectExists(addr)) return { ...none, project: saveLocalProject(next), created: true, cloned };

  const mine = loadProject(addr);
  const myPrimary = mine.repos.find((r) => r.id === mine.primary) ?? mine.repos[0]!;
  if (myPrimary.path !== primaryRoot) {
    throw new Error(
      `You already have a project ${formatAddress(addr)} for another folder (${myPrimary.path}). Rename or move yours (\`cox project move ${formatAddress(addr)} <workspace>\`) to open this one.`,
    );
  }
  if (sameRepos(mine, next)) return { ...none, project: mine, cloned };
  return { ...none, project: saveLocalProject({ ...next, createdAt: mine.createdAt }), updated: true, cloned };
}
