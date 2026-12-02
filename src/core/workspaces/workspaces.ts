import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { writeShared } from './shared.js';
import { slugify } from '../slug.js';

/**
 * Workspaces and projects.
 *
 *   Workspace (e.g. "acme")            a folder in ~/.cox/workspaces/<ws>/ holding projects
 *    └─ Project (e.g. "shop")          ~/.cox/workspaces/<ws>/projects/<project>.json
 *        ├─ repo shop-web (primary)    hosts the project's team, board, settings and budgets
 *        └─ repo shop-api              keeps its own .cox/ for its context map
 *
 * A project is what used to be called a workspace: up to 8 repos worked on as one (frontend + backend).
 * Older `~/.cox/workspaces/<name>.json` files move into the `default` workspace on first use.
 */

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const WORKSPACE_NAME = NAME;
export const PROJECT_NAME = NAME;
export const MAX_PROJECT_REPOS = 8;
/** Workspace that projects go to when none is named (and where old configs are migrated). */
export const DEFAULT_WORKSPACE = 'default';

export const ProjectRepoSchema = z.object({
  /** Stable id within the project (slug of the folder name). */
  id: z.string().regex(NAME),
  /** Absolute path of the repo folder. */
  path: z.string().min(1),
  /** Command that serves this repo's app (QA opens it to check UI changes), e.g. `npm run dev`. */
  devCommand: z.string().max(300).optional(),
  /** URL of this repo's app when it's running, e.g. http://localhost:5173. */
  url: z.string().url().max(300).optional(),
});

export const ProjectConfigSchema = z.object({
  name: z.string().regex(PROJECT_NAME),
  /** Workspace the project belongs to; always taken from the file's folder on load. */
  workspace: z.string().regex(WORKSPACE_NAME).default(DEFAULT_WORKSPACE),
  repos: z.array(ProjectRepoSchema).min(1).max(MAX_PROJECT_REPOS),
  /** Repo id that hosts the team and board; defaults to the first. */
  primary: z.string().optional(),
  createdAt: z.string().default(() => new Date().toISOString()),
});

export const WorkspaceMetaSchema = z.object({
  name: z.string().regex(WORKSPACE_NAME),
  createdAt: z.string().default(() => new Date().toISOString()),
});

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;
export type ProjectRepoConfig = z.infer<typeof ProjectRepoSchema>;
export type WorkspaceMeta = z.infer<typeof WorkspaceMetaSchema>;
/** A workspace and the projects in it. */
export interface WorkspaceConfig extends WorkspaceMeta {
  projects: ProjectConfig[];
}

/** Where a project lives: `<workspace>/<project>`. */
export interface ProjectAddress {
  workspace: string;
  project: string;
}

/** `~/.cox` (or `$COX_HOME`, used by tests). */
export function coxHome(): string {
  return process.env.COX_HOME ? path.resolve(process.env.COX_HOME) : path.join(os.homedir(), '.cox');
}

export function workspacesDir(): string {
  return path.join(coxHome(), 'workspaces');
}

/** Names are case-insensitive: `SBH` and `sbh` are the same workspace, stored lowercase. */
const norm = (name: string) => String(name ?? '').trim().toLowerCase();

function assertName(name: string, kind: 'Workspace' | 'Project'): string {
  if (!NAME.test(name)) throw new Error(`${kind} names are letters, digits and dashes, up to 40 characters (got "${name}").`);
  return name;
}

export function workspaceDir(name: string): string {
  return path.join(workspacesDir(), assertName(norm(name), 'Workspace'));
}

const metaFile = (name: string) => path.join(workspaceDir(name), 'workspace.json');

export function projectFile(addr: ProjectAddress): string {
  return path.join(workspaceDir(addr.workspace), 'projects', `${assertName(norm(addr.project), 'Project')}.json`);
}

export const formatAddress = (addr: ProjectAddress) => `${addr.workspace}/${addr.project}`;
export const addressOf = (p: Pick<ProjectConfig, 'workspace' | 'name'>): ProjectAddress => ({ workspace: p.workspace, project: p.name });

