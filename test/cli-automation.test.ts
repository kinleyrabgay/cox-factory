import { describe, expect, it } from 'vitest';
import { actionFrom, briefText, historyText, inText, nextText, parseQuiet, scheduleList, thenText, triggerList, triggerThenFrom, triggerWhenFrom, triggerWhenText, whenFromParse, whenText } from '../src/cli/commands/automation.js';
import { parseStatus, pickOne, taskBoard } from '../src/cli/commands/task.js';
import type { AutomationRun, Brief, ScheduleView, Task, TriggerView } from '../src/shared/types/index.js';

const now = new Date('2026-12-04T09:00:00Z');
const iso = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();

const task = (over: Partial<Task>): Task =>
  ({ id: 'T-1', title: 't', kind: 'dev', status: 'todo', order: 0, description: '', acceptance: [], files: [], dependsOn: [], notes: '', log: [], createdBy: 'human', commits: [], createdAt: '', updatedAt: '', ...over }) as Task;

const sched = (over: Partial<ScheduleView>): ScheduleView =>
  ({
    id: 'S-aaa111',
    name: 'Morning review',
    enabled: true,
    when: { type: 'cron', cron: '0 9 * * 1-5', label: 'Weekdays at 9:00 AM' },
    action: { type: 'goal', brief: 'review PRs' },
    runner: 'local',
    createdAt: '',
    nextRunAt: iso(90),
    lastRunAt: null,
    runsHere: true,
    ...over,
  }) as ScheduleView;

describe('pickOne', () => {
  const items = [{ id: 'T-1', n: 'a' }, { id: 'T-10', n: 'b' }, { id: 'T-11', n: 'c' }];
  const pick = (q: string) => pickOne(items, q, 'task', (x) => x.id, (x) => x.n);
  it('prefers an exact id over a longer prefix match', () => expect(pick('t-1').id).toBe('T-1'));
  it('matches a unique prefix', () => expect(pick('T-11').id).toBe('T-11'));
  it('matches by name', () => expect(pick('b').id).toBe('T-10'));
  it('lists the options when ambiguous', () => expect(() => pick('T-')).toThrow(/matches 3 tasks: T-1, T-10, T-11/));
  it('lists what exists when nothing matches', () => expect(() => pick('zzz')).toThrow(/No task "zzz"\. Available: T-1/));
  it('says so when there are none', () => expect(() => pickOne([], 'x', 'bot', (x: { id: string }) => x.id)).toThrow(/there are none yet/));
});

describe('tasks', () => {
  it('validates status', () => {
    expect(parseStatus(' Done ')).toBe('done');
    expect(() => parseStatus('wip')).toThrow(/todo, doing, review, done/);
  });
  it('groups the board by status and skips empty columns', () => {
    const out = taskBoard([task({ id: 'T-2', status: 'done' }), task({ id: 'T-1', status: 'todo', assignee: 'dev', goalId: 'G-1' })]);
    expect(out.indexOf('To do (1)')).toBeLessThan(out.indexOf('Done (1)'));
    expect(out).toContain('@dev');
    expect(out).toContain('(G-1)');
    expect(out).not.toContain('Doing');
  });
  it('says when nothing matches', () => expect(taskBoard([])).toMatch(/No tasks/));
});

describe('time words', () => {
  it('says how far away a run is', () => {
    expect(inText(iso(5), now)).toBe('in 5 min');
    expect(inText(iso(180), now)).toBe('in 3 h');
    expect(inText(iso(60 * 24 * 5), now)).toBe('in 5 days');
    expect(inText(iso(-30), now)).toBe('overdue');
    expect(inText(null, now)).toBe('never');
  });
  it('describes when in plain words', () => {
    expect(whenText({ type: 'cron', cron: '0 9 * * 1-5', label: 'Weekdays at 9:00 AM' })).toBe('Weekdays at 9:00 AM');
    expect(whenText({ type: 'once', at: iso(10) })).toMatch(/^Once, /);
  });
});

