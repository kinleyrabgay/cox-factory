import { AgentEventType, BotStatus, ClientMessageType, FindingStatus, TaskStatus } from '../../shared/enums.js';
import type { Bot, ClientMessage, Goal, InboxApproval, InboxGoal, InboxQuestion, ScheduleView, SecurityFinding, StampedEvent, Task } from '../../shared/types/index.js';
import type { CoxClient } from '../factory/client.js';
import { sendFeedback, ship } from '../factory/ops.js';
import { ago, changesText, eventLine, goalDetail, isFinished, needsHuman, STATUS_LABEL } from '../factory/render.js';
import type { GoalChanges } from '../../shared/types/index.js';
import { c, wrapText } from './screen.js';
import { botEvents, inboxCount, type TuiState } from './state.js';

/** One selectable row in a view's list. */
export interface Item {
  key: string;
  line: string;
  /** Section header (not selectable). */
  header?: boolean;
}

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
  items(s: TuiState): Item[];
  detail(s: TuiState, key: string | undefined, width: number): string[];
  keys: KeyAction[];
  /** Typing into this view sends a chat message to the selected item (Team). */
  chat?: boolean;
  /** Keep the cursor on the newest item when new ones arrive (Activity). */
  follow?: boolean;
}

const botName = (s: TuiState) => (id: string) => s.bots.find((b) => b.id === id)?.name ?? id;

const STATUS_DOT: Record<BotStatus, string> = {
  [BotStatus.Idle]: c.gray('○'),
  [BotStatus.Thinking]: c.cyan('◐'),
  [BotStatus.Working]: c.green('●'),
  [BotStatus.Waiting]: c.yellow('◍'),
  [BotStatus.Error]: c.red('✗'),
};

const goalTone = (g: Goal) => (needsHuman(g.status) ? c.yellow : g.status === 'failed' ? c.red : isFinished(g.status) ? c.gray : c.cyan);

const section = (title: string, n: number): Item => ({ key: `#${title}`, line: c.bold(`${title} (${n})`), header: true });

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

