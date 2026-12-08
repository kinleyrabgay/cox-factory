import type { Command } from 'commander';
import { TaskKind, TaskStatus } from '../../shared/enums.js';
import type { Bot, NewTaskInput, Task, TaskPatch } from '../../shared/types/index.js';
import { clip, common, connect, many, print, run, type Common } from '../factory/kit.js';

const STATUSES: string[] = Object.values(TaskStatus);
const KINDS: string[] = Object.values(TaskKind);
const STATUS_LABEL: Record<string, string> = { todo: 'To do', doing: 'Doing', review: 'In review', done: 'Done' };

/**
 * Find one item by id, exact name, or unique id prefix (case-insensitive).
 * Errors say what was ambiguous or list what exists.
 */
export function pickOne<T>(items: T[], input: string, label: string, idOf: (t: T) => string, nameOf?: (t: T) => string): T {
  const q = input.trim().toLowerCase();
  const exact = items.find((t) => idOf(t).toLowerCase() === q) ?? (nameOf ? items.find((t) => nameOf(t).toLowerCase() === q) : undefined);
  if (exact) return exact;
  const hits = items.filter((t) => idOf(t).toLowerCase().startsWith(q));
  if (hits.length === 1) return hits[0]!;
  const list = (xs: T[]) => xs.slice(0, 8).map(idOf).join(', ') + (xs.length > 8 ? `, and ${xs.length - 8} more` : '');
  if (hits.length > 1) throw new Error(`"${input}" matches ${hits.length} ${label}s: ${list(hits)}. Use more of the id.`);
  throw new Error(items.length ? `No ${label} "${input}". Available: ${list(items)}.` : `No ${label} "${input}": there are none yet.`);
}

/** Check a status word (todo, doing, review, done). */
export function parseStatus(v: string): TaskStatus {
  const s = v.trim().toLowerCase();
  if (!STATUSES.includes(s)) throw new Error(`Status must be one of: ${STATUSES.join(', ')} (got "${v}").`);
  return s as TaskStatus;
}

/** One board line for a task. */
export function taskLine(t: Task): string {
  const bits = [t.id.padEnd(6), clip(t.title, 60)];
  if (t.assignee) bits.push(`@${t.assignee}`);
  if (t.goalId) bits.push(`(${t.goalId})`);
  if (t.blockedReason) bits.push(`blocked: ${clip(t.blockedReason, 40)}`);
  return `  ${bits.join('  ')}`;
}

/** Tasks grouped by status, in board order. Empty columns are skipped. */
export function taskBoard(tasks: Task[]): string {
  if (!tasks.length) return '  No tasks match.';
  const out: string[] = [];
  for (const s of STATUSES) {
    const col = tasks.filter((t) => t.status === s).sort((a, b) => a.order - b.order);
    if (!col.length) continue;
    out.push(`${STATUS_LABEL[s] ?? s} (${col.length})`, ...col.map(taskLine), '');
  }
  return out.join('\n').trimEnd();
}

/** Full detail for one task. */
export function taskDetail(t: Task): string {
  const rows: [string, string][] = [
    ['Status', STATUS_LABEL[t.status] ?? t.status],
    ['Kind', t.kind],
    ['Assignee', t.assignee ?? 'nobody'],
  ];
  if (t.goalId) rows.push(['Goal', t.goalId]);
  if (t.repo) rows.push(['Repo', t.repo]);
  if (t.blockedReason) rows.push(['Blocked', t.blockedReason]);
  if (t.dependsOn.length) rows.push(['Depends on', t.dependsOn.join(', ')]);
  if (t.files.length) rows.push(['Files', t.files.join(', ')]);
  const lines = [`${t.id}  ${t.title}`, ...rows.map(([k, v]) => `  ${k.padEnd(11)}${v}`)];
  if (t.description.trim()) lines.push('', t.description.trim());
  if (t.acceptance.length) lines.push('', 'Done when:', ...t.acceptance.map((a) => `  [${a.done ? 'x' : ' '}] ${a.text}`));
  if (t.notes.trim()) lines.push('', 'Notes:', `  ${t.notes.trim()}`);
  if (t.log.length) lines.push('', 'Log:', ...t.log.slice(-5).map((l) => `  ${l.ts.slice(0, 16).replace('T', ' ')}  ${l.by}: ${clip(l.text, 80)}`));
  return lines.join('\n');
}

