import { spawnSync } from 'node:child_process';
import path from 'node:path';
import type { Command } from 'commander';
import type { PlanFolder as PlanFolderView } from '../../core/blueprint/plan-folder.js';
import { ProjectPaths } from '../../core/paths.js';
import { readSession } from '../../server/runner/background.js';
import type { BudgetSummary, Goal, GoalChanges, GoalTemplateList, InboxView, Task } from '../../shared/types/index.js';
import { CoxClient, goalId, resolveTarget } from '../factory/client.js';
import { sendFeedback } from '../factory/ops.js';
import { changesText, goalDetail, goalList, inboxText } from '../factory/render.js';
import { exitCodeOf, watchGoal, type ShipMode, type WatchOutcome } from '../factory/watch.js';

interface Common {
  project?: string;
  json?: boolean;
}

/** Connect to the project's server, starting it in the background when it isn't running. */
async function connect(o: Common) {
  return CoxClient.connect({
    ...(o.project ? { project: o.project } : {}),
    onStart: (t) => {
      if (!o.json) console.error(`  Starting Cox for ${t.ref ?? t.root} in the background…`);
    },
  });
}

const print = (o: Common, value: unknown, text: () => string) => console.log(o.json ? JSON.stringify(value, null, 2) : text());

/** Run a command; errors print as one line and set exit code 1. */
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

/** Parse `--field key=value` (repeatable). */
const collect = (v: string, prev: Record<string, string> = {}) => {
  const i = v.indexOf('=');
  if (i < 1) throw new Error(`--field takes key=value (got "${v}")`);
  return { ...prev, [v.slice(0, i).trim()]: v.slice(i + 1) };
};

interface WatchFlags extends Common {
  auto?: boolean;
  pr?: boolean;
  draft?: boolean;
  merge?: boolean;
  timeout?: string;
}

const shipOf = (o: WatchFlags): ShipMode | undefined => (o.merge ? 'merge' : o.draft ? 'draft' : o.pr ? 'pr' : undefined);

async function follow(client: CoxClient, id: string, o: WatchFlags) {
  const interactive = !o.json && !o.auto && process.stdin.isTTY === true;
  const ctrl = new AbortController();
  const onInt = () => ctrl.abort();
  process.once('SIGINT', onInt);
  let out: WatchOutcome;
  try {
    const ship = shipOf(o);
    out = await watchGoal(client, id, {
      interactive,
      auto: !!o.auto,
      quiet: !!o.json,
      signal: ctrl.signal,
      ...(ship ? { ship } : {}),
      ...(o.timeout ? { timeoutMs: Number(o.timeout) * 60_000 } : {}),
    });
  } finally {
    process.off('SIGINT', onInt);
  }
  if (o.json) console.log(JSON.stringify(out, null, 2));
  else if (out.result === 'detached') console.log(`\n  ${id} keeps running. Watch it again: cox goal watch ${id}`);
  else if (out.result === 'needs_you' && out.needs) console.log(`\n  ${id} needs you:\n\n${inboxText(out.needs)}\n\n  Then: cox goal watch ${id}`);
  else if (out.result === 'timeout') console.log(`\n  Stopped watching after ${o.timeout} min; ${id} keeps running.`);
  process.exitCode = out.shipError ? 1 : exitCodeOf(out.result);
}

const watchOptions = (c: Command) =>
  c
    .option('--auto', 'approve the plan without asking; stop with exit code 2 if a bot needs you')
    .option('--pr', 'open a pull request when done')
    .option('--draft', 'open a draft pull request when done')
    .option('--merge', 'merge into your current branch when done (no PR)')
    .option('--timeout <minutes>', 'stop watching after this long (the goal keeps running)');

/**
 * `cox goal …`: the software factory from the terminal. A goal goes plan → your approval → build →
 * security → test → proof → report, by the project's team of bots, each goal on its own branch.
 */
