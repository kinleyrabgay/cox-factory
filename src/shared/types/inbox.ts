import type { GoalStatus } from '../enums.js';
import type { StampedEvent } from './events.js';
import type { Notification } from './notification.js';
import type { Goal } from './task.js';

/** Why a goal is waiting on the human. */
export type InboxGoalNeed = 'approve_plan' | 'paused' | 'failed' | 'ship';

/** A tool call a bot wants to make that needs the human's yes or no. */
export interface InboxApproval {
  requestId: string;
  botId: string;
  botName: string;
  goalId?: string;
  tool: string;
  summary: string;
  reason: string;
  /** Held by the security gate: decide it in the Security view, where the findings are shown. */
  held: boolean;
}

/** A bot asked the human something and waits for the answer. */
export interface InboxQuestion {
  id: string;
  botId?: string;
  botName: string;
  goalId?: string;
  question: string;
  options: string[];
  ts: number;
}

/** A goal that can't move on without the human. */
export interface InboxGoal {
  goalId: string;
  title: string;
  status: GoalStatus;
  need: InboxGoalNeed;
  /** Why it paused or failed, or what's ready (tasks planned, proof). */
  detail?: string;
}

/** GET /api/inbox: everything waiting on the human, for the CLI and Claude Code. */
export interface InboxView {
  approvals: InboxApproval[];
  questions: InboxQuestion[];
  goals: InboxGoal[];
}

/** One message of GET /api/feed (server-sent events, JSON in `data:`). */
export type FeedMessage = { kind: 'event'; event: StampedEvent } | { kind: 'goal'; goal: Goal } | { kind: 'notification'; notification: Notification };
