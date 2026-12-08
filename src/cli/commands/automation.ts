import type { Command } from 'commander';
import type { AutomationAction, AutomationRun, Bot, Brief, Schedule, ScheduleView, ScheduleWhen, TimeParse, Trigger, TriggerThen, TriggerView, TriggerWhen } from '../../shared/types/index.js';
import { clip, common, connect, print, run, table, type Common } from '../factory/kit.js';
import { pickOne } from './task.js';

// ---------- pure helpers (tested) ----------

/** "in 5 min", "in 3 h", "in 2 days", "overdue" for an ISO time. */
export function inText(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return 'never';
  const ms = new Date(iso).getTime() - now.getTime();
  if (Number.isNaN(ms)) return iso;
  if (ms < 0) return ms > -60_000 ? 'just now' : 'overdue';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'in under a minute';
  if (min < 60) return `in ${min} min`;
  if (min < 48 * 60) return `in ${Math.round(min / 60)} h`;
  return `in ${Math.round(min / 1440)} days`;
}

/** Local date and time, e.g. "Mon Dec 8, 9:00 AM". */
export function dateText(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

/** When a schedule runs, in plain words. */
export function whenText(w: ScheduleWhen): string {
  return w.type === 'once' ? `Once, ${dateText(w.at)}` : w.label || w.cron;
}

/** What a schedule or trigger action does, in plain words. */
export function actionText(a: AutomationAction): string {
  if (a.type === 'goal') return `Start a goal: ${clip(a.brief, 60)}`;
  if (a.type === 'message') return `Message ${a.botId}: ${clip(a.text, 60)}`;
  return `Hand ${a.ids.length} ${a.source} item${a.ids.length === 1 ? '' : 's'} to ${a.botId ?? 'the Team Lead'}`;
}

/** The "if" half of a trigger, in plain words. */
export function triggerWhenText(w: TriggerWhen): string {
  switch (w.source) {
    case 'sentry':
      return w.event === 'spike'
        ? `Sentry issue spikes${w.spike ? ` (${w.spike.factor}x in ${w.spike.windowMin} min, at least ${w.spike.minEvents})` : ''}`
        : `New Sentry issue${w.level ? ` (${w.level})` : ''}`;
    case 'github':
      return `GitHub card moves to "${w.toColumn}"`;
    case 'goal':
      return 'A goal fails';
    default:
      return `${w.source === 'linear' ? 'Linear' : 'Jira'} issue moves to "${w.toState}"`;
  }
}

/** The "then" half of a trigger, in plain words. */
export function thenText(t: TriggerThen): string {
  const who = t.botId ?? 'the Team Lead';
  const plan = t.planOnly ? ', stopping after the plan' : ', then build';
  switch (t.type) {
    case 'handoff':
      return `Hand it to ${who}${plan}`;
    case 'goal':
      return `Start a goal${plan}`;
    case 'message':
      return `Message ${who}`;
    case 'autopilot':
      return `Autopilot${plan}${t.autoPr ? ', may open the PR' : ''}`;
    default:
      return `Notify you${t.channel && t.channel !== 'inbox' ? ` on ${t.channel}` : ''}`;
  }
}

const onOff = (b: boolean) => (b ? 'on' : 'off');

/** Table of schedules: id, name, when, next run, enabled. */
export function scheduleList(list: ScheduleView[], now = new Date()): string {
  if (!list.length) return '  No schedules yet. Add one: cox schedule add "every weekday at 9am" <what to do>';
  return table(
    ['ID', 'NAME', 'WHEN', 'NEXT RUN', 'ON'],
    list.map((s) => [s.id, clip(s.name, 36), clip(whenText(s.when), 28), s.enabled ? (s.nextRunAt ? inText(s.nextRunAt, now) : '-') : '-', onOff(s.enabled)]),
  );
}

/** Detail for one schedule. */
export function scheduleDetail(s: ScheduleView, now = new Date()): string {
  return [
    `${s.id}  ${s.name}`,
    `  When      ${whenText(s.when)}`,
    `  Does      ${actionText(s.action)}`,
    `  Next run  ${s.enabled && s.nextRunAt ? `${dateText(s.nextRunAt)} (${inText(s.nextRunAt, now)})` : '-'}`,
    `  Last run  ${s.lastRunAt ? `${dateText(s.lastRunAt)}${s.lastOutcome ? ` (${s.lastOutcome})` : ''}` : 'never'}`,
    `  Enabled   ${onOff(s.enabled)}${s.runsHere ? '' : ' (runs on its owner\'s machine)'}`,
  ].join('\n');
}

/** Upcoming runs, soonest first. */
export function upcomingRuns(list: ScheduleView[]): ScheduleView[] {
  return list.filter((s) => s.enabled && s.nextRunAt).sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!));
}

