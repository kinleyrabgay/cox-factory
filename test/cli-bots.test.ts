import { describe, expect, it } from 'vitest';
import { beginTurn, botDetail, botList, clearable, csv, isAbout, matchBot, memoryText, newChat, parseAnswer, parseNotes, parsePermissionAnswer, queueText, reduceChat } from '../src/cli/factory/bots.js';
import { AgentEventType, BotStatus, NotificationKind, ServerMessageKind, StreamDeltaType } from '../src/shared/enums.js';
import type { Bot, Notification, ServerMessage } from '../src/shared/types/index.js';

const bot = (id: string, name: string, over: Partial<Bot> = {}): Bot =>
  ({ id, dir: `01-${id}`, order: 1, name, role: 'dev', color: '#000', avatar: '🤖', tools: ['Read'], skills: [], prompt: '', localSkills: [], ...over }) as Bot;
const bots = [bot('team-lead', 'Team Lead'), bot('dev-one', 'Dana'), bot('dev-two', 'Dev Two')];

const ev = (event: Record<string, unknown>): ServerMessage => ({ kind: ServerMessageKind.Event, event: { ts: 1, seq: 1, ...event } as never });
const status = (s: BotStatus, botId = 'dev-one') => ev({ type: AgentEventType.BotStatus, botId, status: s });
const user = (text: string) => ev({ type: AgentEventType.UserMessage, botId: 'dev-one', text, from: 'human' });
const stream = (delta: unknown, botId = 'dev-one'): ServerMessage => ({ kind: ServerMessageKind.Stream, botId, delta }) as never;

describe('matchBot', () => {
  it('matches id, name, and prefix without caring about case', () => {
    expect(matchBot(bots, 'dev-one').id).toBe('dev-one');
    expect(matchBot(bots, 'DANA').id).toBe('dev-one');
    expect(matchBot(bots, 'team').id).toBe('team-lead');
  });
  it('lists the valid bots when nothing matches or it is ambiguous', () => {
    expect(() => matchBot(bots, 'nope')).toThrow(/Bots: team-lead \(Team Lead\), dev-one \(Dana\)/);
    expect(() => matchBot(bots, 'dev')).toThrow(/dev-one, dev-two/);
    expect(() => matchBot(bots, ' ')).toThrow(/Say which bot/);
  });
});

describe('rendering', () => {
  it('lists bots with status and skills', () => {
    const text = botList([bot('a', 'Alpha', { model: 'sonnet', skills: ['lint'], localSkills: [{ name: 'own' } as never] })], { a: { status: BotStatus.Working } });
    expect(text).toContain('Alpha');
    expect(text).toContain('sonnet');
    expect(text).toContain('working');
    expect(text).toContain('lint, own*');
    expect(botList([])).toMatch(/No bots yet/);
  });
  it('shows a bot with a memory summary', () => {
    const text = botDetail(bot('a', 'Alpha'), { notes: [{ text: 'x', pinned: true }], suggestions: [] });
    expect(text).toContain('1 note (1 pinned), 0 suggestions');
  });
  it('shows memory with the commands that act on suggestions', () => {
    const text = memoryText('a', { notes: [{ text: 'use pnpm', pinned: true }], suggestions: [{ id: 's1', botId: 'a', note: 'prefers tabs', ts: '' }] });
    expect(text).toContain('📌 use pnpm');
    expect(text).toContain('cox bot memory keep a s1');
  });
  it('shows the queue', () => {
    expect(queueText(undefined)).toBe('Nothing queued.');
    expect(queueText({ items: [{ id: '1', text: 'next', createdAt: 0 }], hold: null, steers: [], resumeAtReset: false })).toContain('1. next');
  });
});