function writeAtomic(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

// ── Migration ──────────────────────────────────────────────────────────

/**
 * Move pre-project configs (`~/.cox/workspaces/<name>.json`, one multi-repo "workspace" each) into
 * the default workspace as projects. Idempotent; a name already taken there keeps the old file
 * (renamed `<name>.json.unmigrated`) so nothing is lost. Returns the migrated project names.
 */
export function migrateLegacyWorkspaces(): string[] {
  const dir = workspacesDir();
  if (!fs.existsSync(dir)) return [];
  const legacy = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && fs.statSync(path.join(dir, f)).isFile());
  const moved: string[] = [];
  for (const f of legacy) {
    const from = path.join(dir, f);
    const name = f.slice(0, -5);
    let parsed: ProjectConfig | null = null;
    try {
      const r = ProjectConfigSchema.safeParse({ ...JSON.parse(fs.readFileSync(from, 'utf8')), workspace: DEFAULT_WORKSPACE });
      if (r.success && NAME.test(name)) parsed = { ...r.data, name };
    } catch {
      /* unreadable: leave it */
    }
    const to = parsed ? projectFile({ workspace: DEFAULT_WORKSPACE, project: name }) : null;
    if (!parsed || !to || fs.existsSync(to)) {
      fs.renameSync(from, `${from}.unmigrated`);
      continue;
    }
    ensureWorkspace(DEFAULT_WORKSPACE);
    writeAtomic(to, parsed);
    fs.rmSync(from);
    moved.push(name);
  }
  return moved;
}

let migratedFor: string | null = null;
/** Run the migration once per home folder per process. */
function ready() {
  const home = workspacesDir();
  if (migratedFor === home) return;
  migratedFor = home;
  migrateLegacyWorkspaces();
}

// ── Workspaces ─────────────────────────────────────────────────────────

export function ensureWorkspace(name: string): WorkspaceMeta {
  const file = metaFile(name);
  if (fs.existsSync(file)) return loadMeta(name);
  const meta = WorkspaceMetaSchema.parse({ name, createdAt: new Date().toISOString() });
  writeAtomic(file, meta);
  return meta;
}

function loadMeta(name: string): WorkspaceMeta {
  const file = metaFile(name);
  try {
    return WorkspaceMetaSchema.parse({ ...JSON.parse(fs.readFileSync(file, 'utf8')), name });
  } catch {
    return { name, createdAt: '' };
  }
}

export function workspaceExists(name: string): boolean {
  ready();
  name = norm(name);
  return NAME.test(name) && fs.existsSync(metaFile(name));
}

export function createWorkspace(name: string): WorkspaceConfig {
  ready();
  name = assertName(norm(name), 'Workspace');
  if (fs.existsSync(metaFile(name))) throw new Error(`Workspace "${name}" already exists.`);
  return { ...ensureWorkspace(name), projects: [] };
}

export function loadWorkspace(name: string): WorkspaceConfig {
  ready();
  name = norm(name);
  if (!workspaceExists(name)) {
    const known = listWorkspaces().map((w) => w.name);
    throw new Error(`No workspace "${name}".${known.length ? ` Workspaces: ${known.join(', ')}.` : ' Create one with `cox workspace create <name>`.'}`);
  }
  return { ...loadMeta(name), projects: listProjects(name) };
}

export function listWorkspaces(): WorkspaceConfig[] {
  ready();
  const dir = workspacesDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => NAME.test(f) && fs.existsSync(path.join(dir, f, 'workspace.json')))
    .sort()
    .map((name) => ({ ...loadMeta(name), projects: listProjects(name) }));
}

/** Delete a workspace. Its projects go too only with `force`; repos and their .cox/ are never touched. */
export function deleteWorkspace(name: string, opts: { force?: boolean } = {}): void {
  const ws = loadWorkspace(name);
  if (ws.projects.length && !opts.force) {
    throw new Error(`Workspace "${name}" has ${ws.projects.length} project(s): ${ws.projects.map((p) => p.name).join(', ')}. Delete or move them first, or pass --force.`);
  }
  fs.rmSync(workspaceDir(name), { recursive: true, force: true });
}

