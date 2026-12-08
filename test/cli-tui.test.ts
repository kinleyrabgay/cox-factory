import { describe, expect, it } from 'vitest';
import { AgentEventType, BotStatus, ServerMessageKind, StateType, StreamDeltaType } from '../src/shared/enums.js';
import type { ServerMessage, StampedEvent } from '../src/shared/types/index.js';
import { Canvas, fit, rgbTo256, scrollTo, stripAnsi, width, wrapText } from '../src/cli/tui/screen.js';
import { botEvents, emptyState, EVENT_LIMIT, inboxCount, reduce } from '../src/cli/tui/state.js';
import { pipeline, sparkline, stepKind, VIEWS } from '../src/cli/tui/views.js';
import { detailRows, listRows, paint, type Frame } from '../src/cli/tui/app.js';
import type { TuiState } from '../src/cli/tui/state.js';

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
      if (!v.render) expect(v.detail(s, undefined, 60).length).toBeGreaterThan(0);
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

describe('tui frame', () => {
  const now = Date.now();
  const iso = new Date(now - 60_000).toISOString();
  const bot = (id: string, name: string, role: string, skills: string[]) => ({ id, name, role, skills, avatar: '', tools: [], prompt: '', dir: id, order: 0 });
  const sample = (): TuiState => ({
    ...emptyState(),
    connected: true,
    costUsd: 1.94,
    bots: [bot('lead', 'Team Lead', 'lead', ['review']), bot('developer', 'Developer', 'developer', ['build-slice', 'debug'])] as never,
    statuses: { developer: { status: BotStatus.Waiting, activity: 'G-4 T-12 wants to push' } },
    goals: [
      { id: 'G-4', title: 'Add CSV export to reports', brief: 'csv pls', status: 'building', approvedAt: iso, round: 1, updatedAt: iso, plan: '## What I heard\nAdmins want a CSV.\n## Done looks like\n- A CSV downloads\n## Approach\nButton.' },
      { id: 'G-5', title: 'Fix Safari export', brief: 'x', status: 'awaiting_approval', round: 1, updatedAt: iso, plan: '## What I heard\nSafari does nothing.' },
    ] as never,
    tasks: [
      { id: 'T-12', goalId: 'G-4', title: 'Export button in the toolbar', kind: 'dev', status: 'doing', order: 1, assignee: 'developer', acceptance: [{ text: 'downloads', done: true }, { text: 'named', done: false }], files: [], dependsOn: [], log: [], description: '' },
      { id: 'T-13', goalId: 'G-4', title: 'Prove it', kind: 'qa', status: 'todo', order: 2, acceptance: [], files: [], dependsOn: [], log: [], description: '' },
    ] as never,
    inbox: {
      approvals: [{ requestId: 'r1', botId: 'developer', botName: 'Developer', goalId: 'G-4', tool: 'Bash', summary: 'git push -u origin cox/g-4', reason: 'Pushes a branch.', held: false }],
      questions: [],
      goals: [{ goalId: 'G-5', title: 'Fix Safari export', need: 'approve_plan' }],
    } as never,
    events: [
      { ts: now - 120_000, type: AgentEventType.UserMessage, botId: 'developer', from: 'human', text: 'Build the export button' },
      { ts: now - 90_000, type: AgentEventType.ToolCall, botId: 'developer', toolUseId: 't1', name: 'Read', summary: 'src/reports/Toolbar.tsx', input: {} },
      { ts: now - 80_000, type: AgentEventType.ToolResult, botId: 'developer', toolUseId: 't1', ok: true, output: '' },
      { ts: now - 70_000, type: AgentEventType.ToolCall, botId: 'developer', toolUseId: 't2', name: 'Bash', summary: 'npx vitest run export', input: {} },
      { ts: now - 60_000, type: AgentEventType.ToolResult, botId: 'developer', toolUseId: 't2', ok: false, output: '1 failed' },
      { ts: now - 30_000, type: AgentEventType.Message, botId: 'developer', text: 'Export works; ready to push.' },
    ] as never,
  });
  const frame = (view: string, sel?: string): Frame => {
    const pos = Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0, ...(v.id === view && sel ? { sel } : {}) }]));
    return { state: sample(), view: VIEWS.findIndex((v) => v.id === view), pos, extra: {}, input: null, flash: null, help: false, label: 'acme/shop' };
  };

  it('draws every view at a wide and a small size, filling the screen exactly', () => {
    for (const v of VIEWS)
      for (const [W, H] of [
        [160, 44],
        [80, 24],
      ] as const) {
        const { cv } = paint(frame(v.id), W, H);
        const lines = cv.lines();
        expect(lines).toHaveLength(H);
        for (const l of lines) expect(width(l)).toBe(W);
        expect(lines[0]).toContain('cox');
      }
  });

  it('shows tabs with the urgent count, the step log and the approval card on Team', () => {
    const text = paint(frame('team', 'developer'), 160, 44).cv.lines().join('\n');
    expect(text).toMatch(/1 Inbox 2/);
    expect(text).toContain('3 Team');
    expect(text).toContain('▲ 2 need you');
    expect(text).toContain('Build the export button');
    expect(text).toMatch(/read\s+src\/reports\/Toolbar\.tsx/);
    expect(text).toMatch(/test\s+npx vitest run export/);
    expect(text).toContain('✖ failed');
    expect(text).toContain('wants to run Bash');
    expect(text).toContain('$ git push -u origin cox/g-4');
    expect(text).toContain('Message Developer…');
    expect(text).toContain('build-slice · debug');
  });

  it('shows the pipeline, readback and task table for a goal', () => {
    const text = paint(frame('goals', 'G-4'), 160, 44).cv.lines().join('\n');
    expect(text).toMatch(/✓ plan ── ✓ approve ── ● build ── ○ security/);
    expect(text).toContain('What I heard');
    expect(text).toContain('Admins want a CSV.');
    expect(text).not.toContain('Approach');
    expect(text).toMatch(/● doing\s+T-12/);
    expect(text).toContain('1/2');
  });

  it('puts what needs you in the Inbox and in its own Flow pane', () => {
    const inbox = paint(frame('inbox'), 160, 44).cv.lines().join('\n');
    expect(inbox).toContain('PLANS TO APPROVE · 1');
    expect(inbox).toContain('TOOL APPROVALS · 1');
    expect(inbox).toContain('Safari does nothing.');
    const flow = paint(frame('flow'), 160, 44).cv.lines().join('\n');
    expect(flow).toContain('▲ Needs you · 1');
    expect(flow).toContain('Developer');
    expect(flow).toContain('npx vitest run export');
  });

  it('types into the composer with the cursor there', () => {
    const f = frame('team', 'developer');
    f.input = { label: 'Developer › ', text: 'hello', cursor: 5, composer: true, done: () => {} };
    const { cv, cursor } = paint(f, 160, 44);
    expect(cursor).not.toBeNull();
    expect(cv.lines()[cursor!.y]).toContain('› hello');
  });
});

