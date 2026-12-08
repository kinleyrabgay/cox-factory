import { describe, expect, it } from 'vitest';
import { auditText, byPrefix, findingsText, insightsText, parseScenarios, sinceIso, usageRollup, usageText, usd } from '../src/cli/commands/oversight.js';
import { flatten, redactConfig, resolveStdinValues, serversText, settingsText, transportFromFlags, transportLine } from '../src/cli/commands/settings.js';
import type { Insights, LedgerEntry, McpSnapshot, SecurityFinding } from '../src/shared/types/index.js';

const ledger = (over: Partial<LedgerEntry>): LedgerEntry =>
  ({ id: 'r', ts: '2026-12-01T10:00:00Z', startedAt: '2026-12-01T09:59:00Z', botId: 'dev', model: 'sonnet', ok: true, costUsd: 1, input: 1000, output: 500, cacheRead: 0, cacheWrite: 0, durationMs: 60000, turns: 1, skills: [], tools: {}, ...over }) as LedgerEntry;

describe('helpers', () => {
  it('reads relative and absolute times', () => {
    const now = Date.parse('2026-12-04T00:00:00Z');
    expect(sinceIso('7d', now)).toBe('2026-11-27T00:00:00.000Z');
    expect(sinceIso('24h', now)).toBe('2026-12-03T00:00:00.000Z');
    expect(sinceIso('2026-12-01')).toBe('2026-12-01T00:00:00.000Z');
    expect(() => sinceIso('soon')).toThrow(/Couldn't read/);
  });
  it('finds ids by prefix and rejects ambiguity', () => {
    const items = [{ id: 'abc123' }, { id: 'abd456' }];
    expect(byPrefix(items, 'abc', 'thing').id).toBe('abc123');
    expect(byPrefix(items, 'ABD456', 'thing').id).toBe('abd456');
    expect(() => byPrefix(items, 'ab', 'thing')).toThrow(/matches 2/);
    expect(() => byPrefix(items, 'zz', 'thing')).toThrow(/No thing/);
  });
  it('formats money', () => {
    expect(usd(1.234)).toBe('$1.23');
    expect(usd(0.0012)).toBe('$0.0012');
    expect(usd(null)).toBe('–');
  });
});

describe('renderers', () => {
  it('lists findings', () => {
    const f = { id: 'f1234567890', severity: 'critical', status: 'open', title: 'Leaked token', file: 'a.ts', line: 3, goalId: 'G-1' } as SecurityFinding;
    expect(findingsText([f])).toContain('f1234567');
    expect(findingsText([f])).toContain('a.ts:3');
    expect(findingsText([])).toMatch(/No findings/);
  });
  it('says when older audit entries exist', () => {
    const e = { id: '1', ts: '2026-12-01T10:00:00Z', kind: 'push', actor: { type: 'human', name: 'k' }, summary: 'git push' };
    expect(auditText({ entries: [e], more: true } as never)).toContain('raise --limit');
  });
  it('rolls usage up by provider, model and bot', () => {
    const r = usageRollup([ledger({}), ledger({ provider: 'codex', model: 'gpt', costUsd: 2 }), ledger({ costUsd: 0.5 })]);
    expect(r.runs).toBe(3);
    expect(r.costUsd).toBeCloseTo(3.5);
    expect(r.byProvider.claude).toEqual({ runs: 2, costUsd: 1.5 });
    expect(usageText(r, null, '2026-11-01T00:00:00Z')).toContain('PROVIDER');
  });
  it('shows insights', () => {
    const i = { period: '7d', since: '2026-11-27T00:00:00Z', goalsFinished: 4, goalsFailed: 1, finishedWithoutHelpPct: 50, spendUsd: 12, spendPerGoal: 3, dailySpend: [], approvalWaitMedianMs: 90000, perBot: [], failureReasons: [], skills: [] } as Insights;
    const t = insightsText(i);
    expect(t).toContain('finished  4');
    expect(t).toContain('$12.00');
    expect(t).toContain('2m');
  });
  it('flattens settings and marks personal overrides', () => {
    expect(flatten({ a: { b: 1, c: [1] } })).toEqual([['a.b', 1], ['a.c', [1]]]);
    expect(settingsText({ budgets: { perDayUsd: 5 }, overrides: ['budgets.perDayUsd'] })).toContain('budgets.perDayUsd = 5   (personal)');
  });
});

describe('proof scenarios', () => {
  it('accepts an array or wrapped object', () => {
    const s = [{ name: 'home', steps: [{ action: 'goto', target: '/' }] }];
    expect(parseScenarios(JSON.stringify(s))).toHaveLength(1);
    expect(parseScenarios(JSON.stringify({ scenarios: s }))).toHaveLength(1);
  });
  it('rejects bad input in plain words', () => {
    expect(() => parseScenarios('nope')).toThrow(/valid JSON/);
    expect(() => parseScenarios('{}')).toThrow(/array/);
    expect(() => parseScenarios('[{"name":"x"}]')).toThrow(/steps/);
  });
});

describe('servers', () => {
  it('never exposes literal secrets', () => {
    const c = redactConfig({ type: 'http', url: 'https://x', headers: { Authorization: 'Bearer abc', Token: '${secret:T}' } });
    expect(JSON.stringify(c)).not.toContain('abc');
    expect(JSON.stringify(c)).toContain('${secret:T}');
    expect(transportLine({ type: 'stdio', command: 'npx', args: ['x'], env: { K: 'sekret' } })).not.toContain('sekret');
  });
  it('builds transports from flags', () => {
    expect(transportFromFlags({ url: 'https://x', type: 'sse' })).toEqual({ type: 'sse', url: 'https://x' });
    expect(transportFromFlags({ command: 'npx', arg: ['a'] })).toEqual({ type: 'stdio', command: 'npx', args: ['a'] });
    expect(() => transportFromFlags({})).toThrow(/--url/);
  });
  it('lists missing secrets', () => {
    const snap = { servers: [{ name: 's', status: 'missing-secret', enabled: true, scope: 'personal', tools: [], bots: ['*'], config: { type: 'http', url: 'u' }, missingSecrets: ['TOK'], secrets: ['TOK'] }], available: [], checkedAt: null, checking: false } as unknown as McpSnapshot;
    expect(serversText(snap)).toContain('needs: TOK');
  });
  it('refuses two stdin values', async () => {
    await expect(resolveStdinValues({}, ['a=-', 'b=-'])).rejects.toThrow(/Only one/);
    expect(await resolveStdinValues({ a: 1 }, ['a=1'])).toEqual({ a: 1 });
  });
});