/** The upcoming-runs table. */
export function nextText(list: ScheduleView[], now = new Date()): string {
  const up = upcomingRuns(list);
  if (!up.length) return '  Nothing is scheduled to run.';
  return table(
    ['NEXT RUN', 'IN', 'ID', 'NAME'],
    up.map((s) => [dateText(s.nextRunAt), inText(s.nextRunAt, now), s.id, clip(s.name, 40)]),
  );
}

/** Run history table. */
export function historyText(runs: AutomationRun[]): string {
  if (!runs.length) return '  Nothing has run yet.';
  return table(
    ['WHEN', 'OUTCOME', 'NAME', 'DETAIL'],
    runs.map((r) => [dateText(r.startedAt), r.outcome, clip(r.name, 30), clip(r.goalId ? `goal ${r.goalId}` : (r.reason ?? ''), 50)]),
  );
}

/** Table of triggers. */
export function triggerList(list: TriggerView[]): string {
  if (!list.length) return '  No triggers yet. Add one: cox trigger add --source goal --then notify';
  return table(
    ['ID', 'NAME', 'WHEN', 'THEN', 'TODAY', 'ON'],
    list.map((t) => [t.id, clip(t.name, 28), clip(triggerWhenText(t.when), 36), clip(thenText(t.then), 34), `${t.runsToday}/${t.limits.maxRunsPerDay}`, onOff(t.enabled)]),
  );
}

/** Detail for one trigger. */
export function triggerDetail(t: TriggerView): string {
  const lim = [`${t.limits.maxRunsPerDay} a day`, t.limits.budgetUsd ? `$${t.limits.budgetUsd} budget` : '', t.limits.quietHours ? `quiet ${t.limits.quietHours.from}-${t.limits.quietHours.to}` : ''].filter(Boolean);
  return [
    `${t.id}  ${t.name}`,
    `  When      ${triggerWhenText(t.when)}`,
    `  Then      ${thenText(t.then)}${t.then.text ? ` ("${clip(t.then.text, 50)}")` : ''}`,
    `  Limits    ${lim.join(', ')}`,
    `  Last run  ${t.lastRunAt ? `${dateText(t.lastRunAt)}${t.lastOutcome ? ` (${t.lastOutcome})` : ''}` : 'never'}`,
    `  Enabled   ${onOff(t.enabled)}`,
  ].join('\n');
}

/** The "While you were away" brief. */
export function briefText(b: Brief): string {
  const usd = (n: number) => `$${n.toFixed(2)}`;
  const lines = [
    `Since ${dateText(b.since)}`,
    `  Goals done ${b.goalsDone}, failed ${b.goalsFailed}; PRs opened ${b.prsOpened}; waiting on you ${b.waiting}; automation runs ${b.automationRuns}`,
    `  Spent ${usd(b.spentUsd)}${b.dailyCapUsd ? ` of ${usd(b.dailyCapUsd)} daily cap` : ''}`,
  ];
  if (b.items.length) lines.push('', ...b.items.map((i) => `  [${i.kind}] ${i.label}`));
  else lines.push('', '  Nothing needs your attention.');
  return lines.join('\n');
}

/** Turn natural-language `when` text into a schedule time, using the server's parse. */
export function whenFromParse(p: TimeParse, text: string): ScheduleWhen {
  if (p.recurring) return { type: 'cron', cron: p.recurring.cron, label: p.recurring.label };
  if (p.at) return { type: 'once', at: p.at };
  throw new Error(`Couldn't find a time in "${text}". Try "every weekday at 9am", "tomorrow at 3pm" or "in 2 hours", or use --cron.`);
}

