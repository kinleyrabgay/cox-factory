import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { goalId, parseSse, type CoxClient } from '../src/cli/factory/client.js';
import { factoryTools } from '../src/cli/factory/mcp.js';
import { sendFeedback } from '../src/cli/factory/ops.js';
import { eventLine, goalList, inboxText } from '../src/cli/factory/render.js';
import { exitCodeOf, watchGoal } from '../src/cli/factory/watch.js';
import { feedRoutes } from '../src/server/http/routes/inbox.routes.js';
import { InboxService } from '../src/server/inbox/inbox.service.js';
import { Hub } from '../src/server/realtime/hub.js';
import { NotificationService } from '../src/server/services/notification.service.js';
import { AgentEventType, GoalStatus, NotificationKind, StateType } from '../src/shared/enums.js';
import type { FeedMessage, Goal, InboxView, Notification, Task } from '../src/shared/types/index.js';

const now = new Date().toISOString();
const goal = (over: Partial<Goal> = {}): Goal =>
  ({
    id: 'G-1',
    title: 'Add SSO login',
    brief: 'Add SSO login',
    status: GoalStatus.Planning,
    plan: '',
    summary: '',
    sources: [],
    securityReview: 'auto',
    attachments: [],
    round: 0,
    reviewComments: [],
    createdAt: now,
    updatedAt: now,
    ...over,
  }) as Goal;
const emptyInbox = (): InboxView => ({ approvals: [], questions: [], goals: [] });

describe('factory helpers', () => {
  it('reads goal ids the way people type them', () => {
    expect(goalId('3')).toBe('G-3');
    expect(goalId('g-12')).toBe('G-12');
    expect(goalId('G-4')).toBe('G-4');
  });

  it('parses complete server-sent events and skips keepalives', () => {
    const a = { kind: 'goal', goal: { id: 'G-1' } };
    const buf = `: keepalive\n\ndata: ${JSON.stringify(a)}\n\ndata: {"kind":"ev`;
    expect(parseSse(buf)).toEqual([a]);
    expect(parseSse('data: {"x":1}')).toEqual([]);
  });

  it('groups goals by what needs you', () => {
    const text = goalList([goal({ id: 'G-1', status: GoalStatus.AwaitingApproval }), goal({ id: 'G-2', status: GoalStatus.Building }), goal({ id: 'G-3', status: GoalStatus.Done })]);
    expect(text.indexOf('Needs you')).toBeLessThan(text.indexOf('In progress'));
    expect(text).toMatch(/Needs you \(1\)\n {2}G-1/);
    expect(text).toMatch(/Finished \(1\)\n {2}G-3/);
  });

  it('writes the inbox with the command that answers each item', () => {
    const text = inboxText({
      approvals: [{ requestId: 'r1', botId: 'dev', botName: 'Developer', goalId: 'G-1', tool: 'Bash', summary: 'npm test', reason: 'shell', held: false }],
      questions: [{ id: 'q1', botName: 'Planner', question: 'Which IdP?', options: ['Okta', 'Azure AD'], ts: 0 }],
      goals: [{ goalId: 'G-2', title: 'Fix bug', status: GoalStatus.Done, need: 'ship' }],
    });
    expect(text).toContain('cox inbox allow r1');
    expect(text).toContain('cox inbox answer q1');
    expect(text).toContain('cox goal pr G-2');
    expect(inboxText(emptyInbox())).toBe('Nothing needs you. ✓');
  });

  it('turns bot events into short lines and drops the noisy ones', () => {
    const name = (id: string) => ({ dev: 'Developer' })[id] ?? id;
    expect(eventLine({ type: AgentEventType.ToolCall, botId: 'dev', toolUseId: 't', name: 'Edit', summary: 'src/a.ts', input: {}, ts: 0, seq: 1 }, name)).toBe('  Developer › Edit src/a.ts');
    expect(eventLine({ type: AgentEventType.ToolResult, botId: 'dev', toolUseId: 't', ok: true, output: 'x', ts: 0, seq: 2 }, name)).toBeNull();
  });
});

