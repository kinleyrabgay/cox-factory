import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentEventType, BotStatus, ClientMessageType, FindingStatus, GoalStatus, TaskStatus } from '../../shared/enums.js';
import type { Bot, ClientMessage, Goal, InboxApproval, InboxGoal, InboxQuestion, MemorySuggestion, PlanFolder, RequirementsPack, RequirementsPackDetail, Todo, ScheduleView, SecurityFinding, StampedEvent, Task } from '../../shared/types/index.js';
import type { GoalChanges } from '../../shared/types/index.js';
import { READBACK, sections } from '../../core/blueprint/plan-folder.js';
import type { CoxClient } from '../factory/client.js';
import { sendFeedback, ship } from '../factory/ops.js';
import { ago, changesText, eventLine, isFinished, needsHuman, STATUS_LABEL } from '../factory/render.js';
import { c, clickable, fg, fit, THEME, width, wrapText, type Canvas } from './screen.js';
import { botEvents, inboxCount, type TuiState } from './state.js';

/** One selectable row in a view's list (a header when `header`). */
export interface Item {
  key: string;
  line: string;
  /** Right-aligned on the first line (status, age). */
  right?: string;
  /** Extra lines under the first (indented). */
  sub?: string[];
  /** Section header (not selectable). */
  header?: boolean;
}

/** A detail pane line, or a card: a rounded box (tinted for `warn`) around its lines. */
export type Block = string | { card: string[]; tone?: 'warn' | 'panel'; head?: string };

/** What a view's key action can do to the app. */
export interface Ctx {
  client: CoxClient;
  state: () => TuiState;
  /** Ask for a line of text; null when cancelled. */
  prompt(label: string, initial?: string): Promise<string | null>;
  /** Ask yes/no. */
  confirm(question: string): Promise<boolean>;
  flash(msg: string, tone?: 'ok' | 'err'): void;
  /** Re-fetch everything over REST. */
  refresh(): Promise<void>;
  /** Show extra lines in the detail pane for the selected item (e.g. a diff). */
  setExtra(key: string, lines: string[]): void;
  /** Send a message over the realtime channel (chat, stop). */
  send(msg: ClientMessage): void;
  /** Jump to another view, selecting `key` there. */
  switchTo(viewId: string, key?: string): void;
  /** Leave the full-screen UI while `fn` runs (an editor), then come back. */
  suspend(fn: () => void): Promise<void>;
}

export interface KeyAction {
  key: string;
  label: string;
  /** Only shown/enabled when true for the selected item. */
  when?: (s: TuiState, key: string | undefined) => boolean;
  run(ctx: Ctx, key: string | undefined): Promise<void>;
}

export interface ViewDef {
  id: string;
  label: string;
  badge?: (s: TuiState) => number;
  /** Badge colour: amber for things that need you. */
  urgent?: boolean;
  items(s: TuiState): Item[];
  detail(s: TuiState, key: string | undefined, width: number): Block[];
  /** Title (and right-hand note) set into the detail pane's border. */
  detailTitle?(s: TuiState, key: string | undefined): { title: string; right?: string };
  /** Title of the list pane (defaults to the view label) and its right-hand note. */
  listTitle?(s: TuiState): { title: string; right?: string };
  /** Lines pinned to the bottom of the list pane. */
  listFooter?(s: TuiState, width: number): string[];
  /** Share of the width the list takes (0–1). */
  listShare?: number;
  /** A blank row between items (multi-line lists). */
  spaced?: boolean;
  keys: KeyAction[];
  /** Typing into this view sends a chat message to the selected item (Team, Flow). */
  chat?: boolean;
  /** Keep the cursor on the newest item when new ones arrive (Activity). */
  follow?: boolean;
  /** Draws its whole body itself (Flow). */
  /** Returns the panes it drew, so a click can select the item each one shows. */
  render?(cv: Canvas, area: { x: number; y: number; w: number; h: number }, s: TuiState, sel: string | undefined): { x: number; y: number; w: number; h: number; key: string }[];
}

// ── shared bits ──────────────────────────────────────────────────────────────

const botName = (s: TuiState) => (id: string) => s.bots.find((b) => b.id === id)?.name ?? id;
const amber = fg('amber');
const teal = fg('teal');
const tealBright = fg('tealBright');
/** How a key is written: the space bar reads as "space". */
export const keyName = (k: string) => (k === ' ' ? 'space' : k);
const keyChip = (k: string, primary = false) => c.bold(primary ? amber(keyName(k)) : c.text(keyName(k)));
/** `y allow once   Y always   n deny`: each single-key pair is clickable. */
const hints = (pairs: [string, string][], primary = 0) =>
  pairs
    .map(([k, label], i) => {
      const chip = `${keyChip(k, i === primary)} ${c.soft(label)}`;
      return k.length === 1 ? clickable(k, chip) : chip;
    })
    .join('   ');

export const STATUS_INFO: Record<BotStatus, { dot: string; label: string; tone: (s: string) => string }> = {
  [BotStatus.Idle]: { dot: '○', label: 'idle', tone: c.gray },
  [BotStatus.Thinking]: { dot: '◐', label: 'thinking', tone: c.cyan },
  [BotStatus.Working]: { dot: '●', label: 'working', tone: c.green },
  [BotStatus.Waiting]: { dot: '▲', label: 'needs you', tone: c.yellow },
  [BotStatus.Error]: { dot: '✖', label: 'error', tone: c.red },
};
const statusOf = (s: TuiState, botId: string) => s.statuses[botId]?.status ?? BotStatus.Idle;

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
const hhmmss = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/** What kind of step a tool call is, for the step log's kind column. */
export function stepKind(name: string, summary = ''): { kind: string; tone: (s: string) => string } {
  if (/^(Read|Grep|Glob|LS)$/.test(name)) return { kind: 'read', tone: c.blue };
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name)) return { kind: 'edit', tone: c.magenta };
  if (name === 'Bash') return /\b(test|vitest|jest|pytest|spec|flutter test|go test|rspec)\b/.test(summary) ? { kind: 'test', tone: c.green } : { kind: 'bash', tone: c.cyan };
  if (/^browser/i.test(name)) return { kind: 'web', tone: c.blue };
  if (/^(task_|plan_|security_|memory_|ask_human|notify_human|delegate)/.test(name)) return { kind: 'board', tone: c.gray };
  return { kind: 'tool', tone: c.gray };
}

const goalGlyph = (g: Goal) =>
  needsHuman(g.status) ? amber('▲') : g.status === GoalStatus.Failed ? c.red('✖') : g.status === GoalStatus.Done ? teal('✓') : isFinished(g.status) ? c.gray('·') : c.green('●');
const goalTone = (g: Goal) => (needsHuman(g.status) ? c.yellow : g.status === GoalStatus.Failed ? c.red : isFinished(g.status) ? c.gray : c.green);

const PHASES: { name: string; at: Goal['status'][]; ba?: boolean }[] = [
  { name: 'discover', at: [GoalStatus.Discovering], ba: true },
  { name: 'plan', at: [GoalStatus.Planning] },
  { name: 'approve', at: [GoalStatus.AwaitingApproval] },
  { name: 'build', at: [GoalStatus.Building] },
  { name: 'security', at: [GoalStatus.Securing] },
  { name: 'test', at: [GoalStatus.Testing] },
  { name: 'proof', at: [GoalStatus.Verifying] },
  { name: 'accept', at: [GoalStatus.Accepting], ba: true },
  { name: 'report', at: [GoalStatus.Reporting] },
];

/** `✓ plan ── ✓ approve ── ● build ── ○ security …` (discover and accept only for business-analyst goals) */
export function pipeline(g: Goal): string {
  const steps = PHASES.filter((p) => !p.ba || g.ba);
  const done = g.status === GoalStatus.Done;
  let now = steps.findIndex((p) => p.at.includes(g.status));
  // Paused or failed: the step it stopped in (discover/plan before approval, build after).
  if (now < 0 && !done) now = steps.findIndex((p) => p.name === (g.approvedAt ? 'build' : g.ba && !g.requirements ? 'discover' : 'plan'));
  const stalled = g.status === GoalStatus.Paused || g.status === GoalStatus.Failed;
  return steps.map((p, i) => {
    if (done || i < now) return teal(`✓ ${p.name}`);
    if (i === now) return stalled ? (g.status === GoalStatus.Failed ? c.red : c.yellow)(c.bold(`${g.status === GoalStatus.Failed ? '✖' : '▲'} ${p.name}`)) : c.green(c.bold(`● ${p.name}`));
    return c.gray(`○ ${p.name}`);
  }).join(c.faint(' ── '));
}

