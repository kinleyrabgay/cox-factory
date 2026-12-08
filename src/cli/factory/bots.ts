import { AgentEventType, BotStatus, NotificationKind, ServerMessageKind, StreamDeltaType } from '../../shared/enums.js';
import type { Bot, BotMemory, BotQueue, MemoryNote, Notification, ServerMessage, StatusMap, StampedEvent } from '../../shared/types/index.js';
import { clip, table } from './kit.js';
import { botInitials } from '../../shared/text.js';

/** Pure helpers for `cox bot` and `cox chat`: matching, text rendering, and the chat stream reducer. */

type PermissionEvent = Extract<StampedEvent, { type: typeof AgentEventType.PermissionRequest }>;

/**
 * Find the bot a person meant: its id, else its name (any case), else a prefix of either.
 * Errors name the valid bots.
 */
export function matchBot(bots: Bot[], input: string): Bot {
  const q = input.trim().toLowerCase();
  const valid = () => bots.map((b) => `${b.id} (${b.name})`).join(', ') || 'none yet';
  if (!q) throw new Error(`Say which bot. Bots: ${valid()}`);
  const exact = bots.find((b) => b.id.toLowerCase() === q) ?? bots.find((b) => b.name.toLowerCase() === q);
  if (exact) return exact;
  const starts = bots.filter((b) => b.id.toLowerCase().startsWith(q) || b.name.toLowerCase().startsWith(q));
  if (starts.length === 1) return starts[0]!;
  if (starts.length > 1) throw new Error(`"${input}" matches more than one bot: ${starts.map((b) => b.id).join(', ')}.`);
  throw new Error(`No bot matches "${input}". Bots: ${valid()}`);
}

/** The bots as a table, with each bot's live status when known. */
export function botList(bots: Bot[], statuses?: StatusMap): string {
  if (!bots.length) return 'No bots yet. Add one: cox bot add <name>';
  const rows = bots.map((b) => [
    botInitials(b),
    b.id,
    b.name,
    b.role,
    b.model ?? 'default',
    statuses ? (statuses[b.id]?.status ?? BotStatus.Idle) : '-',
    [...b.skills, ...(b.localSkills ?? []).map((s) => `${s.name}*`)].join(', ') || '-',
  ]);
  return table(['', 'ID', 'NAME', 'ROLE', 'MODEL', 'STATUS', 'SKILLS'], rows);
}

/** One bot in full: its settings, skills and a memory summary. */
export function botDetail(bot: Bot, memory?: BotMemory, status?: StatusMap[string]): string {
  const out = [
    `${botInitials(bot)}  ${bot.name} (${bot.id})`,
    `  role        ${bot.role}`,
    `  reports to  ${bot.reportsTo ?? '-'}`,
    `  model       ${bot.model ?? 'project default'}`,
    `  effort      ${bot.effort ?? 'project default'}`,
    `  color       ${bot.color}`,
    `  tools       ${bot.tools.join(', ') || '-'}`,
    `  skills      ${bot.skills.join(', ') || '-'}`,
  ];
  if (bot.localSkills?.length) out.push(`  own skills  ${bot.localSkills.map((s) => s.name).join(', ')}`);
  if (status) out.push(`  status      ${status.status}${status.activity ? ` (${clip(status.activity, 80)})` : ''}`);
  if (bot.prompt.trim()) out.push('', `  Prompt: ${clip(bot.prompt, 160)}`);
  if (memory) {
    const pinned = memory.notes.filter((n) => n.pinned).length;
    out.push('', `  Memory: ${memory.notes.length} note${memory.notes.length === 1 ? '' : 's'}${pinned ? ` (${pinned} pinned)` : ''}, ${memory.suggestions.length} suggestion${memory.suggestions.length === 1 ? '' : 's'}`);
    out.push(`  See it all: cox bot memory ${bot.id}`);
  }
  return out.join('\n');
}

