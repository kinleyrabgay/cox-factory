import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { decide, repoRootFor } from '../hooks/guard.mjs';
import { sessionContext } from '../hooks/session-start.mjs';
import { lint } from '../scripts/lint.mjs';
import { parseArgs } from '../skills/mode/risk.mjs';
import { buildOrder, discoverRepos, findWorkspace, readWorkspace, status, validateWorkspace } from '../skills/mode/workspace.mjs';

// These tests create real git repos; give a loaded machine room.
vi.setConfig({ testTimeout: 20_000 });

const PKG = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(PKG, p), 'utf8');
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

const BLUEPRINT = `stack: react
commands:
  test: npm test
surfaces:
  ui:
    kind: browser
generated: ["src/gql/**"]
protected:
  - package.json
git:
  base: develop
`;

/** A folder with an `api` repo on main, an `app` repo on a feature branch with a blueprint, and a workspace file. */
function workspace(json: unknown = { repos: [{ name: 'api', path: 'api', provides: 'GraphQL schema' }, { name: 'app', path: 'app', consumes: ['api'] }] }) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ws-')));
  for (const [name, branch] of [['api', 'main'], ['app', 'feat/x']]) {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    git(dir, 'init', '-q', '-b', branch);
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init');
  }
  fs.mkdirSync(path.join(root, 'app/.cox/blueprint'), { recursive: true });
  fs.writeFileSync(path.join(root, 'app/.cox/blueprint/blueprint.yaml'), BLUEPRINT);
  if (json !== null) {
    fs.mkdirSync(path.join(root, '.cox'));
    fs.writeFileSync(path.join(root, '.cox/workspace.json'), typeof json === 'string' ? json : JSON.stringify(json));
  }
  return root;
}

describe('workspace.json: reading and checking', () => {
  it('fills defaults and keeps valid repos', () => {
    const { repos, problems } = validateWorkspace({ repos: [{ name: 'api', path: './api/' }, { name: 'app', path: 'app', consumes: ['api', 'api'], mode: 'read-only' }] }, '/w');
    expect(problems).toEqual([]);
    expect(repos).toEqual([{ name: 'api', path: 'api', mode: 'build', consumes: [] }, { name: 'app', path: 'app', mode: 'read-only', consumes: ['api'] }]);
  });
  it('names each problem in words a person can act on', () => {
    const bad = (v: unknown) => validateWorkspace(v, '/w').problems.join('\n');
    expect(bad([])).toMatch(/`repos` list/);
    expect(bad({ repos: [] })).toMatch(/empty/);
    expect(bad({ repos: [{ name: 'API', path: 'api' }] })).toMatch(/lowercase/);
    expect(bad({ repos: [{ name: 'api', path: 'a' }, { name: 'api', path: 'b' }] })).toMatch(/duplicate name/);
    expect(bad({ repos: [{ name: 'a', path: 'x' }, { name: 'b', path: './x' }] })).toMatch(/same path as a/);
    expect(bad({ repos: [{ name: 'api', path: '../api' }] })).toMatch(/outside the workspace/);
    expect(bad({ repos: [{ name: 'api', path: '/etc' }] })).toMatch(/outside the workspace/);
    expect(bad({ repos: [{ name: 'api', path: 'api', mode: 'skip' }] })).toMatch(/build or read-only/);
    expect(bad({ repos: [{ name: 'app', path: 'app', consumes: ['api'] }] })).toMatch(/not a repo in this workspace/);
    expect(bad({ repos: [{ name: 'app', path: 'app', consumes: ['app'] }] })).toMatch(/consumes itself/);
    expect(bad({ repos: [{ name: 'app', path: 'app', consumes: 'api' }] })).toMatch(/list of repo names/);
  });
  it('orders providers before consumers and groups what can build together', () => {
    const repos = validateWorkspace({ repos: [{ name: 'app', path: 'app', consumes: ['api'] }, { name: 'admin', path: 'admin', consumes: ['api', 'auth'] }, { name: 'api', path: 'api', consumes: ['auth'] }, { name: 'auth', path: 'auth' }, { name: 'docs', path: 'docs' }] }, '/w').repos;
    expect(buildOrder(repos)).toEqual({ order: [['auth', 'docs'], ['api'], ['admin', 'app']], cycle: [] });
    // Only the touched repos: a provider outside the task counts as already built.
    expect(buildOrder(repos, ['app', 'admin']).order).toEqual([['admin', 'app']]);
    expect(buildOrder(repos, ['api', 'app']).order).toEqual([['api'], ['app']]);
  });
  it('reports a cycle instead of looping', () => {
    const repos = validateWorkspace({ repos: [{ name: 'a', path: 'a', consumes: ['b'] }, { name: 'b', path: 'b', consumes: ['a'] }, { name: 'c', path: 'c' }] }, '/w').repos;
    expect(buildOrder(repos)).toEqual({ order: [['c']], cycle: ['a', 'b'] });
    const root = workspace({ repos: [{ name: 'api', path: 'api', consumes: ['app'] }, { name: 'app', path: 'app', consumes: ['api'] }] });
    expect(readWorkspace(root)?.problems.join(' ')).toMatch(/cycle: api, app/);
  });
  it('a broken file is a problem, not a crash; no file is no workspace', () => {
    expect(readWorkspace(workspace('{ nope'))?.problems[0]).toMatch(/not valid JSON/);
    const none = workspace(null);
    expect(readWorkspace(none)).toBeUndefined();
    expect(findWorkspace(path.join(none, 'api'))).toBeUndefined();
    expect(status(none)).toEqual({ kind: 'none' });
  });
});