export function registerGoal(program: Command) {
  const goal = program
    .command('goal')
    .description('hand work to the team of bots: plan, build, test, proof, PR (cox goal "Add SSO login")')
    .argument('[brief...]', 'what you want built (same as `cox goal new`)')
    .enablePositionalOptions();
  newOptions(watchOptions(goal)).action(run(async (brief: string[], o: NewFlags) => (brief.length ? create(brief, o) : goal.help())));

  newOptions(watchOptions(goal.command('new <brief...>').description('start a goal and follow it'))).action(run(create));

  common(goal.command('list').description('your goals: what needs you, in progress, finished'))
    .option('--all', 'every finished goal, not only the latest')
    .action(
      run(async (o: Common & { all?: boolean }) => {
        const goals = await (await connect(o)).get<Goal[]>('/goals');
        print(o, goals, () => goalList(goals, { all: !!o.all }));
      }),
    );

  common(goal.command('show <id>').description('plan, tasks, spend, branch, PR and report of a goal')).action(
    run(async (raw: string, o: Common) => {
      const client = await connect(o);
      const id = goalId(raw);
      const [goals, tasks, budgets] = await Promise.all([client.get<Goal[]>('/goals'), client.get<Task[]>('/tasks'), client.get<BudgetSummary>('/budgets').catch(() => null)]);
      const g = goals.find((x) => x.id === id);
      if (!g) throw new Error(`No goal ${id}. See your goals: cox goal list`);
      const mine = tasks.filter((t) => t.goalId === id);
      print(o, { goal: g, tasks: mine, budget: budgets?.goals[id] ?? null }, () => `${goalDetail(g, mine, budgets?.goals[id])}\n\n  Open in Cox: ${client.webUrl(`/work/${id}`)}`);
    }),
  );

  common(goal.command('plan <id>').description("the goal's plan folder (.plans/<goal>/): brief, plan, decisions, review"))
    .option('--file <name>', 'show one file: brief, plan, decisions or review', 'plan')
    .option('--edit', 'open plan.md in $EDITOR; your edits win and the team picks them up before its next step')
    .action(
      run(async (raw: string, o: Common & { file?: string; edit?: boolean }) => {
        const client = await connect(o);
        const id = goalId(raw);
        const folder = await client.get<PlanFolderView>(`/goals/${id}/plan`);
        if (!folder.exists) throw new Error(`${id} has no plan folder yet. It is written when the plan is ready.`);
        if (o.edit) {
          const file = path.join(folder.abs, 'plan.md');
          const editor = process.env.VISUAL || process.env.EDITOR || 'vi';
          const r = spawnSync(editor, [file], { stdio: 'inherit', shell: process.platform === 'win32' });
          if (r.status !== 0) throw new Error(`${editor} exited with ${r.status}.`);
          const after = await client.get<PlanFolderView>(`/goals/${id}/plan`);
          console.log(after.edited ? `✔ Saved. ${id} will follow your edits from its next step.` : '  No changes.');
          return;
        }
        const name = `${String(o.file ?? 'plan').replace(/\.md$/, '')}.md` as keyof PlanFolderView['files'];
        print(o, folder, () => [`  ${folder.path}/  (${folder.abs})`, folder.edited ? `  ✎ You edited plan.md; the team applies it at its next step.` : '', '', folder.files[name] ?? `  (no ${name} yet)`].filter((l, i) => l || i === 2).join('\n'));
      }),
    );

  common(watchOptions(goal.command('watch <id>').description('follow a goal live and answer what it needs'))).action(run(async (raw: string, o: WatchFlags) => follow(await connect(o), goalId(raw), o)));

  const act = (name: string, desc: string, route: (id: string) => string, done: (g: Goal) => string) =>
    common(goal.command(`${name} <id>`).description(desc)).action(
      run(async (raw: string, o: Common) => {
        const g = await (await connect(o)).post<Goal>(route(goalId(raw)));
        print(o, g, () => done(g));
      }),
    );
  act('approve', 'approve the plan; the team starts building', (id) => `/goals/${id}/approve`, (g) => `✔ Approved ${g.id}. Follow it: cox goal watch ${g.id}`);
  act('pause', 'pause a goal (finishes the current step)', (id) => `/goals/${id}/pause`, (g) => `⏸ Paused ${g.id}. Resume: cox goal resume ${g.id}`);
  act('resume', 'resume a paused goal', (id) => `/goals/${id}/resume`, (g) => `▶ Resumed ${g.id}.`);
  act('cancel', 'stop a goal for good (its branch stays)', (id) => `/goals/${id}/cancel`, (g) => `Cancelled ${g.id}. Its branch stays.`);
  act('cleanup', "remove a finished goal's folder (its branch stays)", (id) => `/goals/${id}/cleanup`, (g) => `Removed the folder of ${g.id}; the branch stays.`);

  common(goal.command('changes <id> <feedback...>').description('send feedback: re-plan while the plan awaits approval, or a fix round after the build'))
    .option('--file <path[:line]>', 'the file (and line) the feedback is about, after the build')
    .option('--repo <id>', 'multi-repo projects: the repo the file is in')
    .action(
      run(async (raw: string, words: string[], o: Common & { file?: string; repo?: string }) => {
        const id = goalId(raw);
        const { goal: out, kind } = await sendFeedback(await connect(o), id, words.join(' '), { ...(o.file ? { file: o.file } : {}), ...(o.repo ? { repo: o.repo } : {}) });
        print(o, out, () => (kind === 'replan' ? `↻ Sent ${id} back to the Planner with your feedback.` : `↻ Sent your feedback to the Developer as a fix round. Follow it: cox goal watch ${id}`));
      }),
    );

  common(goal.command('pr <id>').description("push the goal's branch and open a pull request"))
    .option('--draft', 'as a draft')
    .option('--title <text>', 'PR title (default: from the goal)')
    .option('--repo <id>', 'multi-repo projects: which repo (default: primary)')
    .action(
      run(async (raw: string, o: Common & { draft?: boolean; title?: string; repo?: string }) => {
        const g = await (await connect(o)).post<Goal>(`/goals/${goalId(raw)}/pr`, { draft: !!o.draft, ...(o.title ? { title: o.title } : {}), ...(o.repo ? { repo: o.repo } : {}) });
        const pr = o.repo ? g.repos?.[o.repo]?.pr : g.pr;
        print(o, g, () => (pr ? `✔ ${o.draft ? 'Draft PR' : 'PR'}: ${pr.url}` : `✔ Pushed ${g.id}.`));
      }),
    );

  common(goal.command('merge <id>').description("merge the goal's branch into your current branch (no PR)"))
    .option('--repo <id>', 'multi-repo projects: which repo (default: primary)')
    .action(
      run(async (raw: string, o: Common & { repo?: string }) => {
        const g = await (await connect(o)).post<Goal>(`/goals/${goalId(raw)}/merge-local`, o.repo ? { repo: o.repo } : {});
        print(o, g, () => `✔ Merged ${g.id} into your current branch.`);
      }),
    );

  common(goal.command('diff <id>').description('files a goal changed; --full for the diff'))
    .option('--full', 'show each file’s diff')
    .option('--repo <id>', 'multi-repo projects: which repo (default: primary)')
    .action(
      run(async (raw: string, o: Common & { full?: boolean; repo?: string }) => {
        const c = await (await connect(o)).get<GoalChanges>(`/goals/${goalId(raw)}/changes${o.repo ? `?repo=${encodeURIComponent(o.repo)}` : ''}`);
        print(o, c, () => changesText(c, !!o.full));
      }),
    );

  common(goal.command('delete <id>').description('delete a goal and its tasks')).action(
    run(async (raw: string, o: Common) => {
      await (await connect(o)).del(`/goals/${goalId(raw)}`);
      print(o, { ok: true }, () => `Deleted ${goalId(raw)}.`);
    }),
  );

  common(goal.command('templates').description('goal templates (use one with --template <id>)')).action(
    run(async (o: Common) => {
      const t = await (await connect(o)).get<GoalTemplateList>('/goal-templates');
      print(o, t, () =>
        t.templates
          .map((x) => `${x.id.padEnd(18)} ${x.name}${x.description ? ` · ${x.description}` : ''}${x.fields.length ? `\n${''.padEnd(19)}fields: ${x.fields.map((f) => `${f.id}${f.required ? '*' : ''}`).join(', ')}` : ''}`)
          .join('\n'),
      );
    }),
  );
}