describe('schedules', () => {
  it('turns a parse into a time', () => {
    expect(whenFromParse({ at: iso(1), phrase: 'x', recurring: { cron: '0 9 * * 1-5', label: 'Weekdays' }, rest: '' }, 'x')).toEqual({ type: 'cron', cron: '0 9 * * 1-5', label: 'Weekdays' });
    expect(whenFromParse({ at: iso(1), phrase: 'x', recurring: null, rest: '' }, 'x')).toEqual({ type: 'once', at: iso(1) });
    expect(() => whenFromParse({ at: null, phrase: null, recurring: null, rest: 'hi' }, 'hi')).toThrow(/Couldn't find a time in "hi"/);
  });
  it('builds actions', () => {
    expect(actionFrom('do it', undefined, { autoBuild: true, budget: '5' })).toEqual({ type: 'goal', brief: 'do it', autoBuild: true, budgetUsd: 5 });
    expect(actionFrom('hi', 'dev')).toEqual({ type: 'message', botId: 'dev', text: 'hi' });
    expect(() => actionFrom('  ', undefined)).toThrow(/Say what/);
  });
  it('lists schedules with next run and enabled', () => {
    const out = scheduleList([sched({}), sched({ id: 'S-bbb222', name: 'Off', enabled: false })], now);
    expect(out).toContain('in 2 h');
    expect(out).toContain('Weekdays at 9:00 AM');
    expect(out.split('\n')[2]).toMatch(/off$/);
  });
  it('lists upcoming runs soonest first, skipping disabled', () => {
    const out = nextText([sched({ id: 'S-late', nextRunAt: iso(600) }), sched({ id: 'S-soon', nextRunAt: iso(10) }), sched({ id: 'S-off', enabled: false })], now);
    expect(out.indexOf('S-soon')).toBeLessThan(out.indexOf('S-late'));
    expect(out).not.toContain('S-off');
  });
  it('renders history', () => {
    const r: AutomationRun = { id: 'r', kind: 'schedule', refId: 'S-1', name: 'Morning', startedAt: iso(-5), outcome: 'started', goalId: 'G-3' };
    expect(historyText([r])).toContain('goal G-3');
    expect(historyText([])).toMatch(/Nothing has run/);
  });
});

describe('triggers', () => {
  it('builds a sentry spike with defaults', () => {
    expect(triggerWhenFrom({ source: 'sentry', event: 'spike', level: 'fatal' })).toEqual({ source: 'sentry', event: 'spike', level: 'fatal', spike: { factor: 3, windowMin: 60, minEvents: 10 } });
  });
  it('needs the column or state for github, linear and jira', () => {
    expect(() => triggerWhenFrom({ source: 'github' })).toThrow(/--column/);
    expect(() => triggerWhenFrom({ source: 'jira' })).toThrow(/--state/);
    expect(triggerWhenFrom({ source: 'linear', state: 'Done' })).toEqual({ source: 'linear', event: 'issue_moved', toState: 'Done' });
  });
  it('rejects an unknown source', () => expect(() => triggerWhenFrom({ source: 'slack' })).toThrow(/--source must be one of/));
  it('returns nothing when no "when" flag was given, and keeps the old one on edit', () => {
    expect(triggerWhenFrom({ name: 'x' })).toBeUndefined();
    expect(triggerWhenFrom({ column: 'Ready' }, { source: 'github', event: 'card_moved', toColumn: 'Todo' })).toEqual({ source: 'github', event: 'card_moved', toColumn: 'Ready' });
  });
  it('merges "then" over the current one', () => {
    const cur = { type: 'handoff', planOnly: true, botId: 'dev' } as const;
    expect(triggerThenFrom({ build: true }, cur)).toEqual({ type: 'handoff', planOnly: false, botId: 'dev' });
    expect(triggerThenFrom({ name: 'x' }, cur)).toBeUndefined();
    expect(() => triggerThenFrom({ then: 'message' })).toThrow(/--text/);
  });
  it('parses quiet hours', () => {
    expect(parseQuiet('22:00-07:00')).toEqual({ from: '22:00', to: '07:00' });
    expect(() => parseQuiet('night')).toThrow(/HH:MM-HH:MM/);
  });
  it('describes triggers in plain words', () => {
    expect(triggerWhenText({ source: 'goal', event: 'failed' })).toBe('A goal fails');
    expect(thenText({ type: 'autopilot', planOnly: false, autoPr: true })).toContain('may open the PR');
    const t = { id: 'T-1', name: 'n', enabled: true, when: { source: 'goal', event: 'failed' }, then: { type: 'notify', planOnly: true }, limits: { maxRunsPerDay: 3 }, runsToday: 1 } as TriggerView;
    expect(triggerList([t])).toContain('1/3');
  });
});

describe('brief', () => {
  it('summarises the numbers and items', () => {
    const b: Brief = { since: iso(-600), until: iso(0), goalsDone: 2, goalsFailed: 1, prsOpened: 1, waiting: 3, spentUsd: 1.5, dailyCapUsd: 10, automationRuns: 4, items: [{ kind: 'pr', label: 'PR #4 is open', href: '#', tone: 'info' }] };
    const out = briefText(b);
    expect(out).toContain('Goals done 2, failed 1');
    expect(out).toContain('$1.50 of $10.00');
    expect(out).toContain('[pr] PR #4 is open');
    expect(briefText({ ...b, items: [] })).toContain('Nothing needs your attention');
  });
});