describe('tui helpers', () => {
  it('classifies steps, draws a sparkline and lays out rows and cards', () => {
    expect(stepKind('Read').kind).toBe('read');
    expect(stepKind('Bash', 'npx vitest run').kind).toBe('test');
    expect(stepKind('Bash', 'git status').kind).toBe('bash');
    expect(stepKind('task_update').kind).toBe('board');
    const now = 3_600_000 * 10;
    const sp = sparkline([{ ts: now - 10, type: AgentEventType.ToolCall } as never, { ts: now - 4_000_000, type: AgentEventType.ToolCall } as never], 12, now);
    expect(sp.total).toBe(1);
    expect(sp.line).toHaveLength(12);
    expect(sp.line.endsWith('█')).toBe(true);
    const rows = listRows([{ key: '#a', line: 'A', header: true }, { key: '1', line: 'one', sub: ['x'] }, { key: '2', line: 'two' }], true);
    expect(rows.map((r) => r.text)).toEqual(['A', 'one', '  x', '', 'two']);
    const d = detailRows(['a', { card: ['b'], tone: 'warn', head: 'H' }]);
    expect(d.map((r) => r.card?.part ?? 'text')).toEqual(['text', 'top', 'mid', 'mid', 'bot']);
    expect(rgbTo256(0, 0, 0)).toBe(16);
    expect(rgbTo256(255, 255, 255)).toBe(231);
    const g = { status: 'paused', approvedAt: 'x' } as never;
    expect(stripAnsi(pipeline(g))).toContain('▲ build');
  });

  it('boxes text with the title in the border', () => {
    const cv = new Canvas(30, 4);
    const inner = cv.box(0, 0, 30, 4, { title: 'Team', right: '6 bots' });
    cv.text(inner.x, inner.y, 'hello');
    const lines = cv.lines();
    expect(lines[0]).toMatch(/^╭─ Team ─+ 6 bots ─╮$/);
    expect(lines[1]).toBe('│ hello                      │');
    expect(lines[3]).toMatch(/^╰─+╯$/);
  });
});

