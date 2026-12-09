import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assess, MONEY_PATTERNS, parseDiff, readList } from '../packages/cox-factory/skills/cox-mode/risk.mjs';

const f = (path: string, added: string[] = ['x'], removedLines: string[] = []) => ({ path, added, removed: removedLines.length, removedLines });

describe('risk.mjs: passes decided from the diff', () => {
  it('a small pure fix takes the fast lane with no extra passes', () => {
    const r = assess([f('libs/orders/services/order-bl.ts', ['return Math.floor(days / DAYS_PER_MONTH);']), f('libs/orders/services/order-bl.spec.ts', ['[30, 1],'])]);
    expect(r).toMatchObject({ security: false, adversary: false, fastLane: true, files: 2 });
  });
  it('money logic in added or removed lines needs the adversary pass and leaves the fast lane', () => {
    expect(assess([f('src/termination.ts', ['const etfFee = months * mrc;'])])).toMatchObject({ adversary: true, security: true, fastLane: false });
    expect(assess([f('src/billing.constant.ts', [], ['export const LATE_FEE_GRACE_DAYS = 15;'])])).toMatchObject({ adversary: true });
  });
  it('does not mistake ordinary words for money', () => {
    for (const s of ['feedback', 'totalCount', 'coffee', 'remainingMonths(days)']) expect(MONEY_PATTERNS.test(s), s).toBe(false);
    for (const s of ['price', 'etfFee', 'MRC', 'TAX_RATE', 'invoiceId']) expect(MONEY_PATTERNS.test(s), s).toBe(true);
  });
  it('security paths and risky code need the security pass, tests do not', () => {
    expect(assess([f('src/routes/files.ts')]).security).toBe(true);
    expect(assess([f('package.json')]).security).toBe(true);
    expect(assess([f('src/view.ts', ['el.innerHTML = html'])]).security).toBe(true);
    expect(assess([f('src/view.spec.ts', ['el.innerHTML = html'])]).security).toBe(false);
    expect(assess([f('src/a.ts', ['const t = inject(InjectionToken)'])]).security).toBe(false);
  });
  it('blueprint paths add to the built-in ones', () => {
    const yaml = 'security_paths:\n  - libs/**/graphql/**\nhigh_risk_paths: ["libs/features/case/**"]\n';
    expect(assess([f('libs/x/graphql/q.ts')], yaml).security).toBe(true);
    expect(assess([f('libs/features/case/a.ts')], yaml).adversary).toBe(true);
  });
  it('too many files or lines leaves the fast lane; plan notes do not count', () => {
    expect(assess(Array.from({ length: 5 }, (_, i) => f(`src/f${i}.ts`))).fastLane).toBe(false);
    expect(assess([f('src/a.ts', Array.from({ length: 90 }, () => 'x'))]).fastLane).toBe(false);
    expect(assess([f('src/a.ts'), f('.plans/x/plan.md', Array.from({ length: 200 }, () => 'note'))]).files).toBe(1);
  });
  it('plan notes, docs and snapshots do not count toward lines', () => {
    const r = assess([f('src/a.ts', ['x', 'y']), f('.plan/x/plan.md', Array.from({ length: 200 }, () => 'n')), f('README.md', Array.from({ length: 50 }, () => 'n')), f('src/__snapshots__/a.snap', Array.from({ length: 300 }, () => 'n'))]);
    expect(r).toMatchObject({ lines: 2, fastLane: true, lite: true });
  });
  it('lite fits a modal and its wiring, not bigger or risky work', () => {
    const modal = [...Array.from({ length: 9 }, (_, i) => f(`libs/case/src/m${i}.ts`, Array.from({ length: 30 }, () => 'x')))];
    expect(assess(modal)).toMatchObject({ fastLane: false, lite: true });
    expect(assess(Array.from({ length: 13 }, (_, i) => f(`src/f${i}.ts`))).lite).toBe(false);
    expect(assess([f('src/a.ts', Array.from({ length: 401 }, () => 'x'))]).lite).toBe(false);
    expect(assess([f('src/termination.ts', ['const etfFee = months * mrc;'])]).lite).toBe(false);
  });
  it('parses a unified=0 diff', () => {
    const d = parseDiff('diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n-old\n+new\n+more\n');
    expect(d).toEqual([{ path: 'src/a.ts', added: ['new', 'more'], removed: 1, removedLines: ['old'] }]);
  });
});

const RISK = path.resolve(__dirname, '../packages/cox-factory/skills/cox-mode/risk.mjs');
const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' });
const repo = (branch: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'risk-'));
  g(d, 'init', '-q', '-b', branch);
  fs.mkdirSync(path.join(d, 'src/auth'), { recursive: true });
  fs.writeFileSync(path.join(d, 'src/auth/login.ts'), 'export const a = 1;\n');
  g(d, 'add', '-A');
  g(d, 'commit', '-qm', 'init');
  return d;
};
const run = (cwd: string, ...a: string[]) => spawnSync(process.execPath, [RISK, ...a], { cwd, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: cwd } });

describe('risk.mjs: reviewed fixes', () => {
  it('a delete-only diff still counts the file and its path', () => {
    const d = parseDiff('diff --git a/src/auth/login.ts b/src/auth/login.ts\ndeleted file mode 100644\n--- a/src/auth/login.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export const a = 1;\n');
    expect(d).toEqual([{ path: 'src/auth/login.ts', added: [], removed: 1, removedLines: ['export const a = 1;'] }]);
    expect(assess(d)).toMatchObject({ files: 1, security: true });
  });
  it('removed lines that look like headers are still counted', () => {
    const d = parseDiff('diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1 +1 @@\n--- comment\n+++ other\n');
    expect(d[0]).toMatchObject({ removed: 1, added: ['++ other'] });
  });
  it('block lists need no indented dashes; brace globs survive inline lists', () => {
    expect(readList('security_paths:\n- a.ts\n', 'security_paths')).toEqual(['a.ts']);
    const yaml = 'security_paths: ["src/**/*.{ts,tsx}"]\n';
    expect(readList(yaml, 'security_paths')).toEqual(['src/**/*.{ts,tsx}']);
    expect(assess([f('src/x/y.tsx')], yaml).reasons.security).toContain('src/x/y.tsx: security path');
  });
  it('deleting src/auth/login.ts in a real repo is flagged', () => {
    const d = repo('main');
    g(d, 'rm', '-q', 'src/auth/login.ts');
    const r = run(d, 'main');
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ files: 1, security: true });
  });
  it('a new dotfile keeps its leading dot', () => {
    const d = repo('main');
    fs.mkdirSync(path.join(d, '.github/workflows'), { recursive: true });
    fs.writeFileSync(path.join(d, '.github/workflows/x.yml'), 'a: 1\n');
    const out = JSON.parse(run(d, 'main').stdout);
    expect(out.reasons.security).toContain('.github/workflows/x.yml: security path');
  });
  it('a missing base fails loudly instead of reporting an empty diff', () => {
    const d = repo('trunk');
    const r = run(d, 'nope');
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/git merge-base/);
    expect(r.stdout).toBe('');
  });
  it('falls back to origin/<base> when the local base is missing', () => {
    const origin = repo('main');
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'risk-clone-'));
    g(d, 'clone', '-q', origin, '.');
    g(d, 'checkout', '-q', '-b', 'feat');
    g(d, 'branch', '-D', 'main');
    fs.writeFileSync(path.join(d, 'a.ts'), 'x\n');
    const r = run(d);
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ files: 1 });
  });
});
