import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TodoStore } from '../src/core/todos.js';
import { todoReminder, todoText } from '../src/cli/commands/todo.js';
import { emptyState, reduce, type TuiState } from '../src/cli/tui/state.js';
import { VIEWS } from '../src/cli/tui/views.js';
import { actionsFor, paint } from '../src/cli/tui/app.js';
import { ServerMessageKind, StateType } from '../src/shared/enums.js';

const store = () => new TodoStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-todo-')), 'runs', 'todos.json'));

describe('todos', () => {
  it('adds, ticks, edits, removes and keeps open ones first', () => {
    const s = store();
    expect(s.list()).toEqual([]);
    const a = s.add('finish the export edge cases');
    const b = s.add('  ask design about the empty state  ');
    expect([a.id, b.id]).toEqual([1, 2]);
    expect(b.text).toBe('ask design about the empty state');
    s.update(1, { done: true });
    expect(s.sorted().map((t) => t.id)).toEqual([2, 1]);
    expect(s.list().find((t) => t.id === 1)!.doneAt).toBeTruthy();
    s.update(1, { done: false });
    expect(s.list().find((t) => t.id === 1)!.doneAt).toBeUndefined();
    s.update(2, { text: 'ask design', goalId: 'G-9' });
    expect(s.list()[1]).toMatchObject({ text: 'ask design', goalId: 'G-9' });
    s.update(2, { done: true });
    expect(s.clearDone()).toBe(1);
    s.remove(1);
    expect(s.list()).toEqual([]);
    expect(s.add('next').id).toBe(1);
    expect(() => s.add('  ')).toThrow(/Write the todo/);
    expect(() => s.update(9, { done: true })).toThrow(/No todo #9/);
  });

  it('prints the list and the reminder', () => {
    const s = store();
    for (const t of ['one', 'two', 'three', 'four']) s.add(t);
    s.update(2, { done: true });
    const text = todoText(s.sorted());
    expect(text).toContain('To do (3)');
    expect(text).toMatch(/○\s+1 {2}one/);
    expect(text).toContain('Done (1)');
    expect(todoReminder(s.open())).toContain('You left 3 todos last time');
    expect(todoReminder([])).toBe('');
    expect(todoText([])).toContain('No todos');
  });

  it('shows in cox ui: a live push fills the Inbox, with keys to tick, edit, make a goal and delete', () => {
    const s = store();
    s.add('finish the export edge cases');
    let state: TuiState = emptyState();
    state = reduce(state, { kind: ServerMessageKind.State, event: { type: StateType.Todos, todos: s.sorted() } } as never);
    expect(state.todos).toHaveLength(1);
    const inbox = VIEWS.find((v) => v.id === 'inbox')!;
    expect(inbox.items(state)[0]!.line).toContain('YOUR TODOS · 1');
    const keys = actionsFor(inbox, state, 'todo:1').map((a) => a.key);
    expect(keys).toEqual(expect.arrayContaining(['t', ' ', 'E', 'G', 'X']));
    const pos = Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0, ...(v.id === 'inbox' ? { sel: 'todo:1' } : {}) }]));
    const text = paint({ state, view: 0, pos, extra: {}, input: null, flash: null, help: false, label: 'x' }, 160, 40).cv.lines().join('\n');
    expect(text).toContain('Todo #1');
    expect(text).toContain('finish the export edge cases');
    expect(text).toContain('space done');
    expect(text).toContain('G make it a goal');
  });
});

describe('bot initials', () => {
  it('uses letters from the avatar, else the name; emoji fall back to initials', async () => {
    const { botInitials } = await import('../src/shared/text.js');
    expect(botInitials({ name: 'Team Lead', avatar: 'TL' })).toBe('TL');
    expect(botInitials({ name: 'Team Lead', avatar: '🧭' })).toBe('TL');
    expect(botInitials({ name: 'Security Auditor' })).toBe('SA');
    expect(botInitials({ name: 'Planner', avatar: '' })).toBe('P');
    expect(botInitials({ name: 'QA' })).toBe('QA');
    expect(botInitials({ name: 'e2e-tester', avatar: 'et' })).toBe('ET');
  });
});
