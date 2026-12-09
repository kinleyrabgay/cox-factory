import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { Project } from '../src/core/project.js';
import { addBaProject, addLinks, classifyLink, createBaProject, linksOf, listBaProjects, removeBaProject, removeLink } from '../src/core/ba/projects.js';
import { baRoutes } from '../src/server/http/routes/ba.routes.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cox-bap-'));
let home: string;
beforeEach(() => {
  home = tmp();
  process.env.COX_HOME = home;
});
afterEach(() => {
  delete process.env.COX_HOME;
});

describe('BA links', () => {
  it('classifies GitHub repos, Projects boards and wikis into canonical URLs', () => {
    expect(classifyLink('https://github.com/acme/web.git')).toEqual({ kind: 'repo', url: 'https://github.com/acme/web', label: 'acme/web' });
    expect(classifyLink(' https://github.com/orgs/acme/projects/3/views/2?filter=x ')).toMatchObject({ kind: 'board', url: 'https://github.com/orgs/acme/projects/3' });
    expect(classifyLink('https://github.com/users/kin/projects/1')).toMatchObject({ kind: 'board', url: 'https://github.com/users/kin/projects/1' });
    expect(classifyLink('https://github.com/acme/web/wiki/Release-notes')).toMatchObject({ kind: 'wiki', url: 'https://github.com/acme/web/wiki' });
    expect(() => classifyLink('https://gitlab.com/a/b')).toThrow(/Not a GitHub/);
    expect(() => classifyLink('https://github.com/orgs/acme')).toThrow(/Not a GitHub/);
  });

  it('adds without duplicates and removes, in the team config', () => {
    const p = new Project(tmp());
    p.init({ mode: 'ba' });
    const out = addLinks(p, ['https://github.com/acme/web', 'https://github.com/acme/web/', 'https://github.com/orgs/acme/projects/3']);
    expect(out.added.map((l) => l.kind)).toEqual(['repo', 'board']);
    expect(JSON.parse(fs.readFileSync(path.join(p.paths.dir, 'config.json'), 'utf8')).links.repos).toEqual(['https://github.com/acme/web']);
    expect(removeLink(p, 'https://github.com/acme/web').repos).toEqual([]);
    expect(linksOf(p).boards).toEqual(['https://github.com/orgs/acme/projects/3']);
  });
});

describe('BA projects', () => {
  it('creates a folder set up for BA, lists it, and refuses bad input before touching the disk', () => {
    const parent = tmp();
    const { project } = createBaProject({ name: 'Acme Portal', parent, links: ['https://github.com/acme/web'] });
    expect(project).toMatchObject({ name: 'Acme Portal', exists: true, mode: 'ba', links: { repos: ['https://github.com/acme/web'] } });
    expect(new Project(project.root).mode()).toBe('ba');
    expect(listBaProjects().map((p) => p.name)).toEqual(['Acme Portal']);
    expect(() => createBaProject({ name: '../evil', parent })).toThrow(/folder name/);
    expect(() => createBaProject({ name: 'x', parent, links: ['nope'] })).toThrow(/Not a GitHub/);
    expect(fs.existsSync(path.join(parent, 'x'))).toBe(false);
    expect(() => createBaProject({ name: 'y', parent: path.join(parent, 'missing') })).toThrow(/doesn't exist/);
  });

  it('adds existing folders (sets up BA when there is no .cox/), never a dev project, and removes without deleting', () => {
    const plain = tmp();
    expect(addBaProject(plain)).toMatchObject({ mode: 'ba', exists: true });
    const dev = tmp();
    new Project(dev).init();
    expect(() => addBaProject(dev)).toThrow(/for the dev team/);
    removeBaProject(plain);
    expect(listBaProjects()).toEqual([]);
    expect(fs.existsSync(path.join(plain, '.cox'))).toBe(true);
  });

  it('marks the open project as current and adds it to the list', () => {
    const here = tmp();
    new Project(here).init({ mode: 'ba' });
    const list = listBaProjects(here);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ current: true });
  });
});

describe('BA routes', () => {
  const setup = () => {
    const root = tmp();
    const project = new Project(root);
    project.init({ mode: 'ba' });
    const app = new Hono();
    const audits: string[] = [];
    const launched: string[] = [];
    const connected: string[] = [];
    baRoutes(app, {
      project,
      audit: (_k, s) => audits.push(s),
      liveUrl: async () => null,
      launch: async (r) => (launched.push(r), `http://localhost:9/?t=x`),
      connectBoard: async (u) => connected.push(u),
      boardConnected: () => connected.length > 0,
    });
    const post = (url: string, b: unknown) => app.request(url, { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } }).then((r) => r.json() as Promise<any>);
    return { root, app, post, audits, launched, connected };
  };

  it('links a board and connects it once; opens another project by starting its server', async () => {
    const h = setup();
    const out = await h.post('/ba/links', { urls: ['https://github.com/orgs/acme/projects/3', 'https://github.com/acme/web'] });
    expect(out.added).toHaveLength(2);
    expect(h.connected).toEqual(['https://github.com/orgs/acme/projects/3']);
    await h.post('/ba/links', { url: 'https://github.com/orgs/acme/projects/4' });
    expect(h.connected).toHaveLength(1);

    const other = createBaProject({ name: 'Other', parent: tmp() }).project;
    expect(await h.post('/ba/projects/open', { root: other.root })).toMatchObject({ url: 'http://localhost:9/?t=x', started: true });
    expect(h.launched).toEqual([other.root]);
    expect(await h.post('/ba/projects/open', { root: h.root })).toMatchObject({ current: true });
    expect((await h.post('/ba/projects/remove', { root: h.root })).error).toMatch(/you have open/);
  });
});