describe('tui theme', () => {
  it('switches the whole palette, and colours follow at draw time', async () => {
    const { setTheme, THEME, themeName, c: col } = await import('../src/cli/tui/screen.js');
    const prev = process.env.COLORTERM;
    process.env.COLORTERM = 'truecolor';
    try {
      setTheme('light');
      expect(themeName()).toBe('light');
      expect(THEME.bg).toBe('#F7F8FA');
      expect(col.red('x')).toContain('38;2;192;57;43');
      const cv = new Canvas(4, 1);
      expect(cv.render()).toContain('48;2;247;248;250');
      setTheme('dark');
      expect(col.red('x')).toContain('38;2;248;113;113');
      // Uncoloured text never falls back to the terminal default.
      const dark = new Canvas(3, 1);
      dark.text(0, 0, 'hi');
      expect(dark.render()).toContain('38;2;230;237;243');
    } finally {
      setTheme('dark');
      if (prev === undefined) delete process.env.COLORTERM;
      else process.env.COLORTERM = prev;
    }
  });

  it('remembers the choice; COX_UI_THEME wins', async () => {
    const { initialTheme, loadPrefs, savePrefs } = await import('../src/cli/tui/prefs.js');
    const os = await import('node:os');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ui-')), 'ui.json');
    expect(loadPrefs(file)).toEqual({});
    savePrefs({ theme: 'light' }, file);
    expect(loadPrefs(file)).toEqual({ theme: 'light' });
    expect(initialTheme({}, loadPrefs(file))).toBe('light');
    expect(initialTheme({ COX_UI_THEME: 'Dark' }, loadPrefs(file))).toBe('dark');
    expect(initialTheme({}, {})).toBe('dark');
  });
});

describe('tui questions', () => {
  it('answers a bot question right in Team and Flow, not only the Inbox', async () => {
    const { actionsFor, paint: draw } = await import('../src/cli/tui/app.js');
    const { pendingQuestion } = await import('../src/cli/tui/views.js');
    const state = {
      ...emptyState(),
      bots: [{ id: 'lead', name: 'Team Lead', role: 'lead', skills: [], avatar: '', tools: [] }],
      statuses: { lead: { status: BotStatus.Waiting } },
      inbox: { approvals: [], goals: [], questions: [{ id: 'q1', botId: 'lead', botName: 'Team Lead', question: 'Which goal?', options: ['Small', 'Yours', 'Vague', 'Big'], ts: 1 }] },
    } as never as TuiState;
    expect(pendingQuestion(state, 'lead')?.id).toBe('q1');
    const team = VIEWS.find((v) => v.id === 'team')!;
    const keys = actionsFor(team, state, 'lead').map((a) => a.key);
    expect(keys).toEqual(expect.arrayContaining(['r', '1', '4']));
    expect(keys).not.toContain('5');
    const flow = VIEWS.find((v) => v.id === 'flow')!;
    expect(actionsFor(flow, state, 'lead').map((a) => a.key)).toEqual(expect.arrayContaining(['r', '1']));
    const pos = Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0, ...(v.id === 'team' ? { sel: 'lead' } : {}) }]));
    const text = draw({ state, view: VIEWS.indexOf(team), pos, extra: {}, input: null, flash: null, help: false, label: 'x' }, 140, 40).cv.lines().join('\n');
    expect(text).toContain('Team Lead asks');
    expect(text).toContain('1-4 pick');
    expect(text).toContain('Answer Team Lead…');
    expect(text).not.toContain('Answer it in the Inbox');
  });
});

