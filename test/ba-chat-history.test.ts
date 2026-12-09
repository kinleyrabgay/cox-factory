import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ChatHistoryService, parseConversationId, restoreChats, titleOf } from '../src/server/ba/chat-history.service.js';
import { Hub } from '../src/server/realtime/hub.js';
import { AgentEventType, BotStatus } from '../src/shared/enums.js';
import type { StampedEvent } from '../src/shared/types/index.js';

const OLD = '2026-01-01T10-00-00-000Z';
const OLDER = '2025-12-01T10-00-00-000Z';

let seq = 0;
const ev = (e: Record<string, unknown>, s = ++seq): StampedEvent => ({ ts: 1000 + s, seq: s, ...e }) as StampedEvent;
const user = (botId: string, text: string, s?: number) => ev({ type: AgentEventType.UserMessage, botId, text, from: 'human' }, s);
const reply = (botId: string, text: string, s?: number) => ev({ type: AgentEventType.Message, botId, text }, s);
const reset = (botId: string, s?: number) => ev({ type: AgentEventType.SessionReset, botId }, s);
const write = (dir: string, stem: string, events: StampedEvent[]) => fs.writeFileSync(path.join(dir, `${stem}.jsonl`), events.map((e) => JSON.stringify(e)).join('\n') + '\n');
const read = (dir: string, stem: string) => fs.readFileSync(path.join(dir, `${stem}.jsonl`), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as StampedEvent);

function setup(mode: 'ba' | 'dev' = 'ba') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-chats-'));
  seq = 0;
  const hub = new Hub(dir);
  const resets: string[] = [];
  const chats = new ChatHistoryService({
    dir,
    currentStem: () => hub.logStem,
    dropLive: (m) => hub.dropEvents(m),
    resetBot: (b) => resets.push(b),
    busy: (b) => hub.statuses[b]?.status === BotStatus.Working,
  });
  return { dir, hub, chats, resets, mode };
}

describe('chat history: parsing', () => {
  it('splits one bot into conversations at session resets and across logs', () => {
    const { dir, chats } = setup();
    write(dir, OLDER, [user('ba', 'First ever chat', 1), reply('ba', 'hi', 2), ev({ type: AgentEventType.Usage }, 3)]);
    write(dir, OLD, [user('ba', 'Write stories\n  for   the portal', 1), reply('ba', 'done', 2), reset('ba', 3), user('ba', 'Another topic', 4), reset('ba', 5), reply('other', 'x', 6)]);
    const list = chats.list('ba');
    expect(list.map((c) => c.title)).toEqual(['Another topic', 'Write stories for the portal', 'First ever chat']);
    expect(list.map((c) => c.messages)).toEqual([1, 2, 2]);
    expect(list.every((c) => !c.current)).toBe(true);
    expect(chats.list('other')).toEqual([]); // no user message
  });

  it('trims long titles and has stable, strictly validated ids', () => {
    const { dir, chats } = setup();
    write(dir, OLD, [user('ba', 'x'.repeat(200), 7)]);
    const [c] = chats.list();
    expect(c!.title.length).toBe(80);
    expect(c!.title.endsWith('…')).toBe(true);
    expect(c!.id).toBe(`${OLD}:ba:7`);
    expect(chats.get(c!.id).events).toHaveLength(1);
    for (const bad of ['../../etc/passwd:ba:1', `${OLD}:../x:1`, `${OLD}:ba:1:2`, `${OLD}:ba:-1`, 'nope', `${OLD}/..:ba:1`, '']) {
      expect(() => parseConversationId(bad), bad).toThrow(/valid conversation id/);
      expect(() => chats.get(bad)).toThrow();
    }
  });

  it('marks the live conversation current', async () => {
    const { hub, chats } = setup();
    hub.emit({ type: AgentEventType.UserMessage, botId: 'ba', text: 'live one', from: 'human' });
    await hub.flushLog();
    expect(chats.list('ba')).toMatchObject([{ title: 'live one', current: true }]);
    hub.emit({ type: AgentEventType.SessionReset, botId: 'ba' });
    hub.emit({ type: AgentEventType.UserMessage, botId: 'ba', text: 'second', from: 'human' });
    await hub.flushLog();
    expect(chats.list('ba').map((c) => [c.title, c.current])).toEqual([['second', true], ['live one', false]]);
  });
});