/** A bot's memory as text: notes, then the suggestions waiting for a decision. */
export function memoryText(botId: string, mem: BotMemory): string {
  const out = [`Notes (${mem.notes.length})`];
  if (!mem.notes.length) out.push('  none yet');
  for (const n of mem.notes) out.push(`  ${n.pinned ? '📌' : '-'} ${n.text}`);
  out.push('', `Suggestions (${mem.suggestions.length})`);
  if (!mem.suggestions.length) out.push('  none');
  for (const s of mem.suggestions) {
    out.push(`  ${s.id}  ${s.note}${s.reason ? `  (${clip(s.reason, 100)})` : ''}`);
    out.push(`    keep: cox bot memory keep ${botId} ${s.id}    ignore: cox bot memory ignore ${botId} ${s.id}`);
  }
  return out.join('\n');
}

/** Memory text (one note per line; "- " bullets and a leading 📌 mean pinned) → notes. Blank lines are skipped. */
export function parseNotes(text: string): MemoryNote[] {
  const notes: MemoryNote[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim().replace(/^[-*]\s+/, '');
    const pinned = line.startsWith('📌');
    if (pinned) line = line.slice('📌'.length).trim();
    if (line) notes.push({ text: line, pinned });
  }
  return notes;
}

/** "default"/"none"/"-" clear an optional setting (the server clears on an empty string). */
export const clearable = (v: string) => (['default', 'none', '-', ''].includes(v.trim().toLowerCase()) ? '' : v.trim());

/** `a, b ,c` → ['a','b','c']. */
export const csv = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

/** What to answer a permission prompt: y = allow, a = always, anything else (or Enter) = deny. */
export function parsePermissionAnswer(input: string): { allow: boolean; always: boolean } {
  const s = input.trim().toLowerCase();
  if (['a', 'always'].includes(s)) return { allow: true, always: true };
  if (['y', 'yes', 'allow'].includes(s)) return { allow: true, always: false };
  return { allow: false, always: false };
}

/** A question's answer: a number picks a suggested option, anything else is the answer itself. */
export function parseAnswer(input: string, options: string[] = []): string {
  const s = input.trim();
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= options.length ? options[n - 1]! : s;
}

// ---------- chat ----------

/** Where a chat turn stands. Mutated by `reduceChat`. */
export interface ChatState {
  botId: string;
  /** Text of the message we sent, to recognise its echo (the turn started). */
  sent: string | null;
  /** The bot took our message. */
  started: boolean;
  /** The turn ended (the bot went idle or hit an error). */
  done: boolean;
  /** The turn ended with an error. */
  failed: boolean;
  /** Reply text arrived as stream deltas, so the final message would be a repeat. */
  streamed: boolean;
  /** The output is in the middle of a line. */
  open: boolean;
  status?: BotStatus;
  queue?: BotQueue;
  seen: Set<string>;
}

/** What a message did: text to print and things to ask the person. */
export interface ChatStep {
  out: string;
  permission?: PermissionEvent;
  question?: Notification;
}

export const newChat = (botId: string): ChatState => ({ botId, sent: null, started: false, done: true, failed: false, streamed: false, open: false, seen: new Set() });

/** Mark the start of a turn: we are about to send `text`. */
export function beginTurn(s: ChatState, text: string) {
  s.sent = text.trim();
  s.started = false;
  s.done = false;
  s.failed = false;
}

/** Is this server message about `botId` (for `--json` filtering)? */
export function isAbout(m: ServerMessage, botId: string): boolean {
  switch (m.kind) {
    case ServerMessageKind.Event: {
      const e = m.event;
      if (e.type === AgentEventType.Delegation) return e.from === botId || e.to === botId;
      return 'botId' in e && e.botId === botId;
    }
    case ServerMessageKind.Stream:
    case ServerMessageKind.Queue:
      return m.botId === botId;
    case ServerMessageKind.Notification:
      return m.notification.botId === botId;
    default:
      return false;
  }
}