describe('tui mouse', () => {
  it('finds what a click lands on: tabs, rows, key chips, options, composer, panes', async () => {
    const { paint: draw, targetAt, MOUSE_RE } = await import('../src/cli/tui/app.js');
    const state = {
      ...emptyState(),
      bots: [
        { id: 'lead', name: 'Team Lead', role: 'lead', skills: [], avatar: '', tools: [] },
        { id: 'dev', name: 'Developer', role: 'developer', skills: [], avatar: '', tools: [] },
      ],
      statuses: { lead: { status: BotStatus.Waiting } },
      inbox: { approvals: [], goals: [], questions: [{ id: 'q1', botId: 'lead', botName: 'Team Lead', question: 'Which goal?', options: ['Small', 'Big'], ts: 1 }] },
    } as never as TuiState;
    const team = VIEWS.findIndex((v) => v.id === 'team');
    const pos = Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0, ...(v.id === 'team' ? { sel: 'lead' } : {}) }]));
    const { cv, layout } = draw({ state, view: team, pos, extra: {}, input: null, flash: null, help: false, label: 'x' }, 180, 44);
    const lines = cv.lines();
    const find = (text: string) => {
      const y = lines.findIndex((l) => l.includes(text));
      return { x: lines[y]!.indexOf(text), y };
    };
    // Tabs
    const goals = find('2 Goals');
    expect(targetAt(cv, layout, goals.x + 1, 0)).toEqual({ kind: 'tab', view: 1 });
    // List rows: the Developer row selects the developer
    const dev = find('Developer developer');
    expect(targetAt(cv, layout, dev.x, dev.y)).toEqual({ kind: 'row', key: 'dev' });
    // An option in the question card presses its number
    const big = find('Big');
    expect(targetAt(cv, layout, big.x, big.y)).toEqual({ kind: 'key', key: '2' });
    // Hint bar chips: r answer, ? help, q quit, tab
    const quit = find('q quit');
    expect(targetAt(cv, layout, quit.x, quit.y)).toEqual({ kind: 'key', key: 'q' });
    const tab = find('tab views');
    expect(targetAt(cv, layout, tab.x, tab.y)).toEqual({ kind: 'key', key: '\t' });
    // Composer
    const comp = find('Answer Team Lead…');
    expect(targetAt(cv, layout, comp.x, comp.y)).toEqual({ kind: 'composer' });
    // Wheel
    expect(targetAt(cv, layout, comp.x, 10, true)).toEqual({ kind: 'scroll-detail' });
    expect(targetAt(cv, layout, 3, 10, true)).toEqual({ kind: 'scroll-list' });
    // Flow panes
    const flow = VIEWS.findIndex((v) => v.id === 'flow');
    const fl = draw({ state, view: flow, pos, extra: {}, input: null, flash: null, help: false, label: 'x' }, 180, 44);
    const p = fl.layout.panes!.find((r) => r.key === 'dev')!;
    expect(targetAt(fl.cv, fl.layout, p.x + 5, p.y + 3)).toEqual({ kind: 'pane', key: 'dev' });
    // Mouse reports are parsed out of the input stream
    expect([...'a\x1b[<0;12;3Mb\x1b[<65;1;1M'.matchAll(MOUSE_RE)].map((m) => [m[1], m[2], m[3], m[4]])).toEqual([
      ['0', '12', '3', 'M'],
      ['65', '1', '1', 'M'],
    ]);
  });

  it('click markers are zero width and never reach the terminal', async () => {
    const { clickable } = await import('../src/cli/tui/screen.js');
    const s = `go ${clickable('y', 'yes')} now`;
    expect(width(s)).toBe(10);
    expect(stripAnsi(s)).toBe('go yes now');
    const cv = new Canvas(12, 1);
    cv.text(0, 0, s);
    expect(cv.hitAt(3, 0)).toBe('y');
    expect(cv.hitAt(5, 0)).toBe('y');
    expect(cv.hitAt(6, 0)).toBeUndefined();
    expect(cv.render()).not.toContain('7771');
  });
});

describe('tui memory suggestions', () => {
  it('shows a bot\'s suggestion in the Inbox, Team and Flow, counted as needing you', async () => {
    const { actionsFor, paint: draw } = await import('../src/cli/tui/app.js');
    const state = {
      ...emptyState(),
      bots: [{ id: 'qa', name: 'QA', role: 'qa', skills: [], avatar: '', tools: [] }],
      memory: [{ id: 'm1', botId: 'qa', note: 'Adding an export to src/shared/index.ts needs the same re-export in web/lib/shared.ts', reason: 'the shim test failed', ts: new Date().toISOString() }],
    } as never as TuiState;
    const pos = () => Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0, ...(v.id === 'team' ? { sel: 'qa' } : {}) }]));
    const at = (id: string) => draw({ state, view: VIEWS.findIndex((v) => v.id === id), pos: pos(), extra: {}, input: null, flash: null, help: false, label: 'x' }, 180, 44).cv.lines().join('\n');
    const inbox = at('inbox');
    expect(inbox).toContain('MEMORY TO KEEP · 1');
    expect(inbox).toContain('QA suggests remembering');
    expect(inbox).toContain('▲ 1 need you');
    expect(inbox).toContain('Why: the shim test failed');
    expect(at('team')).toContain('K keep');
    expect(at('flow')).toContain('✎ QA suggests remembering');
    const inboxView = VIEWS.find((v) => v.id === 'inbox')!;
    expect(actionsFor(inboxView, state, 'memory:qa:m1').map((a) => a.key)).toEqual(expect.arrayContaining(['K', 'E', 'X']));
    const team = VIEWS.find((v) => v.id === 'team')!;
    expect(actionsFor(team, state, 'qa').map((a) => a.key)).not.toContain('k');
  });
});
