import readline from 'node:readline';
import { PassThrough } from 'node:stream';
import open from 'open';
import { AgentEventType, BotStatus, ClientMessageType, HostTool, ServerMessageKind } from '../../shared/enums.js';
import type { Todo, RequirementsPack, AutomationSnapshot, Bot, BotMemory, ClientMessage, Goal, InboxView, MemorySuggestion, SecurityFinding, ServerMessage, Task } from '../../shared/types/index.js';
import type { CoxClient, CoxSocket } from '../factory/client.js';
import { ansi, bigLogo, c, Canvas, clickable, fg, logoCells, scrollTo, setTheme, THEME, themeName, width } from './screen.js';
import { initialTheme, loadPrefs, savePrefs } from './prefs.js';
import { emptyState, inboxCount, reduce, type TuiState } from './state.js';
import { keyName, pendingQuestion, VIEWS, type Block, type Ctx, type Item, type KeyAction, type ViewDef } from './views.js';

interface Key {
  name?: string;
  sequence?: string;
  ctrl?: boolean;
  shift?: boolean;
  meta?: boolean;
}

export interface ViewPos {
  sel?: string;
  top: number;
  detail: number;
}

/** A line being typed: at the bottom (prompt, confirm) or in the composer (talking to a bot). */
export interface Input {
  label: string;
  text: string;
  cursor: number;
  confirm?: boolean;
  /** Typed into the Team composer instead of the message line. */
  composer?: boolean;
  done(value: string | null): void;
}

const GLOBAL_HINT: [string, string][] = [
  ['tab', 'views'],
  ['↑↓', 'move'],
  ['pgup/dn', 'scroll'],
  ['o', 'web'],
  ['T', 'theme'],
];

/** Everything one frame depends on. */
export interface Frame {
  state: TuiState;
  view: number;
  pos: Record<string, ViewPos>;
  extra: Record<string, string[]>;
  input: Input | null;
  flash: { text: string; tone?: 'ok' | 'err' } | null;
  help: boolean;
  label: string;
  now?: Date;
}

export const selectable = (items: Item[]) => items.filter((i) => !i.header);

/** Keep the selection on an existing item (first one when it vanished; newest when following). */
export function ensureSel(def: ViewDef, items: Item[], p: ViewPos): string | undefined {
  const sel = selectable(items);
  if (!sel.length) return (p.sel = undefined);
  if (!p.sel || !sel.some((i) => i.key === p.sel)) p.sel = def.follow ? sel[sel.length - 1]!.key : sel[0]!.key;
  return p.sel;
}

export const actionsFor = (def: ViewDef, s: TuiState, key: string | undefined): KeyAction[] => def.keys.filter((a) => !a.when || a.when(s, key));

interface ListRow {
  key: string;
  text: string;
  right?: string;
  header?: boolean;
}

/** Items as screen rows: headers, a first line with its right-hand note, indented sub-lines, blank spacers. */
export function listRows(items: Item[], spaced = false): ListRow[] {
  const rows: ListRow[] = [];
  let prevItem = false;
  for (const it of items) {
    if (it.header) {
      if (rows.length) rows.push({ key: '', text: '' });
      rows.push({ key: it.key, text: it.line, header: true });
      prevItem = false;
      continue;
    }
    if (spaced && prevItem) rows.push({ key: '', text: '' });
    rows.push({ key: it.key, text: it.line, ...(it.right ? { right: it.right } : {}) });
    for (const sub of it.sub ?? []) rows.push({ key: it.key, text: `  ${sub}` });
    prevItem = true;
  }
  return rows;
}

interface DetailRow {
  text: string;
  card?: { tone: 'warn' | 'panel'; part: 'top' | 'mid' | 'bot' };
}

/** Detail blocks as screen rows; cards become a rounded frame around their lines. */
export function detailRows(blocks: Block[]): DetailRow[] {
  const out: DetailRow[] = [];
  for (const b of blocks) {
    if (typeof b === 'string') {
      out.push({ text: b });
      continue;
    }
    const tone = b.tone ?? 'panel';
    out.push({ text: '', card: { tone, part: 'top' } });
    if (b.head) out.push({ text: b.head, card: { tone, part: 'mid' } });
    for (const l of b.card) out.push({ text: l, card: { tone, part: 'mid' } });
    out.push({ text: '', card: { tone, part: 'bot' } });
  }
  return out;
}

const CARD = {
  warn: () => ({ bg: THEME.warnBg, border: THEME.warnBorder }),
  panel: () => ({ bg: THEME.panel, border: THEME.borderStrong }),
};

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where things landed on screen, so a click or the wheel can find what it hit. */
export interface Layout {
  tabs: { x: number; w: number; view: number }[];
  list?: Rect & { rows: (string | undefined)[] };
  detail?: Rect;
  composer?: Rect;
  panes?: (Rect & { key: string })[];
}

