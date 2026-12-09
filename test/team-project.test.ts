import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mapCommitsBehind } from '../src/core/context/index.js';
import { contextPaths } from '../src/core/context/graph.js';
import {
  addRepos,
  createProject,
  createWorkspace,
  loadProject,
  normalizeRemote,
  readShared,
  sameRemote,
  setPrimary,
  setRepoSettings,
  sharedProjectFile,
  syncFromShared,
  writeShared,
} from '../src/core/workspaces/index.js';

const tmp = (prefix: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
const sh = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
function gitRepo(dir: string, remote?: string) {
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '-q', '-b', 'main');
  sh(dir, 'config', 'user.email', 't@example.com');
  sh(dir, 'config', 'user.name', 'T');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-q', '-m', 'init');
  if (remote) sh(dir, 'remote', 'add', 'origin', remote);
  return fs.realpathSync(dir);
}
const withCox = (dir: string) => (fs.mkdirSync(path.join(dir, '.cox'), { recursive: true }), dir);

const saved = process.env.COX_HOME;
/** One machine = one COX_HOME (your saved projects). */
const machine = () => (process.env.COX_HOME = path.join(tmp('cox-machine-'), '.cox'));
beforeAll(machine);
afterAll(() => {
  if (saved === undefined) delete process.env.COX_HOME;
  else process.env.COX_HOME = saved;
});

describe('remotes', () => {
  it('treats ssh, https and .git forms of a remote as the same repo', () => {
    expect(normalizeRemote('git@github.com:Org/api.git')).toBe('github.com/org/api');
    expect(sameRemote('git@github.com:org/api.git', 'https://github.com/org/api')).toBe(true);
    expect(sameRemote('ssh://git@github.com/org/api.git', 'https://github.com/org/api/')).toBe(true);
    expect(sameRemote('git@github.com:org/api.git', 'git@github.com:org/web.git')).toBe(false);
    expect(sameRemote(null, 'x')).toBe(false);
  });
});

describe('shared project file (.cox/project.json)', () => {
  let dir: string;
  let api: string;
  let web: string;
  beforeEach(() => {
    machine();
    dir = tmp('team-');
    api = withCox(gitRepo(path.join(dir, 'api'), 'git@github.com:org/api.git'));
    web = gitRepo(path.join(dir, 'web'), 'https://github.com/org/web.git');
    createWorkspace('sbh');
  });

  it('is written to the primary repo with relative paths and remotes, and follows the primary', () => {
    createProject('sbh/app', [api, web]);
    expect(readShared(api)).toEqual({
      version: 1,
      name: 'app',
      workspace: 'sbh',
      primary: 'api',
      repos: [
        { id: 'api', path: '.', remote: 'git@github.com:org/api.git' },
        { id: 'web', path: '../web', remote: 'https://github.com/org/web.git' },
      ],
    });
    // Unchanged project: nothing rewritten.
    expect(writeShared(loadProject('sbh/app'))).toBe(false);
    setRepoSettings('sbh/app', 'web', { devCommand: 'npm run dev', url: 'http://localhost:4200' });
    expect(readShared(api)!.repos[1]).toMatchObject({ devCommand: 'npm run dev', url: 'http://localhost:4200' });

    // Moving the primary moves the file (once the new primary has a .cox/).
    withCox(web);
    setPrimary('sbh/app', 'web');
    expect(fs.existsSync(sharedProjectFile(api))).toBe(false);
    expect(readShared(web)).toMatchObject({ primary: 'web', repos: [{ id: 'api', path: '../api' }, { id: 'web', path: '.' }] });
  });

  it('is not written when the primary has no .cox/ yet', () => {
    const plain = gitRepo(path.join(dir, 'plain'));
    createProject('sbh/bare', [plain]);
    expect(fs.existsSync(sharedProjectFile(plain))).toBe(false);
  });

  it("sets up a teammate's project from the file, then follows their changes", () => {
    createProject('sbh/app', [api, web]);
    // Teammate: another machine, same layout (both repos cloned side by side).
    machine();
    const r = syncFromShared(api);
    expect(r).toMatchObject({ created: true, updated: false, missing: [] });
    expect(loadProject('sbh/app').repos.map((x) => [x.id, x.path])).toEqual([
      ['api', api],
      ['web', web],
    ]);
    expect(syncFromShared(api)).toMatchObject({ created: false, updated: false });

    // Someone adds a repo and pushes the file; the next start picks it up.
    const docs = gitRepo(path.join(dir, 'docs'));
    const file = sharedProjectFile(api);
    const shared = JSON.parse(fs.readFileSync(file, 'utf8'));
    shared.repos.push({ id: 'docs', path: '../docs' });
    fs.writeFileSync(file, JSON.stringify(shared));
    expect(syncFromShared(api)).toMatchObject({ updated: true });
    expect(loadProject('sbh/app').repos.map((x) => x.id)).toEqual(['api', 'web', 'docs']);
    expect(docs).toBeTruthy();
  });

  it('finds a repo cloned elsewhere by its remote, and refuses one with another remote', () => {
    createProject('sbh/app', [api, web]);
    machine();
    // The teammate cloned web somewhere else and registered it in another project.
    const elsewhere = gitRepo(path.join(tmp('else-'), 'frontend'), 'git@github.com:org/web.git');
    fs.rmSync(web, { recursive: true, force: true });
    createProject('default/other', [elsewhere]);
    expect(syncFromShared(api)).toMatchObject({ created: true });
    expect(loadProject('sbh/app').repos[1]!.path).toBe(elsewhere);

    // A folder in the right place but from another remote doesn't count.
    machine();
    gitRepo(web, 'git@github.com:someone/else.git');
    const r = syncFromShared(api);
    expect(r.project).toBeNull();
    expect(r.missing).toEqual([{ id: 'web', remote: 'https://github.com/org/web.git', expected: web }]);
  });

  it('clones missing repos next to the primary when asked', () => {
    createProject('sbh/app', [api, web]);
    machine();
    fs.rmSync(web, { recursive: true, force: true });
    expect(syncFromShared(api).missing.map((m) => m.id)).toEqual(['web']);
    const cloned: string[] = [];
    const r = syncFromShared(api, {
      clone: true,
      gitClone: (remote, into) => {
        cloned.push(remote);
        gitRepo(into, remote);
      },
    });
    expect(cloned).toEqual(['https://github.com/org/web.git']);
    expect(r).toMatchObject({ created: true, cloned: ['web'], missing: [] });
  });

  it("won't overwrite your own project of the same name for another folder", () => {
    createProject('sbh/app', [api, web]);
    machine();
    createWorkspace('sbh');
    const mine = gitRepo(path.join(tmp('mine-'), 'mine'));
    createProject('sbh/app', [mine]);
    expect(() => syncFromShared(api)).toThrow(/already have a project sbh\/app/);
  });

  it('adding a repo updates the shared file', () => {
    createProject('sbh/app', [api]);
    addRepos('sbh/app', [web]);
    expect(readShared(api)!.repos.map((r) => r.id)).toEqual(['api', 'web']);
  });
});