describe('input parsing', () => {
  it('parses memory notes', () => {
    expect(parseNotes('- one\n\n📌 two\n* three\n')).toEqual([
      { text: 'one', pinned: false },
      { text: 'two', pinned: true },
      { text: 'three', pinned: false },
    ]);
  });
  it('parses flags, permission replies and answers', () => {
    expect(clearable('Default')).toBe('');
    expect(clearable(' sonnet ')).toBe('sonnet');
    expect(csv('Read, Grep ,')).toEqual(['Read', 'Grep']);
    expect(parsePermissionAnswer('y')).toEqual({ allow: true, always: false });
    expect(parsePermissionAnswer('a')).toEqual({ allow: true, always: true });
    expect(parsePermissionAnswer('')).toEqual({ allow: false, always: false });
    expect(parseAnswer('2', ['x', 'y'])).toBe('y');
    expect(parseAnswer('9', ['x', 'y'])).toBe('9');
    expect(parseAnswer(' free text ')).toBe('free text');
  });
});

describe('reduceChat', () => {
  it('streams text, shows tools, and finishes when the bot goes idle after taking the message', () => {
    const s = newChat('dev-one');
    beginTurn(s, 'hello');
    let out = '';
    const feed = (m: ServerMessage) => (out += reduceChat(s, m).out);
    feed(status(BotStatus.Idle));
    expect(s.done).toBe(false);
    for (const m of [
      user('hello'),
      status(BotStatus.Thinking),
      stream({ type: StreamDeltaType.TextStart }),
      stream({ type: StreamDeltaType.Text, text: 'Hi ' }),
      stream({ type: StreamDeltaType.Text, text: 'there' }),
      ev({ type: AgentEventType.Message, botId: 'dev-one', text: 'Hi there' }),
      ev({ type: AgentEventType.ToolCall, botId: 'dev-one', toolUseId: 't', name: 'Read', summary: 'a.ts', input: {} }),
    ])
      feed(m);
    expect(s.done).toBe(false);
    expect(out).toBe('Hi there\n  › Read a.ts\n');
    feed(status(BotStatus.Idle));
    expect(s.done).toBe(true);
    expect(s.failed).toBe(false);
  });
  it('prints a full message when nothing streamed, and ignores other bots', () => {
    const s = newChat('dev-one');
    beginTurn(s, 'x');
    expect(reduceChat(s, ev({ type: AgentEventType.Message, botId: 'dev-one', text: 'Done.' })).out).toBe('Done.\n');
    expect(reduceChat(s, ev({ type: AgentEventType.Message, botId: 'other', text: 'no' })).out).toBe('');
  });
  it('flags a failed turn and an error before the message was taken', () => {
    const s = newChat('dev-one');
    beginTurn(s, 'x');
    expect(reduceChat(s, ev({ type: AgentEventType.Error, botId: 'dev-one', message: 'boom' })).out).toBe('✗ boom\n');
    expect(s.done).toBe(true);
    expect(s.failed).toBe(true);
    const t = newChat('dev-one');
    beginTurn(t, 'x');
    reduceChat(t, user('x'));
    reduceChat(t, status(BotStatus.Error));
    expect(t.failed).toBe(true);
  });
  it('surfaces permission requests and open questions once', () => {
    const s = newChat('dev-one');
    const perm = reduceChat(s, ev({ type: AgentEventType.PermissionRequest, botId: 'dev-one', requestId: 'r1', tool: 'Bash', summary: 'ls', input: {}, reason: '' }));
    expect(perm.permission?.requestId).toBe('r1');
    const n: Notification = { id: 'n1', ts: 1, kind: NotificationKind.Question, title: 'Which?', body: '', botId: 'dev-one', read: false };
    const msg: ServerMessage = { kind: ServerMessageKind.Notification, notification: n };
    expect(reduceChat(s, msg).question?.id).toBe('n1');
    expect(reduceChat(s, msg).question).toBeUndefined();
    expect(reduceChat(s, { kind: ServerMessageKind.Notification, notification: { ...n, id: 'n2', answer: 'a' } }).question).toBeUndefined();
  });
  it('filters messages for --json', () => {
    expect(isAbout(status(BotStatus.Idle), 'dev-one')).toBe(true);
    expect(isAbout(status(BotStatus.Idle, 'x'), 'dev-one')).toBe(false);
    expect(isAbout(stream({ type: StreamDeltaType.Thinking }), 'dev-one')).toBe(true);
  });
});