const tasksOf = async (c: Awaited<ReturnType<typeof connect>>) => c.get<Task[]>('/tasks');

async function botId(c: Awaited<ReturnType<typeof connect>>, input: string): Promise<string> {
  const bots = await c.get<Bot[]>('/bots');
  return pickOne(bots, input, 'bot', (b) => b.id, (b) => b.name).id;
}

interface AddOpts extends Common {
  bot?: string;
  goal?: string;
  kind?: string;
  description?: string;
  notes?: string;
  repo?: string;
  acceptance?: string[];
  file?: string[];
  depends?: string[];
}

interface EditOpts extends Common {
  title?: string;
  description?: string;
  notes?: string;
  kind?: string;
  status?: string;
  bot?: string;
  unassign?: boolean;
  goal?: string;
  clearGoal?: boolean;
  blocked?: string;
  unblock?: boolean;
  repo?: string;
}

const kindOf = (v: string) => {
  if (!KINDS.includes(v)) throw new Error(`Kind must be one of: ${KINDS.join(', ')} (got "${v}").`);
  return v as NonNullable<NewTaskInput['kind']>;
};

/** `cox task`: the board from the terminal. */
export function registerTask(program: Command) {
  const task = program.command('task').description('the task board: list, add, move and assign tasks');

  common(task.command('list').alias('ls').description('tasks grouped by status').option('--bot <bot>', 'only this assignee').option('--goal <id>', 'only this goal').option('--status <status>', `only ${STATUSES.join('/')}`)).action(
    run(async (o: Common & { bot?: string; goal?: string; status?: string }) => {
      const c = await connect(o);
      const status = o.status ? parseStatus(o.status) : undefined;
      const bot = o.bot ? await botId(c, o.bot) : undefined;
      let tasks = await c.get<Task[]>(`/tasks${o.goal ? `?goalId=${encodeURIComponent(o.goal.toUpperCase())}` : ''}`);
      if (status) tasks = tasks.filter((t) => t.status === status);
      if (bot) tasks = tasks.filter((t) => t.assignee === bot);
      print(o, tasks, () => taskBoard(tasks));
    }),
  );

  common(task.command('show <id>').description('everything about one task')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const t = pickOne(await tasksOf(c), id, 'task', (x) => x.id);
      print(o, t, () => taskDetail(t));
    }),
  );

  common(
    task
      .command('add <title...>')
      .description('add a task')
      .option('--bot <bot>', 'assign to a bot')
      .option('--goal <id>', 'attach to a goal')
      .option('--kind <kind>', KINDS.join('/'))
      .option('--description <text>', 'what to do and why')
      .option('--notes <text>', 'free-form notes')
      .option('--repo <id>', 'repo id (multi-repo workspaces)')
      .option('--acceptance <text>', 'a "done when" line (repeatable)', many)
      .option('--file <path>', 'a file or area expected to change (repeatable)', many)
      .option('--depends <id>', 'a task that must be done first (repeatable)', many),
  ).action(
    run(async (title: string[], o: AddOpts) => {
      const c = await connect(o);
      const all = o.depends?.length || o.goal ? await tasksOf(c) : [];
      const input: NewTaskInput = {
        title: title.join(' '),
        ...(o.bot ? { assignee: await botId(c, o.bot) } : {}),
        ...(o.goal ? { goalId: o.goal.toUpperCase() } : {}),
        ...(o.kind ? { kind: kindOf(o.kind) } : {}),
        ...(o.description ? { description: o.description } : {}),
        ...(o.notes ? { notes: o.notes } : {}),
        ...(o.repo ? { repo: o.repo } : {}),
        ...(o.acceptance?.length ? { acceptance: o.acceptance } : {}),
        ...(o.file?.length ? { files: o.file } : {}),
        ...(o.depends?.length ? { dependsOn: o.depends.map((d) => pickOne(all, d, 'task', (x) => x.id).id) } : {}),
      };
      const t = await c.post<Task>('/tasks', input);
      print(o, t, () => `✔ Added ${t.id}: ${t.title}`);
    }),
  );

  common(
    task
      .command('edit <id>')
      .description('change a task')
      .option('--title <text>')
      .option('--description <text>')
      .option('--notes <text>')
      .option('--kind <kind>', KINDS.join('/'))
      .option('--status <status>', STATUSES.join('/'))
      .option('--bot <bot>', 'assign to a bot')
      .option('--unassign', 'remove the assignee')
      .option('--goal <id>', 'move to a goal')
      .option('--clear-goal', 'detach from its goal')
      .option('--blocked <reason>', 'mark as blocked, with why')
      .option('--unblock', 'clear the blocked reason')
      .option('--repo <id>', 'repo id (multi-repo workspaces)'),
  ).action(
    run(async (id: string, o: EditOpts) => {
      const c = await connect(o);
      const cur = pickOne(await tasksOf(c), id, 'task', (x) => x.id);
      const patch: Record<string, unknown> = {
        ...(o.title ? { title: o.title } : {}),
        ...(o.description !== undefined ? { description: o.description } : {}),
        ...(o.notes !== undefined ? { notes: o.notes } : {}),
        ...(o.kind ? { kind: kindOf(o.kind) } : {}),
        ...(o.status ? { status: parseStatus(o.status) } : {}),
        ...(o.bot ? { assignee: await botId(c, o.bot) } : {}),
        ...(o.unassign ? { assignee: null } : {}),
        ...(o.goal ? { goalId: o.goal.toUpperCase() } : {}),
        ...(o.clearGoal ? { goalId: null } : {}),
        ...(o.blocked ? { blockedReason: o.blocked } : {}),
        ...(o.unblock ? { blockedReason: null } : {}),
        ...(o.repo ? { repo: o.repo } : {}),
      };
      if (!Object.keys(patch).length) throw new Error('Nothing to change. Pass at least one option, e.g. --title or --status.');
      const t = await c.patch<Task>(`/tasks/${cur.id}`, patch as TaskPatch);
      print(o, t, () => `✔ Updated ${t.id}: ${t.title}`);
    }),
  );

  common(task.command('move <id> <status>').description(`set a task's status (${STATUSES.join(', ')})`)).action(
    run(async (id: string, status: string, o: Common) => {
      const s = parseStatus(status);
      const c = await connect(o);
      const cur = pickOne(await tasksOf(c), id, 'task', (x) => x.id);
      const t = await c.patch<Task>(`/tasks/${cur.id}`, { status: s });
      print(o, t, () => `✔ ${t.id} is now ${STATUS_LABEL[t.status] ?? t.status}`);
    }),
  );

  common(task.command('assign <id> <bot>').description('give a task to a bot ("none" to unassign)')).action(
    run(async (id: string, bot: string, o: Common) => {
      const c = await connect(o);
      const cur = pickOne(await tasksOf(c), id, 'task', (x) => x.id);
      const assignee = bot.toLowerCase() === 'none' ? null : await botId(c, bot);
      const t = await c.patch<Task>(`/tasks/${cur.id}`, { assignee });
      print(o, t, () => (assignee ? `✔ ${t.id} is now assigned to ${assignee}` : `✔ ${t.id} is unassigned`));
    }),
  );

  common(task.command('remove <id>').alias('rm').description('delete a task')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const cur = pickOne(await tasksOf(c), id, 'task', (x) => x.id);
      await c.del(`/tasks/${cur.id}`);
      print(o, { removed: cur.id }, () => `✔ Removed ${cur.id}: ${cur.title}`);
    }),
  );
}
