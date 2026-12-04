import readline from 'node:readline/promises';
import { GoalStatus } from '../../shared/enums.js';
import type { Bot, Goal, InboxView, Task } from '../../shared/types/index.js';
import type { CoxClient } from './client.js';
import { STATUS_LABEL, eventLine, goalDetail, isFinished } from './render.js';

export type ShipMode = 'pr' | 'draft' | 'merge';

export interface WatchOptions {
  /** Approve the plan without asking (never allows tool calls or answers questions for you). */
  auto?: boolean;
  /** Ask in the terminal when the goal needs you; otherwise stop with `needs_you`. */
  interactive: boolean;
  /** What to do when the goal is done. */
  ship?: ShipMode;
  /** No live event lines (JSON output). */
  quiet?: boolean;
  /** Give up after this long (ms). */
  timeoutMs?: number;
  log?: (line: string) => void;
  /** How often to check the goal and the inbox (ms). */
  pollMs?: number;
  /** For tests: the prompt. */
  ask?: (question: string) => Promise<string>;
  signal?: AbortSignal;
}

export type WatchResult = 'done' | 'failed' | 'cancelled' | 'needs_you' | 'timeout' | 'detached';

export interface WatchOutcome {
  goal: Goal;
  result: WatchResult;
  /** What the goal waits on, when the result is `needs_you`. */
  needs?: InboxView;
  prUrl?: string;
  /** Shipping failed (the goal itself is done). */
  shipError?: string;
}

/** Exit code for a watch result: 0 done, 2 waiting on you, 1 anything else. */
export const exitCodeOf = (r: WatchResult) => (r === 'done' || r === 'detached' ? 0 : r === 'needs_you' ? 2 : 1);

async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((r) => {
    const t = setTimeout(r, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), r()), { once: true });
  });

/** The parts of the inbox that belong to one goal. */
export function inboxFor(v: InboxView, goalId: string): InboxView {
  return { approvals: v.approvals.filter((a) => a.goalId === goalId), questions: v.questions.filter((q) => q.goalId === goalId), goals: v.goals.filter((g) => g.goalId === goalId) };
}

/**
 * Follow a goal until it finishes or needs you: live bot activity, status changes, and the
 * decisions only a human makes (plan, questions, tool approvals), asked in the terminal when
 * there is one. Ships the result (PR or local merge) when asked to.
 */
