import { Option, type Command } from 'commander';
import open from 'open';
import { ProviderId } from '../../shared/enums.js';
import { startServer } from '../../server/index.js';
import { currentProject, ensureInitialized, parseMode } from '../context.js';
import { liveSession } from '../../server/runner/background.js';
import { shareProject, teamProject } from '../team-project.js';
import { Project } from '../../core/project.js';
import { TodoStore } from '../../core/todos.js';
import { todoReminder } from './todo.js';
import { sharingMode } from '../../core/sharing.js';
import { formatAddress, loadProject, prepareMember, primaryOf } from '../../core/workspaces/index.js';

export function registerStart(program: Command) {
  program
    .command('start')
    .description('start the Cox UI for this project')
    .option('-p, --provider <name>', 'agent provider', ProviderId.Claude)
    .option('-m, --model <id>', 'default model for bots')
    .option('--port <n>', 'port (default from config)')
    .option('--no-open', 'do not open the browser')
    .option('--private', 'when setting up, keep .cox/ out of git for you only')
    .option('--mode <mode>', 'when setting up: dev (default) or ba (business analysis). Saved in .cox/config.json')
    .option('--project <ref>', 'open a saved project, <workspace>/<name> (see `cox project`), instead of this folder')
    .addOption(new Option('--workspace <name>', 'old name of --project').hideHelp())
    .action(async (opts) => {
      if (opts.workspace && !opts.project) console.log('  Note: --workspace is now --project (workspaces hold projects). Using it as --project.');
      const ref = opts.project ?? opts.workspace;
      // A saved project runs from its primary repo; the other repos get a gitignored .cox/runs/ for their maps.
      // The team's copy (.cox/project.json in the primary repo) sets the project up, or updates yours, on every start.
      let saved = ref ? loadProject(String(ref)) : await teamProject(process.cwd(), { ask: true });
      if (ref && saved) saved = (await teamProject(primaryOf(saved).path)) ?? saved;
      const label = saved ? formatAddress({ workspace: saved.workspace, project: saved.name }) : null;
      const project = saved ? new Project(primaryOf(saved).path) : currentProject();
      try {
        const mode = parseMode(opts.mode);
        ensureInitialized(project, { private: opts.private, ...(mode ? { mode } : {}) });
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exit(1);
      }
      if (saved) for (const r of saved.repos) if (r.path !== project.root) prepareMember(r.path, (root) => sharingMode(root) === 'private');
      if (saved) shareProject(saved);
      const port = Number(opts.port ?? project.config.get().port);
      // Already running for this repo (e.g. background mode)? Open that instead of starting another.
      const live = await liveSession(project.paths.sessionFile);
      if (live && (!opts.port || live.port === port)) {
        console.log(`\n  Cox is already running for ${project.info().name}${saved ? ' (stop it to open the project)' : ''}`);
        console.log(`  ${live.url}\n`);
        const left = todoReminder(new TodoStore(project.paths.todosFile).open());
        if (left) console.log(`${left}\n`);
        if (opts.open) await open(live.url).catch(() => {});
        process.exit(0);
      }
      try {
        const { url, close } = await startServer({ root: project.root, port, provider: opts.provider, model: opts.model, ...(label ? { project: label } : {}) });
        console.log(`\n  Cox running for ${saved ? `project ${label} (${saved.repos.map((r) => r.id).join(', ')})` : project.info().name}`);
        if (process.env.COX_DAEMON === '1') {
          // Background mode writes stdout to a log file: never put the session token there.
          // `cox start` (or `cox open`) reads it from runs/session.json instead.
          console.log(`  ${url.split('?')[0]}  (background mode; run \`cox start\` to open it)\n`);
        } else {
          console.log(`  ${url}\n`);
          console.log('  The URL contains a session token — do not share it. Ctrl+C to stop.\n');
          const left = todoReminder(new TodoStore(project.paths.todosFile).open());
          if (left) console.log(`${left}\n`);
        }
        if (opts.open) open(url).catch(() => {});
        const shutdown = async () => {
          await close();
          process.exit(0);
        };
        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
      } catch (err: any) {
        if (err?.code === 'EADDRINUSE') console.error(`Port ${port} is in use. Try --port ${port + 1}`);
        else console.error(err?.message ?? err);
        process.exit(1);
      }
    });
}