describe('InboxService', () => {
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-inbox-'));
    const hub = new Hub(dir);
    const notifications = new NotificationService(hub, path.join(dir, 'inbox.json'));
    const resolved: { id: string; allow: boolean; always?: boolean }[] = [];
    const pending = [
      { requestId: 'r1', botId: 'dev', tool: 'Bash', summary: 'npm i left-pad', held: false },
      { requestId: 'r2', botId: 'dev', tool: 'Bash', summary: 'git push', held: true },
    ];
    const audits: string[] = [];
    const goals = [
      goal({ id: 'G-1', status: GoalStatus.AwaitingApproval }),
      goal({ id: 'G-2', status: GoalStatus.Paused, reason: 'Budget reached' }),
      goal({ id: 'G-3', status: GoalStatus.Done, worktree: { path: dir, branch: 'cox/g-3' } }),
      goal({ id: 'G-4', status: GoalStatus.Done, worktree: { path: dir, branch: 'cox/g-4' }, pr: { url: 'https://x/pr/4' } }),
      goal({ id: 'G-5', status: GoalStatus.Building }),
    ];
    const inbox = new InboxService({
      bots: () => [{ id: 'dev', name: 'Developer' } as never],
      gate: { pendingRequests: () => pending, resolve: (id, allow, always) => resolved.push({ id, allow, ...(always ? { always } : {}) }) },
      notifications,
      goals: { list: () => goals },
      tasks: () => [{ id: 'T-1', goalId: 'G-1' } as Task, { id: 'T-2', goalId: 'G-1' } as Task],
      goalOf: () => 'G-5',
      audit: (e) => audits.push(e.summary),
      humanName: () => 'Kinley',
    });
    return { inbox, notifications, resolved, audits };
  };

  it('lists approvals, open questions and the goals that need you', () => {
    const { inbox, notifications } = setup();
    notifications.create({ kind: NotificationKind.Question, title: 'Q', body: 'Which IdP?', botId: 'dev', goalId: 'G-5', options: ['Okta'] });
    notifications.create({ kind: NotificationKind.Info, title: 'FYI', body: 'done' });
    const v = inbox.view();
    expect(v.approvals.map((a) => [a.requestId, a.botName, a.goalId, a.held])).toEqual([
      ['r1', 'Developer', 'G-5', false],
      ['r2', 'Developer', 'G-5', true],
    ]);
    expect(v.questions).toMatchObject([{ botName: 'Developer', goalId: 'G-5', question: 'Which IdP?', options: ['Okta'] }]);
    expect(v.goals.map((g) => [g.goalId, g.need, g.detail])).toEqual([
      ['G-1', 'approve_plan', '2 tasks planned'],
      ['G-2', 'paused', 'Budget reached'],
      ['G-3', 'ship', 'branch cox/g-3'],
    ]);
  });

  it('answers a question once, as the human, and audits it', () => {
    const { inbox, notifications, audits } = setup();
    const n = notifications.create({ kind: NotificationKind.Question, title: 'Q', body: 'Which IdP?' });
    expect(() => inbox.answer(n.id, '  ')).toThrow(/Type an answer/);
    inbox.answer(n.id, 'Okta');
    expect(notifications.list().find((x) => x.id === n.id)?.answer).toBe('Okta');
    expect(() => inbox.answer(n.id, 'again')).toThrow(/no longer waiting/);
    expect(audits).toEqual(['Answered: Okta']);
  });

  it('decides tool calls, but never allows one the security gate held', () => {
    const { inbox, resolved } = setup();
    inbox.decide('r1', true, true);
    expect(() => inbox.decide('r2', true)).toThrow(/security gate/);
    inbox.decide('r2', false);
    expect(() => inbox.decide('nope', true)).toThrow(/no longer waiting/);
    expect(resolved).toEqual([
      { id: 'r1', allow: true, always: true },
      { id: 'r2', allow: false },
    ]);
  });
});

