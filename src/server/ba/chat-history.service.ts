import fs from 'node:fs';
import path from 'node:path';
import { AgentEventType } from '../../shared/enums.js';
import type { ChatConversation, ChatTranscript, StampedEvent } from '../../shared/types/index.js';
import { rewriteLog, type Hub } from '../realtime/hub.js';

/** The events that make up a chat; everything else in a run log (status, usage…) is not history. */
const CHAT_TYPES = new Set<string>([
  AgentEventType.UserMessage,
  AgentEventType.Message,
  AgentEventType.ToolCall,
  AgentEventType.ToolResult,
  AgentEventType.PermissionRequest,
  AgentEventType.PermissionResolved,
  AgentEventType.RunDone,
  AgentEventType.TurnChanges,
  AgentEventType.Error,
]);

const STEM = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
const BOT = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const TITLE_MAX = 80;

const botOf = (e: StampedEvent): string | undefined => ('botId' in e && typeof e.botId === 'string' ? e.botId : undefined);
const isChat = (e: StampedEvent) => CHAT_TYPES.has(e.type) && !!botOf(e);

/** One bot's chat events between two resets, in one log. `firstSeq`..`lastSeq` bound its events. */
interface Segment extends ChatConversation {
  stem: string;
  firstSeq: number;
  lastSeq: number;
  /** Events counted (zero for a segment that only has a reset marker so far). */
  events: number;
  hasUser: boolean;
  /** Set when this is a copy of an earlier run's conversation made at a server restart. */
  resumedFrom?: string;
}

export interface ChatHistoryDeps {
  /** `.cox/runs`. */
  dir: string;
  /** The running server's log stem; its newest conversation per bot is "current". */
  currentStem: () => string;
  /** Drop events from the live hub (memory, its log file, open UIs). */
  dropLive: (match: (e: StampedEvent) => boolean) => Promise<number>;
  /** Make a bot forget its conversation (same as "New session"). */
  resetBot: (botId: string) => void;
  /** Is the bot working right now? */
  busy: (botId: string) => boolean;
}

export const conversationId = (stem: string, botId: string, firstSeq: number) => `${stem}:${botId}:${firstSeq}`;

/** Strict parse of an id: only well-formed ids ever reach the file system. */
export function parseConversationId(id: string): { stem: string; botId: string; firstSeq: number } {
  const [stem, botId, seq, ...rest] = String(id).split(':');
  if (rest.length || !stem || !botId || !seq || !STEM.test(stem) || !BOT.test(botId) || !/^\d{1,12}$/.test(seq)) throw new Error('Not a valid conversation id.');
  return { stem, botId, firstSeq: Number(seq) };
}

/**
 * The chat history of a BA project, read from the run logs (`.cox/runs/*.jsonl`): one conversation per
 * bot per stretch between "New session" resets. Parsing is cached per file by mtime and size.
 */
export class ChatHistoryService {
  private readonly cache = new Map<string, { mtimeMs: number; size: number; segments: Segment[] }>();

  constructor(private readonly deps: ChatHistoryDeps) {}

  private stems(): string[] {
    try {
      return fs
        .readdirSync(this.deps.dir)
        .filter((f) => f.endsWith('.jsonl') && STEM.test(f.slice(0, -6)))
        .map((f) => f.slice(0, -6))
        .sort();
    } catch {
      return [];
    }
  }

  private file(stem: string) {
    return path.join(this.deps.dir, `${stem}.jsonl`);
  }

  private segmentsOf(stem: string): Segment[] {
    const file = this.file(stem);
    let st: fs.Stats;
    try {
      st = fs.statSync(file);
    } catch {
      this.cache.delete(stem);
      return [];
    }
    const hit = this.cache.get(stem);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.segments;
    const segments = parseSegments(stem, fs.readFileSync(file, 'utf8'));
    this.cache.set(stem, { mtimeMs: st.mtimeMs, size: st.size, segments });
    return segments;
  }

  /** Every segment of every log, oldest first, with `current` set on the live one. */
  private all(): Segment[] {
    const live = this.deps.currentStem();
    const out: Segment[] = [];
    for (const stem of this.stems()) {
      const segs = this.segmentsOf(stem);
      const lastOfBot = new Map<string, Segment>();
      for (const s of segs) lastOfBot.set(s.botId, s);
      out.push(...segs.map((s) => ({ ...s, current: stem === live && lastOfBot.get(s.botId) === s })));
    }
    return out;
  }

  /** Conversations with at least one message from you, newest first. Copies made at restarts hide their originals. */
  list(botId?: string): ChatConversation[] {
    const all = this.all();
    const hidden = new Set(all.map((s) => s.resumedFrom).filter(Boolean));
    return all
      .filter((s) => s.hasUser && !hidden.has(s.id) && (!botId || s.botId === botId))
      .sort((a, b) => b.startedAt - a.startedAt || (a.stem < b.stem ? 1 : -1))
      .map(publicOf);
  }

  /** The newest conversation per bot among earlier runs, or none for a bot whose latest stretch is empty (it was reset). */
  lastPerBot(): Map<string, { id: string; events: StampedEvent[] }> {
    const live = this.deps.currentStem();
    const latest = new Map<string, Segment>();
    for (const s of this.all()) if (s.stem !== live) latest.set(s.botId, s);
    const out = new Map<string, { id: string; events: StampedEvent[] }>();
    for (const [botId, s] of latest) if (s.hasUser) out.set(botId, { id: s.id, events: this.eventsOf(s) });
    return out;
  }

  private find(id: string): Segment {
    const { stem, botId, firstSeq } = parseConversationId(id);
    const seg = this.segmentsOf(stem).find((s) => s.botId === botId && s.firstSeq === firstSeq);
    if (!seg) throw new Error('That conversation no longer exists.');
    return this.all().find((s) => s.id === seg.id) ?? seg;
  }

