import { AgentEventType, GoalStatus, TaskStatus } from '../../shared/enums.js';
import type { BudgetSummary, Goal, GoalChanges, InboxView, StampedEvent, Task } from '../../shared/types/index.js';

/** Plain text for the terminal and for Claude Code. Colour is added by the caller, if at all. */

export const STATUS_LABEL: Record<Goal['status'], string> = {
  [GoalStatus.Discovering]: 'Gathering requirements (business analyst)',
  [GoalStatus.Planning]: 'Planning',
  [GoalStatus.AwaitingApproval]: 'Plan ready for review',
  [GoalStatus.Building]: 'Building',
  [GoalStatus.Securing]: 'Security review',
  [GoalStatus.Testing]: 'Testing',
  [GoalStatus.Verifying]: 'Verifying (proof of work)',
  [GoalStatus.Accepting]: 'Acceptance check (business analyst)',
  [GoalStatus.Reporting]: 'Writing the report',
  [GoalStatus.Paused]: 'Paused',
  [GoalStatus.Done]: 'Done',
  [GoalStatus.Failed]: 'Failed',
  [GoalStatus.Cancelled]: 'Cancelled',
};

const FINISHED: readonly Goal['status'][] = [GoalStatus.Done, GoalStatus.Failed, GoalStatus.Cancelled];
export const isFinished = (s: Goal['status']) => FINISHED.includes(s);
/** Waiting on the human: approve the plan, or a pause (question, block, budget, by hand). */
export const needsHuman = (s: Goal['status']) => s === GoalStatus.AwaitingApproval || s === GoalStatus.Paused;

const TASK_MARK: Record<Task['status'], string> = { [TaskStatus.Todo]: '○', [TaskStatus.Doing]: '◐', [TaskStatus.Review]: '◑', [TaskStatus.Done]: '●' };