// ── Projects ───────────────────────────────────────────────────────────

/**
 * Parse `workspace/project` or a bare `project`. A bare name is looked up in every workspace (it must
 * be unique); with `forCreate` it means the default workspace.
 */
export function resolveProjectAddress(ref: string, opts: { forCreate?: boolean; workspace?: string } = {}): ProjectAddress {
  ready();
  const s = norm(ref);
  const slash = s.indexOf('/');
  if (slash >= 0) {
    const addr = { workspace: s.slice(0, slash), project: s.slice(slash + 1) };
    assertName(addr.workspace, 'Workspace');
    assertName(addr.project, 'Project');
    return addr;
  }
  assertName(s, 'Project');
  if (opts.workspace) return { workspace: assertName(norm(opts.workspace), 'Workspace'), project: s };
  if (opts.forCreate) return { workspace: DEFAULT_WORKSPACE, project: s };
  const hits = listWorkspaces().filter((w) => w.projects.some((p) => p.name === s));
  if (hits.length === 1) return { workspace: hits[0]!.name, project: s };
  if (hits.length > 1) throw new Error(`Project "${s}" is in several workspaces (${hits.map((w) => w.name).join(', ')}). Name it as <workspace>/${s}.`);
  return { workspace: DEFAULT_WORKSPACE, project: s };
}

const toAddress = (ref: string | ProjectAddress): ProjectAddress => (typeof ref === 'string' ? resolveProjectAddress(ref) : ref);

export function loadProject(ref: string | ProjectAddress): ProjectConfig {
  const addr = toAddress(ref);
  const file = projectFile(addr);
  if (!fs.existsSync(file)) {
    const known = listProjects(addr.workspace).map((p) => p.name);
    throw new Error(
      `No project "${formatAddress(addr)}".${known.length ? ` Projects in ${addr.workspace}: ${known.join(', ')}.` : ' Create one with `cox project create <name> <path...>`.'}`,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`${file} isn't valid JSON: ${(err as Error).message}`);
  }
  const parsed = ProjectConfigSchema.safeParse({ ...(raw as object), name: addr.project, workspace: addr.workspace });
  if (!parsed.success) throw new Error(`${file} is invalid: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return parsed.data;
}

export function projectExists(addr: ProjectAddress): boolean {
  ready();
  return fs.existsSync(projectFile(addr));
}

/** Projects of one workspace, or of every workspace. Broken files are skipped (they error when loaded by name). */
export function listProjects(workspace?: string): ProjectConfig[] {
  ready();
  const names = workspace ? [workspace] : listWorkspaces().map((w) => w.name);
  const out: ProjectConfig[] = [];
  for (const ws of names) {
    const dir = path.join(workspaceDir(ws), 'projects');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.endsWith('.json')) continue;
      try {
        out.push(loadProject({ workspace: ws, project: f.slice(0, -5) }));
      } catch {
        /* skip */
      }
    }
  }
  return out;
}

/**
 * Save your copy of a project, and the team's copy (`.cox/project.json` in the primary repo) unless
 * `share: false`. `prev` is the project before this change, so a moved primary leaves no stale file.
 */
function saveProject(p: ProjectConfig, opts: { prev?: ProjectConfig; share?: boolean } = {}): ProjectConfig {
  const valid = ProjectConfigSchema.parse(p);
  writeAtomic(projectFile(addressOf(valid)), valid);
  if (opts.share !== false) {
    try {
      writeShared(valid, opts.prev ?? null);
    } catch {
      /* the local copy is saved; the shared one is rewritten on the next change or start */
    }
  }
  return valid;
}

/** Save only your copy (used when importing the team's copy, which is already right). */
export function saveLocalProject(p: ProjectConfig): ProjectConfig {
  ready();
  ensureWorkspace(p.workspace);
  return saveProject(p, { share: false });
}

/** The project's primary repo (explicit, else the first one). */
export function primaryOf(p: Pick<ProjectConfig, 'repos' | 'primary'>): ProjectRepoConfig {
  return p.repos.find((r) => r.id === p.primary) ?? p.repos[0]!;
}

/** Resolve and check a repo folder: exists, is a directory; returns its real absolute path. */
function realFolder(p: string): string {
  const abs = path.resolve(p);
  if (!fs.existsSync(abs)) throw new Error(`No such folder: ${abs}`);
  if (!fs.statSync(abs).isDirectory()) throw new Error(`Not a folder: ${abs}`);
  return fs.realpathSync(abs);
}

/** A folder that's a git checkout (a `.git` folder, or a `.git` file for linked worktrees and submodules). */
export function isGitRepo(dir: string): boolean {
  return fs.existsSync(path.join(dir, '.git'));
}

const inside = (child: string, parent: string) => child !== parent && child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);

/** Add folders to a repo list: dedupe, refuse nesting (the outer repo would index the inner one twice), unique ids. */
function withRepos(existing: ProjectRepoConfig[], paths: string[]): ProjectRepoConfig[] {
  const repos = [...existing];
  for (const p of paths) {
    const real = realFolder(p);
    if (!isGitRepo(real)) throw new Error(`${real} isn't a git repo (no .git). Run \`git init\` there first.`);
    if (repos.some((r) => r.path === real)) throw new Error(`${real} is already in the project.`);
    const nested = repos.find((r) => inside(real, r.path) || inside(r.path, real));
    if (nested) throw new Error(`${real} and ${nested.path} are nested; a project's repos must be separate folders.`);
    const base = slugify(path.basename(real), 'repo').slice(0, 36);
    let id = base;
    for (let n = 2; repos.some((r) => r.id === id); n++) id = `${base}-${n}`;
    repos.push({ id, path: real });
  }
  if (repos.length > MAX_PROJECT_REPOS) throw new Error(`A project holds at most ${MAX_PROJECT_REPOS} repos.`);
  return repos;
}