describe('workspace status: facts the Lead does not guess', () => {
  it('reports each repo: branch, base, clean or not, blueprint', () => {
    const root = workspace();
    const s = status(root);
    if (s.kind === 'none') throw new Error('expected a workspace');
    expect(s).toMatchObject({ kind: 'workspace', root, order: [['api'], ['app']], problems: [] });
    expect(s.repos[0]).toMatchObject({ name: 'api', abs: path.join(root, 'api'), git: true, branch: 'main', base: 'main', onBase: true, dirty: 0, blueprint: false });
    // app: on a feature branch, base from its own blueprint, one untracked folder (.cox).
    expect(s.repos[1]).toMatchObject({ name: 'app', branch: 'feat/x', base: 'develop', onBase: false, dirty: 1, blueprint: true });
  });
  it('knows when it is started inside one of the repos', () => {
    const root = workspace();
    fs.mkdirSync(path.join(root, 'app/src'));
    expect(status(path.join(root, 'app/src'))).toMatchObject({ kind: 'member', member: 'app', root });
    expect(findWorkspace(path.join(root, 'app/src'))).toBe(root);
  });
  it('flags a listed repo that is missing or not a git repo', () => {
    const root = workspace({ repos: [{ name: 'api', path: 'api' }, { name: 'gone', path: 'gone' }, { name: 'plain', path: 'plain' }] });
    fs.mkdirSync(path.join(root, 'plain'));
    const s = status(root);
    if (s.kind === 'none') throw new Error('expected a workspace');
    expect(s.problems).toEqual(['gone: folder "gone" does not exist.', 'plain: "plain" is not the root of a git repo.']);
  });
  it('discovers the git repos under a folder, skipping dependencies', () => {
    const root = workspace(null);
    fs.mkdirSync(path.join(root, 'services/billing'), { recursive: true });
    git(path.join(root, 'services/billing'), 'init', '-q');
    fs.mkdirSync(path.join(root, 'node_modules/pkg/.git'), { recursive: true });
    expect(discoverRepos(root).map((r) => r.path)).toEqual(['api', 'app', 'services/billing']);
  });
  it('runs as a script: JSON out, exit 1 on problems, --discover for setup', () => {
    const script = path.join(PKG, 'skills/mode/workspace.mjs');
    const ok = spawnSync('node', [script, workspace()], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).kind).toBe('workspace');
    const bad = spawnSync('node', [script, workspace({ repos: [{ name: 'x', path: 'missing' }] })], { encoding: 'utf8' });
    expect(bad.status).toBe(1);
    const found = JSON.parse(spawnSync('node', [script, '--discover', workspace(null)], { encoding: 'utf8' }).stdout);
    expect(found).toMatchObject({ isRepo: false, workspace: false });
    expect(found.repos).toHaveLength(2);
    expect(spawnSync('node', [script, '--nope'], { encoding: 'utf8' }).status).toBe(1);
  });
});

