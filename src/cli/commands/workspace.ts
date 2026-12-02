import type { Command } from 'commander';
import fs from 'node:fs';
import path from 'node:path';
import { Project } from '../../core/project.js';
import { sharingMode } from '../../core/sharing.js';
import {
  addRepos,
  addressOf,
  createProject,
  createWorkspace,
  deleteProject,
  deleteWorkspace,
  formatAddress,
  listProjects,
  listWorkspaces,
  loadProject,
  loadWorkspace,
  moveProject,
  prepareMember,
  primaryOf,
  projectFile,
  projectsWithRepo,
  removeRepo,
  resolveProjectAddress,
  setPrimary,
  sharedProjectFile,
  type ProjectConfig,
} from '../../core/workspaces/index.js';
import { teamProject } from '../team-project.js';
import { buildContextGraph } from './context.js';

function show(p: ProjectConfig) {
  const primary = primaryOf(p);
  const ref = formatAddress(addressOf(p));
  console.log(`\n  Project ${ref}  (${projectFile(addressOf(p))})`);
  for (const r of p.repos) console.log(`  ${r.id === primary.id ? '●' : '○'} ${r.id.padEnd(16)} ${r.path}${r.id === primary.id ? '   primary: team, board, settings' : ''}`);
  const shared = [...new Set(p.repos.flatMap((r) => projectsWithRepo(r.path, addressOf(p)).map(formatAddress)))];
  if (shared.length) console.log(`\n  Note: some repos are also in ${shared.join(', ')}; those projects share their context maps.`);
  console.log(`\n  Start it with: cox start --project ${ref}\n`);
}

/** Map each repo (facts only, seconds, no model calls) so the project map and cross-repo edges show up. */
function mapRepos(p: ProjectConfig) {
  for (const r of p.repos) {
    try {
      const out = buildContextGraph(new Project(r.path));
      console.log(`  ✔ ${r.id}: ${out.files} files, ${out.modules} modules`);
    } catch (err) {
      console.log(`  ! ${r.id}: couldn't map it (${(err as Error).message})`);
    }
  }
}

/** Every repo that isn't primary gets a gitignored `.cox/runs/` (no bots or settings copied there). */
function prepare(p: ProjectConfig) {
  const primary = primaryOf(p);
  for (const r of p.repos) if (r.id !== primary.id) prepareMember(r.path, (root) => sharingMode(root) === 'private');
}

// Shared by `project …` and the old `workspace …` spellings.
const actions = {
  create(ref: string, paths: string[], opts: { primary?: string; map: boolean; workspace?: string }) {
    const addr = resolveProjectAddress(ref, { forCreate: true, ...(opts.workspace ? { workspace: opts.workspace } : {}) });
    const p = createProject(addr, paths, opts.primary ? { primary: opts.primary } : {});
    prepare(p);
    show(p);
    if (opts.map) mapRepos(p);
  },
  add(ref: string, paths: string[]) {
    const p = addRepos(ref, paths);
    prepare(p);
    show(p);
  },
  remove(ref: string, repo: string) {
    const before = primaryOf(loadProject(ref));
    const p = removeRepo(ref, repo);
    const after = primaryOf(p);
    if (before.id !== after.id) console.log(`  Note: ${after.id} is the primary repo now; the team and board come from ${path.join(after.path, '.cox')}.`);
    show(p);
  },
  primary: (ref: string, repo: string) => show(setPrimary(ref, repo)),
  map: (ref: string) => mapRepos(loadProject(ref)),
};

const deprecated = (old: string, now: string) => console.log(`  Note: \`cox workspace ${old}\` is now \`cox project ${now}\` (workspaces hold projects).`);