export async function watchGoal(client: CoxClient, id: string, opts: WatchOptions): Promise<WatchOutcome> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const ask = opts.ask ?? prompt;
  const pollMs = opts.pollMs ?? 2000;
  const bots = await client.get<Bot[]>('/bots').catch(() => [] as Bot[]);
  const botName = (bid: string) => bots.find((b) => b.id === bid)?.name ?? bid;

  // Live lines are held while a question is on screen, then printed.
  let holding = false;
  const held: string[] = [];
  const say = (line: string) => (holding ? held.push(line) : log(line));
  const hold = async <T>(fn: () => Promise<T>): Promise<T> => {
    holding = true;
    try {
      return await fn();
    } finally {
      holding = false;
      for (const l of held.splice(0)) log(l);
    }
  };

  const feedAbort = new AbortController();
  opts.signal?.addEventListener('abort', () => feedAbort.abort(), { once: true });
  if (!opts.quiet) {
    void client
      .feed({ goalId: id, replay: false, signal: feedAbort.signal }, (m) => {
        if (m.kind === 'event') {
          const line = eventLine(m.event, botName);
          if (line) say(line);
        }
      })
      .catch(() => {});
  }

  const started = Date.now();
  let lastStatus: Goal['status'] | null = null;
  let approvedPlanAt: string | null = null;
  let idlePauses = 0;
  const answered = new Set<string>();
  try {
    for (;;) {
      if (opts.signal?.aborted) return { goal: await current(client, id), result: 'detached' };
      const goal = await current(client, id);
      if (goal.status !== lastStatus) {
        say(`● ${goal.id} ${STATUS_LABEL[goal.status]}${goal.reason && (goal.status === GoalStatus.Paused || goal.status === GoalStatus.Failed) ? `: ${goal.reason}` : ''}`);
        lastStatus = goal.status;
      }

      if (isFinished(goal.status)) {
        const result: WatchResult = goal.status === GoalStatus.Done ? 'done' : goal.status === GoalStatus.Failed ? 'failed' : 'cancelled';
        if (result === 'done' && goal.summary && !opts.quiet) say(`\n${goal.summary.trim()}\n`);
        if (result !== 'done' || !opts.ship) return { goal, result };
        try {
          if (opts.ship === 'merge') {
            const g = await client.post<Goal>(`/goals/${id}/merge-local`);
            say(`✔ Merged ${g.worktree?.branch ?? id} into your current branch.`);
            return { goal: g, result };
          }
          const g = await client.post<Goal>(`/goals/${id}/pr`, { draft: opts.ship === 'draft' });
          if (g.pr) say(`✔ Opened ${opts.ship === 'draft' ? 'draft ' : ''}PR ${g.pr.url}`);
          return { goal: g, result, ...(g.pr ? { prUrl: g.pr.url } : {}) };
        } catch (err) {
          say(`✗ Couldn't ${opts.ship === 'merge' ? 'merge' : 'open the PR'}: ${(err as Error).message}`);
          return { goal, result, shipError: (err as Error).message };
        }
      }

      if (opts.timeoutMs && Date.now() - started > opts.timeoutMs) return { goal, result: 'timeout' };

      const pending = inboxFor(await client.get<InboxView>('/inbox'), id);
      const questions = pending.questions.filter((q) => !answered.has(q.id));
      const approvals = pending.approvals.filter((a) => !answered.has(a.requestId));

      if (goal.status === GoalStatus.AwaitingApproval && approvedPlanAt !== goal.updatedAt) {
        if (opts.auto) {
          await client.post(`/goals/${id}/approve`);
          approvedPlanAt = goal.updatedAt;
          say('✔ Plan approved (--auto).');
        } else if (opts.interactive) {
          const tasks = await client.get<Task[]>('/tasks');
          const choice = await hold(async () => {
            log(`\n${goalDetail(goal, tasks)}\n`);
            return ask('Approve this plan? [Y]es / [n]o, request changes / [d]etach: ');
          });
          if (/^d/i.test(choice)) return { goal, result: 'detached' };
          if (/^n/i.test(choice)) {
            const feedback = await hold(() => ask('What should change? '));
            await client.post(`/goals/${id}/replan`, { feedback });
            say('↻ Sent back to the Planner.');
          } else {
            await client.post(`/goals/${id}/approve`);
            say('✔ Plan approved.');
          }
          approvedPlanAt = goal.updatedAt;
        } else {
          return { goal, result: 'needs_you', needs: pending };
        }
        await sleep(pollMs, opts.signal);
        continue;
      }

      if (questions.length || approvals.length) {
        if (!opts.interactive) return { goal, result: 'needs_you', needs: pending };
        for (const q of questions) {
          const answer = await hold(async () => {
            log(`\n? ${q.botName} asks: ${q.question.trim()}`);
            if (q.options.length) q.options.forEach((o, i) => log(`  ${i + 1}. ${o}`));
            return ask(q.options.length ? 'Answer (number or text): ' : 'Answer: ');
          });
          const n = Number(answer);
          const text = q.options.length && Number.isInteger(n) && n >= 1 && n <= q.options.length ? q.options[n - 1]! : answer;
          if (!text) continue;
          await client.post(`/inbox/questions/${q.id}`, { answer: text });
          answered.add(q.id);
        }
        for (const a of approvals) {
          if (a.held) {
            say(`⚑ ${a.botName} wants ${a.tool}: ${a.summary}. Held by the security gate; decide it in Cox: ${client.webUrl(`/security?goal=${id}`)}`);
            answered.add(a.requestId);
            continue;
          }
          const choice = await hold(async () => {
            log(`\n⚑ ${a.botName} wants to run ${a.tool}: ${a.summary}\n  ${a.reason}`);
            return ask('Allow? [y]es / [a]lways for this session / [N]o: ');
          });
          await client.post(`/inbox/approvals/${a.requestId}`, { allow: /^[ya]/i.test(choice), always: /^a/i.test(choice) });
          answered.add(a.requestId);
        }
        continue;
      }

      // Paused with nothing to answer: by hand, a budget cap, or a blocked task.
      if (goal.status === GoalStatus.Paused) {
        if (++idlePauses < 2) {
          await sleep(pollMs, opts.signal);
          continue;
        }
        if (!opts.interactive) return { goal, result: 'needs_you', needs: pending };
        const choice = await hold(() => ask(`${goal.id} is paused${goal.reason ? ` (${goal.reason})` : ''}. Resume? [y/N]: `));
        if (!/^y/i.test(choice)) return { goal, result: 'needs_you', needs: pending };
        await client.post(`/goals/${id}/resume`);
        idlePauses = 0;
        continue;
      }
      idlePauses = 0;
      await sleep(pollMs, opts.signal);
    }
  } finally {
    feedAbort.abort();
  }
}

async function current(client: CoxClient, id: string): Promise<Goal> {
  const goal = (await client.get<Goal[]>('/goals')).find((g) => g.id === id);
  if (!goal) throw new Error(`No goal ${id}. See your goals: cox goal list`);
  return goal;
}
