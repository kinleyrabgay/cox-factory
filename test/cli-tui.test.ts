import { describe, expect, it } from 'vitest';
import { AgentEventType, BotStatus, ServerMessageKind, StateType, StreamDeltaType } from '../src/shared/enums.js';
import type { ServerMessage, StampedEvent } from '../src/shared/types/index.js';
import { fit, scrollTo, stripAnsi, width, wrapText } from '../src/cli/tui/screen.js';
import { botEvents, emptyState, EVENT_LIMIT, inboxCount, reduce } from '../src/cli/tui/state.js';
import { VIEWS } from '../src/cli/tui/views.js';

const ev = (e: object, ts = 1): StampedEvent => ({ ts, ...e }) as StampedEvent;

describe('tui screen', () => {
  it('measures wide characters and ignores colour codes', () => {
    expect(width('abc')).toBe(3);
    expect(width('🤖 x')).toBe(4);
    expect(width('\x1b[31mred\x1b[39m')).toBe(3);
  });

  it('fits text to an exact width, cutting with an ellipsis', () => {
    expect(fit('hi', 5)).toBe('hi   ');
    const cut = stripAnsi(fit('hello world', 6));
    expect(cut.startsWith('hello…')).toBe(true);
    expect(width(fit('🤖🤖🤖🤖', 5))).toBe(5);
  });

  it('wraps words and keeps blank lines', () => {
    expect(wrapText('one two three', 7)).toEqual(['one two', 'three']);
    expect(wrapText('a\n\nb', 10)).toEqual(['a', '', 'b']);
    expect(wrapText('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
  });

  it('scrolls to keep the cursor in view', () => {
    expect(scrollTo(0, 12, 10, 50)).toBe(3);
    expect(scrollTo(5, 2, 10, 50)).toBe(2);
    expect(scrollTo(0, 0, 10, 4)).toBe(0);
  });
});

describe('tui state', () => {
  it('takes history and statuses from hello', () => {
    const s = reduce(emptyState(), { kind: ServerMessageKind.Hello, history: [ev({ type: AgentEventType.Message, botId: 'dev', text: 'hi' })], statuses: { dev: { status: BotStatus.Working } }, costUsd: 1.5 } as unknown as ServerMessage);
    expect(s.connected).toBe(true);
    expect(s.events).toHaveLength(1);
    expect(s.statuses.dev?.status).toBe(BotStatus.Working);
    expect(s.costUsd).toBe(1.5);
  });

  it('accumulates streamed text until the message lands', () => {
    let s = emptyState();
    s = reduce(s, { kind: ServerMessageKind.Stream, botId: 'dev', delta: { type: StreamDeltaType.TextStart } });
    s = reduce(s, { kind: ServerMessageKind.Stream, botId: 'dev', delta: { type: StreamDeltaType.Text, text: 'Hel' } });
    s = reduce(s, { kind: ServerMessageKind.Stream, botId: 'dev', delta: { type: StreamDeltaType.Text, text: 'lo' } });
    expect(s.streaming.dev).toBe('Hello');
    s = reduce(s, { kind: ServerMessageKind.Event, event: ev({ type: AgentEventType.Message, botId: 'dev', text: 'Hello' }) });
    expect(s.streaming.dev).toBeUndefined();
  });

  it('applies state pushes and caps the event log', () => {
    let s = reduce(emptyState(), { kind: ServerMessageKind.State, event: { type: StateType.Bots, bots: [{ id: 'dev' }] } } as unknown as ServerMessage);
    expect(s.bots).toHaveLength(1);
    for (let i = 0; i < EVENT_LIMIT + 5; i++) s = reduce(s, { kind: ServerMessageKind.Event, event: ev({ type: AgentEventType.Error, botId: 'dev', message: String(i) }, i) });
    expect(s.events).toHaveLength(EVENT_LIMIT);
  });

  it("filters a bot's events, delegations included", () => {
    const events = [ev({ type: AgentEventType.Message, botId: 'dev', text: 'a' }), ev({ type: AgentEventType.Message, botId: 'qa', text: 'b' }), ev({ type: AgentEventType.Delegation, from: 'lead', to: 'dev', instruction: 'x' })];
    expect(botEvents(events, 'dev')).toHaveLength(2);
  });

  it('counts the inbox', () => {
    expect(inboxCount({ approvals: [{} as never], questions: [], goals: [{} as never, {} as never] })).toBe(3);
  });
});

describe('tui views', () => {
  it('render an empty project without throwing', () => {
    const s = emptyState();
    for (const v of VIEWS) {
      expect(Array.isArray(v.items(s))).toBe(true);
      expect(v.detail(s, undefined, 60).length).toBeGreaterThan(0);
    }
  });

  it('offer approve only on a goal awaiting approval', () => {
    const goals = VIEWS.find((v) => v.id === 'goals')!;
    const s = { ...emptyState(), goals: [{ id: 'G-1', status: 'awaiting_approval', title: 't', brief: 'b', updatedAt: new Date().toISOString() }] } as never;
    const approve = goals.keys.find((k) => k.key === 'a')!;
    expect(approve.when!(s, 'G-1')).toBe(true);
    expect(approve.when!(s, 'G-2')).toBe(false);
  });
});