export type ClickTarget = { kind: 'key'; key: string } | { kind: 'tab'; view: number } | { kind: 'row'; key: string } | { kind: 'composer' } | { kind: 'pane'; key: string } | { kind: 'scroll-detail' } | { kind: 'scroll-list' } | null;

/** What a click (or the wheel) at (x, y) is on: a key chip, a tab, a list row, the composer or a pane. */
export function targetAt(cv: Canvas, layout: Layout, x: number, y: number, wheel = false): ClickTarget {
  const inside = (r: Rect | undefined) => !!r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  if (wheel) return inside(layout.detail) ? { kind: 'scroll-detail' } : { kind: 'scroll-list' };
  const hit = cv.hitAt(x, y);
  if (hit) return { kind: 'key', key: hit };
  if (y === 0) {
    const tab = layout.tabs.find((t) => x >= t.x && x < t.x + t.w);
    if (tab) return { kind: 'tab', view: tab.view };
  }
  if (layout.list && inside(layout.list)) {
    const key = layout.list.rows[y - layout.list.y];
    return key ? { kind: 'row', key } : null;
  }
  if (inside(layout.composer)) return { kind: 'composer' };
  const pane = layout.panes?.find((r) => inside(r));
  return pane ? { kind: 'pane', key: pane.key } : null;
}