const NEED_LABEL: Record<InboxGoal['need'], string> = { approve_plan: 'plan to approve', paused: 'paused', failed: 'failed', ship: 'ready to ship' };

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
      when: (s, k) => goal(s, k)?.status === 'awaiting_approval',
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
      key: 'p',
      label: 'pause/resume',
      when: (s, k) => !!goal(s, k) && !isFinished(goal(s, k)!.status),
      run: async (ctx, k) => {
        const g = goal(ctx.state(), k)!;
        const verb = g.status === 'paused' ? 'resume' : 'pause';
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
      when: (s, k) => goal(s, k)?.status === 'done' && !goal(s, k)?.pr,
      run: (ctx, k) => shipGoal(ctx, idOf(ctx.state(), k)!, 'pr'),
    },
    {
      key: 'D',
      label: 'draft PR',
      when: (s, k) => goal(s, k)?.status === 'done' && !goal(s, k)?.pr,
      run: (ctx, k) => shipGoal(ctx, idOf(ctx.state(), k)!, 'draft'),
    },
    {
      key: 'M',
      label: 'merge locally',
      when: (s, k) => goal(s, k)?.status === 'done' && !goal(s, k)?.pr,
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

const inboxView: ViewDef = {
  id: 'inbox',
  label: 'Inbox',
  badge: (s) => inboxCount(s.inbox),
  items: (s) => {
    const out: Item[] = [];
    const { goals, questions, approvals } = s.inbox;
    if (approvals.length) out.push(section('Approvals', approvals.length), ...approvals.map((a) => ({ key: `approval:${a.requestId}`, line: `${c.yellow('⚑')} ${a.botName} wants ${c.bold(a.tool)}: ${a.summary}` })));
    if (questions.length) out.push(section('Questions', questions.length), ...questions.map((q) => ({ key: `question:${q.id}`, line: `${c.cyan('?')} ${q.botName}: ${q.question}` })));
    if (goals.length) out.push(section('Goals', goals.length), ...goals.map((g) => ({ key: `goal:${g.goalId}`, line: `${g.goalId.padEnd(5)} ${c.yellow(NEED_LABEL[g.need])}  ${g.title}` })));
    return out;
  },
  detail: (s, key, w) => {
    const it = inboxItem(s, key);
    if (!it) return [c.green('Nothing needs you. ✓')];
    if (it.kind === 'approval') {
      const a = it.v;
      return [c.bold(`${a.botName} wants to run ${a.tool}`), a.goalId ? c.gray(`in ${a.goalId}`) : '', '', ...wrapText(a.summary, w), '', c.gray('Why it needs you'), ...wrapText(a.reason, w), '', a.held ? c.yellow('Held by the security gate: decide it in the web UI → Security.') : c.gray('y allow · Y always · n deny')];
    }
    if (it.kind === 'question') {
      const q = it.v;
      return [c.bold(`${q.botName} asks`), q.goalId ? c.gray(`in ${q.goalId}`) : '', '', ...wrapText(q.question, w), ...(q.options.length ? ['', c.gray('Options'), ...q.options.map((o, i) => `  ${i + 1}. ${o}`)] : []), '', c.gray('r answer' + (q.options.length ? ' · 1-9 pick an option' : ''))];
    }
    const g = s.goals.find((x) => x.id === it.v.goalId);
    return g ? goalDetail(g, s.tasks).split('\n').flatMap((l) => (l ? wrapText(l, w) : [''])) : [it.v.title];
  },
  keys: [
    {
      key: 'y',
      label: 'allow',
      when: (s, k) => inboxItem(s, k)?.kind === 'approval' && !(inboxItem(s, k)!.v as InboxApproval).held,
      run: async (ctx, k) => {
        await ctx.client.post(`/inbox/approvals/${k!.slice('approval:'.length)}`, { allow: true });
        ctx.flash('Allowed.', 'ok');
      },
    },
    {
      key: 'Y',
      label: 'always allow',
      when: (s, k) => inboxItem(s, k)?.kind === 'approval' && !(inboxItem(s, k)!.v as InboxApproval).held,
      run: async (ctx, k) => {
        await ctx.client.post(`/inbox/approvals/${k!.slice('approval:'.length)}`, { allow: true, always: true });
        ctx.flash('Allowed for the rest of the session.', 'ok');
      },
    },
    {
      key: 'n',
      label: 'deny',
      when: (s, k) => inboxItem(s, k)?.kind === 'approval' && !(inboxItem(s, k)!.v as InboxApproval).held,
      run: async (ctx, k) => {
        await ctx.client.post(`/inbox/approvals/${k!.slice('approval:'.length)}`, { allow: false });
        ctx.flash('Denied.', 'ok');
      },
    },
    {
      key: 'r',
      label: 'answer',
      when: (s, k) => inboxItem(s, k)?.kind === 'question',
      run: async (ctx, k) => {
        const q = inboxItem(ctx.state(), k)!.v as InboxQuestion;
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
        when: (s, k) => {
          const it = inboxItem(s, k);
          return it?.kind === 'question' && it.v.options.length >= n;
        },
        run: async (ctx, k) => {
          const q = inboxItem(ctx.state(), k)!.v as InboxQuestion;
          await ctx.client.post(`/inbox/questions/${q.id}`, { answer: q.options[n - 1] });
          ctx.flash(`Answered: ${q.options[n - 1]}`, 'ok');
        },
      }),
    ),
    ...goalActions((s, k) => (inboxItem(s, k)?.kind === 'goal' ? k!.slice('goal:'.length) : undefined)).filter((a) => a.key !== 'n'),
  ],
};

const goalsView: ViewDef = {
  id: 'goals',
  label: 'Goals',
  badge: (s) => s.goals.filter((g) => needsHuman(g.status)).length,
  items: (s) => {
    const by = (a: Goal, b: Goal) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    const needs = s.goals.filter((g) => needsHuman(g.status)).sort(by);
    const running = s.goals.filter((g) => !needsHuman(g.status) && !isFinished(g.status)).sort(by);
    const done = s.goals.filter((g) => isFinished(g.status)).sort(by);
    const row = (g: Goal): Item => ({ key: g.id, line: `${g.id.padEnd(5)} ${goalTone(g)(STATUS_LABEL[g.status].padEnd(16))} ${g.title} ${c.gray('· ' + ago(g.updatedAt))}` });
    const out: Item[] = [];
    if (needs.length) out.push(section('Needs you', needs.length), ...needs.map(row));
    if (running.length) out.push(section('In progress', running.length), ...running.map(row));
    if (done.length) out.push(section('Finished', done.length), ...done.map(row));
    return out;
  },
  detail: (s, key, w) => {
    const g = s.goals.find((x) => x.id === key);
    if (!g) return [c.gray('No goals yet. Press n to start one.')];
    const lines = goalDetail(g, s.tasks).split('\n');
    const live = s.events.filter((e) => e.goalId === g.id).slice(-12);
    const feed = live.map((e) => eventLine(e, botName(s))).filter((l): l is string => !!l);
    return [...lines.flatMap((l) => (l ? wrapText(l, w) : [''])), ...(feed.length ? ['', c.bold('Live'), ...feed.flatMap((l) => wrapText(l, w))] : [])];
  },
  keys: [newGoal, ...goalActions((_s, k) => (k && !k.startsWith('#') ? k : undefined))],
};