const TASK_STATE: Record<Task['status'], { glyph: string; label: string; tone: (s: string) => string }> = {
  [TaskStatus.Doing]: { glyph: '●', label: 'doing', tone: c.green },
  [TaskStatus.Review]: { glyph: '◑', label: 'review', tone: c.blue },
  [TaskStatus.Todo]: { glyph: '○', label: 'todo', tone: c.gray },
  [TaskStatus.Done]: { glyph: '✓', label: 'done', tone: c.cyan },
};

/** A goal's tasks as a table: status · id · kind · title · owner · ACs. */
export function taskTable(tasks: Task[], w: number): string[] {
  if (!tasks.length) return [c.gray('No tasks yet.')];
  const cols = { st: 10, id: 6, kind: 5, owner: 12, acs: 5 };
  const titleW = Math.max(10, w - cols.st - cols.id - cols.kind - cols.owner - cols.acs - 5);
  const head = c.gray([fit('status', cols.st), fit('task', cols.id), fit('kind', cols.kind), fit('title', titleW), fit('owner', cols.owner), 'ACs'.padStart(cols.acs)].join(' '));
  const order = [TaskStatus.Doing, TaskStatus.Review, TaskStatus.Todo, TaskStatus.Done];
  const rows = [...tasks]
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.order - b.order)
    .map((t) => {
      const st = t.blockedReason ? { glyph: '▲', label: 'blocked', tone: c.yellow } : TASK_STATE[t.status];
      const acs = t.acceptance.length ? `${t.acceptance.filter((a) => a.done).length}/${t.acceptance.length}` : '—';
      const kindTone = t.kind === 'bug' ? c.red : t.kind === 'qa' ? c.green : c.magenta;
      return [st.tone(fit(`${st.glyph} ${st.label}`, cols.st)), c.gray(fit(t.id, cols.id)), kindTone(fit(t.kind, cols.kind)), fit(t.title, titleW), c.soft(fit(t.assignee ?? '—', cols.owner)), c.gray(acs.padStart(cols.acs))].join(' ');
    });
  return [head, ...rows];
}