describe('guard in a workspace: rules come from the repo a call lands in', () => {
  const root = workspace();
  const bash = (command: string, cwd = root) => decide({ tool_name: 'Bash', tool_input: { command }, cwd }, root, '');
  const edit = (file: string) => decide({ tool_name: 'Edit', tool_input: { file_path: path.join(root, file), old_string: 'a', new_string: 'b' } }, root, '');

  it('finds the repo a path belongs to', () => {
    expect(repoRootFor(path.join(root, 'app/src/deep'), root)).toBe(path.join(root, 'app'));
    expect(repoRootFor(root, root)).toBe(root);
    expect(repoRootFor(path.join(root, 'notes'), root)).toBe(root);
    expect(repoRootFor('/somewhere/else', root)).toBe(root);
  });
  it('blocks a push from a repo that sits on its base branch, however the command gets there', () => {
    expect(bash('cd api && git push')).toHaveProperty('block');
    expect(bash('git -C api push')).toHaveProperty('block');
    expect(bash('git push', path.join(root, 'api'))).toHaveProperty('block');
    expect(bash('git -C app push')).toBeNull();
    expect(bash('cd app && git push -u origin feat/x')).toBeNull();
  });
  it("uses each repo's own base branch", () => {
    expect(bash('git -C app push origin develop')).toHaveProperty('block');
    expect(bash('git -C api push origin develop')).toBeNull();
  });
  it("enforces a repo's generated and protected paths only inside that repo", () => {
    expect(edit('app/src/gql/types.ts')).toHaveProperty('block');
    expect(edit('app/package.json')).toHaveProperty('ask');
    expect(edit('app/src/a.ts')).toBeNull();
    expect(edit('api/package.json')).toBeNull();
    expect(edit('api/src/gql/types.ts')).toBeNull();
  });
  it('asks before deleting a whole repo and never deletes a .git folder', () => {
    expect(bash('rm -rf api')).toHaveProperty('ask');
    expect(bash('rm -rf app/.git')).toHaveProperty('block');
    expect(bash('rm -rf app/dist')).toBeNull();
  });
  it('a single repo behaves as before', () => {
    const repo = path.join(root, 'app');
    const yaml = fs.readFileSync(path.join(repo, '.cox/blueprint/blueprint.yaml'), 'utf8');
    expect(decide({ tool_name: 'Edit', tool_input: { file_path: path.join(repo, 'src/gql/a.ts'), old_string: 'a', new_string: 'b' } }, repo, yaml)).toHaveProperty('block');
    expect(decide({ tool_name: 'Bash', tool_input: { command: 'git push' } }, repo, yaml)).toBeNull();
    expect(decide({ tool_name: 'Bash', tool_input: { command: 'git push origin develop' } }, repo, yaml)).toHaveProperty('block');
  });
});

