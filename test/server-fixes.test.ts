import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { changedFiles } from '../src/server/git/goal-git.js';
import { UploadStore } from '../src/server/services/upload.store.js';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

describe('upload store', () => {
  it('keeps a file named meta.json apart from the metadata', () => {
    const root = tmp('up-');
    const store = new UploadStore(path.join(root, 'uploads'), root);
    const a = store.save({ name: 'meta.json', mime: 'application/json', bytes: Buffer.from('{"mine":1}') });
    const got = store.get(a.id)!;
    expect(fs.readFileSync(got.path, 'utf8')).toBe('{"mine":1}');
    expect(got.name).toBe('meta.json');
  });
});

describe('changedFiles with non-ASCII names', () => {
  it('reports modified and untracked files', async () => {
    const cwd = tmp('git-');
    const g = (...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' });
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 't@t');
    g('config', 'user.name', 't');
    fs.writeFileSync(path.join(cwd, 'café.txt'), 'one\n');
    g('add', '.');
    g('commit', '-q', '-m', 'init');
    fs.writeFileSync(path.join(cwd, 'café.txt'), 'two\n');
    fs.writeFileSync(path.join(cwd, 'naïve.txt'), 'new\n');
    const files = await changedFiles(cwd, 'HEAD');
    expect(files.map((f) => f.path).sort()).toEqual(['café.txt', 'naïve.txt']);
    expect(files.find((f) => f.path === 'café.txt')!.additions).toBe(1);
  });
});