const common = (c: Command) => c.option('--project <ref>', 'saved project <workspace>/<name> (default: the repo you are in)').option('--json', 'machine-readable output');

interface NewFlags extends WatchFlags {
  title?: string;
  template?: string;
  field?: Record<string, string>;
  budget?: string;
  security?: string;
  detach?: boolean;
}

const newOptions = (c: Command) =>
  common(c)
    .option('--title <text>', 'short title (default: the Planner names it)')
    .option('-t, --template <id>', 'start from a goal template (see `cox goal templates`)')
    .option('-f, --field <key=value>', 'a template field (repeatable)', collect)
    .option('--budget <usd>', 'spend cap for this goal')
    .option('--security <mode>', 'security review: auto, always or off')
    .option('-d, --detach', "start it and return; don't follow it");

async function create(brief: string[], o: NewFlags) {
  const client = await connect(o);
  const text = brief.join(' ').trim();
  if (!text && !o.template) throw new Error('Say what you want built: cox goal "Add SSO login"');
  const g = await client.post<Goal>('/goals', {
    brief: text,
    ...(o.title ? { title: o.title } : {}),
    ...(o.template ? { templateId: o.template, fields: o.field ?? {} } : {}),
    ...(o.budget ? { budgetUsd: Number(o.budget) } : {}),
    ...(o.security ? { securityReview: o.security } : {}),
  });
  if (o.detach) {
    return print(o, g, () => `✔ Started ${g.id} in ${client.label}. Follow it: cox goal watch ${g.id}\n  ${client.webUrl(`/work/${g.id}`)}`);
  }
  if (!o.json) console.log(`✔ Started ${g.id} in ${client.label}  (Ctrl+C detaches; it keeps running)\n  ${client.webUrl(`/work/${g.id}`)}\n`);
  await follow(client, g.id, o);
}