describe('risk, lint and session start know about workspaces', () => {
  it('risk.mjs takes the repo to read', () => {
    expect(parseArgs([])).toEqual({});
    expect(parseArgs(['develop'])).toEqual({ base: 'develop' });
    expect(parseArgs(['--repo', 'api', 'develop'])).toEqual({ repo: 'api', base: 'develop' });
    expect(parseArgs(['abc123', '--repo=../app'])).toEqual({ repo: '../app', base: 'abc123' });
    expect(parseArgs(['--help'])).toEqual({ help: true });
    for (const bad of [['--repo'], ['--nope'], ['a', 'b']]) expect(parseArgs(bad), bad.join(' ')).toEqual({ bad: true });
  });
  it('risk.mjs reads the diff of the repo it is pointed at', () => {
    const root = workspace();
    const script = path.join(PKG, 'skills/mode/risk.mjs');
    fs.mkdirSync(path.join(root, 'api/src/auth'), { recursive: true });
    fs.writeFileSync(path.join(root, 'api/src/auth/login.ts'), 'export const x = 1;\n');
    const env = { ...process.env, CLAUDE_PROJECT_DIR: root };
    const r = spawnSync('node', [script, '--repo', path.join(root, 'api'), 'main'], { encoding: 'utf8', env });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ repo: path.join(root, 'api'), security: true, adversary: true, files: 1 });
    // From the workspace folder with no --repo there is no diff to read: say how to fix it.
    const none = spawnSync('node', [script], { encoding: 'utf8', env, cwd: root });
    expect(none.status).toBe(1);
    expect(none.stderr).toMatch(/--repo <path>/);
  });
  it('lint checks the workspace file and every repo in it', () => {
    const root = workspace({ repos: [{ name: 'api', path: 'api' }, { name: 'app', path: 'app', consumes: ['api'] }, { name: 'infra', path: 'infra', mode: 'read-only' }] });
    const issues = lint(root).map((i) => `${i.level} ${i.where}: ${i.message}`);
    expect(issues).toContain('error api/.cox/blueprint/blueprint.yaml: missing. Run /cox:setup in Claude Code.');
    expect(issues).toContain('error .cox/workspace.json: infra: folder "infra" does not exist.');
    expect(issues.some((i) => i.startsWith('warn app/.cox/blueprint/'))).toBe(true);
    // The workspace folder itself needs no blueprint.
    expect(issues.some((i) => i.includes(' .cox/blueprint/blueprint.yaml'))).toBe(false);
  });
  it('lint does not demand a blueprint from a read-only repo', () => {
    const root = workspace({ repos: [{ name: 'api', path: 'api', mode: 'read-only' }] });
    expect(lint(root)).toEqual([{ level: 'warn', where: 'api/.cox/blueprint/blueprint.yaml', message: 'missing. Run /cox:setup in Claude Code.' }]);
  });
  it('session start says what kind of folder this is', () => {
    const root = workspace();
    const top = sessionContext(root);
    expect(top).toContain('cox workspace: api (api), app (app)');
    expect(top).toContain('No blueprint yet in: api');
    expect(top).not.toContain('This repo has no .cox/blueprint/');
    const member = sessionContext(path.join(root, 'app'));
    expect(member).toContain(`belongs to the cox workspace at ${root}`);
    expect(member).toContain('This repo has a blueprint');
    expect(sessionContext(workspace(null))).toMatch(/holds 2 git repos \(api, app\)\. \/cox:setup here makes it a workspace/);
  });
});

describe('workspace wiring in the skills', () => {
  it('mode detects a workspace first and points at the reference', () => {
    const mode = read('skills/mode/SKILL.md');
    expect(mode).toContain('workspace.mjs');
    expect(mode).toContain('`references/workspace.md`');
    expect(fs.existsSync(path.join(PKG, 'skills/mode/references/workspace.md'))).toBe(true);
  });
  it('the reference keeps the rules that make several repos safe', () => {
    const ws = read('skills/mode/references/workspace.md');
    for (const part of ['Every repo keeps its own blueprint', 'Never create or switch a branch in any repo', 'A `read-only` repo is never written to', 'Contract first', '## Contract', 'never against a mock', 'Not proven end to end', 'One PR per touched repo', 'handoff-<repo>.md', '--repo <repo abs path>', 'One touched repo'])
      expect(ws, part).toContain(part);
  });
  it('workers, agents and method skills carry the workspace rules', () => {
    expect(read('skills/mode/worker.md')).toContain('One repo is yours');
    expect(read('skills/mode/references/delegation.md')).toContain('"Workspace run" lines');
    expect(read('skills/mode/references/fix-loop.md')).toContain('contract between repos');
    expect(read('skills/review/SKILL.md')).toMatch(/Contract: ✅ \| ❌/);
    for (const a of ['scout', 'planner', 'builder', 'qa', 'reviewer']) expect(read(`agents/cox-${a}.md`), a).toMatch(/workspace run|Workspace run/);
  });
  it('one setup command covers a repo and a workspace; lite stays in one repo', () => {
    const setup = read('skills/setup/SKILL.md');
    expect(setup).toContain('## 0. A repo or a workspace?');
    expect(setup).toContain('.cox/workspace.json');
    expect(setup).toContain('never guess from names');
    expect(fs.existsSync(path.join(PKG, 'skills/setup-workspace'))).toBe(false);
    expect(read('skills/lite/SKILL.md')).toContain('Lite works in one repo');
    expect(read('skills/tasks/SKILL.md')).toContain('In a workspace');
  });
  it('the workspace script stays self-contained, like risk.mjs', () => {
    const src = read('skills/mode/workspace.mjs');
    for (const m of src.matchAll(/from '([^']+)'/g)) expect(m[1], m[1]).toMatch(/^node:/);
    for (const m of read('hooks/guard.mjs').matchAll(/from '([^']+)'/g)) expect(m[1], m[1]).toMatch(/^node:/);
  });
});
