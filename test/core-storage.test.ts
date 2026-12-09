import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkillScope } from '../src/shared/enums.js';
import { readJson, writeJson } from '../src/core/fs/json.js';
import { FsSkillRepository } from '../src/core/repositories/skill.repository.js';
import { TodoStore } from '../src/core/todos.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cox-core-'));
const corrupt = (dir: string) => fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'));

afterEach(() => vi.restoreAllMocks());

describe('json files', () => {
  it('writes atomically and returns the fallback for a missing file without a copy', () => {
    const dir = tmp();
    const file = path.join(dir, 'a', 'x.json');
    expect(readJson(file, { n: 0 })).toEqual({ n: 0 });
    writeJson(file, { n: 1 });
    expect(readJson(file, { n: 0 })).toEqual({ n: 1 });
    expect(fs.readdirSync(path.dirname(file))).toEqual(['x.json']);
  });

  it('keeps a copy of a corrupt file before returning the fallback', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = tmp();
    const file = path.join(dir, 'x.json');
    fs.writeFileSync(file, '{"n": ');
    expect(readJson(file, { n: 0 })).toEqual({ n: 0 });
    const [copy] = corrupt(dir);
    expect(fs.readFileSync(path.join(dir, copy!), 'utf8')).toBe('{"n": ');
    expect(warn).toHaveBeenCalled();
  });

  it('todos: a corrupt file is set aside, not silently overwritten by the next add', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = tmp();
    const file = path.join(dir, 'runs', 'todos.json');
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, '{"todos": [{"id": 1,');
    const s = new TodoStore(file);
    expect(s.list()).toEqual([]);
    s.add('after the crash');
    const [copy] = corrupt(path.dirname(file));
    expect(fs.readFileSync(path.join(path.dirname(file), copy!), 'utf8')).toBe('{"todos": [{"id": 1,');
    expect(s.list().map((t) => t.text)).toEqual(['after the crash']);
  });
});

describe('skill repository', () => {
  const repo = () => {
    const dir = tmp();
    return { dir, repo: new FsSkillRepository(dir, SkillScope.Library) };
  };

  it('keeps other frontmatter keys and provenance when saving', () => {
    const { dir, repo: r } = repo();
    fs.mkdirSync(path.join(dir, 'plan'));
    const file = path.join(dir, 'plan', 'SKILL.md');
    fs.writeFileSync(file, '---\nname: plan\ndescription: Old\nargument-hint: "<task>"\nallowed-tools: [Read, Grep]\nsource: cox-factory\nversion: 0.4.1\nsha256: abc123\n---\nBody here\n');
    r.save({ name: 'plan', description: 'New', body: 'Body here' });
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('description: New');
    expect(text).toContain('argument-hint: "<task>"');
    expect(text).toContain('allowed-tools: [Read, Grep]');
    expect(text).toMatch(/source: cox-factory/);
    expect(text).toMatch(/sha256: abc123/);
    expect(r.get('plan')).toMatchObject({ description: 'New', body: 'Body here' });
  });

  it('skips one invalid SKILL.md instead of breaking the library', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { dir, repo: r } = repo();
    r.save({ name: 'good', description: 'ok', body: 'x' });
    fs.mkdirSync(path.join(dir, 'bad'));
    fs.writeFileSync(path.join(dir, 'bad', 'SKILL.md'), '---\ndescription: [unclosed\n  : :\n---\nbody');
    expect(r.list().map((s) => s.name)).toEqual(['good']);
    expect(warn).toHaveBeenCalled();
  });
});
