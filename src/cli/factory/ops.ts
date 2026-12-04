import { GoalStatus } from '../../shared/enums.js';
import type { Goal } from '../../shared/types/index.js';
import type { CoxClient } from './client.js';
import type { ShipMode } from './watch.js';

/** Factory actions shared by `cox goal …` and the Claude Code tools. */

export async function findGoal(client: CoxClient, id: string): Promise<Goal> {
  const g = (await client.get<Goal[]>('/goals')).find((x) => x.id === id);
  if (!g) throw new Error(`No goal ${id}. See your goals: cox goal list`);
  return g;
}

/**
 * Feedback on a goal: before the build it re-plans; after, it becomes a review comment (on a
 * file when given) sent to the Developer as a fix round.
 */
export async function sendFeedback(client: CoxClient, id: string, feedback: string, opts: { file?: string; repo?: string } = {}): Promise<{ goal: Goal; kind: 'replan' | 'fix' }> {
  const text = feedback.trim();
  if (!text) throw new Error('Say what should change.');
  const g = await findGoal(client, id);
  if (!g.approvedAt || g.status === GoalStatus.AwaitingApproval) {
    return { goal: await client.post<Goal>(`/goals/${id}/replan`, { feedback: text }), kind: 'replan' };
  }
  const m = /^(.*?)(?::(\d+))?$/.exec((opts.file ?? '').trim());
  const file = m?.[1] || '(whole change)';
  const line = m?.[2] ? Number(m[2]) : undefined;
  await client.post(`/goals/${id}/comments`, { file, body: text, ...(line ? { line } : {}), ...(opts.repo ? { repo: opts.repo } : {}) });
  return { goal: await client.post<Goal>(`/goals/${id}/request-changes`), kind: 'fix' };
}

/** Ship a finished goal: open a PR (or draft), or merge into the current branch. */
export async function ship(client: CoxClient, id: string, mode: ShipMode, repo?: string): Promise<{ goal: Goal; url?: string }> {
  if (mode === 'merge') return { goal: await client.post<Goal>(`/goals/${id}/merge-local`, repo ? { repo } : {}) };
  const goal = await client.post<Goal>(`/goals/${id}/pr`, { draft: mode === 'draft', ...(repo ? { repo } : {}) });
  const pr = repo ? goal.repos?.[repo]?.pr : goal.pr;
  return { goal, ...(pr ? { url: pr.url } : {}) };
}