/** A Cox server in memory: goals move through a script of states as the client polls. */
function fakeClient(script: { goal: Partial<Goal>; inbox?: Partial<InboxView> }[]) {
  let step = 0;
  let cur = 0;
  const calls: string[] = [];
  const state = () => script[Math.min(cur, script.length - 1)]!;
  const client = {
    label: 'app',
    webUrl: (h = '') => `http://localhost/#${h}`,
    feed: async () => {},
    get: async (route: string) => {
      if (route === '/goals') {
        cur = step++;
        return [goal(state().goal)];
      }
      if (route === '/inbox') return { ...emptyInbox(), ...state().inbox };
      if (route === '/tasks') return [];
      if (route === '/bots') return [];
      if (route === '/budgets') return { goals: {} };
      throw new Error(`unexpected GET ${route}`);
    },
    post: async (route: string, body?: unknown) => {
      calls.push(`${route} ${JSON.stringify(body ?? {})}`);
      if (route.endsWith('/pr')) return goal({ status: GoalStatus.Done, pr: { url: 'https://github.com/o/r/pull/9' } });
      return goal(state().goal);
    },
  };
  return { client: client as unknown as CoxClient, calls };
}

describe('watching a goal', () => {
  it('--auto approves the plan, follows it to done and opens the PR', async () => {
    const { client, calls } = fakeClient([
      { goal: { status: GoalStatus.Planning } },
      { goal: { status: GoalStatus.AwaitingApproval, updatedAt: 'plan-1' } },
      { goal: { status: GoalStatus.Building } },
      { goal: { status: GoalStatus.Done, summary: 'Added SSO.' } },
    ]);
    const lines: string[] = [];
    const out = await watchGoal(client, 'G-1', { interactive: false, auto: true, ship: 'pr', pollMs: 1, log: (l) => lines.push(l) });
    expect(out.result).toBe('done');
    expect(out.prUrl).toBe('https://github.com/o/r/pull/9');
    expect(calls).toEqual(['/goals/G-1/approve {}', '/goals/G-1/pr {"draft":false}']);
    expect(lines).toContain('● G-1 Building');
    expect(exitCodeOf(out.result)).toBe(0);
  });

  it('stops with needs_you (exit 2) when nobody is there to answer', async () => {
    const question = { id: 'q1', botName: 'Planner', goalId: 'G-1', question: 'Which IdP?', options: [], ts: 0 };
    const { client } = fakeClient([{ goal: { status: GoalStatus.Building }, inbox: { questions: [question] } }]);
    const out = await watchGoal(client, 'G-1', { interactive: false, pollMs: 1, log: () => {} });
    expect(out.result).toBe('needs_you');
    expect(out.needs?.questions).toEqual([question]);
    expect(exitCodeOf(out.result)).toBe(2);
    // --auto approves plans but never answers for you.
    const auto = fakeClient([{ goal: { status: GoalStatus.Building }, inbox: { questions: [question] } }]);
    expect((await watchGoal(auto.client, 'G-1', { interactive: false, auto: true, pollMs: 1, log: () => {} })).result).toBe('needs_you');
  });

  it('asks in the terminal: plan, question (by option number) and tool approval', async () => {
    const q = { id: 'q1', botName: 'Planner', goalId: 'G-1', question: 'Which IdP?', options: ['Okta', 'Azure AD'], ts: 0 };
    const a = { requestId: 'r1', botId: 'dev', botName: 'Developer', goalId: 'G-1', tool: 'Bash', summary: 'npm i passport', reason: 'shell', held: false };
    const { client, calls } = fakeClient([
      { goal: { status: GoalStatus.AwaitingApproval, updatedAt: 'p1' } },
      { goal: { status: GoalStatus.Building }, inbox: { questions: [q], approvals: [a] } },
      { goal: { status: GoalStatus.Building } },
      { goal: { status: GoalStatus.Failed, reason: 'Tests failed' } },
    ]);
    const answers = ['y', '2', 'a'];
    const out = await watchGoal(client, 'G-1', { interactive: true, pollMs: 1, log: () => {}, ask: async () => answers.shift() ?? '' });
    expect(out.result).toBe('failed');
    expect(calls).toEqual(['/goals/G-1/approve {}', '/inbox/questions/q1 {"answer":"Azure AD"}', '/inbox/approvals/r1 {"allow":true,"always":true}']);
    expect(exitCodeOf(out.result)).toBe(1);
  });

  it('sends feedback to the Planner before the build and as a fix round after', async () => {
    const before = fakeClient([{ goal: { status: GoalStatus.AwaitingApproval } }]);
    expect((await sendFeedback(before.client, 'G-1', 'Use Okta')).kind).toBe('replan');
    expect(before.calls).toEqual(['/goals/G-1/replan {"feedback":"Use Okta"}']);
    const after = fakeClient([{ goal: { status: GoalStatus.Done, approvedAt: now } }]);
    expect((await sendFeedback(after.client, 'G-1', 'Rename it', { file: 'src/a.ts:12' })).kind).toBe('fix');
    expect(after.calls).toEqual(['/goals/G-1/comments {"file":"src/a.ts","body":"Rename it","line":12}', '/goals/G-1/request-changes {}']);
  });
});

