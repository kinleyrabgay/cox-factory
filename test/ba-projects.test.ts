import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { Project } from '../src/core/project.js';
import { addBaProject, addLinks, classifyLink, editLink, createBaProject, linksOf, listBaProjects, removeBaProject, removeLink } from '../src/core/ba/projects.js';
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
  it('classifies GitHub boards, repos and wikis into canonical URLs', () => {
    expect(classifyLink('https://github.com/acme/web.git')).toEqual({ kind: 'github-repo', url: 'https://github.com/acme/web', label: 'acme/web' });
    expect(classifyLink(' https://github.com/orgs/acme/projects/3/views/2?filter=x ')).toMatchObject({ kind: 'github-board', url: 'https://github.com/orgs/acme/projects/3' });
    expect(classifyLink('https://www.github.com/users/kin/projects/1')).toMatchObject({ kind: 'github-board', url: 'https://github.com/users/kin/projects/1' });
    expect(classifyLink('https://github.com/acme/web/wiki/Release-notes')).toMatchObject({ kind: 'github-wiki', url: 'https://github.com/acme/web/wiki' });
    expect(() => classifyLink('https://github.com/orgs/acme')).toThrow(/Not a GitHub repo/);
  });

  it('recognises the other BA tools by host, and keeps anything else as a plain link', () => {
    const kind = (u: string) => classifyLink(u).kind;
    expect(kind('https://app.asana.com/0/1201234567890/list')).toBe('asana');
    expect(kind('https://acme.atlassian.net/jira/software/projects/WEB/boards/1')).toBe('jira');
    expect(kind('https://acme.atlassian.net/wiki/spaces/WEB/overview')).toBe('confluence');
    expect(kind('https://www.notion.so/acme/Web-123abc')).toBe('notion');
    expect(kind('https://docs.google.com/document/d/1AbC/edit')).toBe('google');
    expect(kind('https://acme.sharepoint.com/sites/web')).toBe('sharepoint');
    expect(kind('https://www.figma.com/design/AbC123/Web')).toBe('figma');
    expect(kind('https://miro.com/app/board/uXjV123=/')).toBe('miro');
    expect(kind('https://acme.slack.com/archives/C0123')).toBe('slack');
    expect(kind('https://teams.microsoft.com/l/channel/x')).toBe('teams');
    expect(kind('https://linear.app/acme/team/WEB')).toBe('linear');
    expect(classifyLink('https://intranet.acme.com/specs')).toMatchObject({ kind: 'other', label: 'intranet.acme.com' });
    expect(classifyLink('https://jira.acme.com/browse/WEB-1', { kind: 'jira', label: 'Self-hosted Jira' })).toMatchObject({ kind: 'jira', label: 'Self-hosted Jira' });
    expect(() => classifyLink('not a url')).toThrow(/Not a link/);
    expect(() => classifyLink('ftp://x.com/a')).toThrow(/Only web links/);
  });

  it('adds without duplicates, renames and removes, in the team config', () => {
    const p = new Project(tmp());
    p.init({ mode: 'ba' });
    const out = addLinks(p, ['https://github.com/acme/web', 'https://github.com/acme/web/', 'https://app.asana.com/0/12/list', { url: 'https://figma.com/file/x', label: 'Checkout flow' }]);
    expect(out.added.map((l) => l.kind)).toEqual(['github-repo', 'asana', 'figma']);
    expect(out.added[2]!.label).toBe('Checkout flow');
    expect(JSON.parse(fs.readFileSync(path.join(p.paths.dir, 'config.json'), 'utf8')).links).toHaveLength(3);
    expect(editLink(p, 'https://app.asana.com/0/12/list', { label: 'Sprint board' }).find((l) => l.kind === 'asana')!.label).toBe('Sprint board');
    // Point a link at another URL: re-checked, the chosen name kept, no duplicates.
    const moved = editLink(p, 'https://app.asana.com/0/12/list', { url: 'https://app.asana.com/0/99/board' });
    expect(moved.find((l) => l.kind === 'asana')).toMatchObject({ url: 'https://app.asana.com/0/99/board', label: 'Sprint board' });
    expect(() => editLink(p, 'https://app.asana.com/0/99/board', { url: 'https://figma.com/file/x' })).toThrow(/already linked/);
    expect(editLink(p, 'https://github.com/acme/web', { url: 'https://github.com/acme/api.git' }).find((l) => l.kind === 'github-repo')).toMatchObject({ url: 'https://github.com/acme/api', label: 'acme/api' });
    expect(removeLink(p, 'https://github.com/acme/api').map((l) => l.kind)).toEqual(['asana', 'figma']);
  });
});

describe('BA projects', () => {
  it('creates a folder set up for BA, lists it, and refuses bad input before touching the disk', () => {
    const parent = tmp();
    const { project } = createBaProject({ name: 'Acme Portal', parent, links: ['https://github.com/acme/web'] });
    expect(project).toMatchObject({ name: 'Acme Portal', exists: true, mode: 'ba', links: [{ kind: 'github-repo', url: 'https://github.com/acme/web' }] });
    expect(new Project(project.root).mode()).toBe('ba');
    expect(listBaProjects().map((p) => p.name)).toEqual(['Acme Portal']);
    expect(() => createBaProject({ name: '../evil', parent })).toThrow(/folder name/);
    expect(() => createBaProject({ name: 'x', parent, links: ['nope'] })).toThrow(/Not a link/);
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
    const post = async (url: string, b: unknown) => (await (await app.request(url, { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } })).json()) as any;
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
