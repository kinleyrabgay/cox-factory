import fs from 'node:fs';
import path from 'node:path';
import { AgentEventType, ServerMessageKind, type WorkPhase } from '../../shared/enums.js';
import { applyRateLimit, applyUsage, emptyUsage } from '../../shared/usage/reducer.js';
import type {
  AccountUsage,
  AgentEvent,
  ConsoleLine,
  Notification,
  BotQueue,
  PreviewState,
  QueueMap,
  ServerMessage,
  StampedEvent,
  StateEvent,
  StatusMap,
  StreamDelta,
  UsageSummary,
} from '../../shared/types/index.js';
import { CONSOLE_LIMIT, CONSOLE_TAIL, HISTORY_LIMIT } from '../config/constants.js';
import { hiddenFromMembers } from '../room/access.js';

/** A connected UI. */
export interface Client {
  send(data: string): void;
  /** A team room member's tab: never the primary (bridge) tab, never counts as "the human is here", no private pushes. */
  guest?: boolean;
}

/** Listeners get the stamped event (with goalId when it happened inside a goal run). */
export type EventListener = (event: StampedEvent) => void;

/** What a bot is currently working on; events from that bot are attributed to it. */
export interface RunContext {
  goalId?: string;
  taskId?: string;
  phase?: WorkPhase;
}

/**
 * The realtime hub: fans events out to every connected UI, keeps the state a newly
 * connected UI needs (history, statuses, previews, usage), and logs events to JSONL.
 */
export class Hub {
  private clients = new Set<Client>();
  /** Clients whose tab is visible and focused. */
  private active = new Set<Client>();
  private notificationListeners = new Set<(n: Notification) => void>();
  private listeners = new Set<EventListener>();
  /** The UI tab that executes bridge commands (most recently focused). Other tabs only watch. */
  private primary: Client | null = null;
  private history: StampedEvent[] = [];
  private seq = 0;
  private readonly logFile: string;
  /** Log writes run one after another, so a rewrite (dropping events) never races an append. */
  private logQueue: Promise<unknown> = Promise.resolve();
  private consoles: Record<string, ConsoleLine[]> = {};
  private notifications: () => Notification[] = () => [];
  private queues: () => QueueMap = () => ({});
  /** Current run context per bot (set by the Team for the duration of a run). */
  private contexts = new Map<string, RunContext>();

  readonly statuses: StatusMap = {};
  readonly previews: Record<string, PreviewState> = {};
  costUsd = 0;
  usage: UsageSummary = emptyUsage();
  account: AccountUsage | null = null;