  private eventsOf(s: Segment): StampedEvent[] {
    const out: StampedEvent[] = [];
    for (const e of readEvents(this.file(s.stem))) if (inSegment(e, s)) out.push(e);
    return out;
  }

  get(id: string): ChatTranscript {
    const seg = this.find(id);
    return { conversation: publicOf(seg), events: this.eventsOf(seg) };
  }

  /** Delete conversations for real: their events leave the logs. Deleting the live one also makes the bot forget it. */
  async remove(ids: string[]): Promise<{ removed: number }> {
    const segs = new Map<string, Segment>();
    const all = this.all();
    for (const id of ids) {
      let seg: Segment | undefined = this.find(id);
      // The copy made at a restart goes together with the conversation it was copied from.
      const seen = new Set<string>();
      while (seg && !seen.has(seg.id)) {
        seen.add(seg.id);
        segs.set(seg.id, seg);
        const from: string | undefined = seg.resumedFrom;
        seg = from ? all.find((s) => s.id === from) : undefined;
      }
    }
    const live = this.deps.currentStem();
    const resets = new Set<string>();
    for (const s of segs.values()) {
      if (s.stem === live && s.current) {
        if (this.deps.busy(s.botId)) throw new Error('Stop the bot before deleting the conversation it is in.');
        resets.add(s.botId);
      }
    }
    let removed = 0;
    const byStem = new Map<string, Segment[]>();
    for (const s of segs.values()) byStem.set(s.stem, [...(byStem.get(s.stem) ?? []), s]);
    for (const [stem, list] of byStem) {
      const match = (e: StampedEvent) => isChat(e) && list.some((s) => inSegment(e, s));
      if (stem === live) removed += await this.deps.dropLive(match);
      else {
        rewriteLog(this.file(stem), (e) => {
          const hit = match(e);
          if (hit) removed++;
          return !hit;
        });
      }
      this.cache.delete(stem);
    }
    for (const botId of resets) this.deps.resetBot(botId);
    return { removed };
  }

  /** Delete every conversation of a bot. */
  async clear(botId: string): Promise<{ removed: number }> {
    if (!BOT.test(botId)) throw new Error('Not a valid bot id.');
    const ids = this.list(botId).map((c) => c.id);
    if (!ids.length) return { removed: 0 };
    return this.remove(ids);
  }
}

const publicOf = (s: Segment): ChatConversation => ({ id: s.id, botId: s.botId, title: s.title, startedAt: s.startedAt, endedAt: s.endedAt, messages: s.messages, current: s.current });

const inSegment = (e: StampedEvent, s: Segment) => isChat(e) && botOf(e) === s.botId && e.seq >= s.firstSeq && e.seq <= s.lastSeq;

function readEvents(file: string): StampedEvent[] {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const out: StampedEvent[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as StampedEvent;
      if (e && typeof e.type === 'string' && typeof e.seq === 'number') out.push(e);
    } catch {
      // A half-written last line: ignore it.
    }
  }
  return out;
}

/**
 * A readable title: a requirements-pack prompt becomes "Requirements pack: <the idea>", and
 * markdown marks (headings, fences, emphasis) are dropped from anything else.
 */
export const titleOf = (text: string) => {
  const pack = /^#\s*Requirements pack\b[\s\S]*?```\s*\n?([\s\S]*?)```/.exec(text.trim());
  const raw = pack ? `Requirements pack: ${pack[1]}` : text;
  const t = raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[*_`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1).trimEnd()}…` : t;
};

/** Split a log into per-bot conversations at session resets. */
export function parseSegments(stem: string, text: string): Segment[] {
  const done: Segment[] = [];
  const open = new Map<string, Segment>();
  const begin = (botId: string, seq: number, ts: number): Segment => {
    const s: Segment = { id: conversationId(stem, botId, seq), stem, botId, title: '', startedAt: ts, endedAt: ts, messages: 0, current: false, firstSeq: seq, lastSeq: seq, events: 0, hasUser: false };
    open.set(botId, s);
    done.push(s);
    return s;
  };
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let e: StampedEvent;
    try {
      e = JSON.parse(line) as StampedEvent;
    } catch {
      continue;
    }
    const botId = botOf(e);
    if (!botId || typeof e.seq !== 'number') continue;
    if (e.type === AgentEventType.SessionReset) {
      const cur = open.get(botId);
      if (cur) cur.lastSeq = e.seq;
      begin(botId, e.seq + 1, e.ts);
      // The new stretch owns events after the marker; its first seq is set when one arrives.
      open.get(botId)!.events = 0;
      continue;
    }
    if (!CHAT_TYPES.has(e.type)) continue;
    let s = open.get(botId);
    if (!s || s.events === 0) {
      s = s ?? begin(botId, e.seq, e.ts);
      s.firstSeq = e.seq;
      s.id = conversationId(stem, botId, e.seq);
      s.startedAt = e.ts;
    }
    s.events++;
    s.lastSeq = Infinity;
    s.endedAt = e.ts;
    if (e.resumedFrom) s.resumedFrom ??= e.resumedFrom;
    if (e.type === AgentEventType.UserMessage) {
      s.hasUser = true;
      s.messages++;
      if (!s.title) s.title = titleOf(e.text);
    } else if (e.type === AgentEventType.Message) s.messages++;
  }
  return done;
}

/** A BA project opens on each bot's last conversation (its Claude session resumes too), not an empty chat. Dev projects are left alone. */
export function restoreChats(mode: string, chats: ChatHistoryService, hub: Pick<Hub, 'seed'>): void {
  if (mode !== 'ba') return;
  for (const { id, events } of chats.lastPerBot().values()) hub.seed(events, id);
}