/** Fold one realtime message into the turn: what to print, and whether to ask the person something. */
export function reduceChat(s: ChatState, m: ServerMessage): ChatStep {
  let out = '';
  const line = (t: string) => {
    out += `${s.open ? '\n' : ''}${t}\n`;
    s.open = false;
  };
  const end = (failed: boolean) => {
    if (s.open) out += '\n';
    s.open = false;
    s.streamed = false;
    if (!s.done) {
      s.done = true;
      s.failed = failed;
    }
  };

  switch (m.kind) {
    case ServerMessageKind.Hello: {
      const st = m.statuses?.[s.botId];
      if (st) s.status = st.status;
      const q = m.queues?.[s.botId];
      if (q) s.queue = q;
      return { out };
    }
    case ServerMessageKind.Queue:
      if (m.botId === s.botId) s.queue = m.queue;
      return { out };
    case ServerMessageKind.Stream: {
      if (m.botId !== s.botId) return { out };
      const d = m.delta;
      if (d.type === StreamDeltaType.TextStart) {
        if (s.open) {
          out += '\n';
          s.open = false;
        }
      } else if (d.type === StreamDeltaType.Text && d.text) {
        out += d.text;
        s.streamed = true;
        s.open = !d.text.endsWith('\n');
      }
      return { out };
    }
    case ServerMessageKind.Notification: {
      const n = m.notification;
      if (n.botId !== s.botId || n.kind !== NotificationKind.Question || n.answer || s.seen.has(n.id)) return { out };
      s.seen.add(n.id);
      return { out, question: n };
    }
    case ServerMessageKind.Event:
      break;
    default:
      return { out };
  }

  const e = m.event;
  if (e.type === AgentEventType.Delegation) {
    if (e.from === s.botId || e.to === s.botId) line(`→ ${e.from} → ${e.to}: ${clip(e.instruction, 160)}`);
    return { out };
  }
  if (!('botId' in e) || e.botId !== s.botId) return { out };

  switch (e.type) {
    case AgentEventType.UserMessage:
      if (!s.started && s.sent !== null && e.text.trim() === s.sent) s.started = true;
      break;
    case AgentEventType.BotStatus:
      s.status = e.status;
      if (s.started && (e.status === BotStatus.Idle || e.status === BotStatus.Error)) end(e.status === BotStatus.Error);
      break;
    case AgentEventType.Message:
      if (s.streamed) {
        if (s.open) out += '\n';
        s.open = false;
        s.streamed = false;
      } else if (e.text.trim()) line(e.text.trim());
      break;
    case AgentEventType.ToolCall:
      line(`  › ${e.name}${e.summary ? ` ${clip(e.summary, 120)}` : ''}`);
      break;
    case AgentEventType.ToolResult:
      if (!e.ok) line(`  ✗ ${clip(e.output, 160)}`);
      break;
    case AgentEventType.PermissionRequest:
      return { out, permission: e };
    case AgentEventType.RunDone:
      line(`  done${e.ok ? '' : ' with an error'} (${e.turns} turn${e.turns === 1 ? '' : 's'}, $${e.costUsd.toFixed(2)}, ${Math.round(e.durationMs / 1000)}s)`);
      break;
    case AgentEventType.Error:
      line(`✗ ${clip(e.message, 300)}`);
      // An error before the bot took the message means it was never sent (e.g. unknown bot).
      if (!s.started) end(true);
      break;
  }
  return { out };
}

/** The queue as text, for `/queue`. */
export function queueText(q?: BotQueue): string {
  if (!q || (!q.items.length && !q.hold && !q.steers.length)) return 'Nothing queued.';
  const out: string[] = [];
  q.items.forEach((it, i) => out.push(`  ${i + 1}. ${clip(it.text, 100)}`));
  for (const st of q.steers) out.push(`  steer (${st.status}): ${clip(st.text, 100)}`);
  if (q.hold) out.push(`  on hold: ${q.hold.reason}`);
  return out.join('\n');
}