/**
 * Create a project. The default workspace is created on demand; any other workspace must exist
 * (so a typo doesn't make a new one).
 */
export function createProject(ref: string | ProjectAddress, paths: string[], opts: { primary?: string } = {}): ProjectConfig {
  const addr = typeof ref === 'string' ? resolveProjectAddress(ref, { forCreate: true }) : ref;
  assertName(addr.project, 'Project');
  if (addr.workspace !== DEFAULT_WORKSPACE && !workspaceExists(addr.workspace)) {
    throw new Error(`No workspace "${addr.workspace}". Create it first: \`cox workspace create ${addr.workspace}\`.`);
  }
  if (projectExists(addr)) throw new Error(`Project "${formatAddress(addr)}" already exists. Add repos with \`cox project add ${formatAddress(addr)} <path>\`.`);
  if (!paths.length) throw new Error('Give the project at least one repo folder.');
  ensureWorkspace(addr.workspace);
  const repos = withRepos([], paths);
  const primary = opts.primary ? resolveRepo({ name: addr.project, repos }, opts.primary).id : repos[0]!.id;
  return saveProject({ name: addr.project, workspace: addr.workspace, repos, primary, createdAt: new Date().toISOString() });
}

export function addRepos(ref: string | ProjectAddress, paths: string[]): ProjectConfig {
  const p = loadProject(ref);
  return saveProject({ ...p, repos: withRepos(p.repos, paths) }, { prev: p });
}

/** Find a repo by id or folder path. */
export function resolveRepo(p: Pick<ProjectConfig, 'name' | 'repos'>, idOrPath: string): ProjectRepoConfig {
  const byId = p.repos.find((r) => r.id === idOrPath);
  if (byId) return byId;
  const abs = path.resolve(idOrPath);
  const real = fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
  const byPath = p.repos.find((r) => r.path === real || r.path === abs);
  if (byPath) return byPath;
  throw new Error(`"${idOrPath}" isn't in project "${p.name}" (repos: ${p.repos.map((r) => r.id).join(', ')}).`);
}