/** `cox project …`: several repos worked on as one (frontend + backend), inside a workspace. */
export function registerProject(program: Command) {
  const project = program.command('project').description('work on several repos as one project (one team, one board, one map); <ref> is <workspace>/<name> or a unique name');

  project
    .command('create <ref> <paths...>')
    .description('create a project from repo folders (the first is primary unless --primary); a bare name goes in the default workspace')
    .option('-w, --workspace <name>', 'workspace to create it in (must exist, except "default")')
    .option('--primary <repo>', 'repo id or folder that hosts the team and board')
    .option('--no-map', "don't map the repos now")
    .action((ref: string, paths: string[], opts: { primary?: string; map: boolean; workspace?: string }) => actions.create(ref, paths, opts));

  project.command('add <ref> <paths...>').description('add repo folders to a project').action(actions.add);
  project.command('remove <ref> <repo>').description('remove a repo (id or folder) from a project; its files are not touched').action(actions.remove);
  project.command('primary <ref> <repo>').description('choose which repo hosts the team, board and settings').action(actions.primary);
  project.command('map <ref>').description('map every repo of a project now (facts only)').action(actions.map);
  project.command('show <ref>').description("show a project's repos").action((ref: string) => show(loadProject(ref)));

  project
    .command('import [dir]')
    .description("set up the project a teammate shared in a repo's .cox/project.json (default: this folder)")
    .option('--clone', 'clone repos that are missing, next to that repo')
    .action(async (dir: string | undefined, opts: { clone?: boolean }) => {
      const root = path.resolve(dir ?? '.');
      const p = await teamProject(root, { clone: !!opts.clone, ask: !opts.clone });
      if (p) show(p);
      else if (!fs.existsSync(sharedProjectFile(root))) console.log(`\n  No .cox/project.json in ${root}. Create a project with: cox project create <name> <path...>\n`);
    });

  project
    .command('list')
    .description('list projects (all workspaces, or one with --workspace)')
    .option('-w, --workspace <name>', 'only this workspace')
    .action((opts: { workspace?: string }) => {
      const projects = listProjects(opts.workspace);
      if (!projects.length) return console.log('\n  No projects yet. Create one: cox project create <name> <path...>\n');
      console.log('');
      for (const p of projects) console.log(`  ${formatAddress(addressOf(p)).padEnd(32)} ${p.repos.map((x) => x.id).join(', ')}`);
      console.log('');
    });

  project
    .command('move <ref> <workspace>')
    .description('move a project to another workspace')
    .action((ref: string, ws: string) => show(moveProject(ref, ws)));

  project
    .command('delete <ref>')
    .description('delete a project (repos and their .cox/ folders stay)')
    .action((ref: string) => {
      const addr = resolveProjectAddress(ref);
      deleteProject(addr);
      console.log(`  Deleted project ${formatAddress(addr)}. The repos are untouched.`);
    });
}

/** `cox workspace …`: a workspace holds projects. Old repo-level subcommands still work and point to `project`. */
export function registerWorkspace(program: Command) {
  const workspace = program.command('workspace').description('workspaces hold projects (see `cox project` for repos)');

  workspace
    .command('create <name> [paths...]')
    .description('create a workspace')
    .option('--primary <repo>', '(old form, with paths) repo that hosts the team')
    .option('--no-map', "(old form, with paths) don't map the repos now")
    .action((name: string, paths: string[], opts: { primary?: string; map: boolean }) => {
      if (paths.length) {
        // Old form: `workspace create <name> <paths...>` made what's now a project.
        deprecated('create <name> <paths...>', 'create <name> <paths...>');
        return actions.create(name, paths, opts);
      }
      const ws = createWorkspace(name);
      console.log(`\n  Created workspace ${ws.name}. Add a project: cox project create ${ws.name}/<project> <path...>\n`);
    });

  workspace
    .command('list')
    .description('list workspaces and their projects')
    .action(() => {
      const all = listWorkspaces();
      if (!all.length) return console.log('\n  No workspaces yet. Create a project (it goes in "default"): cox project create <name> <path...>\n');
      console.log('');
      for (const w of all) {
        console.log(`  ${w.name}`);
        if (!w.projects.length) console.log('    (no projects)');
        for (const p of w.projects) console.log(`    ${p.name.padEnd(24)} ${p.repos.map((x) => x.id).join(', ')}`);
      }
      console.log('');
    });

  workspace
    .command('show <name>')
    .description("show a workspace's projects")
    .action((name: string) => {
      const w = loadWorkspace(name);
      console.log(`\n  Workspace ${w.name}: ${w.projects.length} project(s)`);
      for (const p of w.projects) console.log(`    ${p.name.padEnd(24)} ${p.repos.map((x) => x.id).join(', ')}`);
      console.log('');
    });

  workspace
    .command('delete <name>')
    .description('delete a workspace (with --force, its projects too; repos are never touched)')
    .option('--force', 'also delete its projects')
    .action((name: string, opts: { force?: boolean }) => {
      deleteWorkspace(name, { force: !!opts.force });
      console.log(`  Deleted workspace ${name}. The repos are untouched.`);
    });

  // Old repo-level spellings (hidden): forwarded to `project`.
  const legacy = (cmd: string, run: (...a: any[]) => void) =>
    workspace.command(cmd, { hidden: true }).action((...args: unknown[]) => {
      deprecated(cmd, cmd);
      run(...args);
    });
  legacy('add <name> <paths...>', actions.add);
  legacy('remove <name> <repo>', actions.remove);
  legacy('primary <name> <repo>', actions.primary);
  legacy('map <name>', actions.map);
}