/** The plan's readback (What I heard, Done looks like…), as headed paragraphs. */
export function readbackLines(g: Goal, w: number): string[] {
  const rb = sections(g.plan ?? '', READBACK);
  if (!rb) return [];
  const out: string[] = [];
  for (const block of rb.split(/\n(?=## )/)) {
    const [head, ...body] = block.split('\n');
    const name = head!.replace(/^## /, '');
    const tone = name === "I'm assuming" || name === 'Assumptions' ? c.yellow : name === 'Not included' ? c.gray : c.cyan;
    out.push(tone(c.bold(name)), ...body.flatMap((l) => (l.trim() ? wrapText(l, w) : [])), '');
  }
  return out;
}

/** Everything about one goal: stage pipeline, readback, tasks, branch, risk and spend. */
export function goalBody(s: TuiState, g: Goal, w: number): Block[] {
  const tasks = s.tasks.filter((t) => t.goalId === g.id);
  const out: Block[] = [pipeline(g), ''];
  if (g.reason && (needsHuman(g.status) || g.status === GoalStatus.Failed)) out.push({ card: wrapText(g.reason, w - 4).map((l) => c.soft(l)), tone: 'warn', head: g.status === GoalStatus.Failed ? c.red(c.bold('✖ Failed')) : amber(c.bold('▲ Needs you')) }, '');
  const rb = readbackLines(g, w);
  if (rb.length) out.push(...rb);
  else if (g.plan?.trim()) out.push(c.bold('Plan'), ...g.plan.trim().split('\n').slice(0, 12).flatMap((l) => (l.trim() ? wrapText(l, w) : [''])), '');
  out.push(c.gray('TASKS'), ...taskTable(tasks, w), '');
  const facts: string[] = [];
  if (g.worktree) facts.push(`${c.gray('branch')} ${g.worktree.branch}`);
  if (g.risk) facts.push(`${c.gray('risk')} ${(g.risk.level === 'high' ? c.red : g.risk.level === 'medium' ? c.yellow : c.green)(`${g.risk.level} · ${g.risk.score}`)}`);
  if (g.pr) facts.push(`${c.gray('PR')} ${c.blue(g.pr.url)}`);
  if (g.round > 1) facts.push(`${c.gray('round')} ${g.round}`);
  facts.push(`${c.gray('updated')} ${ago(g.updatedAt)}`);
  out.push(facts.join(c.faint('   ')));
  if (g.summary && g.status === GoalStatus.Done) out.push('', c.bold('Report'), ...g.summary.trim().split('\n').flatMap((l) => (l.trim() ? wrapText(l, w) : [''])));
  return out;
}

const section = (title: string, n: number): Item => ({ key: `#${title}`, line: c.gray(`${title.toUpperCase()} · ${n}`), header: true });

/** Parse an inbox key back into its parts. */
function inboxItem(s: TuiState, key: string | undefined): { kind: 'goal'; v: InboxGoal } | { kind: 'question'; v: InboxQuestion } | { kind: 'approval'; v: InboxApproval } | undefined {
  if (!key) return undefined;
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'goal') {
    const v = s.inbox.goals.find((g) => g.goalId === id);
    return v && { kind, v };
  }
  if (kind === 'question') {
    const v = s.inbox.questions.find((q) => q.id === id);
    return v && { kind, v };
  }
  if (kind === 'approval') {
    const v = s.inbox.approvals.find((a) => a.requestId === id);
    return v && { kind, v };
  }
  return undefined;
}

const NEED: Record<InboxGoal['need'], { label: string; glyph: string; keys: string }> = {
  approve_plan: { label: 'plan ready', glyph: teal('▣'), keys: 'a approve · c changes · e edit plan' },
  paused: { label: 'paused', glyph: amber('▲'), keys: 'p resume · c changes' },
  failed: { label: 'failed', glyph: c.red('✖'), keys: 'c changes · d diff' },
  ship: { label: 'ready to ship', glyph: c.green('✔'), keys: 'P open PR · M merge · d diff' },
};

/** An approval card: what the bot wants to run, why it needs you, and the keys. */
function approvalCard(a: InboxApproval, w: number): Block {
  const lines = [c.text(`$ ${a.tool === 'Bash' ? '' : a.tool + ' '}${a.summary}`.replace(/^\$ $/, '$ ')), ...wrapText(a.reason, w - 4).map((l) => c.soft(l)), ''];
  lines.push(a.held ? amber('Held by the security gate: decide it in the Security view or the web UI.') : hints([['y', 'allow once'], ['Y', 'always'], ['n', 'deny']]));
  return { card: lines, tone: 'warn', head: `${amber(c.bold('▲ Needs you'))}  ${c.soft(`${a.botName} wants to run ${a.tool}`)}` };
}

async function shipGoal(ctx: Ctx, id: string, mode: 'pr' | 'draft' | 'merge') {
  const what = mode === 'merge' ? `Merge ${id} into your current branch` : `Open a ${mode === 'draft' ? 'draft ' : ''}pull request for ${id} on GitHub`;
  if (!(await ctx.confirm(`${what}?`))) return;
  const out = await ship(ctx.client, id, mode);
  ctx.flash(out.url ? `PR opened: ${out.url}` : mode === 'merge' ? `Merged ${id}.` : `Shipped ${id}.`, 'ok');
}

const goalActions = (idOf: (s: TuiState, key: string | undefined) => string | undefined): KeyAction[] => {
  const goal = (s: TuiState, key: string | undefined) => {
    const id = idOf(s, key);
    return id ? s.goals.find((g) => g.id === id) : undefined;
  };
  return [
    {
      key: 'a',
      label: 'approve plan',
      when: (s, k) => goal(s, k)?.status === GoalStatus.AwaitingApproval,
      run: async (ctx, k) => {
        const id = idOf(ctx.state(), k)!;
        await ctx.client.post(`/goals/${id}/approve`);
        ctx.flash(`Approved ${id}; the team starts building.`, 'ok');
      },
    },
    {
      key: 'c',
      label: 'request changes',
      when: (s, k) => !!goal(s, k) && !isFinished(goal(s, k)!.status),
      run: async (ctx, k) => {
        const id = idOf(ctx.state(), k)!;
        const text = await ctx.prompt(`Changes for ${id}: `);
        if (!text?.trim()) return;
        const out = await sendFeedback(ctx.client, id, text);
        ctx.flash(out.kind === 'replan' ? `Re-planning ${id}.` : `Sent to the Developer as a fix round.`, 'ok');
      },
    },
    {
      key: 'e',
      label: 'edit plan',
      when: (s, k) => !!goal(s, k) && !!goal(s, k)!.plan,
      run: async (ctx, k) => {
        const id = idOf(ctx.state(), k)!;
        const folder = await ctx.client.get<PlanFolder>(`/goals/${id}/plan`);
        if (!folder.exists) return ctx.flash(`${id} has no plan folder yet.`, 'err');
        const editor = process.env.VISUAL || process.env.EDITOR || 'vi';
        let status: number | null = 0;
        await ctx.suspend(() => {
          status = spawnSync(editor, [path.join(folder.abs, 'plan.md')], { stdio: 'inherit', shell: process.platform === 'win32' }).status;
        });
        if (status !== 0) return ctx.flash(`${editor} exited with ${status}.`, 'err');
        const after = await ctx.client.get<PlanFolder>(`/goals/${id}/plan`);
        ctx.flash(after.edited ? `Saved. ${id} follows your edits from its next step.` : 'No changes.', after.edited ? 'ok' : undefined);
      },
    },
    {
      key: 'v',
      label: 'plan folder',
      when: (s, k) => !!goal(s, k) && !!goal(s, k)!.plan,
      run: async (ctx, k) => {
        const id = idOf(ctx.state(), k)!;
        const f = await ctx.client.get<PlanFolder>(`/goals/${id}/plan`);
        if (!f.exists) return ctx.flash(`${id} has no plan folder yet.`, 'err');
        const edits = f.edited ? ['', amber(c.bold('✎ You edited plan.md')), ...f.edited.added.slice(0, 6).map((l) => c.green(`+ ${l}`)), ...f.edited.removed.slice(0, 6).map((l) => c.red(`− ${l}`))] : [];
        const body = (f.files['plan.md'] ?? '').split('\n').map((l) => (l.startsWith('#') ? c.cyan(l) : c.soft(l)));
        ctx.setExtra(k!, ['', c.gray(`${f.path}/plan.md`), ...edits, '', ...body]);
      },
    },
    {
      key: 'p',
      label: 'pause/resume',
      when: (s, k) => !!goal(s, k) && !isFinished(goal(s, k)!.status) && goal(s, k)!.status !== GoalStatus.AwaitingApproval,
      run: async (ctx, k) => {
        const g = goal(ctx.state(), k)!;
        const verb = g.status === GoalStatus.Paused || g.status === GoalStatus.Failed ? 'resume' : 'pause';
        await ctx.client.post(`/goals/${g.id}/${verb}`);
        ctx.flash(verb === 'pause' ? `Pausing ${g.id} after the current step.` : `Resumed ${g.id}.`, 'ok');
      },
    },
    {
      key: 'd',
      label: 'diff',
      when: (s, k) => !!goal(s, k),
      run: async (ctx, k) => {
        const id = idOf(ctx.state(), k)!;
        const ch = await ctx.client.get<GoalChanges>(`/goals/${id}/changes`);
        ctx.setExtra(k!, ['', c.bold('Changes'), ...changesText(ch, true).split('\n')]);
      },
    },
    {
      key: 'P',
      label: 'open PR',
      when: (s, k) => goal(s, k)?.status === GoalStatus.Done && !goal(s, k)?.pr,
      run: (ctx, k) => shipGoal(ctx, idOf(ctx.state(), k)!, 'pr'),
    },
    {
      key: 'D',
      label: 'draft PR',
      when: (s, k) => goal(s, k)?.status === GoalStatus.Done && !goal(s, k)?.pr,
      run: (ctx, k) => shipGoal(ctx, idOf(ctx.state(), k)!, 'draft'),
    },
    {
      key: 'M',
      label: 'merge locally',
      when: (s, k) => goal(s, k)?.status === GoalStatus.Done && !goal(s, k)?.pr,
      run: (ctx, k) => shipGoal(ctx, idOf(ctx.state(), k)!, 'merge'),
    },
    {
      key: 'x',
      label: 'cancel',
      when: (s, k) => !!goal(s, k) && !isFinished(goal(s, k)!.status),
      run: async (ctx, k) => {
        const id = idOf(ctx.state(), k)!;
        if (!(await ctx.confirm(`Cancel ${id} for good? Its branch stays.`))) return;
        await ctx.client.post(`/goals/${id}/cancel`);
        ctx.flash(`Cancelled ${id}.`, 'ok');
      },
    },
  ];
};

const newGoal: KeyAction = {
  key: 'n',
  label: 'new goal',
  run: async (ctx) => {
    const brief = await ctx.prompt('What should the team build? ');
    if (!brief?.trim()) return;
    const g = await ctx.client.post<Goal>('/goals', { brief: brief.trim() });
    ctx.flash(`Started ${g.id}; the Planner is on it.`, 'ok');
  },
};

/** y / Y / n on a tool approval. */
const approvalKeys = (pick: (s: TuiState, key: string | undefined) => InboxApproval | undefined): KeyAction[] =>
  (
    [
      ['y', 'allow', { allow: true }, 'Allowed.'],
      ['Y', 'always allow', { allow: true, always: true }, 'Allowed for the rest of the session.'],
      ['n', 'deny', { allow: false }, 'Denied.'],
    ] as const
  ).map(([key, label, body, done]) => ({
    key,
    label,
    when: (s, k) => {
      const a = pick(s, k);
      return !!a && !a.held;
    },
    run: async (ctx, k) => {
      const a = pick(ctx.state(), k)!;
      await ctx.client.post(`/inbox/approvals/${a.requestId}`, body);
      ctx.flash(done, 'ok');
    },
  }));

/** The question a bot is waiting on you to answer, if any. */
export function pendingQuestion(s: TuiState, botId: string | undefined): InboxQuestion | undefined {
  if (!botId) return undefined;
  const name = s.bots.find((b) => b.id === botId)?.name;
  return s.inbox.questions.find((q) => q.botId === botId || (!q.botId && q.botName === name));
}

/** Answer a question: `r` in your own words, `1`–`9` picks an option. */
const questionKeys = (pick: (s: TuiState, key: string | undefined) => InboxQuestion | undefined): KeyAction[] => [
  {
    key: 'r',
    label: 'answer',
    when: (s, k) => !!pick(s, k),
    run: async (ctx, k) => {
      const q = pick(ctx.state(), k)!;
      const answer = await ctx.prompt(`Answer ${q.botName}: `);
      if (!answer?.trim()) return;
      await ctx.client.post(`/inbox/questions/${q.id}`, { answer: answer.trim() });
      ctx.flash('Answered.', 'ok');
    },
  },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(
    (n): KeyAction => ({
      key: String(n),
      label: '',
      when: (s, k) => (pick(s, k)?.options.length ?? 0) >= n,
      run: async (ctx, k) => {
        const q = pick(ctx.state(), k)!;
        await ctx.client.post(`/inbox/questions/${q.id}`, { answer: q.options[n - 1] });
        ctx.flash(`Answered: ${q.options[n - 1]}`, 'ok');
      },
    }),
  ),
];

const memoryKey = (m: MemorySuggestion) => `memory:${m.botId}:${m.id}`;
function memoryItem(s: TuiState, key: string | undefined): MemorySuggestion | undefined {
  if (!key?.startsWith('memory:')) return undefined;
  const [, botId, id] = key.split(':');
  return s.memory.find((m) => m.botId === botId && m.id === id);
}

/** A bot's suggestion to remember something, as a card with its keys. */
function memoryCard(s: TuiState, m: MemorySuggestion, w: number): Block {
  return {
    card: [...m.note.split('\n').flatMap((l) => (l.trim() ? wrapText(l, w - 4) : [''])), ...(m.reason ? ['', ...wrapText(`Why: ${m.reason}`, w - 4).map((l) => c.gray(l))] : []), '', hints([['K', 'keep'], ['E', 'edit, then keep'], ['X', 'dismiss']])],
    tone: 'panel',
    head: `${c.magenta(c.bold('✎'))} ${c.soft(`${botName(s)(m.botId)} suggests remembering`)}`,
  };
}

/** K keep · E edit then keep · X dismiss, for a memory suggestion (capitals: j/k still move). */
const memoryKeys = (pick: (s: TuiState, key: string | undefined) => MemorySuggestion | undefined): KeyAction[] => [
  {
    key: 'K',
    label: 'keep note',
    when: (s, k) => !!pick(s, k),
    run: async (ctx, k) => {
      const m = pick(ctx.state(), k)!;
      await ctx.client.post(`/bots/${m.botId}/memory/suggestions/${m.id}/keep`, {});
      ctx.flash(`Kept. ${botName(ctx.state())(m.botId)} will remember it.`, 'ok');
      await ctx.refresh();
    },
  },
  {
    key: 'E',
    label: 'edit & keep',
    when: (s, k) => !!pick(s, k),
    run: async (ctx, k) => {
      const m = pick(ctx.state(), k)!;
      const text = await ctx.prompt('Keep as: ', m.note.replace(/\s+/g, ' '));
      if (!text?.trim()) return;
      await ctx.client.post(`/bots/${m.botId}/memory/suggestions/${m.id}/keep`, { text: text.trim() });
      ctx.flash('Kept your version.', 'ok');
      await ctx.refresh();
    },
  },
  {
    key: 'X',
    label: 'dismiss note',
    when: (s, k) => !!pick(s, k),
    run: async (ctx, k) => {
      const m = pick(ctx.state(), k)!;
      await ctx.client.post(`/bots/${m.botId}/memory/suggestions/${m.id}/ignore`, {});
      ctx.flash('Dismissed.', 'ok');
      await ctx.refresh();
    },
  },
];

const todoOf = (s: TuiState, key: string | undefined): Todo | undefined => (key?.startsWith('todo:') ? s.todos.find((t) => `todo:${t.id}` === key) : undefined);

/** Your todos: t add · space tick · E edit · G hand to the team · X delete. */
const todoKeys: KeyAction[] = [
  {
    key: 't',
    label: 'add todo',
    run: async (ctx) => {
      const text = await ctx.prompt('Todo: ');
      if (!text?.trim()) return;
      const t = await ctx.client.post<Todo>('/todos', { text: text.trim() });
      ctx.flash(`Added #${t.id}.`, 'ok');
    },
  },
  {
    key: ' ',
    label: 'done/undo',
    when: (s, k) => !!todoOf(s, k),
    run: async (ctx, k) => {
      const t = todoOf(ctx.state(), k)!;
      await ctx.client.patch(`/todos/${t.id}`, { done: !t.done });
      ctx.flash(t.done ? `#${t.id} is open again.` : `Done: ${t.text}`, 'ok');
    },
  },
  {
    key: 'E',
    label: 'edit todo',
    when: (s, k) => !!todoOf(s, k),
    run: async (ctx, k) => {
      const t = todoOf(ctx.state(), k)!;
      const text = await ctx.prompt('Todo: ', t.text.replace(/\s+/g, ' '));
      if (!text?.trim() || text.trim() === t.text) return;
      await ctx.client.patch(`/todos/${t.id}`, { text: text.trim() });
      ctx.flash('Saved.', 'ok');
    },
  },
  {
    key: 'G',
    label: 'make it a goal',
    when: (s, k) => !!todoOf(s, k) && !todoOf(s, k)!.goalId,
    run: async (ctx, k) => {
      const t = todoOf(ctx.state(), k)!;
      if (!(await ctx.confirm(`Hand #${t.id} to the team as a goal?`))) return;
      const out = await ctx.client.post<{ goal: Goal }>(`/todos/${t.id}/goal`);
      ctx.flash(`Started ${out.goal.id}; the Planner is on it.`, 'ok');
    },
  },
  {
    key: 'X',
    label: 'delete todo',
    when: (s, k) => !!todoOf(s, k),
    run: async (ctx, k) => {
      const t = todoOf(ctx.state(), k)!;
      await ctx.client.del(`/todos/${t.id}`);
      ctx.flash(`Deleted #${t.id}.`, 'ok');
    },
  },
];

const packOf = (s: TuiState, key: string | undefined): RequirementsPack | undefined => (key?.startsWith('req:') ? s.requirements.find((p) => `req:${p.id}` === key) : undefined);
const PACK_MARK: Record<RequirementsPack['state'], string> = { writing: '◐', reviewing: '◑', revising: '◐', ready: '●', failed: '✖' };

/** Business-analyst requirements packs: b write one · v read · E edit · G start a goal · X delete. */
const requirementsKeys: KeyAction[] = [
  {
    key: 'b',
    label: 'business analyst: write requirements',
    run: async (ctx) => {
      const idea = await ctx.prompt('Idea for the business analyst: ');
      if (!idea?.trim()) return;
      const p = await ctx.client.post<RequirementsPack>('/requirements', { idea: idea.trim() });
      ctx.flash(`${p.id}: the business analyst is on it. It shows up under Requirements.`, 'ok');
    },
  },
  {
    key: 'v',
    label: 'read requirements',
    when: (s, k) => packOf(s, k)?.state === 'ready',
    run: async (ctx, k) => {
      const p = await ctx.client.get<RequirementsPackDetail>(`/requirements/${encodeURIComponent(packOf(ctx.state(), k)!.id)}`);
      ctx.setExtra(k!, ['', c.gray(p.file), '', ...p.text.split('\n').map((l) => (l.startsWith('#') ? c.cyan(l) : c.soft(l)))]);
    },
  },
  {
    key: 'E',
    label: 'edit requirements',
    when: (s, k) => packOf(s, k)?.state === 'ready',
    run: async (ctx, k) => {
      const p = await ctx.client.get<RequirementsPackDetail>(`/requirements/${encodeURIComponent(packOf(ctx.state(), k)!.id)}`);
      const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ba-')), `${p.id}.md`);
      fs.writeFileSync(file, p.text);
      const editor = process.env.VISUAL || process.env.EDITOR || 'vi';
      let status: number | null = 0;
      await ctx.suspend(() => {
        status = spawnSync(editor, [file], { stdio: 'inherit', shell: process.platform === 'win32' }).status;
      });
      if (status !== 0) return ctx.flash(`${editor} exited with ${status}.`, 'err');
      const text = fs.readFileSync(file, 'utf8');
      if (text === p.text) return ctx.flash('No changes.');
      await ctx.client.patch(`/requirements/${encodeURIComponent(p.id)}`, { text });
      ctx.flash(`${p.id} saved.`, 'ok');
    },
  },
  {
    key: 'G',
    label: 'start a goal from it',
    when: (s, k) => packOf(s, k)?.state === 'ready' && !packOf(s, k)!.goalId,
    run: async (ctx, k) => {
      const p = packOf(ctx.state(), k)!;
      if (!(await ctx.confirm(`Hand ${p.id} to the team as a goal?`))) return;
      const out = await ctx.client.post<{ goal: Goal }>(`/requirements/${encodeURIComponent(p.id)}/goal`);
      ctx.flash(`Started ${out.goal.id}; the Planner plans from ${p.id}.`, 'ok');
    },
  },
  {
    key: 'X',
    label: 'delete requirements',
    when: (s, k) => !!packOf(s, k) && packOf(s, k)!.state !== 'writing',
    run: async (ctx, k) => {
      const p = packOf(ctx.state(), k)!;
      if (!(await ctx.confirm(`Delete ${p.id} and its file?`))) return;
      await ctx.client.del(`/requirements/${encodeURIComponent(p.id)}`);
      ctx.flash(`Deleted ${p.id}.`, 'ok');
    },
  },
];

// ── Inbox ────────────────────────────────────────────────────────────────────

const inboxView: ViewDef = {
  id: 'inbox',
  label: 'Inbox',
  urgent: true,
  badge: (s) => inboxCount(s.inbox, s.memory),
  listShare: 0.4,
  spaced: true,
  listTitle: (s) => ({ title: 'Needs you', right: inboxCount(s.inbox, s.memory) ? `${inboxCount(s.inbox, s.memory)} waiting` : 'all clear' }),
  items: (s) => {
    const out: Item[] = [];
    const { goals, questions, approvals } = s.inbox;
    const open = s.todos.filter((t) => !t.done);
    const done = s.todos.filter((t) => t.done).slice(0, 3);
    if (open.length || done.length)
      out.push(
        section('Your todos', open.length),
        ...[...open, ...done].map((t) => ({
          key: `todo:${t.id}`,
          line: t.done ? c.gray(`✓ ${t.text.split('\n')[0]}`) : `${teal('○')} ${t.text.split('\n')[0]}`,
          right: c.gray(t.goalId ? `→ ${t.goalId}` : `#${t.id}`),
        })),
      );
    if (s.requirements.length)
      out.push(
        section('Requirements', s.requirements.length),
        ...s.requirements.slice(0, 8).map((p) => ({
          key: `req:${p.id}`,
          line: `${p.state === 'failed' ? c.red(PACK_MARK[p.state]) : p.state === 'writing' ? c.green(PACK_MARK[p.state]) : teal(PACK_MARK[p.state])} ${c.bold(p.id)} ${p.title}`,
          right: c.gray(p.goalId ? `→ ${p.goalId}` : p.state),
        })),
      );
    const plans = goals.filter((g) => g.need === 'approve_plan');
    const rest = goals.filter((g) => g.need !== 'approve_plan');
    const goalItem = (g: InboxGoal): Item => ({
      key: `goal:${g.goalId}`,
      line: `${NEED[g.need].glyph} ${c.bold(g.goalId)} ${g.title}`,
      sub: [c.soft(`${NEED[g.need].label}${g.detail ? ` · ${g.detail}` : ''}`), c.gray(NEED[g.need].keys)],
    });
    if (plans.length) out.push(section('Plans to approve', plans.length), ...plans.map(goalItem));
    if (questions.length)
      out.push(
        section('Questions', questions.length),
        ...questions.map((q) => ({ key: `question:${q.id}`, line: `${c.blue('?')} ${c.bold(q.botName)}${q.goalId ? c.gray(` on ${q.goalId}`) : ''}`, sub: [c.soft(q.question.replace(/\s+/g, ' ')), c.gray(`r answer${q.options.length ? ` · 1-${Math.min(9, q.options.length)} pick` : ''}`)] })),
      );
    if (approvals.length)
      out.push(
        section('Tool approvals', approvals.length),
        ...approvals.map((a) => ({ key: `approval:${a.requestId}`, line: `${amber('▲')} ${c.bold(a.botName)}${a.goalId ? c.gray(` · ${a.goalId}`) : ''}`, sub: [c.text(`$ ${a.summary}`), c.gray(a.held ? 'held by the security gate' : 'y allow · Y always · n deny')] })),
      );
    if (rest.length) out.push(section('Goals', rest.length), ...rest.map(goalItem));
    if (s.memory.length)
      out.push(
        section('Memory to keep', s.memory.length),
        ...s.memory.map((m) => ({ key: memoryKey(m), line: `${c.magenta('✎')} ${c.bold(botName(s)(m.botId))} ${c.gray('suggests remembering')}`, sub: [c.soft(m.note.replace(/\s+/g, ' ')), c.gray('K keep · E edit · X dismiss')] })),
      );
    return out;
  },
  detailTitle: (s, key) => {
    const p = packOf(s, key);
    if (p) return { title: `${p.id} ${p.title}`, right: p.goalId ? `→ ${p.goalId}` : p.state };
    const t = todoOf(s, key);
    if (t) return { title: `Todo #${t.id}`, right: t.done ? c.green('done') : c.gray('open') };
    const m = memoryItem(s, key);
    if (m) return { title: `${botName(s)(m.botId)} suggests remembering` };
    const it = inboxItem(s, key);
    if (!it) return { title: 'Inbox' };
    if (it.kind === 'approval') return { title: `${it.v.botName} wants to run ${it.v.tool}`, right: it.v.goalId };
    if (it.kind === 'question') return { title: `${it.v.botName} asks`, right: it.v.goalId };
    const g = s.goals.find((x) => x.id === it.v.goalId);
    return { title: `${it.v.goalId} ${it.v.title}`, right: g ? STATUS_LABEL[g.status] : NEED[it.v.need].label };
  },
  detail: (s, key, w) => {
    const p = packOf(s, key);
    if (p)
      return [
        c.gray('IDEA'),
        ...p.idea.split('\n').flatMap((l) => (l.trim() ? wrapText(l, w) : [''])),
        '',
        p.state === 'writing' ? c.green('◐ The business analyst is writing the requirements…') : p.state === 'failed' ? c.red(`✖ ${p.error ?? 'failed'}`) : c.gray(`${p.file} · ${ago(p.updatedAt)}`),
        '',
        p.state === 'ready' ? hints([['v', 'read'], ['E', 'edit'], ...(p.goalId ? [] : [['G', 'start a goal'] as [string, string]]), ['X', 'delete'], ['b', 'write another']], 0) : hints([['b', 'write another']], 0),
        '',
        c.gray('Business-analyst mode: requirements only, nothing is built until you start a goal (cox ba, the web Inbox).'),
      ];
    const t = todoOf(s, key);
    if (t)
      return [
        ...t.text.split('\n').flatMap((l) => (l.trim() ? wrapText(l, w) : [''])),
        '',
        c.gray(`added ${ago(t.createdAt)}${t.doneAt ? ` · done ${ago(t.doneAt)}` : ''}${t.goalId ? ` · became ${t.goalId}` : ''}`),
        '',
        hints([[' ', t.done ? 'open again' : 'done'], ['E', 'edit'], ...(t.goalId ? [] : [['G', 'make it a goal'] as [string, string]]), ['X', 'delete'], ['t', 'add another']], 0),
        '',
        c.gray('Todos are your own notes for next time: only you see them (cox todo, the web Inbox).'),
      ];
    const m = memoryItem(s, key);
    if (m) return [memoryCard(s, m, w), '', c.gray('Kept notes go into the bot\'s memory for this repo (web UI → Team → Memory).')];
    const it = inboxItem(s, key);
    if (!it) return [c.green('Nothing needs you. ✓'), '', c.gray('Plans to approve, questions, tool approvals and goals to ship show up here.'), '', `${keyChip('t')} ${c.soft('add a todo for next time')}`, `${keyChip('b')} ${c.soft('ask the business analyst for requirements')}`];
    if (it.kind === 'approval') return [approvalCard(it.v, w)];
    if (it.kind === 'question') {
      const q = it.v;
      return [...wrapText(q.question, w), ...(q.options.length ? ['', c.gray('OPTIONS'), ...q.options.slice(0, 9).map((o, i) => clickable(String(i + 1), `${keyChip(String(i + 1), i === 0)}  ${o}`))] : []), '', hints([['r', 'answer in your own words'], ...(q.options.length ? [['1-9', 'pick an option'] as [string, string]] : [])])];
    }
    const g = s.goals.find((x) => x.id === it.v.goalId);
    const keys: [string, string][] = it.v.need === 'approve_plan' ? [['a', 'approve and build'], ['c', 'request changes'], ['e', 'edit plan.md'], ['v', 'plan folder']] : it.v.need === 'ship' ? [['P', 'open PR'], ['D', 'draft PR'], ['M', 'merge'], ['d', 'diff']] : [['p', 'resume'], ['c', 'changes'], ['d', 'diff']];
    return g ? [...goalBody(s, g, w), '', hints(keys)] : [it.v.title];
  },
  keys: [
    ...requirementsKeys,
    ...todoKeys,
    ...memoryKeys(memoryItem),
    ...approvalKeys((s, k) => {
      const it = inboxItem(s, k);
      return it?.kind === 'approval' ? it.v : undefined;
    }),
    ...questionKeys((s, k) => {
      const it = inboxItem(s, k);
      return it?.kind === 'question' ? it.v : undefined;
    }),
    ...goalActions((s, k) => (inboxItem(s, k)?.kind === 'goal' ? k!.slice('goal:'.length) : undefined)),
  ],
};

// ── Goals ────────────────────────────────────────────────────────────────────

const goalsView: ViewDef = {
  id: 'goals',
  label: 'Goals',
  urgent: true,
  badge: (s) => s.goals.filter((g) => needsHuman(g.status)).length,
  listShare: 0.3,
  listTitle: (s) => ({ title: 'Goals', right: String(s.goals.length) }),
  items: (s) => {
    const by = (a: Goal, b: Goal) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    const needs = s.goals.filter((g) => needsHuman(g.status)).sort(by);
    const running = s.goals.filter((g) => !needsHuman(g.status) && !isFinished(g.status)).sort(by);
    const done = s.goals.filter((g) => isFinished(g.status)).sort(by);
    const row = (g: Goal): Item => ({ key: g.id, line: `${goalGlyph(g)} ${c.gray(g.id)}`, right: goalTone(g)(STATUS_LABEL[g.status].toLowerCase()), sub: [g.title] });
    const out: Item[] = [];
    if (needs.length) out.push(section('Needs you', needs.length), ...needs.map(row));
    if (running.length) out.push(section('In progress', running.length), ...running.map(row));
    if (done.length) out.push(section('Finished', done.length), ...done.map(row));
    return out;
  },
  detailTitle: (s, key) => {
    const g = s.goals.find((x) => x.id === key);
    return g ? { title: `${g.id} ${g.title}`, right: `${g.round > 1 ? `round ${g.round} · ` : ''}${ago(g.updatedAt)}` } : { title: 'Goal' };
  },
  detail: (s, key, w) => {
    const g = s.goals.find((x) => x.id === key);
    if (!g) return [c.gray('No goals yet. Press n to start one.')];
    const live = s.events.filter((e) => e.goalId === g.id).slice(-10);
    const feed = live.map((e) => eventLine(e, botName(s))).filter((l): l is string => !!l);
    return [...goalBody(s, g, w), ...(feed.length ? ['', c.gray('LIVE'), ...feed.flatMap((l) => wrapText(l.trim(), w).map((x) => c.soft(x)))] : [])];
  },
  keys: [newGoal, ...goalActions((_s, k) => (k && !k.startsWith('#') ? k : undefined))],
};

// ── Team ─────────────────────────────────────────────────────────────────────

const LABEL = 11;

/** A bot's conversation: your messages, its replies, its tool calls as a step log, and what it waits on. */
export function transcript(s: TuiState, botId: string, w: number): Block[] {
  const out: Block[] = [];
  const events = botEvents(s.events, botId).slice(-240);
  const results = new Map<string, boolean>();
  for (const e of events) if (e.type === AgentEventType.ToolResult) results.set(e.toolUseId, e.ok);
  const name = botName(s)(botId);
  const textW = Math.max(10, w - LABEL);
  const said = (label: string, text: string, tone: (x: string) => string) => {
    const lines = wrapText(text.trim(), textW);
    return lines.map((l, i) => (i === 0 ? tone(fit(label, LABEL)) : ' '.repeat(LABEL)) + l);
  };
  let steps: string[] = [];
  const flush = () => {
    if (!steps.length) return;
    const cw = w - 4;
    const resW = 8;
    const stepW = Math.max(8, cw - 8 - 2 - 5 - 2 - resW - 1);
    out.push({ card: steps.slice(-14), tone: 'panel', head: c.gray(`${fit('time', 8)}  ${fit('kind', 5)}  ${fit('step', stepW)} ${'result'.padStart(resW)}`) });
    steps = [];
  };
  const stepLine = (e: Extract<StampedEvent, { type: typeof AgentEventType.ToolCall }>) => {
    const cw = w - 4;
    const resW = 8;
    const stepW = Math.max(8, cw - 8 - 2 - 5 - 2 - resW - 1);
    const k = stepKind(e.name, e.summary);
    const ok = results.get(e.toolUseId);
    const res = ok === undefined ? c.gray('…') : ok ? c.gray('✔') : c.red('✖ failed');
    return `${c.gray(hhmmss(e.ts))}  ${k.tone(fit(k.kind, 5))}  ${fit(`${e.name === 'Bash' || k.kind === 'read' || k.kind === 'edit' ? '' : e.name + ' '}${e.summary}`, stepW)} ${' '.repeat(Math.max(0, resW - width(res)))}${res}`;
  };
  for (const e of events) {
    if (e.type === AgentEventType.ToolCall) {
      steps.push(stepLine(e));
      continue;
    }
    if (e.type === AgentEventType.ToolResult || e.type === AgentEventType.RunDone || e.type === AgentEventType.PermissionResolved) continue;
    flush();
    if (e.type === AgentEventType.UserMessage) out.push('', ...said(e.from && e.from !== 'human' ? e.from : 'you', e.text, (x) => tealBright(c.bold(x))));
    else if (e.type === AgentEventType.Message) out.push('', ...said(name, e.text, c.gray));
    else if (e.type === AgentEventType.Delegation) out.push('', c.gray(`${botName(s)(e.from)} → ${botName(s)(e.to)}: `) + c.soft(e.instruction.split('\n')[0]!));
    else if (e.type === AgentEventType.Error) out.push('', c.red(`✖ ${e.message}`));
  }
  flush();
  const live = s.streaming[botId];
  if (live) out.push('', ...said(name, live + ' ▍', c.gray));
  for (const a of s.inbox.approvals.filter((x) => x.botId === botId)) out.push('', approvalCard(a, w));
  for (const m of s.memory.filter((x) => x.botId === botId)) out.push('', memoryCard(s, m, w));
  const q = pendingQuestion(s, botId);
  if (q) {
    const pickHint: [string, string][] = q.options.length ? [[`1-${Math.min(9, q.options.length)}`, 'pick'], ['r', 'answer in your own words']] : [['r', 'answer'], ['i', 'type it below']];
    out.push('', {
      card: [...q.question.split('\n').flatMap((l) => (l.trim() ? wrapText(l, w - 4) : [''])), ...(q.options.length ? ['', ...q.options.slice(0, 9).map((o, i) => clickable(String(i + 1), `${keyChip(String(i + 1), true)}  ${o}`))] : []), '', hints(pickHint)],
      tone: 'warn',
      head: `${c.blue(c.bold('?'))} ${c.soft(`${name} asks`)}`,
    });
  }
  return out;
}

/** Tool calls per slice of the last hour, as a block sparkline. */
export function sparkline(events: StampedEvent[], buckets: number, now = Date.now()): { line: string; total: number } {
  const span = 3_600_000;
  const counts = new Array<number>(buckets).fill(0);
  let total = 0;
  for (const e of events) {
    if (e.type !== AgentEventType.ToolCall || e.ts < now - span) continue;
    const i = Math.min(buckets - 1, Math.floor(((e.ts - (now - span)) / span) * buckets));
    counts[i]!++;
    total++;
  }
  const max = Math.max(1, ...counts);
  const bars = '▁▂▃▄▅▆▇█';
  return { line: counts.map((n) => bars[Math.min(7, Math.round((n / max) * 7))]).join(''), total };
}

const teamView: ViewDef = {
  id: 'team',
  label: 'Team',
  badge: (s) => Object.values(s.statuses).filter((x) => x.status === BotStatus.Working || x.status === BotStatus.Thinking).length,
  chat: true,
  spaced: true,
  listShare: 0.3,
  listTitle: (s) => ({ title: 'Team', right: `${s.bots.length} bots` }),
  items: (s) =>
    s.bots.map((b: Bot) => {
      const st = STATUS_INFO[statusOf(s, b.id)];
      const act = s.statuses[b.id]?.activity;
      return {
        key: b.id,
        line: `${st.tone(st.dot)} ${c.bold(b.name)} ${c.gray(b.role)}`,
        right: st.tone(st.label),
        sub: [act ? c.soft(act) : c.gray(statusOf(s, b.id) === BotStatus.Idle ? 'ready for work' : st.label), ...(b.skills.length ? [fg('skill')(b.skills.join(' · '))] : [])],
      };
    }),
  listFooter: (s, w) => {
    const sp = sparkline(s.events, Math.max(8, Math.min(48, w)));
    const label = 'Activity · last hour';
    const count = `${sp.total} ${sp.total === 1 ? 'call' : 'calls'}`;
    return [`${c.gray(label)}${' '.repeat(Math.max(1, w - width(label) - width(count)))}${c.gray(count)}`, teal(sp.line), c.gray(`-60m${' '.repeat(Math.max(1, w - 7))}now`)];
  },
  detailTitle: (s, key) => {
    const b = s.bots.find((x) => x.id === key);
    if (!b) return { title: 'Team' };
    const st = STATUS_INFO[statusOf(s, b.id)];
    return { title: `${c.bold(b.name)} ${c.gray(`${b.role}${b.model ? ` · ${b.model}` : ''}`)}`, right: st.tone(`${st.dot} ${st.label}`) };
  },
  detail: (s, key, w) => {
    const b = s.bots.find((x) => x.id === key);
    if (!b) return [c.gray('No bots yet.')];
    const t = transcript(s, b.id, w);
    return t.length ? t : [c.gray(`No messages yet. Press i to talk to ${b.name}.`)];
  },
  keys: [
    ...approvalKeys((s, k) => s.inbox.approvals.find((a) => a.botId === k)),
    ...questionKeys((s, k) => pendingQuestion(s, k)),
    ...memoryKeys((s, k) => s.memory.find((m) => m.botId === k)),
    {
      key: 's',
      label: 'steer',
      when: (s, k) => !!k && statusOf(s, k) !== BotStatus.Idle,
      run: async (ctx, k) => {
        const text = await ctx.prompt(`Steer ${botName(ctx.state())(k!)} › `);
        if (!text?.trim()) return;
        ctx.send({ type: ClientMessageType.Steer, botId: k!, text: text.trim() });
        ctx.flash('Steer sent; the bot takes it at its next step.', 'ok');
      },
    },
    {
      key: 'x',
      label: 'stop',
      when: (s, k) => !!k && statusOf(s, k) !== BotStatus.Idle,
      run: async (ctx, k) => {
        ctx.send({ type: ClientMessageType.Stop, botId: k! });
        ctx.flash(`Stopping ${k}…`);
      },
    },
  ],
};

// ── Flow ─────────────────────────────────────────────────────────────────────

/** One line of a bot's live pane. */
function flowLine(e: StampedEvent, name: (id: string) => string): string | null {
  const t = c.gray(hhmm(e.ts)) + '  ';
  switch (e.type) {
    case AgentEventType.ToolCall: {
      const k = stepKind(e.name, e.summary);
      return t + k.tone(`${k.kind === 'board' || k.kind === 'tool' ? e.name + ' ' : ''}${e.summary || e.name}`);
    }
    case AgentEventType.ToolResult:
      return e.ok ? null : t + c.red(`✖ ${e.output.split('\n')[0]}`);
    case AgentEventType.Message:
      return e.text.trim() ? t + c.text(e.text.trim().split('\n')[0]!) : null;
    case AgentEventType.UserMessage:
      return t + tealBright(`you: ${e.text.split('\n')[0]}`);
    case AgentEventType.PermissionRequest:
      return t + amber(`asks to run ${e.tool}: ${e.summary}`);
    case AgentEventType.Delegation:
      return t + c.soft(`${name(e.from)} → ${name(e.to)}: ${e.instruction.split('\n')[0]}`);
    case AgentEventType.Error:
      return t + c.red(`✖ ${e.message}`);
    default:
      return null;
  }
}

const flowView: ViewDef = {
  id: 'flow',
  label: 'Flow',
  chat: true,
  badge: (s) => Object.values(s.statuses).filter((x) => x.status !== BotStatus.Idle).length,
  items: (s) => s.bots.map((b) => ({ key: b.id, line: b.name })),
  detail: () => [],
  render: (cv, a, s, sel) => {
    const need = s.inbox.approvals.length + s.inbox.questions.length + s.memory.length;
    const panes = s.bots.length + 1;
    const cols = a.w >= 150 ? 3 : a.w >= 90 ? 2 : 1;
    const rows = Math.ceil(panes / cols);
    const gapX = 2;
    const gapY = 1;
    const pw = Math.floor((a.w - gapX * (cols - 1)) / cols);
    const ph = Math.max(4, Math.floor((a.h - gapY * (rows - 1)) / rows));
    const name = botName(s);
    const drawn: { x: number; y: number; w: number; h: number; key: string }[] = [];
    s.bots.forEach((b, i) => {
      const x = a.x + (i % cols) * (pw + gapX);
      const y = a.y + Math.floor(i / cols) * (ph + gapY);
      const st = STATUS_INFO[statusOf(s, b.id)];
      const waiting = statusOf(s, b.id) === BotStatus.Waiting;
      drawn.push({ x, y, w: pw, h: ph, key: b.id });
      const inner = cv.box(x, y, pw, ph, {
        title: `${c.bold(b.name)} ${c.gray(s.statuses[b.id]?.activity ?? b.role)}`,
        right: st.tone(`${st.dot} ${st.label}`),
        border: b.id === sel ? THEME.teal : waiting ? THEME.warnBorder : THEME.border,
      });
      const lines = botEvents(s.events, b.id)
        .map((e) => flowLine(e, name))
        .filter((l): l is string => !!l);
      const shown = lines.slice(-inner.h);
      if (!shown.length) cv.text(inner.x, inner.y, c.gray('Nothing yet.'), inner.w);
      shown.forEach((l, r) => cv.text(inner.x, inner.y + r, l, inner.w));
    });
    // The pane for what needs you.
    const i = s.bots.length;
    const x = a.x + (i % cols) * (pw + gapX);
    const y = a.y + Math.floor(i / cols) * (ph + gapY);
    const inner = cv.box(x, y, pw, ph, { title: need ? amber(c.bold(`▲ Needs you · ${need}`)) : c.gray('Needs you'), border: need ? THEME.warnBorder : THEME.border, bg: need ? THEME.warnBg : THEME.bg });
    const bg = need ? THEME.warnBg : THEME.bg;
    let r = 0;
    const put = (l: string) => r < inner.h && cv.text(inner.x, inner.y + r++, l, inner.w, bg);
    if (!need) put(c.green('Nothing needs you. ✓'));
    s.inbox.approvals.forEach((ap, n) => {
      put(`${c.gray(String(n + 1))} ${c.bold(ap.botName)} ${c.soft('wants to run')} ${ap.tool}`);
      put(c.text(`  $ ${ap.summary}`));
      put(n === 0 ? `  ${hints([['y', 'allow'], ['Y', 'always'], ['n', 'deny']])}` : c.gray('  answer in the Inbox (1)'));
      put('');
    });
    s.memory.forEach((m, n) => {
      put(`${c.magenta('✎')} ${c.bold(name(m.botId))} ${c.soft('suggests remembering')}`);
      put(`  ${m.note.replace(/\s+/g, ' ')}`);
      put(n === 0 ? `  ${hints([['K', 'keep'], ['X', 'dismiss']])}` : c.gray('  answer in the Inbox (1)'));
      put('');
    });
    s.inbox.questions.forEach((q, n) => {
      put(`${c.blue('?')} ${c.bold(q.botName)} ${c.soft('asks')}`);
      put(`  ${q.question.replace(/\s+/g, ' ')}`);
      q.options.slice(0, 9).forEach((o, i) => put(n === 0 ? clickable(String(i + 1), `  ${keyChip(String(i + 1), true)} ${o}`) : `  ${c.gray(String(i + 1))} ${o}`));
      put(c.gray(n === 0 ? `  ${q.options.length ? '1-9 pick · ' : ''}r answer` : '  answer in the Inbox (1)'));
      put('');
    });
    return drawn;
  },
  keys: [
    ...approvalKeys((s) => s.inbox.approvals[0]),
    ...questionKeys((s) => s.inbox.questions[0]),
    ...memoryKeys((s) => s.memory[0]),
    {
      key: 'x',
      label: 'stop',
      when: (s, k) => !!k && statusOf(s, k) !== BotStatus.Idle,
      run: async (ctx, k) => {
        ctx.send({ type: ClientMessageType.Stop, botId: k! });
        ctx.flash(`Stopping ${k}…`);
      },
    },
  ],
};

// ── Tasks ────────────────────────────────────────────────────────────────────

const TASK_ORDER = [TaskStatus.Doing, TaskStatus.Review, TaskStatus.Todo, TaskStatus.Done];
const TASK_LABEL: Record<Task['status'], string> = { todo: 'To do', doing: 'Doing', review: 'Review', done: 'Done' };

const tasksView: ViewDef = {
  id: 'tasks',
  label: 'Tasks',
  listShare: 0.45,
  items: (s) =>
    TASK_ORDER.flatMap((st) => {
      const list = s.tasks.filter((t) => t.status === st).sort((a, b) => (a.goalId ?? '').localeCompare(b.goalId ?? '') || a.order - b.order);
      const info = TASK_STATE[st];
      return list.length
        ? [section(TASK_LABEL[st], list.length), ...list.map((t) => ({ key: t.id, line: `${t.blockedReason ? amber('▲') : info.tone(info.glyph)} ${c.gray(t.id.padEnd(6))}${t.title}`, right: c.gray(`${t.goalId ?? ''}${t.assignee ? ` @${t.assignee}` : ''}`) }))]
        : [];
    }),
  detailTitle: (s, key) => {
    const t = s.tasks.find((x) => x.id === key);
    return t ? { title: `${t.id} ${t.title}`, right: `${TASK_LABEL[t.status]} · ${t.kind}` } : { title: 'Task' };
  },
  detail: (s, key, w) => {
    const t = s.tasks.find((x) => x.id === key);
    if (!t) return [c.gray('No tasks.')];
    const out: Block[] = [c.gray(`${t.goalId ? `${t.goalId} · ` : ''}${t.assignee ? `@${t.assignee}` : 'unassigned'}`)];
    if (t.blockedReason) out.push('', { card: wrapText(t.blockedReason, w - 4), tone: 'warn', head: amber(c.bold('▲ Blocked')) });
    if (t.description) out.push('', ...t.description.split('\n').flatMap((l) => (l.trim() ? wrapText(l, w) : [''])));
    if (t.acceptance.length) out.push('', c.gray('DONE WHEN'), ...t.acceptance.map((a) => `${a.done ? c.green('✓') : c.gray('○')} ${a.text}`));
    if (t.files.length) out.push('', c.gray('FILES'), ...t.files.map((f) => c.blue(f)));
    if (t.log.length) out.push('', c.gray('LOG'), ...t.log.slice(-8).flatMap((l) => wrapText(`${l.by}: ${l.text}`, w).map((x) => c.soft(x))));
    return out;
  },
  keys: [
    {
      key: 'm',
      label: 'move',
      when: (_s, k) => !!k,
      run: async (ctx, k) => {
        const to = await ctx.prompt('Move to (todo, doing, review, done): ');
        const st = to?.trim().toLowerCase();
        if (!st) return;
        if (!TASK_ORDER.includes(st as Task['status'])) return ctx.flash(`Not a status: ${st}`, 'err');
        await ctx.client.patch(`/tasks/${k}`, { status: st });
        ctx.flash(`${k} → ${TASK_LABEL[st as Task['status']]}`, 'ok');
      },
    },
    {
      key: 'n',
      label: 'new task',
      run: async (ctx) => {
        const title = await ctx.prompt('Task title: ');
        if (!title?.trim()) return;
        const t = await ctx.client.post<Task>('/tasks', { title: title.trim() });
        ctx.flash(`Added ${t.id}.`, 'ok');
      },
    },
  ],
};

// ── Activity, Automation, Security ───────────────────────────────────────────

const activityView: ViewDef = {
  id: 'activity',
  label: 'Activity',
  follow: true,
  listShare: 0.62,
  items: (s) =>
    s.events
      .map((e: StampedEvent, i) => {
        const l = eventLine(e, botName(s));
        return l ? { key: String(i), line: `${c.gray(hhmmss(e.ts))}  ${e.goalId ? c.cyan(e.goalId.padEnd(5)) + ' ' : ''}${l.trim()}` } : null;
      })
      .filter((x): x is Item => !!x),
  detail: (s, key, w) => {
    const e = key ? s.events[Number(key)] : undefined;
    if (!e) return [c.gray('Waiting for activity…')];
    return wrapText(JSON.stringify(e, null, 2), w).map((l) => c.soft(l));
  },
  keys: [],
};

const whenText = (sc: ScheduleView) => {
  const w = sc.when as { label?: string; cron?: string; at?: string };
  return w.label ?? w.cron ?? w.at ?? '';
};

const automationView: ViewDef = {
  id: 'automation',
  label: 'Automation',
  items: (s) => s.schedules.map((sc) => ({ key: sc.id, line: `${sc.enabled ? c.green('●') : c.gray('○')} ${sc.name}`, right: c.gray(whenText(sc)) })),
  detailTitle: (s, key) => {
    const sc = s.schedules.find((x) => x.id === key);
    return sc ? { title: sc.name, right: sc.enabled ? c.green('on') : c.gray('off') } : { title: 'Automation' };
  },
  detail: (s, key, w) => {
    const sc = s.schedules.find((x) => x.id === key);
    if (!sc) return [c.gray('No schedules. Add one: cox schedule add "every weekday at 9am" …')];
    return [
      c.gray(`${whenText(sc)}${sc.runsHere ? '' : ' · runs on another machine'}`),
      '',
      `${c.gray('last run')}  ${sc.lastRunAt ? `${ago(sc.lastRunAt)}${sc.lastOutcome ? ` · ${JSON.stringify(sc.lastOutcome)}` : ''}` : '—'}`,
      `${c.gray('next run')}  ${sc.nextRunAt ? new Date(sc.nextRunAt).toLocaleString() : '—'}`,
      '',
      c.gray('ACTION'),
      ...wrapText(JSON.stringify(sc.action, null, 2), w).map((l) => c.soft(l)),
    ];
  },
  keys: [
    {
      key: 'r',
      label: 'run now',
      when: (_s, k) => !!k,
      run: async (ctx, k) => {
        await ctx.client.post(`/schedules/${k}/run-now`);
        ctx.flash('Running now.', 'ok');
      },
    },
    {
      key: 'e',
      label: 'on/off',
      when: (_s, k) => !!k,
      run: async (ctx, k) => {
        const sc = ctx.state().schedules.find((x) => x.id === k)!;
        await ctx.client.patch(`/schedules/${k}`, { enabled: !sc.enabled });
        ctx.flash(`${sc.name} ${sc.enabled ? 'off' : 'on'}.`, 'ok');
        await ctx.refresh();
      },
    },
  ],
};

const SEV_TONE: Record<string, (s: string) => string> = { critical: c.red, high: c.red, medium: c.yellow, warning: c.yellow, low: c.gray, info: c.gray };

const securityView: ViewDef = {
  id: 'security',
  label: 'Security',
  urgent: true,
  badge: (s) => s.findings.filter((f) => f.status === FindingStatus.Open).length,
  items: (s) => {
    const open = s.findings.filter((f) => f.status === FindingStatus.Open);
    const rest = s.findings.filter((f) => f.status !== FindingStatus.Open);
    const row = (f: SecurityFinding): Item => ({ key: f.id, line: `${(SEV_TONE[f.severity] ?? c.gray)('●')} ${f.title}`, right: (SEV_TONE[f.severity] ?? c.gray)(f.severity), ...(f.file ? { sub: [c.gray(`${f.file}${f.line ? `:${f.line}` : ''}`)] } : {}) });
    return [...(open.length ? [section('Open', open.length), ...open.map(row)] : []), ...(rest.length ? [section('Resolved', rest.length), ...rest.slice(0, 50).map(row)] : [])];
  },
  detailTitle: (s, key) => {
    const f = s.findings.find((x) => x.id === key);
    return f ? { title: f.title, right: (SEV_TONE[f.severity] ?? c.gray)(f.severity) } : { title: 'Security' };
  },
  detail: (s, key, w) => {
    const f = s.findings.find((x) => x.id === key);
    if (!f) return [c.green('No findings. ✓')];
    return [
      c.gray(`${f.category} · ${f.rule} · ${f.status}${f.goalId ? ` · ${f.goalId}` : ''}`),
      ...(f.file ? [c.blue(`${f.file}${f.line ? `:${f.line}` : ''}`)] : []),
      ...(f.snippet ? ['', { card: f.snippet.split('\n').map((l) => c.soft(l)), tone: 'panel' as const }] : []),
      '',
      ...wrapText(f.detail, w),
      '',
      hints([['A', 'accept risk'], ['X', 'false positive']], -1),
    ];
  },
  keys: [
    {
      key: 'A',
      label: 'accept risk',
      when: (s, k) => s.findings.find((f) => f.id === k)?.status === FindingStatus.Open,
      run: async (ctx, k) => {
        const note = await ctx.prompt('Why accept it (optional): ');
        if (note === null) return;
        await ctx.client.post(`/security/findings/${k}/resolve`, { status: FindingStatus.Approved, note });
        ctx.flash('Risk accepted.', 'ok');
      },
    },
    {
      key: 'X',
      label: 'false positive',
      when: (s, k) => s.findings.find((f) => f.id === k)?.status === FindingStatus.Open,
      run: async (ctx, k) => {
        await ctx.client.post(`/security/findings/${k}/resolve`, { status: FindingStatus.Dismissed });
        ctx.flash('Dismissed.', 'ok');
      },
    },
  ],
};

export const VIEWS: ViewDef[] = [inboxView, goalsView, teamView, flowView, tasksView, activityView, automationView, securityView];
