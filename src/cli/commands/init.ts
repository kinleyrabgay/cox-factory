import type { Command } from 'commander';
import { PROJECT_DIR } from '../../shared/constants.js';
import { currentProject, parseMode } from '../context.js';
import { buildContextGraph } from './context.js';
import { installPackOnInit } from './pack.js';

/** Business analysis has no code to index and no packs: say what was made and what to do next. */
function initBaDone(project: ReturnType<typeof currentProject>, created: string[]) {
  if (!created.length) return console.log(`${PROJECT_DIR}/ already set up for business analysis — nothing to add.`);
  console.log(`✔ Business analysis set up in ${PROJECT_DIR}/`);
  for (const f of created) console.log(`  + ${f}`);
  console.log(
    [
      '',
      'Next:',
      `  1. Describe the product in ${PROJECT_DIR}/blueprint/PRODUCT.md and the words you use in GLOSSARY.md.`,
      `  2. Link your GitHub repos, Projects board and wiki in ${PROJECT_DIR}/blueprint/blueprint.yaml (links:).`,
      '  3. cox start   (opens the BA view)',
    ].join('\n'),
  );
}

export function registerInit(program: Command) {
  program
    .command('init')
    .description(`scaffold ${PROJECT_DIR}/ with a default team and starter skills`)
    .option('--private', `keep ${PROJECT_DIR}/ out of git for you only (.git/info/exclude), instead of sharing it with the team`)
    .option('--pack <name>', 'also install a team pack for your stack (cox pack list)')
    .option('--mode <mode>', 'dev (default): the software team · ba: business analysis only (stories, GitHub board, wiki; no code)')
    .action((opts: { private?: boolean; pack?: string; mode?: string }) => {
      const project = currentProject();
      const mode = parseMode(opts.mode);
      let created: string[];
      try {
        created = project.init({ private: opts.private, ...(mode ? { mode } : {}) });
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exitCode = 1;
        return;
      }
      if (project.mode() === 'ba') return initBaDone(project, created);
      if (!created.length) {
        if (opts.private && project.makePrivate()) console.log(`✔ ${PROJECT_DIR}/ is now private (excluded for you only).`);
        else if (!opts.pack) console.log(`${PROJECT_DIR}/ already set up — nothing to add.`);
        if (opts.pack) installPackOnInit(project, opts.pack);
        return;
      }
      console.log(`✔ Initialized ${PROJECT_DIR}/${project.sharing() === 'private' ? ' (private: only on this machine)' : ''}`);
      for (const f of created) console.log(`  + ${f}`);
      console.log(
        project.sharing() === 'private'
          ? '\nPrivate: nothing here is committed. Run `cox share` to share bots, skills and settings with your team.'
          : `\nShared: commit ${PROJECT_DIR}/ so your team gets the same bots, skills and settings (runs/ stays local).`,
      );
      try {
        installPackOnInit(project, opts.pack);
      } catch (err) {
        console.log(`\n• Pack not installed: ${(err as Error).message}`);
      }
      try {
        const r = buildContextGraph(project);
        console.log(`\n✔ Repo map: ${r.files} files in ${r.modules} modules (INDEX.md ≈ ${r.tokens} tokens)`);
        console.log('  Module cards make bots faster and cheaper: cox context build (about two cents per module)');
      } catch (err) {
        console.log(`\n• Couldn't index the repo yet: ${(err as Error).message}`);
      }
      console.log('\nNext: cox start');
    });

  program
    .command('mode [mode]')
    .description('show this project\'s mode, or switch it: dev (the software team) or ba (business analysis)')
    .action((value?: string) => {
      const project = currentProject();
      if (!value) {
        if (!project.exists()) return console.log(`No ${PROJECT_DIR}/ here yet. Set one up with: cox init [--mode ba]`);
        return console.log(project.mode() === 'ba' ? 'ba: business analysis (stories, board, wiki)' : 'dev: the software team');
      }
      let mode;
      try {
        mode = parseMode(value)!;
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exitCode = 1;
        return;
      }
      if (project.exists() && project.mode() === mode) return console.log(`Already ${mode}.`);
      const created = project.setMode(mode);
      console.log(`✔ Switched to ${mode === 'ba' ? 'business analysis' : 'the dev team'}.`);
      for (const f of created) console.log(`  + ${f}`);
      console.log(`  Nothing was removed: bots and skills of the other mode stay until you delete them (cox bot rm <id>). Restart cox start to see the ${mode === 'ba' ? 'BA' : 'dev'} view.`);
    });

  program
    .command('share')
    .description(`share ${PROJECT_DIR}/ with your team: stop excluding it, keep only runs/ out of git`)
    .action(() => {
      const project = currentProject();
      if (!project.exists()) return console.log(`No ${PROJECT_DIR}/ here yet. Run cox init first.`);
      project.share();
      console.log(`✔ ${PROJECT_DIR}/ is shared. Commit it so teammates get the same bots, skills and settings; ${PROJECT_DIR}/runs/ stays local.`);
    });
}
