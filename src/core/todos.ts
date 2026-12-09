import fs from 'node:fs';
import path from 'node:path';
import type { Todo } from '../shared/types/index.js';
import { setAsideCorrupt } from './fs/json.js';

/** Your todos for one project, in `.cox/runs/todos.json` (personal: runs/ is never committed). */
export class TodoStore {
  constructor(private readonly file: string) {}

  list(): Todo[] {
    let text: string;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch {
      return [];
    }
    try {
      const raw = JSON.parse(text) as { todos?: Todo[] };
      return Array.isArray(raw.todos) ? raw.todos : [];
    } catch (err) {
      setAsideCorrupt(this.file, err);
      return [];
    }
  }

  /** Open ones first (oldest first), then done ones (newest first). */
  sorted(): Todo[] {
    const all = this.list();
    return [...all.filter((t) => !t.done), ...all.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))];
  }

  open(): Todo[] {
    return this.list().filter((t) => !t.done);
  }

  add(text: string): Todo {
    const clean = text.trim();
    if (!clean) throw new Error('Write the todo first.');
    const all = this.list();
    const todo: Todo = { id: all.reduce((n, t) => Math.max(n, t.id), 0) + 1, text: clean.slice(0, 2000), done: false, createdAt: new Date().toISOString() };
    this.write([...all, todo]);
    return todo;
  }

  update(id: number, patch: { text?: string; done?: boolean; goalId?: string }): Todo {
    const all = this.list();
    const t = all.find((x) => x.id === id);
    if (!t) throw new Error(`No todo #${id}. See them: cox todo`);
    if (patch.text !== undefined) {
      if (!patch.text.trim()) throw new Error('A todo needs some text.');
      t.text = patch.text.trim().slice(0, 2000);
    }
    if (patch.done !== undefined && patch.done !== t.done) {
      t.done = patch.done;
      if (t.done) t.doneAt = new Date().toISOString();
      else delete t.doneAt;
    }
    if (patch.goalId) t.goalId = patch.goalId;
    this.write(all);
    return t;
  }

  remove(id: number): void {
    const all = this.list();
    if (!all.some((t) => t.id === id)) throw new Error(`No todo #${id}.`);
    this.write(all.filter((t) => t.id !== id));
  }

  /** Remove every done todo; returns how many. */
  clearDone(): number {
    const all = this.list();
    const keep = all.filter((t) => !t.done);
    this.write(keep);
    return all.length - keep.length;
  }

  private write(todos: Todo[]) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, todos }, null, 2) + '\n');
    fs.renameSync(tmp, this.file);
  }
}
