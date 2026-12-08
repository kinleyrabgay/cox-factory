import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Command } from 'commander';
import type { Goal, Todo } from '../../shared/types/index.js';
import { CoxClient } from '../factory/client.js';
import { ago } from '../factory/render.js';

/** `cox todo`: notes to yourself for next time in this project. The web UI and `cox ui` show the same list. */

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

/** The list as text: open first, then the last few done. */
export function todoText(todos: Todo[], opts: { all?: boolean } = {}): string {
  const open = todos.filter((t) => !t.done);
  const done = todos.filter((t) => t.done);
  if (!todos.length) return '  No todos. Add one: cox todo add "finish the export edge cases"';
  const line = (t: Todo) => `  ${t.done ? '✓' : '○'} ${String(t.id).padStart(3)}  ${t.text.split('\n')[0]}${t.goalId ? `  → ${t.goalId}` : ''}  · ${ago(t.doneAt ?? t.createdAt)}`;
  const shownDone = opts.all ? done : done.slice(0, 5);
  return [
    open.length ? `  To do (${open.length})` : '  Nothing left to do. ✓',
    ...open.map(line),
    ...(shownDone.length ? ['', `  Done (${done.length})${!opts.all && done.length > shownDone.length ? ' · cox todo --all for every one' : ''}`, ...shownDone.map(line)] : []),
  ].join('\n');
}

/** "You left 3 todos last time" for `cox start` and `cox ui`; '' when there are none. */
export function todoReminder(open: Todo[]): string {
  if (!open.length) return '';
  const first = open
    .slice(0, 3)
    .map((t) => `    ○ ${t.id}  ${t.text.split('\n')[0]}`)
    .join('\n');
  return `  You left ${open.length} ${open.length === 1 ? 'todo' : 'todos'} last time:\n${first}${open.length > 3 ? `\n    … cox todo for all ${open.length}` : ''}`;
}

const idOf = (raw: string) => {
  const id = Number(String(raw).replace(/^#/, ''));
  if (!Number.isInteger(id) || id < 1) throw new Error(`"${raw}" isn't a todo number. See them: cox todo`);
  return id;
};

export function registerTodo(program: Command) {
  const todo = common(
    program
      .command('todo')
      .description('notes to yourself for next time in this project (also in the web UI Inbox and cox ui)')
      .argument('[text...]', 'add a todo (same as `cox todo add`)')
      .option('--all', 'every done todo, not only the latest'),
  )
    .enablePositionalOptions()
    .action(
      run(async (text: string[], o: Common & { all?: boolean }) => {
        const client = await connect(o);
        if (text.length) {
          const t = await client.post<Todo>('/todos', { text: text.join(' ') });
          return void console.log(o.json ? JSON.stringify(t, null, 2) : `✔ Added #${t.id}: ${t.text}`);
        }
        const list = await client.get<Todo[]>('/todos');
        console.log(o.json ? JSON.stringify(list, null, 2) : todoText(list, { all: !!o.all }));
      }),
    );

  common(todo.command('add <text...>').description('add a todo')).action(
    run(async (text: string[], o: Common) => {
      const t = await (await connect(o)).post<Todo>('/todos', { text: text.join(' ') });
      console.log(o.json ? JSON.stringify(t, null, 2) : `✔ Added #${t.id}: ${t.text}`);
    }),
  );

  common(todo.command('done <ids...>').description('tick todos off')).action(
    run(async (ids: string[], o: Common) => {
      const client = await connect(o);
      for (const id of ids) {
        const t = await client.patch<Todo>(`/todos/${idOf(id)}`, { done: true });
        if (!o.json) console.log(`✔ Done #${t.id}: ${t.text}`);
      }
    }),
  );

  common(todo.command('undo <id>').description('mark a done todo as open again')).action(
    run(async (id: string, o: Common) => {
      const t = await (await connect(o)).patch<Todo>(`/todos/${idOf(id)}`, { done: false });
      console.log(`○ Open again #${t.id}: ${t.text}`);
    }),
  );

  common(todo.command('edit <id> [text...]').description('change a todo; without text, opens it in $EDITOR')).action(
    run(async (id: string, text: string[], o: Common) => {
      const client = await connect(o);
      let next = text.join(' ');
      if (!next) {
        const cur = (await client.get<Todo[]>('/todos')).find((t) => t.id === idOf(id));
        if (!cur) throw new Error(`No todo #${id}.`);
        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-todo-')), `todo-${cur.id}.md`);
        fs.writeFileSync(file, cur.text + '\n');
        const editor = process.env.VISUAL || process.env.EDITOR || 'vi';
        const r = spawnSync(editor, [file], { stdio: 'inherit', shell: process.platform === 'win32' });
        if (r.status !== 0) throw new Error(`${editor} exited with ${r.status}.`);
        next = fs.readFileSync(file, 'utf8').trim();
        if (next === cur.text) return void console.log('  No changes.');
      }
      const t = await client.patch<Todo>(`/todos/${idOf(id)}`, { text: next });
      console.log(`✔ #${t.id}: ${t.text}`);
    }),
  );

  common(todo.command('rm <ids...>').alias('remove').description('delete todos')).action(
    run(async (ids: string[], o: Common) => {
      const client = await connect(o);
      for (const id of ids) await client.del(`/todos/${idOf(id)}`);
      console.log(`✔ Removed ${ids.length === 1 ? `#${idOf(ids[0]!)}` : `${ids.length} todos`}.`);
    }),
  );

  common(todo.command('clear').description('delete every done todo')).action(
    run(async (o: Common) => {
      const out = await (await connect(o)).post<{ removed: number }>('/todos/clear-done');
      console.log(`✔ Cleared ${out.removed} done ${out.removed === 1 ? 'todo' : 'todos'}.`);
    }),
  );

  common(todo.command('goal <id>').description('hand a todo to the team: it becomes a goal (plan → approve → build …)')).action(
    run(async (id: string, o: Common) => {
      const out = await (await connect(o)).post<{ goal: Goal }>(`/todos/${idOf(id)}/goal`);
      console.log(o.json ? JSON.stringify(out, null, 2) : `✔ Started ${out.goal.id} from #${idOf(id)}; the Planner is on it. Follow it: cox goal watch ${out.goal.id}`);
    }),
  );
}