describe('chat history: delete', () => {
  it('rewrites an old log without the conversation and keeps everything else', async () => {
    const { dir, chats, resets } = setup();
    write(dir, OLD, [user('ba', 'keep me', 1), reply('ba', 'a', 2), reset('ba', 3), user('ba', 'drop me', 4), reply('ba', 'b', 5), ev({ type: AgentEventType.Usage }, 6), user('other', 'other bot', 7)]);
    const drop = chats.list('ba').find((c) => c.title === 'drop me')!;
    expect((await chats.remove([drop.id])).removed).toBe(2);
    expect(read(dir, OLD).map((e) => e.seq)).toEqual([1, 2, 3, 6, 7]);
    expect(chats.list().map((c) => c.title).sort()).toEqual(['keep me', 'other bot']);
    expect(resets).toEqual([]);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('clear removes every conversation of one bot only', async () => {
    const { dir, chats } = setup();
    write(dir, OLD, [user('ba', 'one', 1), reset('ba', 2), user('ba', 'two', 3), user('other', 'mine', 4)]);
    await chats.clear('ba');
    expect(chats.list().map((c) => c.title)).toEqual(['mine']);
    expect(read(dir, OLD).map((e) => e.seq)).toEqual([2, 4]);
  });

  it('deleting the current conversation clears hub memory and the log, tells clients, and resets the bot', async () => {
    const { hub, chats, resets, dir } = setup();
    const sent: string[] = [];
    hub.add({ send: (d) => sent.push(d) });
    hub.emit({ type: AgentEventType.UserMessage, botId: 'ba', text: 'secret', from: 'human' });
    hub.emit({ type: AgentEventType.Message, botId: 'ba', text: 'reply' });
    hub.emit({ type: AgentEventType.Usage } as never);
    await hub.flushLog();
    const [cur] = chats.list('ba');
    expect(cur!.current).toBe(true);
    await chats.remove([cur!.id]);
    expect(resets).toEqual(['ba']);
    expect(sent.some((m) => m.includes('events_removed'))).toBe(true);
    const late: string[] = [];
    hub.add({ send: (d) => late.push(d) });
    const hello = JSON.parse(late[0]!) as { history: StampedEvent[] };
    expect(hello.history.map((e) => e.type)).toEqual([AgentEventType.Usage]);
    expect(read(dir, hub.logStem).map((e) => e.type)).toEqual([AgentEventType.Usage]);
    expect(chats.list('ba')).toEqual([]);
  });

  it('refuses to delete the conversation a working bot is in', async () => {
    const { hub, chats } = setup();
    hub.emit({ type: AgentEventType.UserMessage, botId: 'ba', text: 'busy', from: 'human' });
    hub.emit({ type: AgentEventType.BotStatus, botId: 'ba', status: BotStatus.Working });
    await hub.flushLog();
    await expect(chats.remove([chats.list('ba')[0]!.id])).rejects.toThrow(/Stop the bot/);
  });
});

describe('chat history: restore after a restart', () => {
  const prepare = () => {
    const s = setup();
    write(s.dir, OLDER, [user('ba', 'older', 1), reply('ba', 'o', 2)]);
    write(s.dir, OLD, [user('ba', 'older still', 1), reset('ba', 2), user('ba', 'last chat', 3), reply('ba', 'answer', 4), ev({ type: AgentEventType.Usage }, 5), user('quiet', 'q', 6), reset('quiet', 7)]);
    return s;
  };

  it('BA projects seed the hub with the last conversation per bot, re-sequenced', async () => {
    const { hub, chats } = prepare();
    restoreChats('ba', chats, hub);
    hub.emit({ type: AgentEventType.UserMessage, botId: 'ba', text: 'new', from: 'human' });
    const got: string[] = [];
    hub.add({ send: (d) => got.push(d) });
    const history = (JSON.parse(got[0]!) as { history: StampedEvent[] }).history;
    expect(history.map((e) => e.type)).toEqual([AgentEventType.UserMessage, AgentEventType.Message, AgentEventType.UserMessage]);
    expect(history.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(history.map((e) => ('text' in e ? e.text : ''))).toEqual(['last chat', 'answer', 'new']);
    await hub.flushLog();
  });

  it('a reset bot (empty latest stretch) restores nothing; dev projects are untouched', () => {
    const a = prepare();
    restoreChats('ba', a.chats, a.hub);
    const got: string[] = [];
    a.hub.add({ send: (d) => got.push(d) });
    expect((JSON.parse(got[0]!) as { history: StampedEvent[] }).history.some((e) => 'botId' in e && e.botId === 'quiet')).toBe(false);

    const d = prepare();
    restoreChats('dev', d.chats, d.hub);
    const got2: string[] = [];
    d.hub.add({ send: (x) => got2.push(x) });
    expect((JSON.parse(got2[0]!) as { history: StampedEvent[] }).history).toEqual([]);
  });

  it('lists a restored conversation once, and deleting it removes the original too', async () => {
    const { hub, chats, dir } = prepare();
    restoreChats('ba', chats, hub);
    await hub.flushLog();
    const titles = chats.list('ba').map((c) => c.title);
    expect(titles.filter((t) => t === 'last chat')).toHaveLength(1);
    const cur = chats.list('ba').find((c) => c.title === 'last chat')!;
    expect(cur.current).toBe(true);
    await chats.remove([cur.id]);
    expect(chats.list('ba').map((c) => c.title)).not.toContain('last chat');
    expect(read(dir, OLD).some((e) => e.seq === 3 || e.seq === 4)).toBe(false);
  });
  it('makes readable titles from markdown and requirements-pack prompts', () => {
    expect(titleOf("# Requirements pack\n\nThe person's idea or request:\n\n```\nExport invoices as CSV\n```\n\n## Your job\nWrite…")).toBe('Requirements pack: Export invoices as CSV');
    expect(titleOf('## Who is **free**?')).toBe('Who is free?');
  });
});
