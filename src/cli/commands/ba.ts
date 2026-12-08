import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Command } from 'commander';
import type { Goal, RequirementsPack, RequirementsPackDetail } from '../../shared/types/index.js';
import { CoxClient } from '../factory/client.js';
import { ago } from '../factory/render.js';

/**
 * `cox ba`: business-analyst mode. The analyst turns an idea into a requirements pack (problem,
 * users, as-is/to-be flow, user stories, rules, open questions). Nothing is planned or built until
 * you hand the pack to the team with `cox ba goal`.
 */

interface Common {
  project?: string;
  json?: boolean;
}

const connect = (o: Common) =>
  CoxClient.connect({
    ...(o.project ? { project: o.project } : {}),
    onStart: (t) => {
      if (!o.json) console.error(`  Starting Cox for ${t.ref ?? t.root} in the background…`);
    },
  });

const run =
  <A extends unknown[]>(fn: (...a: A) => Promise<void>) =>
  async (...a: A) => {
    try {
      await fn(...a);
    } catch (err) {
      console.error(`✖ ${(err as Error).message}`);
      process.exitCode = 1;
    }
  };

const common = (c: Command) => c.option('--project <ref>', 'a saved project (workspace/project) instead of this folder').option('--json', 'machine-readable output');
const print = (o: Common, value: unknown, text: () => string) => console.log(o.json ? JSON.stringify(value, null, 2) : text());
const enc = encodeURIComponent;
const MARK: Record<RequirementsPack['state'], string> = { writing: '◐', ready: '●', failed: '✖' };

export function packLine(p: RequirementsPack): string {
  return `  ${MARK[p.state]} ${p.id.padEnd(5)} ${p.title}${p.goalId ? `  → ${p.goalId}` : ''}  · ${p.state === 'failed' ? 'failed' : p.state} · ${ago(p.updatedAt)}`;
}

export function packsText(packs: RequirementsPack[]): string {
  if (!packs.length) return '  No requirements packs yet. Write one: cox ba "customers want to export their invoices"';
  return [`  Requirements packs (${packs.length})`, ...packs.map(packLine)].join('\n');
}

const detailText = (p: RequirementsPackDetail) =>
  [
    p.text.trim() || `  (${p.state === 'failed' ? `failed: ${p.error}` : 'still being written'})`,
    '',
    `  ${p.file}${p.goalId ? ` · goal ${p.goalId}` : ''}`,
    p.state === 'ready' && !p.goalId ? `  Edit: cox ba edit ${p.id} · Hand to the team: cox ba goal ${p.id}` : '',
  ]
    .filter((l) => l !== '')
    .join('\n');

export function registerBa(program: Command) {
  const ba = common(
    program
      .command('ba')
      .argument('[idea...]', 'the idea or request (quote it); without one, lists the packs')
      .description('business-analyst mode: turn an idea into requirements (stories, acceptance criteria, flows, open questions). Builds nothing')
      .option('--title <title>', 'title for the pack')
      .option('--bot <id>', 'which bot writes it (default: the Business Analyst)')
      .option('--no-wait', 'start writing and return')
      .enablePositionalOptions(),
  ).action(
    run(async (words: string[], o: Common & { title?: string; bot?: string; wait?: boolean }) => {
      const client = await connect(o);
      const idea = words.join(' ').trim();
      if (!idea) {
        const packs = await client.get<RequirementsPack[]>('/requirements');
        return print(o, packs, () => packsText(packs));
      }
      const started = await client.post<RequirementsPack>('/requirements', { idea, ...(o.title ? { title: o.title } : {}), ...(o.bot ? { botId: o.bot } : {}) });
      if (o.wait === false) return print(o, started, () => `✔ ${started.id} is being written. Read it: cox ba show ${started.id}`);
      if (!o.json) console.error(`  ${started.id} · the business analyst is reading the request and the code…`);
      let cur: RequirementsPack = started;
      while (cur.state === 'writing') {
        await new Promise((r) => setTimeout(r, 3000));
        cur = await client.get<RequirementsPack>(`/requirements/${enc(started.id)}`);
      }
      const done = await client.get<RequirementsPackDetail>(`/requirements/${enc(started.id)}`);
      if (done.state === 'failed') throw new Error(`${done.id} failed: ${done.error}`);
      print(o, done, () => detailText(done));
    }),
  );

  common(ba.command('list').description('list requirements packs')).action(
    run(async (o: Common) => {
      const packs = await (await connect(o)).get<RequirementsPack[]>('/requirements');
      print(o, packs, () => packsText(packs));
    }),
  );

  common(ba.command('show <id>').description('print a requirements pack')).action(
    run(async (id: string, o: Common) => {
      const p = await (await connect(o)).get<RequirementsPackDetail>(`/requirements/${enc(id)}`);
      print(o, p, () => detailText(p));
    }),
  );

  common(ba.command('edit <id>').description('edit a pack in $EDITOR (your version is kept)')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const p = await client.get<RequirementsPackDetail>(`/requirements/${enc(id)}`);
      const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ba-')), `${p.id}.md`);
      fs.writeFileSync(file, p.text);
      const editor = process.env.VISUAL || process.env.EDITOR || 'vi';
      const r = spawnSync(editor, [file], { stdio: 'inherit', shell: process.platform === 'win32' });
      if (r.status !== 0) throw new Error(`${editor} exited with ${r.status}.`);
      const text = fs.readFileSync(file, 'utf8');
      if (text === p.text) return print(o, p, () => '  No changes.');
      const saved = await client.patch<RequirementsPackDetail>(`/requirements/${enc(p.id)}`, { text });
      print(o, saved, () => `✔ ${saved.id} saved (${saved.file}).`);
    }),
  );

  common(ba.command('goal <id>').description('hand a pack to the team as a goal: planning starts from these requirements')).action(
    run(async (id: string, o: Common) => {
      const out = await (await connect(o)).post<{ goal: Goal; pack: RequirementsPack }>(`/requirements/${enc(id)}/goal`);
      print(o, out, () => `✔ ${out.pack.id} → goal ${out.goal.id}: ${out.goal.title}. The Planner plans from the requirements; approve the plan with: cox goal approve ${out.goal.id}`);
    }),
  );

  common(ba.command('rm <id>').description('delete a pack and its markdown file')).action(
    run(async (id: string, o: Common) => {
      await (await connect(o)).del(`/requirements/${enc(id)}`);
      print(o, { ok: true }, () => `✔ ${id} deleted.`);
    }),
  );
}