/** `cox inbox …`: what's waiting on you, answered from the terminal. */
export function registerInbox(program: Command) {
  const inbox = common(program.command('inbox').enablePositionalOptions().description('what needs you: plans to approve, questions, tool approvals, goals to ship')).action(
    run(async (o: Common) => {
      const v = await (await connect(o)).get<InboxView>('/inbox');
      print(o, v, () => inboxText(v));
    }),
  );

  common(inbox.command('answer <id> <answer...>').description("answer a bot's question")).action(
    run(async (id: string, words: string[], o: Common) => {
      await (await connect(o)).post(`/inbox/questions/${id}`, { answer: words.join(' ') });
      print(o, { ok: true }, () => '✔ Answered.');
    }),
  );
  common(inbox.command('allow <requestId>').description('allow a tool call a bot is waiting on'))
    .option('--always', 'allow this kind of call for the rest of the session')
    .action(
      run(async (id: string, o: Common & { always?: boolean }) => {
        await (await connect(o)).post(`/inbox/approvals/${id}`, { allow: true, always: !!o.always });
        print(o, { ok: true }, () => '✔ Allowed.');
      }),
    );
  common(inbox.command('deny <requestId>').description('deny a tool call a bot is waiting on')).action(
    run(async (id: string, o: Common) => {
      await (await connect(o)).post(`/inbox/approvals/${id}`, { allow: false });
      print(o, { ok: true }, () => 'Denied.');
    }),
  );
}

/** `cox stop`: stop the Cox server running for this repo or project. */
export function registerStop(program: Command) {
  program
    .command('stop')
    .description('stop the Cox server running for this repo (or --project)')
    .option('--project <ref>', 'saved project <workspace>/<name>')
    .action(
      run(async (o: { project?: string }) => {
        const t = resolveTarget(o.project);
        const s = readSession(new ProjectPaths(t.root).sessionFile);
        if (!s) return console.log(`Cox isn't running for ${t.ref ?? t.root}.`);
        try {
          process.kill(s.pid, 'SIGTERM');
          console.log(`Stopped Cox for ${t.ref ?? t.root} (pid ${s.pid}).`);
        } catch {
          console.log(`Cox isn't running for ${t.ref ?? t.root} (stale session).`);
        }
      }),
    );
}