export function removeRepo(ref: string | ProjectAddress, idOrPath: string): ProjectConfig {
  const p = loadProject(ref);
  const repo = resolveRepo(p, idOrPath);
  const repos = p.repos.filter((r) => r.id !== repo.id);
  if (!repos.length) throw new Error(`That's the last repo in "${formatAddress(addressOf(p))}". Delete the project instead: \`cox project delete ${formatAddress(addressOf(p))}\`.`);
  const primary = p.primary === repo.id ? repos[0]!.id : p.primary;
  return saveProject({ ...p, repos, ...(primary ? { primary } : {}) }, { prev: p });
}

export function setPrimary(ref: string | ProjectAddress, idOrPath: string): ProjectConfig {
  const p = loadProject(ref);
  return saveProject({ ...p, primary: resolveRepo(p, idOrPath).id }, { prev: p });
}

/** Per-repo app settings (QA uses them to open a repo's UI). Empty strings clear a value. */
export function setRepoSettings(ref: string | ProjectAddress, idOrPath: string, patch: { devCommand?: string; url?: string }): ProjectConfig {
  const p = loadProject(ref);
  const repo = resolveRepo(p, idOrPath);
  const repos = p.repos.map((r) => {
    if (r.id !== repo.id) return r;
    const next: ProjectRepoConfig = { ...r };
    for (const key of ['devCommand', 'url'] as const) {
      const v = patch[key];
      if (v === undefined) continue;
      const t = String(v).trim();
      if (t) next[key] = t;
      else delete next[key];
    }
    return next;
  });
  return saveProject({ ...p, repos }, { prev: p });
}

/** Move a project to another (existing) workspace, keeping its name. */
export function moveProject(ref: string | ProjectAddress, toWorkspace: string): ProjectConfig {
  const p = loadProject(ref);
  if (p.workspace === toWorkspace) return p;
  if (toWorkspace !== DEFAULT_WORKSPACE && !workspaceExists(toWorkspace)) throw new Error(`No workspace "${toWorkspace}".`);
  const to = { workspace: toWorkspace, project: p.name };
  if (projectExists(to)) throw new Error(`Workspace "${toWorkspace}" already has a project "${p.name}".`);
  ensureWorkspace(toWorkspace);
  const moved = saveProject({ ...p, workspace: toWorkspace }, { prev: p });
  fs.rmSync(projectFile(addressOf(p)));
  return moved;
}

export function deleteProject(ref: string | ProjectAddress): void {
  const addr = toAddress(ref);
  const file = projectFile(addr);
  if (!fs.existsSync(file)) throw new Error(`No project "${formatAddress(addr)}".`);
  fs.rmSync(file);
}

/**
 * Other projects that already use a repo folder. Sharing a repo between projects is allowed (each
 * goal works in its own worktree) but both projects then share that repo's context map, so callers warn.
 */
export function projectsWithRepo(repoPath: string, except?: ProjectAddress): ProjectAddress[] {
  const abs = path.resolve(repoPath);
  const real = fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
  return listProjects()
    .filter((p) => !(except && p.workspace === except.workspace && p.name === except.project))
    .filter((p) => p.repos.some((r) => r.path === real))
    .map(addressOf);
}

/**
 * Get one of a project's other repos ready without scaffolding a team there: its `.cox/runs/`
 * (context graph cache) exists and is gitignored, unless the repo keeps `.cox/` private.
 * Returns true when it changed something.
 */
export function prepareMember(root: string, isPrivate: (root: string) => boolean): boolean {
  const runs = path.join(root, '.cox', 'runs');
  let changed = false;
  if (!fs.existsSync(runs)) {
    fs.mkdirSync(runs, { recursive: true });
    changed = true;
  }
  if (isPrivate(root) || !fs.existsSync(path.join(root, '.git'))) return changed;
  const gitignore = path.join(root, '.gitignore');
  const line = '.cox/runs/';
  const current = fs.existsSync(gitignore) ? fs.readFileSync(gitignore, 'utf8') : '';
  const lines = current.split(/\r?\n/);
  if (lines.includes(line) || lines.includes('.cox/') || lines.includes('.cox')) return changed;
  fs.writeFileSync(gitignore, `${current}${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`);
  return true;
}