/** Draw one frame. Pure: no I/O, so it can be tested at any size. Returns the canvas, the cursor and the layout. */
export function paint(f: Frame, W: number, H: number): { cv: Canvas; cursor: { x: number; y: number } | null; layout: Layout } {
  const layout: Layout = { tabs: [] };
  const cv = new Canvas(W, H, THEME.bg);
  const def = VIEWS[f.view]!;
  const s = f.state;
  const items = def.items(s);
  const p = f.pos[def.id]!;
  const key = ensureSel(def, items, p);
  let cursor: { x: number; y: number } | null = null;

  // ── status bar ──
  cv.fill(0, 0, W, 1, THEME.panel);
  let x = 1;
  x += logoCells(cv, x, 0) + 1;
  x += cv.text(x, 0, `${c.bold('cox')} ${c.faint('/')} ${c.soft(f.label)}`, Math.max(0, Math.floor(W * 0.3)), THEME.panel) + 2;
  const need = inboxCount(s.inbox, s.memory);
  const working = Object.values(s.statuses).filter((v) => v.status === BotStatus.Working || v.status === BotStatus.Thinking).length;
  const time = (f.now ?? new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const right = [s.connected ? '' : c.red('○ offline'), need ? fg('amber')(c.bold(`▲ ${need} need you`)) : '', working ? c.green(`● ${working} working`) : '', c.gray(`$${s.costUsd.toFixed(2)}`), c.gray(time)].filter(Boolean).join('   ');
  const rightW = width(right);
  const tabsEnd = W - rightW - 3;
  const tab = (v: ViewDef, i: number, compact: boolean) => {
    const n = v.badge?.(s) ?? 0;
    const badge = n ? ` ${v.urgent ? fg('amber')(String(n)) : c.gray(String(n))}` : '';
    if (i === f.view) return ` ${fg('tealBright')(c.bold(`${i + 1} ${v.label}`))}${badge} `;
    return ` ${c.gray(compact ? String(i + 1) : `${i + 1} ${v.label}`)}${badge} `;
  };
  // Narrow terminals: only the current view keeps its name.
  const full = VIEWS.map((v, i) => tab(v, i, false));
  const compact = full.reduce((n, t) => n + width(t) + 1, x) > tabsEnd;
  VIEWS.forEach((v, i) => {
    const label = compact ? tab(v, i, true) : full[i]!;
    const w = width(label);
    if (x + w > tabsEnd) return;
    cv.text(x, 0, label, w, i === f.view ? THEME.tabSel : THEME.panel);
    layout.tabs.push({ x, w, view: i });
    x += w + 1;
  });
  cv.textRight(W - 2, 0, right, THEME.panel);

  // ── body ──
  const area = { x: 1, y: 2, w: W - 2, h: Math.max(3, H - 4) };
  if (def.render) layout.panes = def.render(cv, area, s, key);
  else {
    const wide = area.w >= 90;
    const listW = wide ? Math.max(30, Math.min(72, Math.round(area.w * (def.listShare ?? 0.36)))) : area.w;
    const lt = def.listTitle?.(s) ?? { title: def.label };
    const li = cv.box(area.x, area.y, listW, area.h, { title: fg('teal')(c.bold(lt.title)), ...(lt.right ? { right: c.gray(lt.right) } : {}), border: THEME.focus });
    const footer = def.listFooter?.(s, li.w) ?? [];
    const listH = footer.length ? li.h - footer.length - 1 : li.h;
    const rows = listRows(items, def.spaced);
    if (!rows.length) cv.text(li.x, li.y, c.gray('Nothing here yet.'), li.w);
    const first = rows.findIndex((r) => r.key === key && !r.header);
    let last = first;
    while (last + 1 < rows.length && rows[last + 1]!.key === key) last++;
    p.top = first < 0 ? 0 : scrollTo(scrollTo(p.top, last, listH, rows.length), first, listH, rows.length);
    layout.list = { x: li.x - 1, y: li.y, w: li.w + 2, h: listH, rows: rows.slice(p.top, p.top + listH).map((r) => (r.header || !r.key ? undefined : r.key)) };
    rows.slice(p.top, p.top + listH).forEach((r, i) => {
      const y = li.y + i;
      const sel = !r.header && r.key === key && !!key;
      const bg = sel ? THEME.sel : THEME.bg;
      if (sel) cv.fill(li.x - 1, y, li.w + 2, 1, THEME.sel);
      const rw = r.right ? width(r.right) : 0;
      cv.text(li.x, y, r.text, li.w - (rw ? rw + 2 : 0), bg);
      if (r.right) cv.textRight(li.x + li.w, y, r.right, bg);
    });
    if (footer.length) {
      cv.text(li.x - 1, li.y + listH, c.faint('─'.repeat(li.w + 2)), li.w + 2);
      footer.forEach((l, i) => cv.text(li.x, li.y + listH + 1 + i, l, li.w));
    }

    if (wide) {
      const dx = area.x + listW + 2;
      const dw = area.w - listW - 2;
      const dt = def.detailTitle?.(s, key) ?? { title: def.label };
      const di = cv.box(dx, area.y, dw, area.h, { title: dt.title, ...(dt.right ? { right: dt.right } : {}), border: THEME.border });
      layout.detail = { x: dx, y: area.y, w: dw, h: area.h };
      const composer = def.chat && key && !def.render;
      const bodyH = composer ? di.h - 4 : di.h;
      const blocks: Block[] = [...def.detail(s, key, di.w), ...(key && f.extra[`${def.id}:${key}`] ? f.extra[`${def.id}:${key}`]! : [])];
      const drows = detailRows(blocks);
      // Chat transcripts read bottom-up: stick to the end unless scrolled.
      const maxTop = Math.max(0, drows.length - bodyH);
      if (def.chat) p.detail = Math.min(p.detail, maxTop);
      const start = def.chat ? Math.max(0, maxTop - p.detail) : Math.min(p.detail, maxTop);
      drows.slice(start, start + bodyH).forEach((r, i) => {
        const y = di.y + i;
        if (!r.card) return void cv.text(di.x, y, r.text, di.w);
        const tone = CARD[r.card.tone]();
        cv.fill(di.x, y, di.w, 1, tone.bg);
        const edge = fg(tone.border);
        if (r.card.part === 'top') cv.text(di.x, y, edge('╭' + '─'.repeat(di.w - 2) + '╮'), di.w, THEME.bg);
        else if (r.card.part === 'bot') cv.text(di.x, y, edge('╰' + '─'.repeat(di.w - 2) + '╯'), di.w, THEME.bg);
        else {
          cv.text(di.x, y, edge('│'), 1, tone.bg);
          cv.text(di.x + 2, y, r.text, di.w - 4, tone.bg);
          cv.text(di.x + di.w - 1, y, edge('│'), 1, tone.bg);
        }
      });
      if (composer) {
        const bot = s.bots.find((b) => b.id === key);
        const ci = cv.box(di.x - 1, di.y + di.h - 3, di.w + 2, 3, { border: f.input?.composer ? THEME.teal : THEME.borderStrong });
        layout.composer = { x: di.x - 1, y: di.y + di.h - 3, w: di.w + 2, h: 3 };
        const mark = fg('teal')(c.bold('›'));
        if (f.input?.composer) {
          const tag = f.input.label.startsWith('Answer') ? fg('amber')('answer ') : '';
          const vis = clipInput(f.input.text, f.input.cursor, ci.w - 3 - width(tag));
          cv.text(ci.x, ci.y, `${mark} ${tag}${vis.text}`, ci.w);
          cursor = { x: ci.x + 2 + width(tag) + vis.cursor, y: ci.y };
        } else {
          const q = pendingQuestion(s, key);
          const hint = q ? fg('amber')(`${q.options.length ? '1-9 pick · ' : ''}i answer`) : c.gray('i talk · s steer · x stop');
          cv.text(ci.x, ci.y, `${mark} ${c.gray(q ? `Answer ${bot?.name ?? 'bot'}…` : `Message ${bot?.name ?? 'bot'}…`)}`, ci.w - width(hint) - 2);
          cv.textRight(ci.x + ci.w, ci.y, hint);
        }
      }
    }
  }

  // ── message line: a prompt or a flash ──
  const my = H - 2;
  if (f.input && !f.input.composer) {
    const label = f.input.confirm ? `${f.input.label} (y/N) ` : f.input.label;
    const vis = clipInput(f.input.text, f.input.cursor, W - width(label) - 4);
    cv.text(2, my, c.bold(fg('tealBright')(label)) + vis.text, W - 4);
    if (!f.input.confirm) cursor = { x: 2 + width(label) + vis.cursor, y: my };
  } else if (f.flash) cv.text(2, my, f.flash.tone === 'err' ? c.red(`✖ ${f.flash.text}`) : f.flash.tone === 'ok' ? c.green(`✔ ${f.flash.text}`) : c.soft(f.flash.text), W - 4);

  // ── hint bar ──
  cv.fill(0, H - 1, W, 1, THEME.panel);
  const acts = actionsFor(def, s, key).filter((a) => a.label);
  const pairs: [string, string][] = [...(def.chat && key ? [['i', 'talk'] as [string, string]] : []), ...acts.map((a): [string, string] => [a.key, a.label]), ...GLOBAL_HINT];
  const hintRight = `${clickable('?', `${c.text('?')} ${c.gray('help')}`)}   ${clickable('q', `${c.text('q')} ${c.gray('quit')}`)}`;
  let hx = 2;
  const keyOf: Record<string, string> = { tab: '\t' };
  for (const [k, l] of pairs) {
    const plain = `${c.bold(c.text(keyName(k)))} ${c.gray(l)}`;
    const ck = k.length === 1 ? k : keyOf[k];
    const seg = ck ? clickable(ck, plain) : plain;
    const w = width(seg);
    if (hx + w > W - width(hintRight) - 4) break;
    cv.text(hx, H - 1, seg, w, THEME.panel);
    hx += w + 3;
  }
  cv.textRight(W - 2, H - 1, hintRight, THEME.panel);

  if (f.help) helpOverlay(cv, def, s, key);
  return { cv, cursor, layout };
}

function helpOverlay(cv: Canvas, def: ViewDef, s: TuiState, key: string | undefined) {
  const rows = [
    c.bold(`${def.label} keys`),
    ...(def.chat ? [`${c.text('i')}          talk to the selected bot`] : []),
    ...def.keys.filter((a) => a.label && (!a.when || a.when(s, key))).map((a) => `${c.text(keyName(a.key).padEnd(10))} ${c.soft(a.label)}`),
    '',
    c.bold('Everywhere'),
    `${c.text('tab ⇧tab')}   ${c.soft('next / previous view (or 1-8)')}`,
    `${c.text('↑ ↓ j k')}    ${c.soft('move')}`,
    `${c.text('pgup pgdn')}  ${c.soft('scroll the detail pane')}`,
    `${c.text('g G')}        ${c.soft('first / last item')}`,
    `${c.text('n')}          ${c.soft('new goal (Inbox, Goals)')}`,
    `${c.text('o')}          ${c.soft('open the web UI')}`,
    `${c.text('T')}          ${c.soft(`light / dark theme (now ${themeName()})`)}`,
    `${c.text('mouse')}      ${c.soft('click tabs, rows and keys · wheel scrolls')}`,
    `${c.text('R')}          ${c.soft('refresh')}`,
    `${c.text('q')}          ${c.soft('quit')}`,
    '',
    c.gray('Press any key to close'),
  ];
  const w = Math.min(cv.w - 4, 58);
  const h = rows.length + 2 + 4;
  const x = Math.max(0, Math.floor((cv.w - w) / 2));
  const y = Math.max(1, Math.floor((cv.h - h) / 2));
  const inner = cv.box(x, y, w, h, { title: fg('teal')(c.bold('Help')), border: THEME.focus, bg: THEME.panel });
  bigLogo(cv, inner.x, inner.y);
  cv.text(inner.x + 10, inner.y + 1, c.bold('cox ui'), inner.w - 10, THEME.panel);
  cv.text(inner.x + 10, inner.y + 2, c.gray('the control room in your terminal'), inner.w - 10, THEME.panel);
  rows.forEach((r, i) => cv.text(inner.x, inner.y + 4 + i, r, inner.w, THEME.panel));
}

/** `cox ui`: the web control room in the terminal. Resolves when the person quits. */
export async function runTui(client: CoxClient): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('cox ui needs an interactive terminal.');
  const out = process.stdout;
  setTheme(initialTheme());
  let state: TuiState = emptyState();
  let view = 0;
  const pos: Record<string, ViewPos> = Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0 }]));
  const extra: Record<string, string[]> = {};
  let input: Input | null = null;
  let flash: { text: string; tone?: 'ok' | 'err'; until: number } | null = null;
  let help = false;
  let socket: CoxSocket | null = null;
  let quitting = false;
  let suspended = false;
  let dirty = false;
  let last: { cv: Canvas; layout: Layout } | null = null;
  const mouse = !/^(off|0|false|no)$/i.test(process.env.COX_UI_MOUSE ?? '');

  // ── rendering ──────────────────────────────────────────────────────────────
  const schedule = () => {
    if (dirty) return;
    dirty = true;
    setTimeout(() => {
      dirty = false;
      draw();
    }, 16);
  };

  const v = (): ViewDef => VIEWS[view]!;

  function draw() {
    if (quitting || suspended) return;
    const W = Math.max(40, out.columns || 100);
    const H = Math.max(12, out.rows || 30);
    const { cv, cursor, layout } = paint({ state, view, pos, extra, input, flash: flash && flash.until > Date.now() ? flash : null, help, label: client.label }, W, H);
    last = { cv, layout };
    out.write(ansi.hide + cv.render() + (cursor ? ansi.move(cursor.y, cursor.x) + ansi.show : ''));
  }

  // ── data ───────────────────────────────────────────────────────────────────
  async function refresh() {
    const [bots, goals, tasks, inbox, automation, findings, todos, requirements] = await Promise.allSettled([
      client.get<Bot[]>('/bots'),
      client.get<Goal[]>('/goals'),
      client.get<Task[]>('/tasks'),
      client.get<InboxView>('/inbox'),
      client.get<AutomationSnapshot>('/automation'),
      client.get<SecurityFinding[] | { findings: SecurityFinding[] }>('/security/findings'),
      client.get<Todo[]>('/todos'),
      client.get<RequirementsPack[]>('/requirements'),
    ]);
    const ok = <T>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : undefined);
    const f = ok(findings);
    const memory = await fetchMemory(ok(bots) ?? state.bots);
    state = {
      ...state,
      ...(ok(bots) ? { bots: ok(bots)! } : {}),
      ...(ok(goals) ? { goals: ok(goals)! } : {}),
      ...(ok(tasks) ? { tasks: ok(tasks)! } : {}),
      ...(ok(inbox) ? { inbox: ok(inbox)! } : {}),
      ...(ok(automation)?.schedules ? { schedules: ok(automation)!.schedules } : {}),
      ...(f ? { findings: Array.isArray(f) ? f : (f.findings ?? []) } : {}),
      ...(memory ? { memory } : {}),
      ...(ok(todos) ? { todos: ok(todos)! } : {}),
      ...(ok(requirements) ? { requirements: ok(requirements)! } : {}),
    };
    schedule();
  }

  /** Every bot's pending memory suggestions (null when none could be read). */
  async function fetchMemory(bots: Bot[]): Promise<MemorySuggestion[] | null> {
    const all = await Promise.allSettled(bots.map((b) => client.get<BotMemory>(`/bots/${b.id}/memory`)));
    if (bots.length && all.every((r) => r.status === 'rejected')) return null;
    return all.flatMap((r) => (r.status === 'fulfilled' ? r.value.suggestions : []));
  }

  let memoryTimer: ReturnType<typeof setTimeout> | undefined;
  const refreshMemorySoon = () => {
    clearTimeout(memoryTimer);
    memoryTimer = setTimeout(() => {
      void fetchMemory(state.bots).then((memory) => {
        if (!memory) return;
        state = { ...state, memory };
        schedule();
      });
    }, 300);
  };

  let inboxTimer: ReturnType<typeof setTimeout> | undefined;
  const refreshInboxSoon = () => {
    clearTimeout(inboxTimer);
    clearTimeout(memoryTimer);
    inboxTimer = setTimeout(() => {
      client
        .get<InboxView>('/inbox')
        .then((inbox) => {
          state = { ...state, inbox };
          schedule();
        })
        .catch(() => {});
    }, 150);
  };

  const INBOX_EVENTS: string[] = [AgentEventType.PermissionRequest, AgentEventType.PermissionResolved, AgentEventType.RunDone];
  const onMessage = (m: ServerMessage) => {
    state = reduce(state, m);
    if (m.kind === ServerMessageKind.Event && INBOX_EVENTS.includes(m.event.type)) refreshInboxSoon();
    if (m.kind === ServerMessageKind.Notification || (m.kind === ServerMessageKind.State && m.event.type === 'goals')) refreshInboxSoon();
    // A bot suggested a note (memory_note), or one was kept or dismissed elsewhere.
    if (m.kind === ServerMessageKind.Notification || (m.kind === ServerMessageKind.Event && m.event.type === AgentEventType.ToolCall && m.event.name.endsWith(HostTool.MemoryNote))) refreshMemorySoon();
    schedule();
  };

  let lastSocketError = '';
  async function openSocket() {
    while (!quitting) {
      try {
        socket = await client.socket(onMessage);
        lastSocketError = '';
        await socket.closed;
      } catch (err) {
        if (!quitting && (err as Error).message !== lastSocketError) showFlash((err as Error).message, 'err');
        lastSocketError = (err as Error).message;
      }
      socket = null;
      state = { ...state, connected: false };
      schedule();
      if (quitting) return;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  const send = (msg: ClientMessage) => {
    if (!socket) return showFlash('Not connected to Cox right now.', 'err');
    socket.send(msg);
  };

  // ── input ──────────────────────────────────────────────────────────────────
  function showFlash(text: string, tone?: 'ok' | 'err') {
    flash = { text, ...(tone ? { tone } : {}), until: Date.now() + 4000 };
    schedule();
    setTimeout(schedule, 4050);
  }

  const prompt = (label: string, initial = '') =>
    new Promise<string | null>((resolve) => {
      input = { label, text: initial, cursor: initial.length, done: resolve };
      schedule();
    });
  const confirm = (question: string) =>
    new Promise<boolean>((resolve) => {
      input = { label: question, text: '', cursor: 0, confirm: true, done: (val) => resolve(val === 'y') };
      schedule();
    });

  const ctx: Ctx = {
    client,
    state: () => state,
    prompt,
    confirm,
    flash: showFlash,
    refresh,
    setExtra: (key, lines) => {
      extra[`${v().id}:${key}`] = lines;
      schedule();
    },
    send,
    switchTo: (viewId, key) => {
      const i = VIEWS.findIndex((x) => x.id === viewId);
      if (i < 0) return;
      view = i;
      if (key) pos[viewId]!.sel = key;
      schedule();
    },
    suspend: async (fn) => {
      suspended = true;
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      out.write(ansi.pasteOff + (mouse ? ansi.mouseOff : '') + ansi.show + ansi.altOff);
      try {
        fn();
      } finally {
        if (process.stdin.isTTY) process.stdin.setRawMode(true);
        out.write(ansi.altOn + ansi.clear + ansi.hide + ansi.pasteOn + (mouse ? ansi.mouseOn : ''));
        suspended = false;
        schedule();
      }
    },
  };

  let busy = false;
  async function runAction(a: KeyAction, key: string | undefined) {
    if (busy) return;
    busy = true;
    try {
      await a.run(ctx, key);
    } catch (err) {
      const msg = (err as Error).message;
      // The UI is newer than the running server: say how to fix it instead of the raw route.
      showFlash(/^Unknown API route/.test(msg) ? `The running Cox server is older than this cox ui. Restart it: cox stop, then cox start. (${msg})` : msg, 'err');
    } finally {
      busy = false;
      schedule();
    }
  }

  /** Type to a bot in the composer; Enter sends it. When it asked you something, Enter answers that. */
  function talk(botId: string) {
    const bot = state.bots.find((b) => b.id === botId);
    const q = pendingQuestion(state, botId);
    const wide = (out.columns || 100) >= 92 && !v().render;
    const done = (text: string | null) => {
      if (!text?.trim()) return;
      if (q)
        void client
          .post(`/inbox/questions/${q.id}`, { answer: text.trim() })
          .then(() => showFlash('Answered.', 'ok'))
          .catch((err: Error) => showFlash(err.message, 'err'));
      else send({ type: ClientMessageType.Send, botId, text: text.trim() });
      pos[v().id]!.detail = 0;
    };
    input = { label: q ? `Answer ${bot?.name ?? botId} › ` : `${bot?.name ?? botId} › `, text: '', cursor: 0, composer: wide, done };
    schedule();
  }

  function onInputKey(str: string | undefined, k: Key) {
    const inp = input!;
    const finish = (value: string | null) => {
      input = null;
      out.write(ansi.hide);
      inp.done(value);
      schedule();
    };
    if (inp.confirm) {
      finish(str?.toLowerCase() === 'y' ? 'y' : 'n');
      return;
    }
    if (k.name === 'escape' || (k.ctrl && k.name === 'c')) return finish(null);
    if (k.name === 'return' || k.name === 'enter') return finish(inp.text);
    if (k.name === 'backspace') {
      if (inp.cursor > 0) {
        inp.text = inp.text.slice(0, inp.cursor - 1) + inp.text.slice(inp.cursor);
        inp.cursor--;
      }
    } else if (k.name === 'delete') inp.text = inp.text.slice(0, inp.cursor) + inp.text.slice(inp.cursor + 1);
    else if (k.name === 'left') inp.cursor = Math.max(0, inp.cursor - 1);
    else if (k.name === 'right') inp.cursor = Math.min(inp.text.length, inp.cursor + 1);
    else if (k.name === 'home' || (k.ctrl && k.name === 'a')) inp.cursor = 0;
    else if (k.name === 'end' || (k.ctrl && k.name === 'e')) inp.cursor = inp.text.length;
    else if (k.ctrl && k.name === 'u') {
      inp.text = inp.text.slice(inp.cursor);
      inp.cursor = 0;
    } else if (str && !k.ctrl && !k.meta && str >= ' ') {
      // Pasted text arrives as one chunk; keep it on one line.
      const add = str.replace(/[\r\n]+/g, ' ');
      inp.text = inp.text.slice(0, inp.cursor) + add + inp.text.slice(inp.cursor);
      inp.cursor += add.length;
    }
    schedule();
  }

  function move(delta: number | 'first' | 'last') {
    const def = v();
    const sel = selectable(def.items(state));
    if (!sel.length) return;
    const p = pos[def.id]!;
    const i = Math.max(0, sel.findIndex((x) => x.key === p.sel));
    const next = delta === 'first' ? 0 : delta === 'last' ? sel.length - 1 : Math.max(0, Math.min(sel.length - 1, i + delta));
    if (sel[next]!.key !== p.sel) {
      p.sel = sel[next]!.key;
      p.detail = 0;
    }
    schedule();
  }

  function switchView(i: number) {
    view = (i + VIEWS.length) % VIEWS.length;
    schedule();
  }

  function onKey(str: string | undefined, k: Key = {}) {
    if (help) {
      help = false;
      return schedule();
    }
    if (input) return onInputKey(str, k);
    const def = v();
    const p = pos[def.id]!;
    const key = p.sel;
    if ((k.ctrl && k.name === 'c') || str === 'q') return quit();
    // View actions come first so a view can claim keys like 1-9 or n.
    const act = str ? actionsFor(def, state, key).find((a) => a.key === str) : undefined;
    if (act) return void runAction(act, key);
    if (k.name === 'tab') return switchView(view + (k.shift ? -1 : 1));
    if (str && /^[1-9]$/.test(str) && Number(str) <= VIEWS.length) return switchView(Number(str) - 1);
    if (k.name === 'up' || str === 'k' || (def.render && k.name === 'left')) return move(-1);
    if (k.name === 'down' || str === 'j' || (def.render && k.name === 'right')) return move(1);
    if (str === 'g' || k.name === 'home') return move('first');
    if (str === 'G' || k.name === 'end') return move('last');
    if (k.name === 'pageup') {
      p.detail = def.chat ? p.detail + 10 : Math.max(0, p.detail - 10);
      return schedule();
    }
    if (k.name === 'pagedown') {
      p.detail = def.chat ? Math.max(0, p.detail - 10) : p.detail + 10;
      return schedule();
    }
    if (def.chat && key && (str === 'i' || k.name === 'return')) return talk(key);
    if (str === 'n' && (def.id === 'inbox' || def.id === 'goals')) {
      const add = VIEWS.find((x) => x.id === 'goals')!.keys.find((a) => a.key === 'n');
      if (add) return void runAction(add, undefined);
    }
    if (str === 'o') {
      void open(client.webUrl()).catch(() => showFlash(`Open ${client.webUrl()}`));
      return showFlash('Opening the web UI…');
    }
    if (str === 'T') {
      const next = themeName() === 'dark' ? 'light' : 'dark';
      setTheme(next);
      savePrefs({ ...loadPrefs(), theme: next });
      out.write(ansi.clear);
      return showFlash(`${next === 'light' ? 'Light' : 'Dark'} theme. Saved for next time.`, 'ok');
    }
    if (str === 'R') {
      void refresh().then(() => showFlash('Refreshed.', 'ok'));
      return;
    }
    if (str === '?') {
      help = true;
      return schedule();
    }
  }

  /** Press the key a click landed on, the same as typing it. */
  const press = (k: string) => onKey(k, k === '\t' ? { name: 'tab' } : k === '\r' ? { name: 'return' } : {});

  function onMouse(button: number, x: number, y: number) {
    if (!last) return;
    const wheel = button === 64 ? -1 : button === 65 ? 1 : 0;
    if (!wheel && ((button & 3) !== 0 || button >= 32)) return;
    const t = targetAt(last.cv, last.layout, x, y, !!wheel);
    const def = v();
    const p = pos[def.id]!;
    if (wheel) {
      if (help || input) return;
      if (t?.kind === 'scroll-detail') {
        // Chat panes count from the bottom; the others from the top.
        p.detail = def.chat ? Math.max(0, p.detail - wheel * 3) : Math.max(0, p.detail + wheel * 3);
        return schedule();
      }
      return move(wheel);
    }
    if (help) {
      help = false;
      return schedule();
    }
    if (!t) return;
    // A key chip under the pointer acts like typing that key (not while you're typing a message).
    if (t.kind === 'key') return input && !input.confirm ? undefined : press(t.key);
    if (input) return;
    if (t.kind === 'tab') return switchView(t.view);
    if (t.kind === 'row' && t.key !== p.sel) {
      p.sel = t.key;
      p.detail = 0;
      return schedule();
    }
    if (t.kind === 'composer' && p.sel) return talk(p.sel);
    if (t.kind === 'pane') {
      if (t.key === p.sel && def.chat) return talk(t.key);
      p.sel = t.key;
      schedule();
    }
  }

  // ── lifecycle ──────────────────────────────────────────────────────────────
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => (resolveDone = r));
  const onResize = () => {
    out.write(ansi.clear);
    schedule();
  };
  const keypress = (str: string | undefined, k: Key) => onKey(str, k);
  const poll = setInterval(() => void refresh(), 15_000);
  // The clock in the status bar and "x ago" labels.
  const tick = setInterval(schedule, 30_000);

  function quit() {
    if (quitting) return;
    quitting = true;
    clearInterval(poll);
    clearInterval(tick);
    clearTimeout(inboxTimer);
    process.stdin.off('data', onData);
    keys.off('keypress', keypress);
    out.off('resize', onResize);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
    socket?.close();
    out.write(ansi.pasteOff + (mouse ? ansi.mouseOff : '') + ansi.show + ansi.altOff);
    process.off('SIGTERM', onSignal);
    process.off('SIGHUP', onSignal);
    resolveDone();
  }

  const onSignal = () => {
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    out.write(ansi.pasteOff + ansi.mouseOff + ansi.show + ansi.altOff);
    process.exit(0);
  };

  // Mouse reports are taken out of the input first; everything else goes on to readline as keys.
  const keys = new PassThrough();
  let pasting = false;
  let pasted = '';
  const onData = (buf: Buffer | string) => {
    let s = String(buf);
    while (s) {
      if (pasting) {
        const end = s.indexOf(PASTE_END);
        if (end < 0) {
          pasted += s;
          return;
        }
        pasted += s.slice(0, end);
        pasting = false;
        insertPasted(pasted);
        pasted = '';
        s = s.slice(end + PASTE_END.length);
        continue;
      }
      const start = s.indexOf(PASTE_START);
      if (start < 0) return feedKeys(s);
      feedKeys(s.slice(0, start));
      pasting = true;
      s = s.slice(start + PASTE_START.length);
    }
  };
  /** Pasted text goes into the open prompt as one line; it is never a key, so it can't submit or run a hotkey. */
  const insertPasted = (text: string) => {
    if (!input || input.confirm) return;
    const add = text.replace(/[\r\n]+/g, ' ').replace(/[\x00-\x1f\x7f]/g, '');
    input.text = input.text.slice(0, input.cursor) + add + input.text.slice(input.cursor);
    input.cursor += add.length;
    schedule();
  };
  const feedKeys = (data: string) => {
    const rest = data.replace(MOUSE_RE, (_m, b: string, mx: string, my: string, kind: string) => {
      if (kind === 'M') onMouse(Number(b), Number(mx) - 1, Number(my) - 1);
      return '';
    });
    if (rest) keys.write(rest);
  };
  readline.emitKeypressEvents(keys);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('data', onData);
  keys.on('keypress', keypress);
  out.on('resize', onResize);
  process.once('exit', () => out.write(ansi.pasteOff + ansi.mouseOff + ansi.show + ansi.altOff));
  process.on('SIGTERM', onSignal);
  process.on('SIGHUP', onSignal);
  out.write(ansi.altOn + ansi.clear + ansi.hide + ansi.pasteOn + (mouse ? ansi.mouseOn : ''));
  draw();
  await refresh().catch((err: Error) => showFlash(err.message, 'err'));
  const left = state.todos.filter((t) => !t.done).length;
  if (left) showFlash(`You left ${left} ${left === 1 ? 'todo' : 'todos'} last time: see the Inbox (1).`);
  void openSocket();
  await done;
}

const PASTE_START = '\x1b[200~';
const PASTE_END = '\x1b[201~';

/** An SGR mouse report: ESC [ < button ; column ; row (M press | m release). */
export const MOUSE_RE = /\x1b\[<(\d+);(\d+);(\d+)([Mm])/g;

/** Keep the cursor visible in a single-line input of `n` columns. */
function clipInput(text: string, cursor: number, n: number): { text: string; cursor: number } {
  if (text.length <= n) return { text, cursor };
  const start = Math.max(0, Math.min(cursor - Math.floor(n * 0.8), text.length - n));
  return { text: text.slice(start, start + n), cursor: cursor - start };
}
