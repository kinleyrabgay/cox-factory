import type { Command } from 'commander';
import { summarizeBlueprint, type BlueprintSummary } from '../../core/blueprint/blueprint.js';
import { blueprintStacks, detectStack, initBlueprint } from '../../core/blueprint/init.js';
import { currentProject } from '../context.js';

/** `cox blueprint`: how this project is built, the rules every bot follows (cox-factory). */

export function blueprintText(b: BlueprintSummary): string {
  if (!b.exists) return `  No blueprint yet. Start one: cox blueprint init   (or run /blueprint init in Claude Code for a drafted one)`;
  const lines = [
    `  Blueprint  ${b.path}/`,
    `  Stack      ${b.stack ?? '—'}${b.name ? ` · ${b.name}` : ''}`,
    `  Commands   ${Object.entries(b.commands).map(([k, v]) => `${k}: ${v}`).join('\n             ') || '—'}`,
    `  Rules      ${b.rules.length ? b.rules.map((r) => `${r.id} [${r.level}] ${r.rule}`).join('\n             ') : '—'}`,
    b.protected.length ? `  Protected  ${b.protected.join(', ')}` : '',
    b.generated.length ? `  Generated  ${b.generated.join(', ')}` : '',
    Object.keys(b.mirror).length ? `  Mirror     ${Object.entries(b.mirror).map(([k, v]) => `${k}: ${v}`).join(' · ')}` : '',
    `  Docs       ARCHITECTURE.md ${b.files.architecture ? '✔' : '✖'} · PRODUCT.md ${b.files.product ? '✔' : '✖'} · ${b.files.areas.length} areas · ${b.files.adrs.length} ADRs`,
  ];
  return [...lines.filter(Boolean), '', issuesText(b)].join('\n');
}

export function issuesText(b: BlueprintSummary): string {
  if (!b.issues.length) return '  ✔ No problems found.';
  return b.issues.map((i) => `  ${i.level === 'error' ? '✖' : '⚠'} ${i.message}`).join('\n');
}

const json = (v: unknown) => console.log(JSON.stringify(v, null, 2));

export function registerBlueprint(program: Command) {
  const bp = program
    .command('blueprint')
    .description("the project's blueprint (.cox/blueprint/): stack, commands, rules and product notes every bot follows")
    .option('--json', 'machine-readable output')
    .action((o: { json?: boolean }) => {
      const b = summarizeBlueprint(currentProject().root);
      if (o.json) json(b);
      else console.log(blueprintText(b));
    });

  bp.command('init')
    .description('start a blueprint from a stack preset (never overwrites existing files)')
    .option('--stack <stack>', `one of the presets (default: detected from the repo)`)
    .action((o: { stack?: string }) => {
      const root = currentProject().root;
      try {
        const out = initBlueprint(root, o.stack);
        console.log(`✔ Blueprint started from the ${out.stack} preset${o.stack ? '' : ' (detected)'}.`);
        for (const f of out.created) console.log(`  + ${f}`);
        for (const f of out.skipped) console.log(`  = ${f} (kept yours)`);
        console.log(`\n  Next: make commands and rules match this repo, fill in PRODUCT.md, then: cox blueprint lint`);
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exitCode = 1;
      }
    });

  bp.command('lint')
    .description('check the blueprint for missing pieces and broken references')
    .option('--json', 'machine-readable output')
    .action((o: { json?: boolean }) => {
      const b = summarizeBlueprint(currentProject().root);
      if (o.json) json(b.issues);
      else console.log(b.exists ? issuesText(b) : blueprintText(b));
      if (!b.exists || b.issues.some((i) => i.level === 'error')) process.exitCode = 1;
    });

  bp.command('stacks')
    .description('the stack presets you can start from')
    .action(() => {
      const detected = detectStack(currentProject().root);
      for (const s of blueprintStacks()) console.log(`  ${s}${s === detected ? '  ← detected here' : ''}`);
    });
}
