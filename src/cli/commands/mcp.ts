import { spawnSync } from 'node:child_process';
import type { Command } from 'commander';
import { MCP_SERVER_NAME, serveMcp } from '../factory/mcp.js';

const MARKETPLACE = 'kinleyrabgay/coxswain';

/** `cox mcp`: the factory as MCP tools over stdio (Claude Code starts it; you don't run it yourself). */
export function registerMcp(program: Command) {
  program
    .command('mcp')
    .description('serve the factory as MCP tools over stdio, for Claude Code (started by Claude Code)')
    .option('--project <ref>', 'saved project <workspace>/<name> (default: the folder Claude Code runs in)')
    .action(async (o: { project?: string }) => serveMcp(o.project ? { project: o.project } : {}));

  const claude = program.command('claude').description('use Cox from Claude Code');
  claude
    .command('setup')
    .description('add the Cox tools to Claude Code (runs `claude mcp add`)')
    .option('--scope <scope>', 'user (every folder, default), project (.mcp.json in this repo, shared) or local', 'user')
    .action((o: { scope: string }) => {
      if (!['user', 'project', 'local'].includes(o.scope)) throw new Error('--scope is user, project or local');
      const args = ['mcp', 'add', '--scope', o.scope, MCP_SERVER_NAME, '--', 'cox', 'mcp'];
      const found = spawnSync('claude', ['--version'], { stdio: 'ignore' }).status === 0;
      if (!found) {
        console.log(`\n  Claude Code isn't on your PATH. Once it is, run:\n    claude ${args.join(' ')}\n`);
        process.exitCode = 1;
        return;
      }
      spawnSync('claude', ['mcp', 'remove', '--scope', o.scope, MCP_SERVER_NAME], { stdio: 'ignore' });
      const r = spawnSync('claude', args, { stdio: 'inherit' });
      if (r.status !== 0) {
        process.exitCode = r.status ?? 1;
        return;
      }
      console.log(`
  ✔ Claude Code can now drive Cox. In Claude Code, ask for work to hand off, e.g.
      "Have Cox add rate limiting to the login endpoint"
    or check what's waiting: "What does Cox need from me?"

  For slash commands too (/cox:goal, /cox:inbox, /cox:ship), install the plugin in Claude Code:
      /plugin marketplace add ${MARKETPLACE}
      /plugin install cox@coxswain
`);
    });
}
