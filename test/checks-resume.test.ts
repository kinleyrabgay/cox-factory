import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expandFiles, findReusable, parseArgs, planChecks, readCommands, runChecks, treeId } from '../skills/mode/checks.mjs';
import { doneTasks, nextStep, parsePlan, parseTiming, summaryLines, unfinished } from '../skills/mode/resume.mjs';
import { sessionContext } from '../hooks/session-start.mjs';

vi.setConfig({ testTimeout: 30_000 });

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => fs.readFileSync(path.join(PKG, p), 'utf8');
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
const write = (root: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };

/** A git repo with a blueprint whose commands append their name to ran.log (ignored, so it is not "code"). */
function repo(commands: string) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-checks-')));
  dirs.push(root);
  git(root, 'init', '-q', '-b', 'main');
  write(root, '.gitignore', 'ran.log\n');
  write(root, '.cox/blueprint/blueprint.yaml', `stack: generic\ncommands:\n${commands}surfaces:\n  cli:\n    kind: cli\ngit:\n  base: main\n`);
  write(root, 'src/a.js', 'export const a = 1;\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'init');
  return root;
}
const ran = (root: string) => { try { return fs.readFileSync(path.join(root, 'ran.log'), 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
const STD = '  lint: echo lint >> ran.log\n  types: echo types >> ran.log\n  test: echo test >> ran.log\n  build: echo build >> ran.log\n';

describe('checks.mjs: reading the blueprint', () => {
  it('reads the commands block, dropping comments and quotes, and the one-line form', () => {
    const c = readCommands('stack: x\ncommands:\n  lint: "pnpm lint"   # fast\n  test: pnpm nx run app:test\n  nested:\n    deep: no\nsurfaces:\n  ui: 1\n');
    expect(c).toMatchObject({ lint: 'pnpm lint', test: 'pnpm nx run app:test' });
    expect(c.deep).toBeUndefined();
    expect(c.ui).toBeUndefined();
    expect(readCommands('commands: { lint: "yarn nx affected -t lint", test: yarn test }\n')).toEqual({ lint: 'yarn nx affected -t lint', test: 'yarn test' });
    expect(readCommands('stack: x\n')).toEqual({});
  });
  it('the full set is lint, types, test, build; the fast set prefers *_fast and has no build unless asked', () => {
    const c = { lint: 'L', types: 'T', test: 'slow', test_fast: 'quick {files}', build: 'B', dev: 'D' };
    expect(planChecks(c).map((p) => p.cmd)).toEqual(['L', 'T', 'slow', 'B']);
    expect(planChecks(c, 'fast').map((p) => p.cmd)).toEqual(['L', 'T', 'quick {files}']);
    expect(planChecks({ ...c, build_fast: 'b2', lint_fast: 'skip' }, 'fast').map((p) => p.cmd)).toEqual(['T', 'quick {files}', 'b2']);
    expect(planChecks(c, 'full', ['test']).map((p) => p.name)).toEqual(['test']);
  });
  it('{files} becomes the quoted changed files, and a command with no files to run on is skipped', () => {
    expect(expandFiles('vitest related {files}', ['a b.ts', "it's.ts"])).toBe(`vitest related 'a b.ts' 'it'\\''s.ts'`);
    expect(expandFiles('vitest related {files}', [])).toBeNull();
    expect(expandFiles('pnpm test', [])).toBe('pnpm test');
  });
  it('parses its arguments and rejects unknown ones', () => {
    expect(parseArgs(['--set', 'fast', '--repo', 'api', '--out', 'x.txt', '--fresh'])).toEqual({ set: 'fast', repo: 'api', out: 'x.txt', fresh: true });
    expect(parseArgs(['--set', 'slow']).bad).toBe(true);
    expect(parseArgs(['--only', 'lint,nope']).bad).toBe(true);
    expect(parseArgs(['--wat']).bad).toBe(true);
  });
});

describe('checks.mjs: once per state of the code', () => {
  it('a second run on the same code runs nothing; an edited file runs everything again', () => {
    const root = repo(STD);
    const first = runChecks(root);
    expect(first).toMatchObject({ green: true, ran: 4, reused: 0 });
    const second = runChecks(root);
    expect(second).toMatchObject({ green: true, ran: 0, reused: 4 });
    expect(ran(root)).toHaveLength(4);
    write(root, 'src/a.js', 'export const a = 2;\n');
    expect(runChecks(root)).toMatchObject({ ran: 4, reused: 0 });
  });
  it('committing, and writing in .plans/, do not change the code id; a new untracked file does', () => {
    const root = repo(STD);
    write(root, 'src/b.js', 'export const b = 1;\n');
    const id = treeId(root);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    write(root, '.plans/x/plan.md', '# plan\n');
    write(root, '.plans/x/evidence/checks.txt', 'log\n');
    expect(treeId(root)).toBe(id);
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'task 1');
    expect(treeId(root)).toBe(id);
    write(root, 'src/c.js', 'export const c = 1;\n');
    expect(treeId(root)).not.toBe(id);
  });
  it('leaves the index and the working tree alone', () => {
    const root = repo(STD);
    write(root, 'src/new.js', 'x\n');
    const before = git(root, 'status', '--porcelain');
    treeId(root);
    runChecks(root, { only: ['lint'] });
    expect(git(root, 'status', '--porcelain')).toBe(before);
    expect(before).toContain('?? src/new.js');
  });
  it('the fast set shares results with the full set: only what was not run yet runs', () => {
    const root = repo(STD);
    expect(runChecks(root, { set: 'fast' })).toMatchObject({ ran: 3 });
    const full = runChecks(root);
    expect(full.results.map((r) => r.status)).toEqual(['reused', 'reused', 'reused', 'pass']);
    expect(ran(root)).toEqual(['lint', 'types', 'test', 'build']);
  });
  it('a failing command is reported with the end of its output, keeps the others running, and is never reused', () => {
    const root = repo('  lint: echo lint >> ran.log\n  test: sh -c "echo boom-line; exit 3"\n  build: echo build >> ran.log\n');
    const out = path.join(root, '.plans/x/evidence/checks.txt');
    const r = runChecks(root, { out });
    expect(r.green).toBe(false);
    expect(r.results.map((x) => x.status)).toEqual(['pass', 'fail', 'pass']);
    expect(r.results[1]).toMatchObject({ exit: 3 });
    expect(r.results[1].tail).toContain('boom-line');
    expect(fs.readFileSync(out, 'utf8')).toMatch(/## test: .* → FAIL \(exit 3\)/);
    const again = runChecks(root, { out });
    expect(again.results.map((x) => x.status)).toEqual(['reused', 'fail', 'reused']);
    expect(fs.readFileSync(out, 'utf8')).toContain('reused: passed at');
  });
  it('--fresh and an old result both run again', () => {
    const root = repo(STD);
    runChecks(root, { only: ['lint'] });
    expect(runChecks(root, { only: ['lint'], fresh: true })).toMatchObject({ ran: 1 });
    expect(runChecks(root, { only: ['lint'], now: Date.now() + 5 * 60 * 60_000 })).toMatchObject({ ran: 1, reused: 0 });
    const e = { tree: 't', cmd: 'c', cwd: '/r', exit: 0, seconds: 1, at: new Date(1_000_000).toISOString() };
    expect(findReusable([e], { tree: 't', cmd: 'c', cwd: '/r' }, 1_000_000 + 60_000)).toBe(e);
    expect(findReusable([e], { tree: 't', cmd: 'other', cwd: '/r' }, 1_000_000)).toBeUndefined();
    expect(findReusable([{ ...e, exit: 1 }], { tree: 't', cmd: 'c', cwd: '/r' }, 1_000_000)).toBeUndefined();
    expect(findReusable([e], { tree: null, cmd: 'c', cwd: '/r' }, 1_000_000)).toBeUndefined();
  });
  it('a command that rewrites files does not leave a reusable result', () => {
    const root = repo('  lint: echo fixed >> src/a.js\n');
    expect(runChecks(root).note).toMatch(/changed files/);
    expect(runChecks(root)).toMatchObject({ ran: 1, reused: 0 });
  });
  it('{files} runs on the files changed since the base, and is skipped when there are none', () => {
    const root = repo('  test: echo full >> ran.log\n  test_fast: echo {files} >> ran.log\n');
    expect(runChecks(root, { set: 'fast' }).results[0]).toMatchObject({ status: 'skipped' });
    write(root, 'src/b.js', 'x\n');
    write(root, '.plans/x/plan.md', 'p\n');
    expect(runChecks(root, { set: 'fast' }).results[0]).toMatchObject({ status: 'pass', cmd: "echo 'src/b.js' >> ran.log" });
  });
  it('the command line prints JSON and exits 0 green, 1 red, 2 with nothing to run', () => {
    const script = path.join(PKG, 'skills/mode/checks.mjs');
    const root = repo('  lint: echo ok\n');
    const ok = spawnSync('node', [script, '--repo', root], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout)).toMatchObject({ green: true, set: 'full' });
    const red = repo('  lint: exit 1\n');
    expect(spawnSync('node', [script, '--repo', red], { encoding: 'utf8' }).status).toBe(1);
    const empty = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-none-')));
    dirs.push(empty);
    const none = spawnSync('node', [script, '--repo', empty], { encoding: 'utf8' });
    expect(none.status).toBe(2);
    expect(JSON.parse(none.stdout).note).toMatch(/No \.cox\/blueprint/);
    expect(spawnSync('node', [script, '--tree', '--repo', root], { encoding: 'utf8' }).stdout.trim()).toMatch(/^[0-9a-f]{16}$/);
  });
});

const PLAN = (status: string, base: string) => `# Plan: bulk price import

Issue: #840 · Playbook: feature · Complexity: M · Areas: pricing
Base: feat/840@${base} · Status: ${status}

## Goal

Import prices.

## Waves

| Wave | Task (phase) | Files | Needs | Review |
|------|--------------|-------|-------|--------|
| 1 | 1 | \`src/model.ts\` | none | task — lands the data shape |
| 2 | 2 | \`src/a.ts\`, \`src/a.test.ts\` | task 1 | final |
| 2 | 3 | \`src/b.ts\` | task 1 | final |

Why this split: model first.

## Test cases

| ID | AC | Level | Case | Expected | Proven by | Status |
|----|----|-------|------|----------|-----------|--------|
| TC1 | 1 | unit | a | b | \`src/a.test.ts\` | pass |
| TC2 | 2 | manual | a | b | | todo |

Status: \`todo\` → \`pass\` | \`fail\` | \`manual-pending\`.
`;

describe('resume.mjs: reading a plan folder', () => {
  it('reads status, base, waves and test case counts from plan.md', () => {
    const p = parsePlan(PLAN('building', 'abc1234'));
    expect(p).toMatchObject({ kind: 'full', status: 'building', playbook: 'feature', base: 'abc1234', baseBranch: 'feat/840' });
    expect(p.waves).toEqual([
      { wave: 1, task: '1', files: ['src/model.ts'], review: 'task' },
      { wave: 2, task: '2', files: ['src/a.ts', 'src/a.test.ts'], review: 'final' },
      { wave: 2, task: '3', files: ['src/b.ts'], review: 'final' },
    ]);
    expect(p.cases).toEqual({ total: 2, pass: 1, todo: 1 });
    expect(parsePlan('# x\nGoal: g · Smallest change: s\nMode: cox:lite · rounds 1\nBase: 0123abc\n')).toMatchObject({ kind: 'lite', base: '0123abc' });
    expect(parsePlan('# Fix: x\nGoal: g · Base: 0123abc · Playbook: bug-fix · fast lane\n').kind).toBe('fast-lane');
  });
  it('reads completed tasks from the ledger and open stages from timing.txt', () => {
    expect(doneTasks('## Ledger\nRuling: x — y — z\nTask 1: complete (commits abc1234..def5678, review clean)\nTask 2: complete (commits def5678..0a0a0a0, final review)\nTask 3: started\n')).toEqual([
      { task: '1', from: 'abc1234', to: 'def5678' }, { task: '2', from: 'def5678', to: '0a0a0a0' },
    ]);
    const t = parseTiming('2026-01-01T00:00:00Z scout start\n2026-01-01T00:01:00Z scout end\n2026-01-01T00:02:00Z build start\n');
    expect(t.open).toEqual(['build']);
    expect(t.last).toMatchObject({ stage: 'build', edge: 'start' });
  });
  it('names the next step: approval, the first wave with open tasks, verify, ship', () => {
    const base = { files: ['plan.md'], evidence: [], dirty: [], timing: parseTiming(''), done: [] as { task: string }[] };
    expect(nextStep({ ...base, plan: parsePlan(PLAN('planning', 'abc1234')) }).stage).toBe('approve');
    const building = parsePlan(PLAN('building', 'abc1234'));
    expect(nextStep({ ...base, plan: building })).toMatchObject({ stage: 'build', wave: 1, tasks: ['1'] });
    const mid = nextStep({ ...base, plan: building, done: [{ task: '1' }, { task: '3' }], dirty: ['src/a.ts'] });
    expect(mid).toMatchObject({ stage: 'build', wave: 2, tasks: ['2'] });
    expect(mid.next).toMatch(/1 changed file\(s\) are not committed/);
    const all = [{ task: '1' }, { task: '2' }, { task: '3' }];
    expect(nextStep({ ...base, plan: building, done: all }).stage).toBe('verify');
    expect(nextStep({ ...base, plan: building, done: all, timing: parseTiming('t ship start\n') }).stage).toBe('ship');
    expect(nextStep({ ...base, plan: undefined }).stage).toBe('intake');
    const lite = parsePlan('# x\nMode: cox:lite · rounds 1\nBase: 0123abc\n');
    expect(nextStep({ ...base, plan: lite }).stage).toBe('build');
    expect(nextStep({ ...base, plan: lite, evidence: ['checks.txt', 'red.txt'] }).stage).toBe('risk');
    expect(nextStep({ ...base, plan: lite, evidence: ['checks.txt', 'risk.json', 'diff.patch'] }).stage).toBe('review');
  });
});

describe('resume.mjs: which runs are unfinished', () => {
  function project() {
    const root = repo(STD);
    git(root, 'checkout', '-q', '-b', 'feat/840');
    return root;
  }
  it('no .plans folder means no runs', () => {
    const root = project();
    expect(unfinished(root)).toMatchObject({ runs: [] });
  });
  it('lists a run that is building, with its wave, and drops it once shipped', () => {
    const root = project();
    const base = git(root, 'rev-parse', '--short', 'HEAD').trim();
    write(root, '.plans/840-import/plan.md', PLAN('building', base));
    write(root, '.plans/840-import/.agent-copy.md', PLAN('building', base));
    write(root, '.plans/840-import/decisions.md', `## Ledger\nTask 1: complete (commits ${base}..${base}, review clean)\n`);
    write(root, 'src/model.ts', 'export type M = 1;\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'feat: model');
    write(root, 'src/a.ts', 'half done\n');
    const u = unfinished(root);
    expect(u.git).toMatchObject({ branch: 'feat/840', dirty: ['src/a.ts'] });
    expect(u.runs).toHaveLength(1);
    expect(u.runs[0]).toMatchObject({ slug: '840-import', stage: 'build', wave: 2, tasks: ['2', '3'], edited: false, commitsSinceBase: 1 });
    expect(summaryLines(root)).toEqual(['.plans/840-import (building, at build wave 2)']);
    expect(sessionContext(root)).toMatch(/Unfinished cox run: \.plans\/840-import .*\/cox:mode continue/);

    write(root, '.plans/840-import/plan.md', PLAN('shipped', base));
    expect(unfinished(root).runs).toEqual([]);
    expect(sessionContext(root)).not.toMatch(/Unfinished cox run/);
  });
  it('sees the person\'s edit to plan.md', () => {
    const root = project();
    write(root, '.plans/x/plan.md', PLAN('approved', 'abc1234') + '\nplease also do Y\n');
    write(root, '.plans/x/.agent-copy.md', PLAN('approved', 'abc1234'));
    expect(unfinished(root).runs[0]).toMatchObject({ edited: true, stage: 'build' });
  });
  it('ignores plan folders merged earlier and old runs whose timing ended with ship', () => {
    const root = repo(STD);
    write(root, '.plans/old/plan.md', PLAN('building', 'abc1234'));
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'old run, merged long ago');
    git(root, 'checkout', '-q', '-b', 'feat/new');
    expect(unfinished(root).runs).toEqual([]);
    write(root, '.plans/done/plan.md', PLAN('building', 'abc1234'));
    write(root, '.plans/done/evidence/timing.txt', 't build start\nt build end\nt ship start\nt ship end\n');
    expect(unfinished(root).runs).toEqual([]);
  });
  it('lists a lite run only while its folder is uncommitted', () => {
    const root = project();
    write(root, '.plans/tooltip/plan.md', '# Tooltip\nGoal: g · Smallest change: s\nMode: cox:lite · rounds 1\nBase: 0123abc\n');
    expect(unfinished(root).runs[0]).toMatchObject({ slug: 'tooltip', stage: 'build' });
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'feat: tooltip');
    expect(unfinished(root).runs).toEqual([]);
  });
  it('works in a folder that is not a git repo (a workspace folder)', () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ws-')));
    dirs.push(root);
    write(root, '.plans/x/plan.md', PLAN('building', 'abc1234'));
    const u = unfinished(root);
    expect(u.git).toBeNull();
    expect(u.runs[0]).toMatchObject({ stage: 'build', wave: 1, dirty: null });
    const cli = spawnSync('node', [path.join(PKG, 'skills/mode/resume.mjs'), root], { encoding: 'utf8' });
    expect(cli.status).toBe(0);
    expect(JSON.parse(cli.stdout).runs).toHaveLength(1);
  });
});

