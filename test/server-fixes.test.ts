import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { changedFiles } from '../src/server/git/goal-git.js';
import { cleanTeamsText } from '../src/server/intake/teams/teams.service.js';
import { teamsPublicRoutes } from '../src/server/http/routes/intake.routes.js';
import { RoomService } from '../src/server/room/room.service.js';
import { UploadStore } from '../src/server/services/upload.store.js';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

describe('teams entity decoding', () => {
  it('leaves out-of-range code points alone', () => {
    expect(cleanTeamsText('a &#99999999; b &#x110000; c &#65;')).toBe('a &#99999999; b &#x110000; c A');
  });
});

describe('teams inbound body limit', () => {
  it('rejects an oversized body with 413', async () => {
    const app = new Hono();
    teamsPublicRoutes(app, { allow: () => true, inbound: () => ({ status: 200, body: {} }) } as never);
    const res = await app.request('/teams/inbound', { method: 'POST', body: 'x'.repeat(70 * 1024) });
    expect(res.status).toBe(413);
  });
});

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

describe('room tunnel races', () => {
  it('stops a tunnel that resolves after disable', async () => {
    const dir = tmp('room-');
    const stop = vi.fn();
    let resolve!: (t: unknown) => void;
    const room = new RoomService({
      file: path.join(dir, 'room.json'),
      port: 4317,
      secret: { get: () => 's', rotate: () => {} },
      owner: () => ({ name: 'K', email: 'k@e.com' }),
      startTunnel: () => new Promise((r) => (resolve = r)) as never,
      listenLan: async () => ({ close: () => {} }),
      audit: () => {},
      interfaces: () => [],
    });
    room.setEnabled(true);
    const p = room.enableTunnel();
    room.disableTunnel();
    resolve({ url: 'https://x.trycloudflare.com', stop, onExit: () => {} });
    const st = await p;
    expect(stop).toHaveBeenCalled();
    expect(st.tunnel.state).toBe('off');
  });
});
