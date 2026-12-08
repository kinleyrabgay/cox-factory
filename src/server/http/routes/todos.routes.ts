import type { Hono } from 'hono';
import { StateType } from '../../../shared/enums.js';
import type { Todo } from '../../../shared/types/index.js';
import type { TodoStore } from '../../../core/todos.js';
import type { Hub } from '../../realtime/hub.js';
import type { GoalRunner } from '../../workflow/goal-runner.js';
import { body, respond } from '../respond.js';

/** Your todos: notes to yourself for next time. Every change is pushed to the web UI and `cox ui`. */
export function todoRoutes(app: Hono, todos: TodoStore, hub: Hub, goals: GoalRunner) {
  const push = () => hub.state({ type: StateType.Todos, todos: todos.sorted() });
  const idOf = (raw: string) => {
    const id = Number(raw.replace(/^#/, ''));
    if (!Number.isInteger(id) || id < 1) throw new Error(`"${raw}" isn't a todo number.`);
    return id;
  };
  const then = <T>(fn: () => T) => () => {
    const out = fn();
    push();
    return out;
  };
  app.get('/todos', (c) => respond(c, () => todos.sorted()));
  app.post('/todos', async (c) => {
    const { text } = await body<{ text?: string }>(c);
    return respond(c, then(() => todos.add(String(text ?? ''))));
  });
  app.patch('/todos/:id', async (c) => {
    const patch = await body<Partial<Pick<Todo, 'text' | 'done'>>>(c);
    return respond(c, then(() => todos.update(idOf(c.req.param('id')), { ...(typeof patch.text === 'string' ? { text: patch.text } : {}), ...(typeof patch.done === 'boolean' ? { done: patch.done } : {}) })));
  });
  app.delete('/todos/:id', (c) => respond(c, then(() => (todos.remove(idOf(c.req.param('id'))), { ok: true }))));
  app.post('/todos/clear-done', (c) => respond(c, then(() => ({ removed: todos.clearDone() }))));
  /** Hand a todo to the team: it becomes a goal's brief, and the todo is marked done with a link to it. */
  app.post('/todos/:id/goal', (c) =>
    respond(
      c,
      then(() => {
        const id = idOf(c.req.param('id'));
        const t = todos.list().find((x) => x.id === id);
        if (!t) throw new Error(`No todo #${id}.`);
        const goal = goals.start(t.text);
        return { goal, todo: todos.update(id, { done: true, goalId: goal.id }) };
      }),
    ),
  );
}