/** Transcript lines for a bot: what you said, what it said, its tool calls. */
export function transcript(s: TuiState, botId: string, w: number): string[] {
  const out: string[] = [];
  for (const e of botEvents(s.events, botId).slice(-200)) {
    if (e.type === AgentEventType.UserMessage) out.push('', ...wrapText(`${c.bold(e.from || 'you')} ${e.text}`, w).map((l, i) => (i ? l : c.blue('› ') + l)));
    else if (e.type === AgentEventType.Message) out.push('', ...wrapText(e.text, w));
    else {
      const l = eventLine(e, botName(s));
      if (l && e.type !== AgentEventType.RunDone) out.push(c.gray(l));
    }
  }
  const live = s.streaming[botId];
  if (live) out.push('', ...wrapText(live, w), c.gray('▍'));
  const st = s.statuses[botId];
  if (st && st.status !== BotStatus.Idle) out.push(c.gray(`${st.status}${st.activity ? ` · ${st.activity}` : ''}…`));
  return out;
}

const teamView: ViewDef = {
  id: 'team',
  label: 'Team',
  badge: (s) => Object.values(s.statuses).filter((x) => x.status === BotStatus.Working || x.status === BotStatus.Thinking).length,
  chat: true,
  items: (s) =>
    s.bots.map((b: Bot) => {
      const st = s.statuses[b.id]?.status ?? BotStatus.Idle;
      return { key: b.id, line: `${STATUS_DOT[st]} ${b.avatar} ${b.name} ${c.gray(b.role)}` };
    }),
  detail: (s, key, w) => {
    const b = s.bots.find((x) => x.id === key);
    if (!b) return [c.gray('No bots yet.')];
    const head = [c.bold(`${b.avatar} ${b.name}`) + c.gray(`  ${b.role}${b.model ? ` · ${b.model}` : ''}`), ''];
    const t = transcript(s, b.id, w);
    return [...head, ...(t.length ? t : [c.gray('No messages yet. Press i (or Enter) to talk to this bot.')])];
  },
  keys: [
    {
      key: 's',
      label: 'stop',
      when: (s, k) => !!k && (s.statuses[k]?.status ?? BotStatus.Idle) !== BotStatus.Idle,
      run: async (ctx, k) => {
        ctx.send({ type: ClientMessageType.Stop, botId: k! });
        ctx.flash(`Stopping ${k}…`);
      },
    },
  ],
};

const TASK_ORDER = [TaskStatus.Doing, TaskStatus.Review, TaskStatus.Todo, TaskStatus.Done];
const TASK_LABEL: Record<Task['status'], string> = { todo: 'To do', doing: 'Doing', review: 'Review', done: 'Done' };