describe('skills: checks, resume and the short cycle are wired in', () => {
  it('the mode skill runs resume.mjs and checks.mjs and routes small work to lite', () => {
    const mode = read('skills/mode/SKILL.md');
    expect(mode).toContain('resume.mjs');
    expect(mode).toContain('references/resume.md');
    expect(mode).toContain('checks.mjs');
    expect(mode).toMatch(/Small and clear work takes the short cycle/);
    expect(mode).toMatch(/In doubt on any of them, run the full pipeline/);
    expect(mode).toContain('`Status:` line');
  });
  it('every place that ran the blueprint commands now goes through checks.mjs', () => {
    for (const f of ['skills/mode/references/delegation.md', 'skills/mode/references/fix-loop.md', 'skills/mode/references/pr-body.md', 'skills/mode/references/workspace.md', 'skills/mode/playbooks/bug-fix.md', 'skills/lite/SKILL.md', 'skills/build-slice/SKILL.md', 'skills/prove/SKILL.md'])
      expect(read(f), f).toContain('checks.mjs');
    expect(read('skills/mode/references/pr-body.md')).toContain('Never ship red');
    expect(read('skills/mode/references/evidence.md')).toMatch(/reused.*counts as fresh/);
  });
  it('resume rules protect finished work and half-done work alike', () => {
    const r = read('skills/mode/references/resume.md');
    expect(r).toContain('Never build it again');
    expect(r).toContain('An earlier builder was interrupted');
    expect(r).toMatch(/never `git checkout`, `restore` or `stash`/);
    expect(fs.existsSync(path.join(PKG, 'skills/mode/checks.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(PKG, 'skills/mode/resume.mjs'))).toBe(true);
  });
  it('the scripts import nothing from the plugin, so a copied skill folder still works', () => {
    for (const f of ['skills/mode/checks.mjs', 'skills/mode/resume.mjs'])
      for (const m of read(f).matchAll(/from '([^']+)'/g)) expect(m[1], f).toMatch(/^node:/);
  });
});
