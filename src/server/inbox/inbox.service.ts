import fs from 'node:fs';
import { ActorType, AuditKind, GoalStatus, NotificationKind } from '../../shared/enums.js';
import type { AuditActor, Bot, Goal, InboxGoal, InboxView, Notification, Task } from '../../shared/types/index.js';

/** Finished goals stay in the inbox as "ready to ship" for this long. */
const SHIP_WINDOW_MS = 7 * 86_400_000;

export interface InboxDeps {
  bots: () => Bot[];
  gate: {
    pendingRequests(): { requestId: string; botId: string; tool: string; summary: string; held: boolean }[];
    resolve(requestId: string, allow: boolean, always?: boolean, actor?: AuditActor): void;
  };
  notifications: { list(): Notification[]; answer(id: string, answer: string): void };
  goals: { list(): Goal[] };
  tasks: () => Task[];
  /** Goal a bot is working on right now (from its run context). */
  goalOf?: (botId: string) => string | undefined;
  /** Reason text of a pending permission request (from the live events). */
  reasonOf?: (requestId: string) => string | undefined;
  audit: (e: { kind: AuditKind; actor: AuditActor; summary: string; goalId?: string; botId?: string; decision?: 'allowed' | 'denied' }) => void;
  humanName: () => string;
  exists?: (path: string) => boolean;
  now?: () => number;
}

/**
 * Everything waiting on the human, outside the browser: tool approvals, bot questions, and goals
 * that can't move on (plan to approve, paused, failed, finished but not shipped). The CLI's
 * `cox inbox` and the Claude Code tools read and answer it; the web Inbox shows the same things.
 */
export class InboxService {
  constructor(private readonly deps: InboxDeps) {}

  private actor(): AuditActor {
    return { type: ActorType.Human, name: this.deps.humanName() };
  }

  private botName(id?: string) {
    return this.deps.bots().find((b) => b.id === id)?.name ?? id ?? 'A bot';
  }

  view(): InboxView {
    const goalOf = this.deps.goalOf ?? (() => undefined);
    const approvals = this.deps.gate.pendingRequests().map((p) => {
      const goalId = goalOf(p.botId);
      return {
        requestId: p.requestId,
        botId: p.botId,
        botName: this.botName(p.botId),
        ...(goalId ? { goalId } : {}),
        tool: p.tool,
        summary: p.summary,
        reason: this.deps.reasonOf?.(p.requestId) ?? 'Needs approval',
        held: p.held,
      };
    });
    const questions = this.deps.notifications
      .list()
      .filter((n) => n.kind === NotificationKind.Question && n.answer === undefined)
      .map((n) => ({
        id: n.id,
        ...(n.botId ? { botId: n.botId } : {}),
        botName: this.botName(n.botId),
        ...(n.goalId ? { goalId: n.goalId } : {}),
        question: n.body || n.title,
        options: n.options ?? [],
        ts: Number(n.ts) || 0,
      }));
    return { approvals, questions, goals: this.goals() };
  }

  private goals(): InboxGoal[] {
    const now = this.deps.now?.() ?? Date.now();
    const exists = this.deps.exists ?? fs.existsSync;
    const tasks = this.deps.tasks();
    const out: InboxGoal[] = [];
    for (const g of this.deps.goals.list()) {
      const base = { goalId: g.id, title: g.title, status: g.status };
      if (g.status === GoalStatus.AwaitingApproval) {
        const n = tasks.filter((t) => t.goalId === g.id).length;
        out.push({ ...base, need: 'approve_plan', detail: `${n} ${n === 1 ? 'task' : 'tasks'} planned` });
      } else if (g.status === GoalStatus.Paused) {
        out.push({ ...base, need: 'paused', ...(g.reason ? { detail: g.reason } : {}) });
      } else if (g.status === GoalStatus.Failed) {
        out.push({ ...base, need: 'failed', ...(g.reason ? { detail: g.reason } : {}) });
      } else if (g.status === GoalStatus.Done && !g.pr && g.worktree && exists(g.worktree.path) && now - Date.parse(g.updatedAt) < SHIP_WINDOW_MS) {
        out.push({ ...base, need: 'ship', detail: g.proof ? `proof ${g.proof.status}` : `branch ${g.worktree.branch}` });
      }
    }
    return out;
  }

  answer(notificationId: string, answer: string) {
    const text = answer.trim().slice(0, 4000);
    if (!text) throw new Error('Type an answer.');
    const n = this.deps.notifications.list().find((x) => x.id === notificationId);
    if (!n || n.kind !== NotificationKind.Question || n.answer !== undefined) throw new Error('That question is no longer waiting.');
    this.deps.notifications.answer(notificationId, text);
    this.deps.audit({ kind: AuditKind.Approval, actor: this.actor(), summary: `Answered: ${text.slice(0, 120)}`, ...(n.botId ? { botId: n.botId } : {}), ...(n.goalId ? { goalId: n.goalId } : {}) });
  }

  /** Allow or deny a tool call. Security-held calls are decided where their findings are shown. */
  decide(requestId: string, allow: boolean, always = false) {
    const p = this.deps.gate.pendingRequests().find((x) => x.requestId === requestId);
    if (!p) throw new Error('That request is no longer waiting.');
    if (p.held && allow) throw new Error('The security gate held this one. Review its findings in Cox (Security) before allowing it.');
    this.deps.gate.resolve(requestId, allow, always, this.actor());
  }
}
