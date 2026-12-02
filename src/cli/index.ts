#!/usr/bin/env node
import { Command } from 'commander';
import { APP_VERSION } from '../shared/constants.js';
import { migrateHome } from '../core/migrations.js';
import { registerBot } from './commands/bot.js';
import { registerDoctor } from './commands/doctor.js';
import { registerInit } from './commands/init.js';
import { registerSkill } from './commands/skill.js';
import { registerStart } from './commands/start.js';
import { registerDaemon } from './commands/daemon.js';
import { registerContext } from './commands/context.js';
import { registerPack } from './commands/pack.js';
import { registerProject, registerWorkspace } from './commands/workspace.js';

const program = new Command().name('cox').description('Visual control room for your coding agents').version(APP_VERSION);

try {
  const note = migrateHome();
  if (note) console.log(`  [cox] ${note}`);
} catch (err) {
  console.error(`  [cox] Could not move ~/.agentroom to ~/.cox: ${(err as Error).message}`);
}

for (const register of [registerInit, registerStart, registerDaemon, registerBot, registerSkill, registerPack, registerContext, registerWorkspace, registerProject, registerDoctor]) register(program);

program.parseAsync().catch((err: Error) => {
  console.error(`✖ ${err.message}`);
  process.exitCode = 1;
});
