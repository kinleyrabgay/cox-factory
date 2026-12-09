import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPrompt, claudeArgs, codeLines, costBreakdown, parseClaudeJson, parseNumstat, renderReport, scopeCheck, scoreRun, summarize, UNATTENDED } from '../evals/lib.mjs';
import { changedSince, checkFixtures, loadTasks } from '../scripts/eval.mjs';

const PKG = path.resolve(__dirname, '..');
const task = { id: 't', prompt: 'Fix the Sunday report.', playbook: 'bug-fix', scope: ['src/**', 'test/**'], forbidden: ['src/legacy.js'] };

describe('eval scoring', () => {
  it('gives both arms the same task and stop point; only the factory goes through /cox:mode', () => {
    const base = buildPrompt(task, 'baseline');
    const fac = buildPrompt(task, 'factory');
    expect(base).toContain('Fix the Sunday report.');
    expect(base).toContain(UNATTENDED);
    expect(fac).toBe(`/cox:mode bug-fix ${base}`);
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
  it('reads stream-json runs and splits the cost by agent', () => {
    const ev = (o: object) => JSON.stringify(o);
    const usage = (input: number, output: number) => ({ input_tokens: input, output_tokens: output, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 });
    const out = [
      ev({ type: 'system', subtype: 'init' }),
      ev({ type: 'assistant', parent_tool_use_id: null, message: { id: 'm1', model: 'claude-opus-5-5', usage: usage(1000, 100), content: [{ type: 'tool_use', name: 'Agent', id: 't1', input: { subagent_type: 'cox-reviewer', description: 'review round 1' } }] } }),
      ev({ type: 'assistant', parent_tool_use_id: 't1', message: { id: 'm2', model: 'claude-opus-5-5', usage: usage(3000, 300), content: [] } }),
      ev({ type: 'assistant', parent_tool_use_id: 't1', message: { id: 'm2', model: 'claude-opus-5-5', usage: usage(3000, 300), content: [] } }),
      ev({ type: 'result', subtype: 'success', total_cost_usd: 0.4, duration_ms: 1000, num_turns: 2 }),
      ev({ type: 'result', subtype: 'success', total_cost_usd: 0.42, duration_ms: 500, num_turns: 1 }),
    ].join('\n');
    expect(claudeArgs({ id: 't', prompt: 'x' } as never, 'baseline', { pluginDir: '/p' })).toEqual(expect.arrayContaining(['--output-format', 'stream-json', '--verbose']));
    expect(parseClaudeJson(out)).toMatchObject({ ok: true, costUsd: 0.42, turns: 3 });
    const parts = costBreakdown(out, 0.42);
    expect(parts.map((p) => p.agent)).toEqual(['cox-reviewer: review round 1', 'main']);
    expect(parts[0]!.turns).toBe(1);
    expect(parts[0]!.usd + parts[1]!.usd).toBeCloseTo(0.42, 1);
    expect(renderReport([{ task: 't', arm: 'factory', run: 1, score: { passed: true, checkPassed: true, forbidden: 0, outOfScope: 0, costUsd: 0.42, minutes: 1, diffLines: 3 }, agents: parts }] as never)).toContain('## Where the money went');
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
  it('every task is fair: the hidden check fails at the start and passes with the reference solution', { timeout: 60_000, retry: 1 }, () => {
    for (const r of checkFixtures(tasks)) expect(r, r.id).toMatchObject({ failsBefore: true, passesAfter: true });
    // Eight real `node --test` runs and git setups. It failed twice in dozens of runs and never reproduced
    // under load, so it gets one retry; a real regression fails both attempts.
  });
});

describe('eval and install scripts: reviewed fixes', () => {
  it('a rename shows as its new path, not "old => new"', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-'));
    const g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, encoding: 'utf8' });
    g('init', '-q');
    fs.writeFileSync(path.join(d, 'old.js'), 'line1\nline2\nline3\nline4\n');
    g('add', '-A');
    g('commit', '-qm', 'i');
    const base = g('rev-parse', 'HEAD').trim();
    fs.renameSync(path.join(d, 'old.js'), path.join(d, 'new.js'));
    const paths = [...changedSince(d, base).files].sort();
    expect(paths).toEqual(['new.js', 'old.js']);
  });
  it('install stops on unparseable settings.json and writes nothing', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-'));
    fs.mkdirSync(path.join(d, '.claude'));
    fs.writeFileSync(path.join(d, '.claude/settings.json'), '{ "permissions": { "allow": [ // comment\n');
    const r = spawnSync(process.execPath, [path.join(PKG, 'scripts/install.mjs'), d], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not valid JSON/);
    expect(fs.readFileSync(path.join(d, '.claude/settings.json'), 'utf8')).toContain('// comment');
    expect(fs.existsSync(path.join(d, '.claude/skills'))).toBe(false);
  });
  it('install registers the hook in a new or valid settings.json', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-'));
    const r = spawnSync(process.execPath, [path.join(PKG, 'scripts/install.mjs'), d], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(fs.readFileSync(path.join(d, '.claude/settings.json'), 'utf8')).toContain('cox-guard.mjs');
  });
});