const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
const clip = (s: string, n: number) => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86_400)}d ago`;
}

/** One line per goal: id, status, title. */
export function goalLine(g: Goal, now = Date.now()): string {
  const pr = g.pr ? `  ${g.pr.url}` : '';
  return `${g.id.padEnd(6)} ${STATUS_LABEL[g.status].padEnd(22)} ${clip(g.title, 60)}  · ${ago(g.updatedAt, now)}${pr}`;
}

/** Goals grouped the way people scan them: what needs you, what's running, what finished. */
export function goalList(goals: Goal[], opts: { all?: boolean; now?: number } = {}): string {
  if (!goals.length) return 'No goals yet. Start one: cox goal "what you want built"';
  const by = (a: Goal, b: Goal) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  const needs = goals.filter((g) => needsHuman(g.status)).sort(by);
  const running = goals.filter((g) => !needsHuman(g.status) && !isFinished(g.status)).sort(by);
  const finished = goals.filter((g) => isFinished(g.status)).sort(by);
  const shown = opts.all ? finished : finished.slice(0, 8);
  const out: string[] = [];
  const section = (title: string, list: Goal[]) => {
    if (!list.length) return;
    out.push(`${title} (${list.length})`, ...list.map((g) => `  ${goalLine(g, opts.now)}`), '');
  };
  section('Needs you', needs);
  section('In progress', running);
  section(opts.all || finished.length === shown.length ? 'Finished' : `Finished (latest ${shown.length} of ${finished.length}, --all for every one)`, shown);
  return out.join('\n').trimEnd();
}

/** Everything about one goal: status, plan, tasks, spend, branch, PR, proof, report. */
export function goalDetail(g: Goal, tasks: Task[], budget?: BudgetSummary['goals'][string]): string {
  const out: string[] = [`${g.id}  ${g.title}`, `Status   ${STATUS_LABEL[g.status]}${g.reason ? ` · ${g.reason}` : ''}`];
  if (budget) out.push(`Spend    ${usd(budget.spent)}${budget.cap ? ` of ${usd(budget.cap)}` : ''}`);
  if (g.worktree) out.push(`Branch   ${g.worktree.branch}`);
  for (const [id, r] of Object.entries(g.repos ?? {})) if (r.worktree || r.pr) out.push(`  ${id.padEnd(7)}${r.worktree ? r.worktree.branch : ''}${r.pr ? `  PR ${r.pr.url}` : ''}`);
  if (g.pr) out.push(`PR       ${g.pr.url}`);
  if (g.proof) out.push(`Proof    ${g.proof.status}: ${clip(g.proof.summary, 100)}`);
  if (g.risk) out.push(`Risk     ${g.risk.level} (${g.risk.files} files, +${g.risk.additions} −${g.risk.deletions})`);
  out.push('', 'Brief', indent(g.brief));
  if (g.plan) out.push('', 'Plan', indent(g.plan));
  const mine = tasks.filter((t) => t.goalId === g.id).sort((a, b) => a.order - b.order);
  if (mine.length) {
    out.push('', 'Tasks');
    for (const t of mine) out.push(`  ${TASK_MARK[t.status]} ${t.id.padEnd(6)} ${t.kind.padEnd(8)} ${clip(t.title, 70)}${t.assignee ? `  @${t.assignee}` : ''}${t.repo ? `  [${t.repo}]` : ''}${t.blockedReason ? `\n      blocked: ${clip(t.blockedReason, 100)}` : ''}`);
  }
  if (g.summary) out.push('', 'Report', indent(g.summary));
  return out.join('\n');
}

const indent = (s: string, pad = '  ') =>
  s
    .trim()
    .split('\n')
    .map((l) => pad + l)
    .join('\n');

/** One line for a live event, or null for the ones not worth a line (usage, raw results…). */
export function eventLine(e: StampedEvent, botName: (id: string) => string = (id) => id): string | null {
  const who = (id?: string) => (id ? botName(id) : 'Cox');
  switch (e.type) {
    case AgentEventType.Message:
      return e.text.trim() ? `${who(e.botId)}: ${clip(e.text, 200)}` : null;
    case AgentEventType.ToolCall:
      return `  ${who(e.botId)} › ${e.name}${e.summary ? ` ${clip(e.summary, 120)}` : ''}`;
    case AgentEventType.ToolResult:
      return e.ok ? null : `  ${who(e.botId)} ✗ ${clip(e.output, 160)}`;
    case AgentEventType.PermissionRequest:
      return `⚑ ${who(e.botId)} asks to run ${e.tool}: ${clip(e.summary, 140)}`;
    case AgentEventType.PermissionResolved:
      return `  ${e.allowed ? 'allowed' : 'denied'}`;
    case AgentEventType.Delegation:
      return `${who(e.from)} → ${who(e.to)}: ${clip(e.instruction, 160)}`;
    case AgentEventType.RunDone:
      return `${who(e.botId)} finished${e.ok ? '' : ' with an error'} (${e.turns} turns, ${usd(e.costUsd)}, ${Math.round(e.durationMs / 1000)}s)`;
    case AgentEventType.Error:
      return `✗ ${who(e.botId)}: ${clip(e.message, 200)}`;
    default:
      return null;
  }
}

/** The inbox as text, with the command that answers each item. */
export function inboxText(v: InboxView): string {
  const out: string[] = [];
  if (v.goals.length) {
    out.push('Goals');
    for (const g of v.goals) {
      const how =
        g.need === 'approve_plan'
          ? `cox goal show ${g.goalId}, then cox goal approve ${g.goalId} (or: cox goal changes ${g.goalId} "…")`
          : g.need === 'ship'
            ? `cox goal pr ${g.goalId}  or  cox goal merge ${g.goalId}`
            : g.need === 'paused'
              ? `cox goal resume ${g.goalId}`
              : `cox goal show ${g.goalId}`;
      const what = { approve_plan: 'plan to approve', paused: 'paused', failed: 'failed', ship: 'ready to ship' }[g.need];
      out.push(`  ${g.goalId.padEnd(6)} ${what.padEnd(16)} ${clip(g.title, 60)}${g.detail ? ` · ${clip(g.detail, 80)}` : ''}`, `         ${how}`);
    }
    out.push('');
  }
  if (v.questions.length) {
    out.push('Questions');
    for (const q of v.questions) {
      out.push(`  ${q.id}  ${q.botName}${q.goalId ? ` (${q.goalId})` : ''}: ${q.question.trim()}`);
      if (q.options.length) out.push(`         options: ${q.options.map((o) => `"${o}"`).join(', ')}`);
      out.push(`         cox inbox answer ${q.id} "…"`);
    }
    out.push('');
  }
  if (v.approvals.length) {
    out.push('Approvals');
    for (const a of v.approvals) {
      out.push(`  ${a.requestId}  ${a.botName}${a.goalId ? ` (${a.goalId})` : ''} wants ${a.tool}: ${clip(a.summary, 120)}`, `         ${clip(a.reason, 140)}`);
      out.push(a.held ? '         held by the security gate: review it in Cox → Security' : `         cox inbox allow ${a.requestId}  ·  cox inbox deny ${a.requestId}`);
    }
    out.push('');
  }
  return out.length ? out.join('\n').trimEnd() : 'Nothing needs you. ✓';
}

/** Changed files with +/− counts; `full` adds each file's diff. */
export function changesText(c: GoalChanges, full = false): string {
  if (!c.files.length) return `No changes yet${c.repo ? ` in ${c.repo}` : ''}.`;
  const out = [`${c.files.length} files, +${c.additions} −${c.deletions}${c.branch ? ` on ${c.branch}` : ''}${c.repo ? ` (${c.repo})` : ''}`];
  const w = Math.min(60, Math.max(...c.files.map((f) => f.path.length)));
  for (const f of c.files) out.push(`  ${f.status[0]!.toUpperCase()} ${f.path.padEnd(w)}  +${f.additions} −${f.deletions}${f.uncommitted ? '  (uncommitted)' : ''}`);
  if (full) for (const f of c.files) out.push('', f.diff.trimEnd() + (f.truncated ? '\n… (diff cut; see it in Cox)' : ''));
  return out.join('\n');
}