/** The parsed time, shown back to the human before saving. */
export function parseText(text: string, w: ScheduleWhen, now = new Date()): string {
  return w.type === 'cron' ? `  Understood "${text}" as: ${w.label} (${w.cron})` : `  Understood "${text}" as: once, ${dateText(w.at)} (${inText(w.at, now)})`;
}

interface TriggerFlags {
  name?: string;
  source?: string;
  event?: string;
  level?: string;
  sentryProject?: string;
  column?: string;
  state?: string;
  spikeFactor?: string;
  spikeWindow?: string;
  spikeMin?: string;
  then?: string;
  bot?: string;
  text?: string;
  build?: boolean;
  plan?: boolean;
  autoPr?: boolean;
  channel?: string;
  maxPerDay?: string;
  budget?: string;
  quiet?: string;
}

const oneOf = <T extends string>(v: string, allowed: readonly T[], what: string): T => {
  if (!allowed.includes(v as T)) throw new Error(`${what} must be one of: ${allowed.join(', ')} (got "${v}").`);
  return v as T;
};
const num = (v: string, what: string) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${what} must be a number (got "${v}").`);
  return n;
};

/** Build the trigger's "when" from flags. Returns undefined when no "when" flag was given. */
export function triggerWhenFrom(o: TriggerFlags, cur?: TriggerWhen): TriggerWhen | undefined {
  const touched = o.source || o.event || o.level || o.sentryProject || o.column || o.state || o.spikeFactor || o.spikeWindow || o.spikeMin;
  if (!touched) return undefined;
  const source = oneOf(o.source ?? cur?.source ?? '', ['sentry', 'github', 'goal', 'linear', 'jira'] as const, '--source');
  const keep = cur?.source === source ? cur : undefined;
  if (source === 'goal') return { source, event: 'failed' };
  if (source === 'github') {
    const toColumn = o.column ?? (keep?.source === 'github' ? keep.toColumn : '');
    if (!toColumn) throw new Error('GitHub triggers need --column <name> (the board column a card moves to).');
    return { source, event: 'card_moved', toColumn };
  }
  if (source === 'linear' || source === 'jira') {
    const toState = o.state ?? (keep && (keep.source === 'linear' || keep.source === 'jira') ? keep.toState : '');
    if (!toState) throw new Error(`${source} triggers need --state <name> (the state an issue moves to).`);
    return { source, event: 'issue_moved', toState };
  }
  const old = keep?.source === 'sentry' ? keep : undefined;
  const event = oneOf(o.event ?? old?.event ?? 'new_issue', ['new_issue', 'spike'] as const, '--event');
  const level = o.level ? oneOf(o.level, ['fatal', 'error', 'warning'] as const, '--level') : old?.level;
  const project = o.sentryProject ?? old?.project;
  const spike =
    event === 'spike'
      ? {
          factor: o.spikeFactor ? num(o.spikeFactor, '--spike-factor') : (old?.spike?.factor ?? 3),
          windowMin: o.spikeWindow ? num(o.spikeWindow, '--spike-window') : (old?.spike?.windowMin ?? 60),
          minEvents: o.spikeMin ? num(o.spikeMin, '--spike-min') : (old?.spike?.minEvents ?? 10),
        }
      : undefined;
  return { source, event, ...(level ? { level } : {}), ...(project ? { project } : {}), ...(spike ? { spike } : {}) };
}

/** Build the trigger's "then" from flags, over the current one when editing. */
export function triggerThenFrom(o: TriggerFlags, cur?: TriggerThen): TriggerThen | undefined {
  const touched = o.then || o.bot || o.text || o.build || o.plan || o.autoPr !== undefined || o.channel;
  if (!touched) return undefined;
  const type = oneOf(o.then ?? cur?.type ?? 'notify', ['handoff', 'goal', 'message', 'notify', 'autopilot'] as const, '--then');
  const planOnly = o.build ? false : o.plan ? true : (cur?.planOnly ?? true);
  const channel = o.channel ? oneOf(o.channel, ['inbox', 'slack', 'teams'] as const, '--channel') : cur?.channel;
  const botId = o.bot ?? cur?.botId;
  const text = o.text ?? cur?.text;
  const autoPr = o.autoPr ?? cur?.autoPr;
  if (type === 'message' && !text) throw new Error('A message trigger needs --text "what to ask".');
  return { type, planOnly, ...(botId ? { botId } : {}), ...(text ? { text } : {}), ...(channel ? { channel } : {}), ...(autoPr !== undefined ? { autoPr } : {}) };
}

/** Parse "22:00-07:00" into quiet hours. */
export function parseQuiet(v: string): { from: string; to: string } {
  const m = /^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/.exec(v.trim());
  if (!m) throw new Error(`--quiet takes HH:MM-HH:MM, like 22:00-07:00 (got "${v}").`);
  return { from: m[1]!, to: m[2]! };
}

/** A short default name for a trigger. */
export function triggerName(w: TriggerWhen): string {
  return clip(triggerWhenText(w), 60);
}

// ---------- commands ----------

type Client = Awaited<ReturnType<typeof connect>>;

const schedulesOf = (c: Client) => c.get<ScheduleView[]>('/schedules');
const triggersOf = (c: Client) => c.get<TriggerView[]>('/triggers');
const pickSchedule = async (c: Client, id: string) => pickOne(await schedulesOf(c), id, 'schedule', (s) => s.id, (s) => s.name);
const pickTrigger = async (c: Client, id: string) => pickOne(await triggersOf(c), id, 'trigger', (t) => t.id, (t) => t.name);
const botOf = async (c: Client, input: string) => pickOne(await c.get<Bot[]>('/bots'), input, 'bot', (b) => b.id, (b) => b.name).id;

/** The prompt text an action carries. */
const promptOf = (a: AutomationAction) => (a.type === 'goal' ? a.brief : a.type === 'message' ? a.text : (a.note ?? ''));

/** Action for a schedule: a message to a bot with --bot, else a new goal. */
export function actionFrom(prompt: string, bot: string | undefined, o: { autoBuild?: boolean; budget?: string } = {}): AutomationAction {
  if (!prompt.trim()) throw new Error('Say what the schedule should do, e.g. cox schedule add "every monday at 9am" review open PRs');
  if (bot) return { type: 'message', botId: bot, text: prompt };
  return { type: 'goal', brief: prompt, ...(o.autoBuild ? { autoBuild: true } : {}), ...(o.budget ? { budgetUsd: num(o.budget, '--budget') } : {}) };
}

interface ScheduleOpts extends Common {
  bot?: string;
  cron?: string;
  label?: string;
  name?: string;
  autoBuild?: boolean;
  budget?: string;
  team?: boolean;
  disabled?: boolean;
}

async function resolveWhen(c: Client, text: string | undefined, o: { cron?: string; label?: string }, json?: boolean): Promise<ScheduleWhen | undefined> {
  if (o.cron) return { type: 'cron', cron: o.cron, label: o.label ?? o.cron };
  if (!text) return undefined;
  const p = await c.post<TimeParse>('/schedule/parse', { text });
  const w = whenFromParse(p, text);
  if (!json) console.log(parseText(text, w));
  return w;
}

/** `cox schedule`: runs that start on their own, at a time or on a repeat. */
export function registerSchedule(program: Command) {
  const s = program.command('schedule').description('schedules: run something at a time or on a repeat');

  common(s.command('list').alias('ls').description('schedules, with next run')).action(
    run(async (o: Common) => {
      const c = await connect(o);
      const list = await schedulesOf(c);
      print(o, list, () => scheduleList(list));
    }),
  );

  common(s.command('show <id>').description('one schedule in full')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const x = await pickSchedule(c, id);
      print(o, x, () => scheduleDetail(x));
    }),
  );

  common(
    s
      .command('add <args...>')
      .description('add a schedule: add "<when>" <what to do...>  (with --cron, everything is the prompt)')
      .option('--bot <bot>', 'message this bot instead of starting a goal')
      .option('--cron <expr>', 'raw 5-field cron rule, local time (skips the natural-language parse)')
      .option('--label <text>', 'plain-words name for the --cron rule')
      .option('--name <text>', 'schedule name (default: the prompt)')
      .option('--auto-build', 'approve the plan and build without waiting')
      .option('--budget <usd>', 'goal budget in USD')
      .option('--team', 'save as a team schedule (committed, runs on your machine)')
      .option('--disabled', 'add it switched off'),
  ).action(
    run(async (args: string[], o: ScheduleOpts) => {
      const c = await connect(o);
      const text = o.cron ? undefined : args[0];
      const prompt = (o.cron ? args : args.slice(1)).join(' ');
      if (!o.cron && args.length < 2) throw new Error('Give a time and what to do: cox schedule add "every weekday at 9am" <what to do>');
      const when = (await resolveWhen(c, text, o, o.json))!;
      const bot = o.bot ? await botOf(c, o.bot) : undefined;
      const created = await c.post<Schedule>('/schedules', {
        name: o.name ?? clip(prompt, 60),
        when,
        action: actionFrom(prompt, bot, o),
        ...(o.team ? { scope: 'team' } : {}),
        ...(o.disabled ? { enabled: false } : {}),
      });
      print(o, created, () => `✔ Added ${created.id}: ${created.name} (${whenText(created.when)})`);
    }),
  );

  common(
    s
      .command('edit <id>')
      .description('change a schedule')
      .option('--when <text>', 'new time, in plain words')
      .option('--cron <expr>', 'new raw cron rule')
      .option('--label <text>', 'plain-words name for --cron')
      .option('--prompt <text>', 'new thing to do')
      .option('--bot <bot>', 'message this bot ("none" goes back to starting a goal)')
      .option('--name <text>')
      .option('--auto-build', 'approve the plan and build without waiting')
      .option('--budget <usd>', 'goal budget in USD'),
  ).action(
    run(async (id: string, o: ScheduleOpts & { when?: string; prompt?: string }) => {
      const c = await connect(o);
      const cur = await pickSchedule(c, id);
      const when = await resolveWhen(c, o.when, o, o.json);
      const patch: Record<string, unknown> = { ...(o.name ? { name: o.name } : {}), ...(when ? { when } : {}) };
      if (o.prompt || o.bot || o.autoBuild || o.budget) {
        const prompt = o.prompt ?? promptOf(cur.action);
        const bot = o.bot ? (o.bot.toLowerCase() === 'none' ? undefined : await botOf(c, o.bot)) : cur.action.type === 'message' ? cur.action.botId : undefined;
        patch.action = actionFrom(prompt, bot, o);
      }
      if (!Object.keys(patch).length) throw new Error('Nothing to change. Pass at least one option, e.g. --when or --prompt.');
      const next = await c.patch<Schedule>(`/schedules/${cur.id}`, patch);
      print(o, next, () => `✔ Updated ${next.id}: ${next.name} (${whenText(next.when)})`);
    }),
  );

  for (const [verb, enabled] of [['enable', true], ['disable', false]] as const) {
    common(s.command(`${verb} <id>`).description(`switch a schedule ${enabled ? 'on' : 'off'}`)).action(
      run(async (id: string, o: Common) => {
        const c = await connect(o);
        const cur = await pickSchedule(c, id);
        const next = await c.patch<Schedule>(`/schedules/${cur.id}`, { enabled });
        print(o, next, () => `✔ ${next.id} ${next.name} is ${onOff(next.enabled)}`);
      }),
    );
  }

  common(s.command('run <id>').description('run a schedule now')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const cur = await pickSchedule(c, id);
      const r = await c.post<AutomationRun>(`/schedules/${cur.id}/run-now`);
      print(o, r, () => `✔ ${cur.name}: ${r.outcome}${r.goalId ? ` (goal ${r.goalId}, watch it: cox goal watch ${r.goalId})` : ''}${r.reason ? ` - ${r.reason}` : ''}`);
    }),
  );

  common(s.command('remove <id>').alias('rm').description('delete a schedule')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const cur = await pickSchedule(c, id);
      await c.del(`/schedules/${cur.id}`);
      print(o, { removed: cur.id }, () => `✔ Removed ${cur.id}: ${cur.name}`);
    }),
  );

  common(s.command('next').description('upcoming runs, soonest first')).action(
    run(async (o: Common) => {
      const c = await connect(o);
      const up = upcomingRuns(await schedulesOf(c));
      print(o, up.map((x) => ({ id: x.id, name: x.name, at: x.nextRunAt })), () => nextText(up));
    }),
  );

  common(s.command('history').description('what schedules and triggers have run').option('--limit <n>', 'how many (default 20)', '20')).action(
    run(async (o: Common & { limit: string }) => {
      const c = await connect(o);
      const n = Math.max(1, Math.floor(num(o.limit, '--limit')));
      const runs = (await c.get<AutomationRun[]>(`/automation/history?limit=${n}`)).slice(0, n);
      print(o, runs, () => historyText(runs));
    }),
  );
}

interface TriggerOpts extends Common, TriggerFlags {
  team?: boolean;
  disabled?: boolean;
}

const triggerOptions = (c: Command) =>
  c
    .option('--name <text>', 'trigger name')
    .option('--source <source>', 'sentry, github, goal, linear or jira')
    .option('--event <event>', 'sentry: new_issue or spike')
    .option('--level <level>', 'sentry: fatal, error or warning')
    .option('--sentry-project <slug>', 'sentry: only this project')
    .option('--column <name>', 'github: board column a card moves to')
    .option('--state <name>', 'linear/jira: state an issue moves to')
    .option('--spike-factor <n>', 'sentry spike: times the previous window (default 3)')
    .option('--spike-window <min>', 'sentry spike: window in minutes (default 60)')
    .option('--spike-min <n>', 'sentry spike: at least this many events (default 10)')
    .option('--then <action>', 'handoff, goal, message, notify or autopilot (default notify)')
    .option('--bot <bot>', 'bot to hand to or message')
    .option('--text <text>', 'what to ask; {title} and {url} are filled in')
    .option('--build', 'build after the plan instead of stopping at it')
    .option('--plan', 'stop after the plan (default)')
    .option('--auto-pr', 'autopilot may open the PR when confident')
    .option('--channel <channel>', 'notify: inbox, slack or teams')
    .option('--max-per-day <n>', 'runs per day (default 3)')
    .option('--budget <usd>', 'budget per run in USD')
    .option('--quiet <HH:MM-HH:MM>', 'quiet hours, local time');

function limitsFrom(o: TriggerFlags, cur?: Trigger['limits']) {
  if (!o.maxPerDay && !o.budget && !o.quiet) return undefined;
  const budgetUsd = o.budget ? num(o.budget, '--budget') : cur?.budgetUsd;
  const quietHours = o.quiet ? parseQuiet(o.quiet) : cur?.quietHours;
  return {
    maxRunsPerDay: o.maxPerDay ? Math.floor(num(o.maxPerDay, '--max-per-day')) : (cur?.maxRunsPerDay ?? 3),
    ...(budgetUsd ? { budgetUsd } : {}),
    ...(quietHours ? { quietHours } : {}),
  };
}

/** `cox trigger`: runs that start when something happens. */
export function registerTrigger(program: Command) {
  const t = program.command('trigger').description('triggers: run something when an event happens (Sentry, GitHub, Linear, Jira, failed goals)');

  common(t.command('list').alias('ls').description('triggers, with how many ran today')).action(
    run(async (o: Common) => {
      const c = await connect(o);
      const list = await triggersOf(c);
      print(o, list, () => triggerList(list));
    }),
  );

  common(t.command('show <id>').description('one trigger in full')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const x = await pickTrigger(c, id);
      print(o, x, () => triggerDetail(x));
    }),
  );

  common(triggerOptions(t.command('add').description('add a trigger').option('--team', 'save as a team trigger (committed, runs on your machine)').option('--disabled', 'add it switched off'))).action(
    run(async (o: TriggerOpts) => {
      if (!o.source) throw new Error('Pick what to watch with --source (sentry, github, goal, linear or jira).');
      const c = await connect(o);
      const when = triggerWhenFrom(o)!;
      const bot = o.bot ? await botOf(c, o.bot) : undefined;
      const then = triggerThenFrom({ ...o, then: o.then ?? 'notify', ...(bot ? { bot } : {}) })!;
      const limits = limitsFrom(o);
      const created = await c.post<Trigger>('/triggers', {
        name: o.name ?? triggerName(when),
        when,
        then,
        ...(limits ? { limits } : {}),
        ...(o.team ? { scope: 'team' } : {}),
        ...(o.disabled ? { enabled: false } : {}),
      });
      print(o, created, () => `✔ Added ${created.id}: ${triggerWhenText(created.when)} -> ${thenText(created.then)}`);
    }),
  );

  common(triggerOptions(t.command('edit <id>').description('change a trigger'))).action(
    run(async (id: string, o: TriggerOpts) => {
      const c = await connect(o);
      const cur = await pickTrigger(c, id);
      const bot = o.bot ? await botOf(c, o.bot) : undefined;
      const when = triggerWhenFrom(o, cur.when);
      const then = triggerThenFrom({ ...o, ...(bot ? { bot } : {}) }, cur.then);
      const limits = limitsFrom(o, cur.limits);
      const patch = { ...(o.name ? { name: o.name } : {}), ...(when ? { when } : {}), ...(then ? { then } : {}), ...(limits ? { limits } : {}) };
      if (!Object.keys(patch).length) throw new Error('Nothing to change. Pass at least one option, e.g. --name or --max-per-day.');
      const next = await c.patch<Trigger>(`/triggers/${cur.id}`, patch);
      print(o, next, () => `✔ Updated ${next.id}: ${triggerWhenText(next.when)} -> ${thenText(next.then)}`);
    }),
  );

  for (const [verb, enabled] of [['enable', true], ['disable', false]] as const) {
    common(t.command(`${verb} <id>`).description(`switch a trigger ${enabled ? 'on' : 'off'}`)).action(
      run(async (id: string, o: Common) => {
        const c = await connect(o);
        const cur = await pickTrigger(c, id);
        const next = await c.patch<Trigger>(`/triggers/${cur.id}`, { enabled });
        print(o, next, () => `✔ ${next.id} ${next.name} is ${onOff(next.enabled)}`);
      }),
    );
  }

  common(t.command('test <id>').description('dry run: would it fire for the latest matching event? (changes nothing)')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const cur = await pickTrigger(c, id);
      const r = await c.post<{ wouldFire: boolean; reason?: string; event?: string; action: string }>(`/triggers/${cur.id}/test`);
      print(o, r, () => [`${r.wouldFire ? '✔ Would fire' : '✖ Would not fire'}${r.event ? `: ${r.event}` : ''}`, r.reason ? `  Why not: ${r.reason}` : '', `  It would: ${r.action}`].filter(Boolean).join('\n'));
    }),
  );

  common(t.command('remove <id>').alias('rm').description('delete a trigger')).action(
    run(async (id: string, o: Common) => {
      const c = await connect(o);
      const cur = await pickTrigger(c, id);
      await c.del(`/triggers/${cur.id}`);
      print(o, { removed: cur.id }, () => `✔ Removed ${cur.id}: ${cur.name}`);
    }),
  );
}

/** `cox brief`: what happened while you were away. */
export function registerBrief(program: Command) {
  common(program.command('brief').description('what happened while you were away').option('--since <time>', 'look back to this time (ISO date) instead of your last visit').option('--dismiss', 'mark it seen')).action(
    run(async (o: Common & { since?: string; dismiss?: boolean }) => {
      const c = await connect(o);
      let since = '';
      if (o.since) {
        const d = new Date(o.since);
        if (Number.isNaN(d.getTime())) throw new Error(`--since needs a date like 2026-12-01 (got "${o.since}").`);
        since = `?since=${encodeURIComponent(d.toISOString())}`;
      }
      const b = await c.get<Brief>(`/brief${since}`);
      if (o.dismiss) await c.post('/brief/dismiss');
      print(o, b, () => `${briefText(b)}${o.dismiss ? '\n\n✔ Dismissed' : ''}`);
    }),
  );
}