  constructor(runsDir: string) {
    fs.mkdirSync(runsDir, { recursive: true });
    this.logFile = path.join(runsDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
  }

  // ---------- clients ----------

  add(client: Client) {
    this.clients.add(client);
    if (!client.guest) this.primary ??= client;
    this.sendTo(client, {
      kind: ServerMessageKind.Hello,
      history: this.history,
      statuses: this.statuses,
      costUsd: this.costUsd,
      usage: this.usage,
      account: client.guest ? null : this.account,
      previews: this.previews,
      consoles: this.consoles,
      notifications: this.notifications(),
      queues: this.queues(),
    });
  }

  remove(client: Client) {
    const before = this.isActive;
    this.clients.delete(client);
    this.active.delete(client);
    if (this.primary === client) this.primary = [...this.clients].filter((c) => !c.guest).at(-1) ?? null;
    if (before !== this.isActive) for (const fn of this.presenceListeners) fn();
  }

  focus(client: Client) {
    if (this.clients.has(client) && !client.guest) this.primary = client;
  }

  private presenceListeners: (() => void)[] = [];

  /** Called when the human starts or stops looking at Cox (any tab). */
  onPresence(fn: () => void) {
    this.presenceListeners.push(fn);
  }

  /** A UI tab reports whether it is visible and focused. */
  setPresence(client: Client, active: boolean) {
    if (!this.clients.has(client) || client.guest) return;
    const before = this.isActive;
    if (active) {
      this.active.add(client);
      this.primary = client;
    } else this.active.delete(client);
    if (before !== this.isActive) for (const fn of this.presenceListeners) fn();
  }

  /** True while the human is looking at a Cox tab. */
  get isActive() {
    return this.active.size > 0;
  }

  /** An owner tab is open (members' tabs can't run the in-app browser). */
  get hasUi() {
    for (const c of this.clients) if (!c.guest) return true;
    return false;
  }

  /** Send to the primary UI only. Returns false when no UI is open. */
  toPrimary(msg: ServerMessage): boolean {
    if (!this.primary) return false;
    return this.sendTo(this.primary, msg);
  }

  // ---------- events ----------

  /**
   * Broadcast, record and log an event. It is stamped with a goalId from `ctx`, or else from the
   * run context of the bot it concerns (so permission requests, tool calls and delegations made
   * during a goal run are attributed to that goal without every emitter knowing about goals).
   */
  emit(event: AgentEvent, ctx?: RunContext) {
    const goalId = ctx?.goalId ?? this.contextOf(subjectBot(event))?.goalId;
    const stamped = { ...event, ts: Date.now(), seq: ++this.seq, ...(goalId ? { goalId } : {}) } as StampedEvent;
    this.reduce(event);
    this.history.push(stamped);
    if (this.history.length > HISTORY_LIMIT) this.history.splice(0, this.history.length - HISTORY_LIMIT);
    this.appendLog(JSON.stringify(stamped) + '\n');
    this.broadcast({ kind: ServerMessageKind.Event, event: stamped });
    for (const fn of this.listeners) fn(stamped);
  }

  /** This run's log file name without the extension (e.g. `2026-12-09T09-53-26-697Z`). */
  get logStem() {
    return path.basename(this.logFile, '.jsonl');
  }

  private appendLog(text: string) {
    this.logQueue = this.logQueue.then(() => fs.promises.appendFile(this.logFile, text)).catch(() => {});
  }

  /** Resolves when every queued log write has landed. */
  flushLog(): Promise<void> {
    return this.logQueue.then(() => undefined);
  }

  /**
   * Start with earlier events already in history (a restored conversation). They are re-sequenced after
   * this run's own, keep their time, are logged tagged with `resumedFrom`, and are not broadcast.
   */
  seed(events: StampedEvent[], resumedFrom: string) {
    const out = events.map((e) => ({ ...e, seq: ++this.seq, resumedFrom }) as StampedEvent);
    this.history.push(...out);
    if (this.history.length > HISTORY_LIMIT) this.history.splice(0, this.history.length - HISTORY_LIMIT);
    if (out.length) this.appendLog(out.map((e) => JSON.stringify(e)).join('\n') + '\n');
  }

  /**
   * Forget events: out of memory, out of this run's log file (rewritten atomically after queued
   * appends), and out of every open UI. Returns how many were dropped.
   */
  async dropEvents(match: (e: StampedEvent) => boolean): Promise<number> {
    const gone = this.history.filter(match);
    const seqs = new Set(gone.map((e) => e.seq));
    this.history = this.history.filter((e) => !seqs.has(e.seq));
    await (this.logQueue = this.logQueue.then(() => rewriteLog(this.logFile, (e) => !match(e))).catch(() => {}));
    if (seqs.size) this.broadcast({ kind: ServerMessageKind.EventsRemoved, seqs: [...seqs] });
    return seqs.size;
  }

  /** Attribute a bot's events to a goal/task/phase until cleared (pass null). */
  setRunContext(botId: string, ctx: RunContext | null) {
    if (ctx && (ctx.goalId || ctx.taskId || ctx.phase)) this.contexts.set(botId, ctx);
    else this.contexts.delete(botId);
  }

  contextOf(botId: string | undefined): RunContext | undefined {
    return botId ? this.contexts.get(botId) : undefined;
  }

  onEvent(fn: EventListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Streaming deltas are broadcast only — never stored or logged. */
  stream(botId: string, delta: StreamDelta) {
    this.broadcast({ kind: ServerMessageKind.Stream, botId, delta });
  }

  state(event: StateEvent) {
    this.broadcast({ kind: ServerMessageKind.State, event });
  }

  /** Where the hello message gets the inbox from. */
  useNotifications(source: () => Notification[]) {
    this.notifications = source;
  }

  /** Where the hello message gets bots' message queues from. */
  useQueues(source: () => QueueMap) {
    this.queues = source;
  }

  /** A bot's queue, hold or steers changed. */
  queue(botId: string, queue: BotQueue) {
    this.broadcast({ kind: ServerMessageKind.Queue, botId, queue });
  }

  /** Broadcast a new or updated notification; listeners hear only new ones. */
  notification(notification: Notification, created = false) {
    this.broadcast({ kind: ServerMessageKind.Notification, notification });
    if (created) for (const fn of this.notificationListeners) fn(notification);
  }

  onNotification(fn: (n: Notification) => void): () => void {
    this.notificationListeners.add(fn);
    return () => this.notificationListeners.delete(fn);
  }

  setAccount(account: AccountUsage | null) {
    this.account = account;
    this.broadcast({ kind: ServerMessageKind.Account, account });
  }

  // ---------- previews ----------

  preview(botId: string, state: PreviewState | null) {
    if (state) this.previews[botId] = state;
    else {
      delete this.previews[botId];
      delete this.consoles[botId];
    }
    this.broadcast({ kind: ServerMessageKind.Preview, botId, state });
  }

  console(botId: string, line: ConsoleLine) {
    const lines = (this.consoles[botId] ??= []);
    lines.push(line);
    if (lines.length > CONSOLE_LIMIT) lines.splice(0, lines.length - CONSOLE_LIMIT);
    this.broadcast({ kind: ServerMessageKind.Console, botId, line });
  }

  recentConsole(botId: string, n = CONSOLE_TAIL): ConsoleLine[] {
    return (this.consoles[botId] ?? []).slice(-n);
  }

  // ---------- internals ----------

  private reduce(event: AgentEvent) {
    switch (event.type) {
      case AgentEventType.BotStatus:
        this.statuses[event.botId] = { status: event.status, activity: event.activity };
        break;
      case AgentEventType.RunDone:
        this.costUsd += event.costUsd;
        break;
      case AgentEventType.Usage:
        this.usage = applyUsage(this.usage, event);
        break;
      case AgentEventType.RateLimit:
        this.usage = applyRateLimit(this.usage, event);
        break;
    }
  }

  private sendTo(client: Client, msg: ServerMessage): boolean {
    try {
      client.send(JSON.stringify(msg));
      return true;
    } catch {
      this.remove(client);
      return false;
    }
  }

  private broadcast(msg: ServerMessage) {
    const data = JSON.stringify(msg);
    const hidden = hiddenFromMembers(msg);
    for (const c of this.clients) {
      if (hidden && c.guest) continue;
      try {
        c.send(data);
      } catch {
        this.remove(c);
      }
    }
  }
}

/** The bot an event is about (delegations: the delegating bot). */
function subjectBot(event: AgentEvent): string | undefined {
  if (event.type === AgentEventType.Delegation) return event.from;
  return 'botId' in event ? event.botId : undefined;
}

/** Rewrite a JSONL log keeping only the events `keep` accepts (unparseable lines are kept); temp file + rename. */
export function rewriteLog(file: string, keep: (e: StampedEvent) => boolean): void {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  const lines = text.split('\n').filter((l) => {
    if (!l.trim()) return false;
    try {
      return keep(JSON.parse(l) as StampedEvent);
    } catch {
      return true;
    }
  });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, lines.length ? lines.join('\n') + '\n' : '');
  fs.renameSync(tmp, file);
}
