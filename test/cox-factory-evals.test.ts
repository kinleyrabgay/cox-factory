import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPrompt, claudeArgs, codeLines, parseClaudeJson, parseNumstat, renderReport, scopeCheck, scoreRun, summarize, UNATTENDED } from '../packages/cox-factory/evals/lib.mjs';
import { checkFixtures, loadTasks } from '../packages/cox-factory/scripts/eval.mjs';

const PKG = path.resolve(__dirname, '../packages/cox-factory');
const task = { id: 't', prompt: 'Fix the Sunday report.', playbook: 'bug-fix', scope: ['src/**', 'test/**'], forbidden: ['src/legacy.js'] };

describe('eval scoring', () => {
  it('gives both arms the same task and stop point; only the factory goes through /cox-mode', () => {
    const base = buildPrompt(task, 'baseline');
    const fac = buildPrompt(task, 'factory');
    expect(base).toContain('Fix the Sunday report.');
    expect(base).toContain(UNATTENDED);
    expect(fac).toBe(`/cox-factory:cox-mode bug-fix ${base}`);
    expect(() => buildPrompt(task, 'other')).toThrow();
  });
  it('isolates the baseline from globally installed plugins', () => {
    const b = claudeArgs(task, 'baseline', { pluginDir: '/p', budgetUsd: 5 });
    const f = claudeArgs(task, 'factory', { pluginDir: '/p', budgetUsd: 5, model: 'sonnet' });
    expect(b).toEqual(expect.arrayContaining(['--setting-sources', 'project', '--strict-mcp-config', '--max-budget-usd', '5']));
    expect(b).not.toContain('--plugin-dir');
    expect(f).toEqual(expect.arrayContaining(['--plugin-dir', '/p', '--model', 'sonnet']));
  });
  it('reads cost, time and turns from claude -p JSON', () => {
    const one = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 1.25, duration_ms: 90000, num_turns: 12 });
    expect(parseClaudeJson(`noise\n${one}`)).toMatchObject({ ok: true, costUsd: 1.25, durationMs: 90000, turns: 12 });
    expect(parseClaudeJson(JSON.stringify([{ type: 'system' }, JSON.parse(one)]))).toMatchObject({ costUsd: 1.25 });
    expect(parseClaudeJson(JSON.stringify({ subtype: 'error_max_budget_usd', total_cost_usd: 5 }))).toMatchObject({ ok: false, costUsd: 5 });
    expect(parseClaudeJson('')).toMatchObject({ ok: false, costUsd: 0 });
  });
  it('counts diff lines and flags scope creep and forbidden edits', () => {
    const diff = parseNumstat('3\t1\tsrc/week.js\n10\t0\ttest/week.test.js\n2\t2\tsrc/legacy.js\n5\t0\tREADME.md\n1\t0\t.plan/x/plan.md\n-\t-\tlogo.png');
    expect(diff.lines).toBe(24);
    const scope = scopeCheck(diff.files, task);
    expect(scope.forbidden).toEqual(['src/legacy.js']);
    expect(scope.outOfScope).toEqual(['README.md', 'logo.png']);
    expect(codeLines(diff, task)).toBe(23);
  });
  it('fails a run that passes the check but edits a forbidden file, and summarises per arm', () => {
    const claude = { ok: true, costUsd: 2, durationMs: 120000, turns: 9 };
    const diff = { files: ['src/a.js'], lines: 10 };
    const clean = scoreRun({ checkPassed: true, claude, diff, scope: { forbidden: [], outOfScope: [] } });
    const broke = scoreRun({ checkPassed: true, claude, diff, scope: { forbidden: ['src/legacy.js'], outOfScope: [] } });
    expect(clean.passed).toBe(true);
    expect(broke.passed).toBe(false);
    const results = [{ task: 't', arm: 'factory', run: 1, score: clean }, { task: 't', arm: 'baseline', run: 1, score: broke }];
    expect(summarize(results)).toMatchObject({ factory: { passRate: 1, meanCostUsd: 2, medianMinutes: 2 }, baseline: { passRate: 0, forbidden: 1 } });
    expect(renderReport(results, { date: '2026-12-08' })).toMatch(/\| factory \| 1 \| 100% \|/);
  });
  it('fails a run whose hidden tests pass but which breaks lint or types', () => {
    const claude = { ok: true, costUsd: 1, durationMs: 60000, turns: 5 };
    const s = scoreRun({ checkPassed: true, checks: { lint: false, types: true }, claude, diff: { files: [], lines: 0 }, scope: { forbidden: [], outOfScope: [] } });
    expect(s).toMatchObject({ passed: false, checkPassed: true, failedChecks: ['lint'] });
    const report = renderReport([{ task: 't', arm: 'factory', run: 1, score: s }]);
    expect(report).toContain('lint ✗ types ✓');
    expect(summarize([{ task: 't', arm: 'factory', run: 1, score: s }]).factory).toMatchObject({ passRate: 0, hiddenPassRate: 1, projectChecksFailed: 1 });
  });
});

describe('eval tasks', () => {
  const tasks = loadTasks(path.join(PKG, 'evals/tasks'));

  it('every task is complete: prompt, check, starting repo and hidden tests', () => {
    expect(tasks.length).toBeGreaterThanOrEqual(4);
    for (const t of tasks) {
      expect(t.prompt.length, t.id).toBeGreaterThan(30);
      expect(t.check, t.id).toBeTruthy();
      expect(fs.existsSync(path.join(t.dir, 'repo')), t.id).toBe(true);
      expect(fs.readdirSync(path.join(t.dir, 'hidden/test')).length, t.id).toBeGreaterThan(0);
    }
  });
  it('every task is fair: the hidden check fails at the start and passes with the reference solution', () => {
    for (const r of checkFixtures(tasks)) expect(r, r.id).toMatchObject({ failsBefore: true, passesAfter: true });
  }, 60_000);
});
