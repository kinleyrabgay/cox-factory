import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Command } from 'commander';
import open from 'open';
import { readSecret } from '../sources/helpers.js';
import type { AsanaProject, AsanaTask, BaLink, BaProject, Goal, RequirementsPack, RequirementsPackDetail } from '../../shared/types/index.js';
import { LINK_GROUP_LABEL, LINK_GROUPS, LINK_KINDS } from '../../shared/ba/links.js';
import { addBaProject, createBaProject, DEFAULT_BA_PARENT, listBaProjects, removeBaProject } from '../../core/ba/projects.js';
import { launchServer, liveUrl } from '../../server/workspaces/launcher.js';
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
const MARK: Record<RequirementsPack['state'], string> = { writing: '◐', reviewing: '◑', revising: '◐', ready: '●', failed: '✖' };

export function packLine(p: RequirementsPack): string {
  const review = p.review ? ` · review: ${p.review.verdict}` : '';
  const pub = p.published?.length ? ` · ${p.published.length} on the board` : '';
  return `  ${MARK[p.state]} ${p.id.padEnd(5)} ${p.title}${p.goalId ? `  → ${p.goalId}` : ''}  · ${p.state}${review}${pub} · ${ago(p.updatedAt)}`;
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

  // ── projects: folders with a business-analysis .cox/, and their GitHub links ──
  const proj = ba.command('project').description('business-analysis projects: list, create, add, open, remove');
  const projectsText = (list: BaProject[]) =>
    list.length
      ? list
          .map((p) => {
            const links = p.links.length;
            return `${p.current ? '●' : ' '} ${p.name.padEnd(24)} ${p.exists ? `${links} link${links === 1 ? '' : 's'}` : 'missing'}  ${p.root}`;
          })
          .join('\n')
      : '  No BA projects yet. Create one: cox ba project new <name>';
  proj
    .command('ls', { isDefault: true })
    .description('list your BA projects (● = this folder)')
    .option('--json', 'print JSON')
    .action((o: { json?: boolean }) => print(o, listBaProjects(process.cwd()), () => projectsText(listBaProjects(process.cwd()))));
  proj
    .command('new <name>')
    .description(`create <dir>/<name>/ set up for business analysis (default dir: ${DEFAULT_BA_PARENT})`)
    .option('--dir <folder>', 'parent folder')
    .option('--link <url...>', 'GitHub repo, Projects board or wiki URLs')
    .option('--json', 'print JSON')
    .action((name: string, o: { dir?: string; link?: string[]; json?: boolean }) => {
      try {
        const out = createBaProject({ name, ...(o.dir ? { parent: o.dir } : {}), links: o.link ?? [] });
        print(o, out, () => `✔ Created ${out.project.root}\n  ${out.created.length} files in .cox/ · ${out.project.links.length} links\n  Open it: cox ba project open "${out.project.name}"`);
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exitCode = 1;
      }
    });
  proj
    .command('add <folder>')
    .description('add an existing folder (set up for business analysis if it has no .cox/ yet)')
    .action((folder: string) => {
      try {
        const p = addBaProject(folder);
        console.log(`✔ Added ${p.root}`);
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exitCode = 1;
      }
    });
  proj
    .command('rm <name-or-folder>')
    .description('take a project off the list (its folder stays)')
    .action((ref: string) => {
      const p = listBaProjects().find((x) => x.name === ref || path.resolve(x.root) === path.resolve(ref));
      if (!p) return void (console.error(`✖ No BA project "${ref}". See: cox ba project ls`), (process.exitCode = 1));
      removeBaProject(p.root);
      console.log(`✔ Removed ${p.name} from the list. Its folder stays: ${p.root}`);
    });
  proj
    .command('open <name-or-folder>')
    .description('open a project in the browser (starts Cox for it in the background if needed)')
    .option('--no-open', 'print the URL only')
    .action(async (ref: string, o: { open?: boolean }) => {
      const p = listBaProjects().find((x) => x.name === ref || path.resolve(x.root) === path.resolve(ref));
      if (!p) return void (console.error(`✖ No BA project "${ref}". See: cox ba project ls`), (process.exitCode = 1));
      try {
        const url = (await liveUrl(p.root)) ?? (await launchServer(p.root));
        console.log(`  ${p.name}: ${url}\n  The URL contains a session token — do not share it.`);
        if (o.open !== false) await open(url).catch(() => {});
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
        process.exitCode = 1;
      }
    });

  const linksText = (links: BaLink[]) =>
    links.length
      ? LINK_GROUPS.flatMap((g) => {
          const mine = links.filter((l) => LINK_KINDS[l.kind].group === g);
          return mine.length ? [`  ${LINK_GROUP_LABEL[g]}`, ...mine.map((l) => `    ${l.label.padEnd(32)} ${l.url}`)] : [];
        }).join('\n')
      : '  No links yet. Add one: cox ba link <url>  (GitHub board or repo, wiki, Asana, Jira, Confluence, Notion, Google Drive, Figma, Miro, Slack…)';
  common(ba.command('links').description("this project's links: GitHub board and repos, wiki, Asana, Jira, Figma…")).action(
    run(async (o: Common) => {
      const out = await (await connect(o)).get<{ links: BaLink[] }>('/ba/links');
      print(o, out, () => linksText(out.links));
    }),
  );
  common(
    ba
      .command('link <url...>')
      .description('link tools: GitHub board or repo, wiki, Asana, Jira, Confluence, Notion, Google Drive, Figma, Miro, Slack, Teams, any URL (the first GitHub board becomes the Board page)')
      .option('--label <name>', 'name for the link (one URL)'),
  ).action(
    run(async (urls: string[], o: Common & { label?: string }) => {
      const payload = urls.length === 1 && o.label ? { url: urls[0], label: o.label } : { urls };
      const out = await (await connect(o)).post<{ links: BaLink[]; added: BaLink[]; boardError?: string }>('/ba/links', payload);
      print(o, out, () =>
        [out.added.length ? out.added.map((l) => `✔ Linked ${LINK_KINDS[l.kind].label}: ${l.label}`).join('\n') : '  Already linked.', out.boardError ? `! Board not connected: ${out.boardError}` : ''].filter(Boolean).join('\n'),
      );
    }),
  );
  common(ba.command('unlink <url>').description('remove a link')).action(
    run(async (url: string, o: Common) => {
      const out = await (await connect(o)).post<{ links: BaLink[] }>('/ba/links/remove', { url });
      print(o, out, () => `✔ Unlinked.\n${linksText(out.links)}`);
    }),
  );

  common(ba.command('retry <id>').description('write a failed pack again from the same request')).action(
    run(async (id: string, o: Common) => {
      const p = await (await connect(o)).post<RequirementsPack>(`/requirements/${enc(id)}/retry`);
      print(o, p, () => `✔ ${p.id} is being written again. Read it: cox ba show ${p.id}`);
    }),
  );

  common(ba.command('review <id>').description('have the Story Reviewer check the stories again (the analyst fixes what it finds)')).action(
    run(async (id: string, o: Common) => {
      if (!o.json) console.error(`  ${id} · the Story Reviewer is reading the stories…`);
      const p = await (await connect(o)).post<RequirementsPackDetail>(`/requirements/${enc(id)}/review`);
      print(o, p, () => (p.review ? `${packLine(p)}\n\n${p.review.report}` : `${packLine(p)}\n  No Story Reviewer on the team.`));
    }),
  );

  common(
    ba
      .command('publish <id>')
      .description('put each story on the GitHub board: an issue in the linked repo (or --repo), or drafts; publishing again updates the same cards')
      .option('--repo <owner/name>', 'repo for the issues (when several are linked)')
      .option('--draft', 'draft cards instead of issues')
      .option('--story <id...>', 'only these stories (US-1 US-3)')
      .option('--asana', 'publish as tasks in the linked Asana project instead')
      .option('--section <name>', 'Asana section (column) for new tasks'),
  ).action(
    run(async (id: string, o: Common & { repo?: string; draft?: boolean; story?: string[]; asana?: boolean; section?: string }) => {
      const out = await (await connect(o)).post<{ pack: RequirementsPack; results: { story: string; ok: boolean; ref?: string; url?: string; updated?: boolean; error?: string }[] }>(`/requirements/${enc(id)}/publish`, {
        ...(o.repo ? { repo: o.repo } : {}),
        ...(o.draft ? { draft: true } : {}),
        ...(o.story ? { stories: o.story } : {}),
        ...(o.asana ? { target: 'asana' } : {}),
        ...(o.section ? { section: o.section } : {}),
      });
      print(o, out, () => out.results.map((r) => (r.ok ? `✔ ${r.story} → ${r.ref}${r.updated ? ' (updated)' : ''}${r.url ? `  ${r.url}` : ''}` : `✖ ${r.story}: ${r.error}`)).join('\n'));
    }),
  );

  // ── Asana ──
  const asana = ba.command('asana').description('the linked Asana project: connect, list tasks, create, move, comment');
  common(asana.command('token').description('connect Asana with a personal access token (https://app.asana.com/0/my-apps); asks for it')).action(
    run(async (o: Common) => {
      const token = await readSecret({ prompt: 'Asana personal access token: ' });
      const me = await (await connect(o)).request<{ name: string; workspaces: string[] }>('PUT', '/ba/asana/token', { token });
      print(o, me, () => `✔ Connected Asana as ${me.name} (${me.workspaces.join(', ')}). Link a project with: cox ba link <asana project URL>`);
    }),
  );
  common(asana.command('tasks').description('open tasks of the linked Asana project').option('--section <name>', 'only this section').option('--asana-project <id>', 'when several are linked')).action(
    run(async (o: Common & { section?: string; asanaProject?: string }) => {
      const client = await connect(o);
      const projects = await client.get<AsanaProject[]>('/ba/asana/projects');
      const p = o.asanaProject ? projects.find((x) => x.gid === o.asanaProject) : projects[0];
      if (!p) throw new Error('No Asana project is linked. Add its URL with: cox ba link <url>');
      let tasks = await client.get<AsanaTask[]>(`/ba/asana/projects/${enc(p.gid)}/tasks`);
      if (o.section) tasks = tasks.filter((t) => t.section?.name.toLowerCase() === o.section!.toLowerCase());
      print(o, tasks, () => [`  ${p.name} (${tasks.length} open)`, ...tasks.map((t) => `  ${t.gid}  [${t.section?.name ?? '-'}] ${t.name}${t.assignee ? `  @${t.assignee.name}` : ''}${t.dueOn ? `  due ${t.dueOn}` : ''}`)].join('\n'));
    }),
  );
  common(
    asana
      .command('new <name>')
      .description('create a task')
      .option('--notes <text>', 'description')
      .option('--section <name>', 'section (column)')
      .option('--assignee <who>', 'email, name or "me"')
      .option('--due <date>', 'YYYY-MM-DD'),
  ).action(
    run(async (name: string, o: Common & { notes?: string; section?: string; assignee?: string; due?: string }) => {
      const t = await (await connect(o)).post<AsanaTask>('/ba/asana/tasks', { name, ...(o.notes ? { notes: o.notes } : {}), ...(o.section ? { section: o.section } : {}), ...(o.assignee ? { assignee: o.assignee } : {}), ...(o.due ? { dueOn: o.due } : {}) });
      print(o, t, () => `✔ Created ${t.gid} ${t.name}${t.url ? `\n  ${t.url}` : ''}`);
    }),
  );
  common(
    asana
      .command('edit <task>')
      .description('change a task: section (move), assignee, due date, done, name, notes')
      .option('--section <name>', 'move to this section')
      .option('--assignee <who>', 'email, name or "me" ("" unassigns)')
      .option('--due <date>', 'YYYY-MM-DD ("" clears)')
      .option('--done', 'mark complete')
      .option('--undone', 'mark incomplete')
      .option('--name <text>', 'rename')
      .option('--notes <text>', 'replace the description'),
  ).action(
    run(async (task: string, o: Common & { section?: string; assignee?: string; due?: string; done?: boolean; undone?: boolean; name?: string; notes?: string }) => {
      const t = await (await connect(o)).patch<AsanaTask>(`/ba/asana/tasks/${enc(task)}`, {
        ...(o.section ? { section: o.section } : {}),
        ...(o.assignee !== undefined ? { assignee: o.assignee || null } : {}),
        ...(o.due !== undefined ? { dueOn: o.due || null } : {}),
        ...(o.done ? { completed: true } : o.undone ? { completed: false } : {}),
        ...(o.name ? { name: o.name } : {}),
        ...(o.notes !== undefined ? { notes: o.notes } : {}),
      });
      print(o, t, () => `✔ Updated ${t.gid} [${t.section?.name ?? '-'}] ${t.name}`);
    }),
  );
  common(asana.command('comment <task> <text>').description('comment on a task')).action(
    run(async (task: string, text: string, o: Common) => {
      await (await connect(o)).post(`/ba/asana/tasks/${enc(task)}/comments`, { text });
      print(o, { ok: true }, () => '✔ Commented.');
    }),
  );

  common(ba.command('rm <id>').description('delete a pack and its markdown file')).action(
    run(async (id: string, o: Common) => {
      await (await connect(o)).del(`/requirements/${enc(id)}`);
      print(o, { ok: true }, () => `✔ ${id} deleted.`);
    }),
  );
}