describe('Claude Code tools', () => {
  it('start a goal and wait until it needs the user', async () => {
    const { client, calls } = fakeClient([
      { goal: { status: GoalStatus.Planning } },
      { goal: { status: GoalStatus.AwaitingApproval, plan: 'Add an Okta strategy.' } },
    ]);
    const tools = Object.fromEntries(factoryTools(async () => client).map((t) => [t.name, t]));
    expect(await tools.cox_goal_start!.handler({ brief: 'Add SSO' })).toMatch(/^Started G-1 in app/);
    expect(calls[0]).toBe('/goals {"brief":"Add SSO"}');
    const waited = await tools.cox_goal_wait!.handler({ goal_id: '1', timeout_seconds: 10 });
    expect(waited).toMatch(/^G-1 needs the user\./);
    expect(waited).toContain('Add an Okta strategy.');
  });
});

describe('live feed (GET /api/feed)', () => {
  it("streams one goal's events, goal changes and notifications as server-sent events", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-feed-'));
    const hub = new Hub(dir);
    const app = new Hono();
    feedRoutes(app, hub);
    const ctrl = new AbortController();
    const res = await app.fetch(new Request('http://x/feed?goal=G-1', { signal: ctrl.signal }));
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const got: FeedMessage[] = [];
    const read = (async () => {
      const dec = new TextDecoder();
      let buf = '';
      while (got.length < 3) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        got.splice(0, got.length, ...parseSse(buf));
      }
    })();
    await new Promise((r) => setTimeout(r, 20));
    hub.emit({ type: AgentEventType.Message, botId: 'dev', text: 'other goal' }, { goalId: 'G-2' });
    hub.emit({ type: AgentEventType.Message, botId: 'dev', text: 'working on it' }, { goalId: 'G-1' });
    hub.state({ type: StateType.Goals, goals: [goal({ id: 'G-1', status: GoalStatus.Building }), goal({ id: 'G-2' })] });
    hub.state({ type: StateType.Goals, goals: [goal({ id: 'G-1', status: GoalStatus.Building })] }); // unchanged: not sent again
    hub.notification({ id: 'n1', ts: 1, kind: NotificationKind.Question, title: 'Q', body: '?', goalId: 'G-1', read: false } as Notification, false);
    await read;
    ctrl.abort();
    await reader.cancel().catch(() => {});
    expect(got.map((m) => m.kind)).toEqual(['event', 'goal', 'notification']);
    expect(got[0]).toMatchObject({ event: { text: 'working on it', goalId: 'G-1' } });
    expect(got[1]).toMatchObject({ goal: { id: 'G-1', status: 'building' } });
  });
});
