import type { Command } from 'commander';
import { connect, run } from '../factory/kit.js';
import { runTui } from '../tui/app.js';

/** `cox ui`: the web control room as a full-screen terminal app. */
export function registerUi(program: Command) {
  program
    .command('ui')
    .alias('tui')
    .description('the control room in your terminal: inbox, goals, team chat, tasks, activity, automation, security')
    .option('--project <ref>', 'saved project <workspace>/<name> (default: the repo you are in)')
    .action(
      run(async (o: { project?: string }) => {
        await runTui(await connect(o));
      }),
    );
}