describe('map staleness', () => {
  it('counts commits since the map was built', () => {
    const root = gitRepo(path.join(tmp('stale-'), 'r'));
    expect(mapCommitsBehind(root)).toBeNull();
    const sha = sh(root, 'rev-parse', 'HEAD');
    fs.mkdirSync(contextPaths(root).runsDir, { recursive: true });
    fs.writeFileSync(contextPaths(root).graph, JSON.stringify({ version: 1, indexedSha: sha, indexedAt: 'x', files: {} }));
    expect(mapCommitsBehind(root)).toBe(0);
    fs.writeFileSync(path.join(root, 'b.txt'), 'b');
    sh(root, 'add', '-A');
    sh(root, 'commit', '-q', '-m', 'two');
    expect(mapCommitsBehind(root)).toBe(1);
  });
});

describe('untrusted .cox/project.json', () => {
  const write = (root: string, repo: Record<string, unknown>) => {
    fs.mkdirSync(path.join(root, '.cox'), { recursive: true });
    fs.writeFileSync(sharedProjectFile(root), JSON.stringify({ version: 1, name: 'app', workspace: 'sbh', primary: 'api', repos: [{ id: 'api', path: '.' }, { id: 'web', ...repo }] }));
  };

  it('rejects a remote that git would read as an option or a command transport', () => {
    machine();
    const api = gitRepo(path.join(tmp('evil-'), 'api'));
    for (const remote of ['--upload-pack=touch /tmp/pwned', '-u', 'ext::sh -c touch% /tmp/pwned']) {
      write(api, { path: '../web', remote });
      expect(() => readShared(api)).toThrow(/safe git remote/);
    }
    for (const remote of ['https://github.com/org/web.git', 'ssh://git@github.com/org/web.git', 'git@github.com:org/web.git', '/srv/git/web.git']) {
      write(api, { path: '../web', remote });
      expect(readShared(api)!.repos[1]!.remote).toBe(remote);
    }
  });

  it('never clones to a path outside the folder next to the repo, and passes -- before the remote', () => {
    machine();
    const api = gitRepo(path.join(tmp('evil-'), 'api'));
    const calls: string[] = [];
    write(api, { path: '../../../.ssh/x', remote: 'https://github.com/org/web.git' });
    expect(() => syncFromShared(api, { clone: true, gitClone: (r) => calls.push(r) })).toThrow(/leaves the folder/);
    expect(calls).toEqual([]);

    write(api, { path: '../web', remote: 'https://github.com/org/web.git' });
    const r = syncFromShared(api, { clone: true, gitClone: (remote, into) => (calls.push(remote), gitRepo(into, remote)) });
    expect(calls).toEqual(['https://github.com/org/web.git']);
    expect(r.cloned).toEqual(['web']);
  });
});
