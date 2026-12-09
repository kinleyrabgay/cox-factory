import { AgentEventType, BotStatus, ServerMessageKind, StateType, StreamDeltaType } from '../../shared/enums.js';
import type { Bot, Goal, InboxView, MemorySuggestion, RequirementsPack, Todo, ScheduleView, SecurityFinding, ServerMessage, StampedEvent, Task } from '../../shared/types/index.js';

/** What the terminal UI knows about the project. Filled from REST, kept live by the WebSocket. */
export interface TuiState {
  bots: Bot[];
  goals: Goal[];
  tasks: Task[];
  inbox: InboxView;
  /** Notes bots suggested remembering, waiting for you to keep or dismiss. */
  memory: MemorySuggestion[];
  /** Your todos for this project (open first). */
  todos: Todo[];
  /** Business-analyst requirements packs (newest first). */
  requirements: RequirementsPack[];
  schedules: ScheduleView[];
  findings: SecurityFinding[];
  /** Newest last; capped at EVENT_LIMIT. */
  events: StampedEvent[];
  statuses: Record<string, { status: BotStatus; activity?: string }>;
  /** Text a bot is streaming right now (cleared when its message lands). */
  streaming: Record<string, string>;
  costUsd: number;
  connected: boolean;
}

export const EVENT_LIMIT = 2000;

export const emptyState = (): TuiState => ({
  bots: [],
  goals: [],
  tasks: [],
  inbox: { approvals: [], questions: [], goals: [] },
  memory: [],
  todos: [],
  requirements: [],
  schedules: [],
  findings: [],
  events: [],
  statuses: {},
  streaming: {},
  costUsd: 0,
  connected: false,
});

const pushEvents = (list: StampedEvent[], more: StampedEvent[]) => {
  const out = list.concat(more);
  return out.length > EVENT_LIMIT ? out.slice(out.length - EVENT_LIMIT) : out;
};

/** Fold one server push into the state. Returns the same object when nothing changed. */
export function reduce(s: TuiState, m: ServerMessage): TuiState {
  switch (m.kind) {
    case ServerMessageKind.Hello:
      return { ...s, events: pushEvents([], m.history), statuses: { ...m.statuses }, costUsd: m.costUsd, connected: true };
    case ServerMessageKind.Event: {
      const e = m.event;
      const next: TuiState = { ...s, events: pushEvents(s.events, [e]) };
      if (e.type === AgentEventType.BotStatus) {
        next.statuses = { ...s.statuses, [e.botId]: { status: e.status, ...(e.activity ? { activity: e.activity } : {}) } };
        if (e.status === BotStatus.Idle || e.status === BotStatus.Error) next.streaming = without(s.streaming, e.botId);
      } else if (e.type === AgentEventType.Message) {
        next.streaming = without(s.streaming, e.botId);
      } else if (e.type === AgentEventType.RunDone) {
        next.costUsd = s.costUsd + (e.costUsd ?? 0);
      }
      return next;
    }
    case ServerMessageKind.Stream: {
      const d = m.delta;
      if (d.type === StreamDeltaType.TextStart) return { ...s, streaming: { ...s.streaming, [m.botId]: '' } };
      if (d.type === StreamDeltaType.Text) return { ...s, streaming: { ...s.streaming, [m.botId]: (s.streaming[m.botId] ?? '') + d.text } };
      return s;
    }
    case ServerMessageKind.State: {
      const e = m.event;
      if (e.type === StateType.Bots) return { ...s, bots: e.bots };
      if (e.type === StateType.Goals) return { ...s, goals: e.goals };
      if (e.type === StateType.Tasks) return { ...s, tasks: e.tasks };
      if (e.type === StateType.Findings) return { ...s, findings: e.findings };
      if (e.type === StateType.Todos) return { ...s, todos: e.todos };
      if (e.type === StateType.Requirements) return { ...s, requirements: e.requirements };
      if (e.type === StateType.Automation) return { ...s, schedules: e.automation.schedules };
      return s;
    }
    default:
      return s;
  }
}

function without<T>(rec: Record<string, T>, key: string): Record<string, T> {
  if (!(key in rec)) return rec;
  const { [key]: _drop, ...rest } = rec;
  return rest;
}

/** Events one bot took part in (its own, messages to it, delegations from or to it). */
export function botEvents(events: StampedEvent[], botId: string): StampedEvent[] {
  return events.filter((e) => {
    if ('botId' in e && e.botId === botId) return true;
    if (e.type === AgentEventType.Delegation) return e.from === botId || e.to === botId;
    return false;
  });
}

/** How many things wait on the human (tab badge); memory suggestions count when given. */
export const inboxCount = (v: InboxView, memory: MemorySuggestion[] = []) => v.approvals.length + v.questions.length + v.goals.length + memory.length;
