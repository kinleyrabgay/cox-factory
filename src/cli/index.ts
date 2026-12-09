#!/usr/bin/env node
import { Command } from 'commander';
import { APP_VERSION } from '../shared/constants.js';
import { registerBot, registerChat } from './commands/bot.js';
import { registerDoctor } from './commands/doctor.js';
import { registerInit } from './commands/init.js';
import { registerSkill } from './commands/skill.js';
import { registerStart } from './commands/start.js';
import { registerDaemon } from './commands/daemon.js';
import { registerContext } from './commands/context.js';
import { registerBlueprint } from './commands/blueprint.js';
import { registerTodo } from './commands/todo.js';
import { registerBa } from './commands/ba.js';
import { registerPack } from './commands/pack.js';
import { registerProject, registerWorkspace } from './commands/workspace.js';
import { registerGoal, registerInbox, registerStop } from './commands/goal.js';
import { registerMcp } from './commands/mcp.js';
import { registerTask } from './commands/task.js';
import { registerBrief, registerSchedule, registerTrigger } from './commands/automation.js';
import { registerAudit, registerInsights, registerLedger, registerProof, registerSecurity, registerUsage } from './commands/oversight.js';
import { registerAlerts, registerEngine, registerIntegrations, registerModels, registerServers, registerSettings } from './commands/settings.js';
import { registerUi } from './commands/ui.js';
import { registerGithub, registerPrReview, registerReview, registerSentry, registerTrackers } from './commands/sources.js';

const program = new Command().name('cox').description('Visual control room for your coding agents').version(APP_VERSION).enablePositionalOptions();

for (const register of [registerInit, registerStart, registerDaemon, registerBot, registerSkill, registerPack, registerContext, registerBlueprint, registerWorkspace, registerProject, registerGoal, registerBa, registerTodo, registerInbox, registerStop, registerUi, registerChat, registerTask, registerSchedule, registerTrigger, registerBrief, registerGithub, registerSentry, registerTrackers, registerReview, registerPrReview, registerSecurity, registerAudit, registerLedger, registerInsights, registerUsage, registerProof, registerSettings, registerIntegrations, registerModels, registerAlerts, registerEngine, registerServers, registerMcp, registerDoctor]) register(program);

program.parseAsync().catch((err: Error) => {
  console.error(`✖ ${err.message}`);
  process.exitCode = 1;
});
