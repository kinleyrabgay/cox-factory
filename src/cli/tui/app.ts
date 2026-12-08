import readline from 'node:readline';
import open from 'open';
import { AgentEventType, ClientMessageType, ServerMessageKind } from '../../shared/enums.js';
import type { AutomationSnapshot, Bot, ClientMessage, Goal, InboxView, SecurityFinding, ServerMessage, Task } from '../../shared/types/index.js';
import type { CoxClient, CoxSocket } from '../factory/client.js';
import { ansi, c, fit, scrollTo, width } from './screen.js';
import { emptyState, reduce, type TuiState } from './state.js';
import { VIEWS, type Ctx, type Item, type KeyAction, type ViewDef } from './views.js';

interface Key {
  name?: string;
  sequence?: string;
  ctrl?: boolean;
  shift?: boolean;
  meta?: boolean;
}

interface ViewPos {
  sel?: string;
  top: number;
  detail: number;
}

/** A line being typed at the bottom (prompt or confirm). */
interface Input {
  label: string;
  text: string;
  cursor: number;
  confirm?: boolean;
  done(value: string | null): void;
}

const SIDEBAR = 16;
const HISTORY_HINT = 'Tab views · ↑↓ move · PgUp/PgDn scroll · o web · ? help · q quit';

/** `cox ui`: the web control room in the terminal. Resolves when the person quits. */
export async function runTui(client: CoxClient): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('cox ui needs an interactive terminal.');
  const out = process.stdout;
  let state: TuiState = emptyState();
  let view = 0;
  const pos: Record<string, ViewPos> = Object.fromEntries(VIEWS.map((v) => [v.id, { top: 0, detail: 0 }]));
  const extra: Record<string, string[]> = {};
  let input: Input | null = null;
  let flash: { text: string; tone?: 'ok' | 'err'; until: number } | null = null;
  let help = false;
  let socket: CoxSocket | null = null;
  let quitting = false;
  let dirty = false;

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
  const selectable = (items: Item[]) => items.filter((i) => !i.header);

  /** Keep the selection on an existing item (first one when it vanished; newest when following). */
  function ensureSel(def: ViewDef, items: Item[]) {
    const p = pos[def.id]!;
    const sel = selectable(items);
    if (!sel.length) return (p.sel = undefined);
    if (!p.sel || !sel.some((i) => i.key === p.sel)) p.sel = def.follow ? sel[sel.length - 1]!.key : sel[0]!.key;
    return p.sel;
  }

  const actionsFor = (def: ViewDef, key: string | undefined): KeyAction[] => def.keys.filter((a) => !a.when || a.when(state, key));

  function draw() {
    if (quitting) return;
    const W = out.columns || 100;
    const H = out.rows || 30;
    const def = v();
    const items = def.items(state);
    const key = ensureSel(def, items);
    const p = pos[def.id]!;
    const bodyH = Math.max(3, H - 3);
    const lines: string[] = [];

    // Header
    const live = state.connected ? c.green('● live') : c.red('○ offline');
    const left = ` ${c.bold('cox')} ${c.gray('·')} ${client.label}`;
    const right = `${live}  ${c.gray(`$${state.costUsd.toFixed(2)}`)} `;
    lines.push(c.inverse(fit(left + ' '.repeat(Math.max(1, W - width(left) - width(right))) + right, W)));

    // Sidebar
    const side: string[] = VIEWS.map((d, i) => {
      const n = d.badge?.(state) ?? 0;
      const label = ` ${i + 1} ${d.label}`;
      const badge = n ? (d.id === 'inbox' || d.id === 'security' ? c.yellow(String(n)) : c.gray(String(n))) : '';
      const cell = fit(label + ' '.repeat(Math.max(1, SIDEBAR - 1 - width(label) - width(badge))) + badge, SIDEBAR - 1);
      return i === view ? c.inverse(cell) : cell;
    });

    // List and detail
    const mainW = W - SIDEBAR;
    const wide = mainW >= 90;
    const listW = wide ? Math.floor(mainW * 0.42) : mainW;
    const detailW = wide ? mainW - listW - 1 : 0;
    const selIdx = items.findIndex((i) => i.key === key);
    p.top = scrollTo(p.top, Math.max(0, selIdx), bodyH, items.length);
    const listLines = items.slice(p.top, p.top + bodyH).map((it) => {
      const cell = fit(' ' + it.line, listW);
      return it.key === key ? c.inverse(fit(' ' + stripTone(it.line), listW)) : cell;
    });
    if (!items.length) listLines.push(fit(c.gray(' Nothing here yet.'), listW));

    let detail: string[] = [];
    if (wide) {
      detail = [...def.detail(state, key, detailW - 2), ...(key && extra[`${def.id}:${key}`] ? extra[`${def.id}:${key}`]! : [])];
      // Chat transcripts read bottom-up: stick to the end unless scrolled.
      const maxTop = Math.max(0, detail.length - bodyH);
      if (def.chat) p.detail = Math.min(p.detail, maxTop);
      const start = def.chat ? Math.max(0, maxTop - p.detail) : Math.min(p.detail, maxTop);
      detail = detail.slice(start, start + bodyH);
    }

    for (let r = 0; r < bodyH; r++) {
      const s = side[r] ?? ' '.repeat(SIDEBAR - 1);
      const l = listLines[r] ?? ' '.repeat(listW);
      const d = wide ? c.gray('│') + fit(' ' + (detail[r] ?? ''), detailW) : '';
      lines.push(fit(s + c.gray('│') + l + d, W));
    }

    // Hints
    const acts = actionsFor(def, key).filter((a) => a.label);
    const chatHint = def.chat && key ? [`${c.bold('i')} talk`] : [];
    const hint = [...chatHint, ...acts.map((a) => `${c.bold(a.key)} ${a.label}`)].join(c.gray(' · ')) || c.gray(HISTORY_HINT);
    lines.push(fit(' ' + hint, W));

    // Bottom line: input, flash or general help
    let cursorCol = -1;
    if (input) {
      const label = input.confirm ? `${input.label} (y/N) ` : input.label;
      const visible = clipInput(input.text, input.cursor, W - width(label) - 2);
      lines.push(fit(' ' + c.bold(label) + visible.text, W));
      cursorCol = 1 + width(label) + visible.cursor;
    } else if (flash && flash.until > Date.now()) {
      lines.push(fit(' ' + (flash.tone === 'err' ? c.red('✖ ' + flash.text) : flash.tone === 'ok' ? c.green('✔ ' + flash.text) : flash.text), W));
    } else lines.push(fit(c.gray(' ' + HISTORY_HINT), W));

    let frame = ansi.hide + ansi.home + lines.map((l, i) => ansi.move(i, 0) + l).join('');
    if (help) frame += helpOverlay(W, H, def, key);
    if (input && !input.confirm && cursorCol >= 0) frame += ansi.move(H - 1, cursorCol) + ansi.show;
    out.write(frame);
  }

  function helpOverlay(W: number, H: number, def: ViewDef, key: string | undefined) {
    const rows = [
      c.bold(`${def.label} keys`),
      ...(def.chat ? ['i / Enter  talk to the selected bot'] : []),
      ...def.keys.filter((a) => a.label && (!a.when || a.when(state, key))).map((a) => `${a.key.padEnd(10)} ${a.label}`),
      '',
      c.bold('Everywhere'),
      'Tab / ⇧Tab  next / previous view (or 1-7)',
      '↑ ↓ j k     move',
      'PgUp PgDn   scroll the detail pane',
      'g / G       first / last item',
      'n           new goal (Inbox, Goals)',
      'o           open this view in the web UI',
      'R           refresh',
      'q           quit',
      '',
      c.gray('Press any key to close'),
    ];
    const w = Math.min(W - 4, 54);
    const top = Math.max(1, Math.floor((H - rows.length - 2) / 2));
    const left = Math.max(0, Math.floor((W - w) / 2));
    const box = [`┌${'─'.repeat(w - 2)}┐`, ...rows.map((r) => `│ ${fit(r, w - 4)} │`), `└${'─'.repeat(w - 2)}┘`];
    return box.map((b, i) => ansi.move(top + i, left) + b).join('');
  }

  // ── data ───────────────────────────────────────────────────────────────────
  async function refresh() {
    const [bots, goals, tasks, inbox, automation, findings] = await Promise.allSettled([
      client.get<Bot[]>('/bots'),
      client.get<Goal[]>('/goals'),
      client.get<Task[]>('/tasks'),
      client.get<InboxView>('/inbox'),
      client.get<AutomationSnapshot>('/automation'),
      client.get<SecurityFinding[] | { findings: SecurityFinding[] }>('/security/findings'),
    ]);
    const ok = <T>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : undefined);
    const f = ok(findings);
    state = {
      ...state,
      ...(ok(bots) ? { bots: ok(bots)! } : {}),
      ...(ok(goals) ? { goals: ok(goals)! } : {}),
      ...(ok(tasks) ? { tasks: ok(tasks)! } : {}),
      ...(ok(inbox) ? { inbox: ok(inbox)! } : {}),
      ...(ok(automation)?.schedules ? { schedules: ok(automation)!.schedules } : {}),
      ...(f ? { findings: Array.isArray(f) ? f : (f.findings ?? []) } : {}),
    };
    schedule();
  }

  let inboxTimer: ReturnType<typeof setTimeout> | undefined;
  const refreshInboxSoon = () => {
    clearTimeout(inboxTimer);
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
    schedule();
  };

  async function openSocket() {
    while (!quitting) {
      try {
        socket = await client.socket(onMessage);
        await socket.closed;
      } catch {
        /* retry below */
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
      input = { label: question, text: '', cursor: 0, confirm: true, done: (v) => resolve(v === 'y') };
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
  };

  let busy = false;
  async function runAction(a: KeyAction, key: string | undefined) {
    if (busy) return;
    busy = true;
    try {
      await a.run(ctx, key);
    } catch (err) {
      showFlash((err as Error).message, 'err');
    } finally {
      busy = false;
      schedule();
    }
  }

  async function talk(botId: string) {
    const bot = state.bots.find((b) => b.id === botId);
    const text = await prompt(`${bot?.avatar ?? ''} ${bot?.name ?? botId} › `.trimStart());
    if (!text?.trim()) return;
    send({ type: ClientMessageType.Send, botId, text: text.trim() });
    pos[v().id]!.detail = 0;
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
    const act = str ? actionsFor(def, key).find((a) => a.key === str) : undefined;
    if (act) return void runAction(act, key);
    if (k.name === 'tab') return switchView(view + (k.shift ? -1 : 1));
    if (str && /^[1-9]$/.test(str) && Number(str) <= VIEWS.length) return switchView(Number(str) - 1);
    if (k.name === 'up' || str === 'k') return move(-1);
    if (k.name === 'down' || str === 'j') return move(1);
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
    if (def.chat && key && (str === 'i' || k.name === 'return')) return void talk(key);
    if (str === 'n' && (def.id === 'inbox' || def.id === 'goals')) {
      const add = VIEWS.find((x) => x.id === 'goals')!.keys.find((a) => a.key === 'n');
      if (add) return void runAction(add, undefined);
    }
    if (str === 'o') {
      void open(client.webUrl()).catch(() => showFlash(`Open ${client.webUrl()}`));
      return showFlash('Opening the web UI…');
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

  // ── lifecycle ──────────────────────────────────────────────────────────────
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => (resolveDone = r));
  const onResize = () => {
    out.write(ansi.clear);
    schedule();
  };
  const keypress = (str: string | undefined, k: Key) => onKey(str, k);
  const poll = setInterval(() => void refresh(), 15_000);

  function quit() {
    if (quitting) return;
    quitting = true;
    clearInterval(poll);
    clearTimeout(inboxTimer);
    process.stdin.off('keypress', keypress);
    out.off('resize', onResize);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
    socket?.close();
    out.write(ansi.show + ansi.altOff);
    resolveDone();
  }

  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('keypress', keypress);
  out.on('resize', onResize);
  process.once('exit', () => out.write(ansi.show + ansi.altOff));
  out.write(ansi.altOn + ansi.clear + ansi.hide);
  draw();
  await refresh().catch((err: Error) => showFlash(err.message, 'err'));
  void openSocket();
  await done;
}

/** Drop colour codes so the inverse highlight reads cleanly. */
function stripTone(s: string) {
  return s.replace(/\x1b\[[0-9;]*m/g, '');
}

/** Keep the cursor visible in a single-line input of `n` columns. */
function clipInput(text: string, cursor: number, n: number): { text: string; cursor: number } {
  if (text.length <= n) return { text, cursor };
  const start = Math.max(0, Math.min(cursor - Math.floor(n * 0.8), text.length - n));
  return { text: text.slice(start, start + n), cursor: cursor - start };
}