const tasksView: ViewDef = {
  id: 'tasks',
  label: 'Tasks',
  items: (s) =>
    TASK_ORDER.flatMap((st) => {
      const list = s.tasks.filter((t) => t.status === st).sort((a, b) => (a.goalId ?? '').localeCompare(b.goalId ?? '') || a.order - b.order);
      return list.length ? [section(TASK_LABEL[st], list.length), ...list.map((t) => ({ key: t.id, line: `${t.id.padEnd(6)} ${c.gray((t.goalId ?? '—').padEnd(5))} ${t.title}${t.assignee ? c.gray(`  @${t.assignee}`) : ''}${t.blockedReason ? c.red('  blocked') : ''}` }))] : [];
    }),
  detail: (s, key, w) => {
    const t = s.tasks.find((x) => x.id === key);
    if (!t) return [c.gray('No tasks.')];
    const out = [c.bold(`${t.id}  ${t.title}`), c.gray(`${TASK_LABEL[t.status]} · ${t.kind}${t.goalId ? ` · ${t.goalId}` : ''}${t.assignee ? ` · @${t.assignee}` : ''}`)];
    if (t.blockedReason) out.push('', c.red('Blocked'), ...wrapText(t.blockedReason, w));
    if (t.description) out.push('', ...wrapText(t.description, w));
    if (t.acceptance.length) out.push('', c.bold('Done when'), ...t.acceptance.map((a) => `  ${a.done ? c.green('✓') : '○'} ${a.text}`));
    if (t.files.length) out.push('', c.bold('Files'), ...t.files.map((f) => `  ${f}`));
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

const activityView: ViewDef = {
  id: 'activity',
  label: 'Activity',
  follow: true,
  items: (s) =>
    s.events
      .map((e: StampedEvent, i) => {
        const l = eventLine(e, botName(s));
        return l ? { key: String(i), line: `${c.gray(new Date(e.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))} ${e.goalId ? c.cyan(e.goalId.padEnd(5)) + ' ' : ''}${l.trim()}` } : null;
      })
      .filter((x): x is Item => !!x),
  detail: (s, key, w) => {
    const e = key ? s.events[Number(key)] : undefined;
    if (!e) return [c.gray('Waiting for activity…')];
    return wrapText(JSON.stringify(e, null, 2), w);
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
  items: (s) => s.schedules.map((sc) => ({ key: sc.id, line: `${sc.enabled ? c.green('●') : c.gray('○')} ${sc.name}  ${c.gray(whenText(sc))}${sc.nextRunAt ? c.gray(`  next ${new Date(sc.nextRunAt).toLocaleString()}`) : ''}` })),
  detail: (s, key, w) => {
    const sc = s.schedules.find((x) => x.id === key);
    if (!sc) return [c.gray('No schedules. Add one: cox schedule add "every weekday at 9am" …')];
    return [c.bold(sc.name), c.gray(`${sc.enabled ? 'On' : 'Off'} · ${whenText(sc)}${sc.runsHere ? '' : ' · runs on another machine'}`), '', ...wrapText(JSON.stringify(sc.action, null, 2), w), '', `Last run  ${sc.lastRunAt ? `${ago(sc.lastRunAt)}${sc.lastOutcome ? ` · ${JSON.stringify(sc.lastOutcome)}` : ''}` : '—'}`, `Next run  ${sc.nextRunAt ? new Date(sc.nextRunAt).toLocaleString() : '—'}`];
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

const SEV_TONE: Record<string, (s: string) => string> = { critical: c.red, high: c.red, medium: c.yellow, low: c.gray, info: c.gray };

const securityView: ViewDef = {
  id: 'security',
  label: 'Security',
  badge: (s) => s.findings.filter((f) => f.status === FindingStatus.Open).length,
  items: (s) => {
    const open = s.findings.filter((f) => f.status === FindingStatus.Open);
    const rest = s.findings.filter((f) => f.status !== FindingStatus.Open);
    const row = (f: SecurityFinding): Item => ({ key: f.id, line: `${(SEV_TONE[f.severity] ?? c.gray)(f.severity.padEnd(8))} ${f.title}${f.file ? c.gray(`  ${f.file}${f.line ? `:${f.line}` : ''}`) : ''}` });
    return [...(open.length ? [section('Open', open.length), ...open.map(row)] : []), ...(rest.length ? [section('Resolved', rest.length), ...rest.slice(0, 50).map(row)] : [])];
  },
  detail: (s, key, w) => {
    const f = s.findings.find((x) => x.id === key);
    if (!f) return [c.green('No findings. ✓')];
    return [c.bold(f.title), c.gray(`${f.severity} · ${f.category} · ${f.rule} · ${f.status}${f.goalId ? ` · ${f.goalId}` : ''}`), ...(f.file ? [`${f.file}${f.line ? `:${f.line}` : ''}`] : []), ...(f.snippet ? ['', ...f.snippet.split('\n').map((l) => c.gray('  ' + l))] : []), '', ...wrapText(f.detail, w)];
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

export const VIEWS: ViewDef[] = [inboxView, goalsView, teamView, tasksView, activityView, automationView, securityView];
