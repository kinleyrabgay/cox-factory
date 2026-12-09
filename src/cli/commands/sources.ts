import type { Command } from 'commander';
import type {
  AutopilotIssueRun,
  Goal,
  GithubBoard,
  GithubItem,
  GithubField,
  GithubItemDetail,
  GithubProjectConfig,
  HandoffResult,
  PrReview,
  PrReviewComment,
  PrReviewDetail,
  PrReviewEvent,
  SentryIssue,
  SentryIssueDetail,
  SentryIssuePage,
  SentryOrg,
  SentryProject,
  SentryStatus,
  TrackerId,
  TrackerIssueDetail,
  TrackerIssuesPage,
  TrackerScope,
  TrackerStatus,
} from '../../shared/types/index.js';
import { common, connect, many, openInEditor, parseBool, print, readStdin, run, table, type Common } from '../factory/kit.js';
import { ask, confirm, originRepo, pickByName, prUrl, readSecret, splitList } from '../sources/helpers.js';
import { describeChanges, draftToText, textToDraft } from '../sources/review-draft.js';
import {
  autopilotRunsText,
  columnOf,
  githubBoardText,
  githubItemRef,
  githubItemText,
  githubStatusText,
  reviewDetailText,
  reviewListText,
  sentryDetailText,
  sentryIssuesText,
  sentryStatusText,
  trackerDetailText,
  trackerIssuesText,
  trackerStatusText,
} from '../sources/render.js';

const enc = encodeURIComponent;
const qs = (q: Record<string, string | undefined>) => {
  const p = Object.entries(q).filter((e): e is [string, string] => !!e[1]);
  return p.length ? `?${p.map(([k, v]) => `${k}=${enc(v)}`).join('&')}` : '';
};

interface HandoffFlags extends Common {
  bot?: string;
  note?: string;
  file?: string[];
  link?: string[];
}

const handoffOptions = (c: Command) =>
  common(c)
    .option('--bot <id>', 'give it to this bot (default: the Team Lead, who starts a goal)')
    .option('--note <text>', 'extra instructions for the bot')
    .option('--file <path>', 'repo file the bot should read (repeatable)', many)
    .option('--link <url>', 'PR, doc or design link (repeatable)', many);

const handoffBody = (o: HandoffFlags) => ({
  ...(o.bot ? { botId: o.bot } : {}),
  ...(o.note ? { note: o.note } : {}),
  ...(o.file?.length ? { files: o.file } : {}),
  ...(o.link?.length ? { links: o.link } : {}),
});

const handoffText = (r: HandoffResult) => (r.goal ? `✔ Handed to ${r.botId}. Goal ${r.goal.id} started: cox goal watch ${r.goal.id}` : `✔ Handed to ${r.botId}.`);

// ---------------------------------------------------------------- GitHub

type Client = Awaited<ReturnType<typeof connect>>;

async function boardItem(client: Client, input: string): Promise<{ item: GithubItem; board: GithubBoard }> {
  const board = await client.get<GithubBoard>('/github/items');
  const item = pickByName(
    input.replace(/^#/, ''),
    board.items.map((it) => ({ it, label: githubItemRef(it), names: [it.id, ...(it.number ? [String(it.number), githubItemRef(it)] : [])] })),
    'card',
  ).it;
  return { item, board };
}

/** `cox github`: the project board, from the terminal. */
export function registerGithub(program: Command) {
  const gh = program.command('github').enablePositionalOptions().description('GitHub project board: connect, list cards, assign yourself, hand cards to the team');

  common(gh.command('status').description('is a GitHub project connected?')).action(
    run(async (o: Common) => {
      const { project } = await (await connect(o)).get<{ project: GithubProjectConfig | null }>('/github');
      print(o, { connected: !!project, project }, () => githubStatusText(project));
    }),
  );

  common(gh.command('connect <project-url>').description('connect a GitHub project board (uses your gh login)')).action(
    run(async (url: string, o: Common) => {
      const p = await (await connect(o)).request<GithubProjectConfig>('PUT', '/github', { url });
      print(o, p, () => `✔ Connected.\n${githubStatusText(p)}`);
    }),
  );

  common(gh.command('disconnect').description('forget the connected project board')).action(
    run(async (o: Common) => {
      await (await connect(o)).del('/github');
      print(o, { ok: true }, () => '✔ Disconnected GitHub.');
    }),
  );

  common(
    gh
      .command('config')
      .description('choose which board columns are hidden (no flags: show them)')
      .option('--hide <columns>', 'comma list of column names to hide')
      .option('--show <columns>', 'comma list of column names to show again')
      .option('--show-all', 'show every column'),
  ).action(
    run(async (o: Common & { hide?: string; show?: string; showAll?: boolean }) => {
      const client = await connect(o);
      const { project } = await client.get<{ project: GithubProjectConfig | null }>('/github');
      if (!project) throw new Error('GitHub is not connected. Run: cox github connect <project-url>');
      if (!o.hide && !o.show && !o.showAll) {
        return print(o, project, () => `${githubStatusText(project)}\n  Hidden:  ${project.columns.filter((c) => project.hiddenColumns.includes(c.id)).map((c) => c.name).join(', ') || 'none'}`);
      }
      const ids = (names: string[]) => names.map((n) => pickByName(n, project.columns.map((c) => ({ ...c, label: c.name, names: [c.name, c.id] })), 'column').id);
      let hidden = o.showAll ? [] : [...project.hiddenColumns];
      hidden = [...new Set([...hidden, ...ids(splitList(o.hide))])].filter((id) => !ids(splitList(o.show)).includes(id));
      const next = await client.patch<GithubProjectConfig>('/github', { hiddenColumns: hidden });
      print(o, next, () => `✔ Hidden columns: ${next.columns.filter((c) => next.hiddenColumns.includes(c.id)).map((c) => c.name).join(', ') || 'none'}.`);
    }),
  );

  common(gh.command('sync-columns').description('re-read the board columns from GitHub')).action(
    run(async (o: Common) => {
      const p = await (await connect(o)).post<GithubProjectConfig>('/github/sync-columns');
      print(o, p, () => `✔ Columns: ${p.columns.map((c) => c.name).join(', ')}`);
    }),
  );

  common(
    gh
      .command('issues')
      .alias('items')
      .description('cards on the board')
      .option('--mine', 'only cards assigned to you')
      .option('--column <name>', 'only this column (part of the name is enough)')
      .option('--query <text>', 'title, repo or label contains…')
      .option('--refresh', 'ask GitHub again instead of using the cache'),
  ).action(
    run(async (o: Common & { mine?: boolean; column?: string; query?: string; refresh?: boolean }) => {
      const board = await (await connect(o)).get<GithubBoard>(`/github/items${o.refresh ? '?refresh=1' : ''}`);
      const filter = { ...(o.column ? { column: o.column } : {}), ...(o.mine ? { mine: true } : {}), ...(o.query ? { query: o.query } : {}) };
      if (o.json) {
        const keep = new Set(githubBoardTextIds(board, filter));
        return print(o, { ...board, items: board.items.filter((i) => keep.has(i.id)) }, () => '');
      }
      console.log(githubBoardText(board, filter));
    }),
  );

  common(gh.command('show <id>').description('one card with its description and comments (full id, prefix, number or owner/repo#n)')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const { item, board } = await boardItem(client, id);
      const d = await client.get<GithubItemDetail>(`/github/items/${enc(item.id)}`);
      print(o, d, () => githubItemText(d, board.project));
    }),
  );

  common(gh.command('assign <id>').description('assign the card to yourself (the GitHub login Cox uses)').option('--unassign', 'remove yourself instead')).action(
    run(async (id: string, o: Common & { unassign?: boolean }) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      const res = await client.post<GithubItem>(`/github/items/${enc(item.id)}/assign`, { assign: !o.unassign });
      print(o, res, () => `✔ ${o.unassign ? 'Unassigned you from' : 'Assigned you to'} ${githubItemRef(res)}.`);
    }),
  );

  registerGithubEditing(gh);

  handoffOptions(gh.command('handoff <id...>').description('give cards to the team: the Team Lead starts a goal, or --bot sends them to one bot')).action(
    run(async (ids: string[], o: HandoffFlags) => {
      const client = await connect(o);
      const itemIds = [];
      for (const id of ids) itemIds.push((await boardItem(client, id)).item.id);
      const r = await client.post<HandoffResult>('/github/handoff', { itemIds, ...handoffBody(o) });
      print(o, r, () => handoffText(r));
    }),
  );
}

/** `--field "Priority=High" --field "Estimate=3" --field "Due="` → { Priority: "High", Estimate: "3", Due: null }. */
function parseFieldFlags(flags: string[] | undefined): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const f of flags ?? []) {
    const i = f.indexOf('=');
    if (i < 1) throw new Error(`--field takes Name=value, not "${f}" (empty value clears it).`);
    out[f.slice(0, i).trim()] = f.slice(i + 1).trim() || null;
  }
  return out;
}

/** Board editing from the terminal: the same actions as the UI and the BA bots. */
function registerGithubEditing(gh: Command) {
  const done = (d: GithubItemDetail, what: string) => `✔ ${what} ${githubItemRef(d.item)}${d.item.url ? `\n  ${d.item.url}` : ''}`;

  common(
    gh
      .command('new <title>')
      .description('create a card: an issue in --repo, or a draft without it')
      .option('--repo <owner/name>', 'create a real issue in this repo')
      .option('--body <text>', 'description (markdown)')
      .option('--column <name>', 'column (Status) to put it in')
      .option('--assignee <login...>', 'people to assign')
      .option('--label <name...>', 'labels (missing ones are created)')
      .option('--milestone <title>', 'milestone')
      .option('--field <Name=value...>', 'other board fields, e.g. --field Priority=High --field Sprint=@current'),
  ).action(
    run(async (title: string, o: Common & { repo?: string; body?: string; column?: string; assignee?: string[]; label?: string[]; milestone?: string; field?: string[] }) => {
      const d = await (await connect(o)).post<GithubItemDetail>('/github/cards', {
        title,
        ...(o.repo ? { repo: o.repo } : {}),
        ...(o.body ? { body: o.body } : {}),
        ...(o.column ? { status: o.column } : {}),
        ...(o.assignee ? { assignees: o.assignee } : {}),
        ...(o.label ? { labels: o.label } : {}),
        ...(o.milestone ? { milestone: o.milestone } : {}),
        fields: parseFieldFlags(o.field),
      });
      print(o, d, () => done(d, o.repo ? 'Created issue' : 'Created draft'));
    }),
  );

  common(gh.command('add <url>').description('put an existing issue or PR on the board').option('--column <name>', 'column to put it in')).action(
    run(async (url: string, o: Common & { column?: string }) => {
      const d = await (await connect(o)).post<GithubItemDetail>('/github/cards/add', { url, ...(o.column ? { status: o.column } : {}) });
      print(o, d, () => done(d, 'Added'));
    }),
  );

  common(
    gh
      .command('edit <id>')
      .description('change a card: title, description, column, fields, people, labels, milestone, open/closed')
      .option('--title <text>', 'new title')
      .option('--body <text>', 'new description (replaces it)')
      .option('--column <name>', 'move to this column')
      .option('--field <Name=value...>', 'set fields; an empty value clears one')
      .option('--assign <login...>', 'add assignees')
      .option('--unassign <login...>', 'remove assignees')
      .option('--label <name...>', 'add labels')
      .option('--unlabel <name...>', 'remove labels')
      .option('--milestone <title>', 'set the milestone ("" removes it)')
      .option('--close', 'close the issue or PR')
      .option('--reopen', 'reopen it'),
  ).action(
    run(async (id: string, o: Common & { title?: string; body?: string; column?: string; field?: string[]; assign?: string[]; unassign?: string[]; label?: string[]; unlabel?: string[]; milestone?: string; close?: boolean; reopen?: boolean }) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      const fields = parseFieldFlags(o.field);
      const d = await client.patch<GithubItemDetail>(`/github/items/${enc(item.id)}`, {
        ...(o.title !== undefined ? { title: o.title } : {}),
        ...(o.body !== undefined ? { body: o.body } : {}),
        ...(o.column ? { status: o.column } : {}),
        ...(Object.keys(fields).length ? { fields } : {}),
        ...(o.assign ? { addAssignees: o.assign } : {}),
        ...(o.unassign ? { removeAssignees: o.unassign } : {}),
        ...(o.label ? { addLabels: o.label } : {}),
        ...(o.unlabel ? { removeLabels: o.unlabel } : {}),
        ...(o.milestone !== undefined ? { milestone: o.milestone || null } : {}),
        ...(o.close ? { state: 'closed' } : o.reopen ? { state: 'open' } : {}),
      });
      print(o, d, () => done(d, 'Updated'));
    }),
  );

  common(gh.command('move <id> <column>').description('move a card to a column')).action(
    run(async (id: string, column: string, o: Common) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      const d = await client.post<GithubItemDetail>(`/github/items/${enc(item.id)}/move`, { column });
      print(o, d, () => done(d, `Moved to ${column}:`));
    }),
  );

  common(gh.command('comment <id> <text>').description('comment on an issue or PR card')).action(
    run(async (id: string, text: string, o: Common) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      const d = await client.post<GithubItemDetail>(`/github/items/${enc(item.id)}/comments`, { body: text });
      print(o, d, () => done(d, 'Commented on'));
    }),
  );

  common(gh.command('convert <id> <owner/name>').description('turn a draft card into an issue in a repo')).action(
    run(async (id: string, repo: string, o: Common) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      const d = await client.post<GithubItemDetail>(`/github/items/${enc(item.id)}/convert`, { repo });
      print(o, d, () => done(d, 'Converted to an issue:'));
    }),
  );

  common(gh.command('sub-issue <parent> <child>').description('make <child> (a card or issue URL) a sub-issue of <parent>').option('--remove', 'detach it instead')).action(
    run(async (parent: string, child: string, o: Common & { remove?: boolean }) => {
      const client = await connect(o);
      const p = (await boardItem(client, parent)).item;
      const c = /^https?:\/\//.test(child) ? child : (await boardItem(client, child)).item.id;
      const d = await client.post<GithubItemDetail>(`/github/items/${enc(p.id)}/sub-issues`, { child: c, ...(o.remove ? { remove: true } : {}) });
      print(o, d, () => done(d, o.remove ? 'Removed a sub-issue from' : 'Added a sub-issue to'));
    }),
  );

  common(gh.command('archive <id>').description('archive a card (nothing is deleted)').option('--undo', 'unarchive it')).action(
    run(async (id: string, o: Common & { undo?: boolean }) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      await client.post(`/github/items/${enc(item.id)}/archive`, { archived: !o.undo });
      print(o, { ok: true }, () => `✔ ${o.undo ? 'Unarchived' : 'Archived'} ${githubItemRef(item)}.`);
    }),
  );

  common(gh.command('rm <id>').description('remove a card from the board (the issue stays on GitHub; a draft is gone)').option('-y, --yes', 'do not ask')).action(
    run(async (id: string, o: Common & { yes?: boolean }) => {
      const client = await connect(o);
      const { item } = await boardItem(client, id);
      if (!o.yes && (await ask(`Remove ${githubItemRef(item)} "${item.title}" from the board? [y/N] `)).toLowerCase() !== 'y') return console.log('  Nothing removed.');
      await client.del(`/github/items/${enc(item.id)}`);
      print(o, { ok: true }, () => `✔ Removed ${githubItemRef(item)} from the board.`);
    }),
  );

  common(gh.command('fields').description("the board's columns and fields, with their options")).action(
    run(async (o: Common) => {
      const fields = await (await connect(o)).get<GithubField[]>('/github/fields');
      print(o, fields, () => fields.map((f) => `  ${f.name.padEnd(16)} ${f.type.toLowerCase().padEnd(13)} ${(f.options ?? []).map((x) => x.name).join(' | ') || (f.iterations ?? []).map((x) => x.title).join(' | ')}`).join('\n'));
    }),
  );
}

function githubBoardTextIds(board: GithubBoard, f: { column?: string; mine?: boolean; query?: string }): string[] {
  const col = f.column?.toLowerCase();
  const q = f.query?.toLowerCase();
  return board.items
    .filter((it) => (!col || columnOf(board.project, it).toLowerCase().includes(col)) && (!f.mine || it.assignees.some((a) => a.login === board.viewer?.login)) && (!q || `${it.title} ${githubItemRef(it)}`.toLowerCase().includes(q)))
    .map((i) => i.id);
}

// ---------------------------------------------------------------- Sentry

async function sentryId(client: Client, input: string): Promise<string> {
  if (/^\d+$/.test(input.trim())) return input.trim();
  const page = await client.get<SentryIssuePage>(`/sentry/issues${qs({ status: 'all', period: '90d' })}`);
  return pickByName(
    input,
    page.issues.map((i) => ({ id: i.id, label: i.shortId, names: [i.shortId, i.id] })),
    'Sentry issue',
  ).id;
}

interface SentryIssueFlags extends Common {
  query?: string;
  projects?: string;
  repo?: string;
  env?: string;
  status?: string;
  level?: string;
  assigned?: string;
  mine?: boolean;
  sort?: string;
  period?: string;
  cursor?: string;
}

/** `cox sentry`: errors from Sentry, hand them to the team or start an autopilot run. */
export function registerSentry(program: Command) {
  const s = program.command('sentry').enablePositionalOptions().description('Sentry: connect, browse issues, hand them to the team, start incident autopilot');

  common(s.command('status').description('is Sentry connected?')).action(
    run(async (o: Common) => {
      const st = await (await connect(o)).get<SentryStatus>('/sentry');
      print(o, st, () => sentryStatusText(st));
    }),
  );

  common(
    s
      .command('connect')
      .description('save a Sentry auth token (piped in or typed hidden) and pick the organization')
      .option('--token-stdin', 'read the token from stdin')
      .option('--host <url>', 'self-hosted Sentry URL (default https://sentry.io)')
      .option('--org <slug>', 'organization to use')
      .option('--projects <slugs>', 'comma list of project slugs (default: all)')
      .option('--env <name>', 'default environment'),
  ).action(
    run(async (o: Common & { tokenStdin?: boolean; host?: string; org?: string; projects?: string; env?: string }) => {
      const client = await connect(o);
      const st = await client.get<SentryStatus>('/sentry');
      let orgs: SentryOrg[] | undefined;
      if (o.tokenStdin || !st.hasToken) {
        const token = await readSecret({ stdin: o.tokenStdin === true, prompt: 'Sentry auth token (hidden): ' });
        orgs = (await client.request<{ orgs: SentryOrg[] }>('PUT', '/sentry/token', { token, ...(o.host ? { host: o.host } : {}) })).orgs;
      }
      if (!o.org) {
        const list = orgs ?? (await client.get<SentryOrg[]>(`/sentry/orgs${qs({ host: o.host })}`));
        return print(o, { orgs: list }, () => `✔ Token saved.\n\n${table(['ORG', 'NAME'], list.map((x) => [x.slug, x.name]))}\n\n  Pick one: cox sentry connect --org <slug> [--projects a,b]`);
      }
      const res = await client.request<SentryStatus>('PUT', '/sentry', {
        org: o.org,
        projects: splitList(o.projects),
        ...(o.env ? { environment: o.env } : {}),
        ...(o.host ? { host: o.host } : {}),
      });
      print(o, res, () => `✔ Connected.\n${sentryStatusText(res)}`);
    }),
  );

  common(s.command('orgs').description('organizations your token can see').option('--host <url>', 'self-hosted Sentry URL')).action(
    run(async (o: Common & { host?: string }) => {
      const list = await (await connect(o)).get<SentryOrg[]>(`/sentry/orgs${qs({ host: o.host })}`);
      print(o, list, () => (list.length ? table(['ORG', 'NAME'], list.map((x) => [x.slug, x.name])) : 'No organizations.'));
    }),
  );

  common(s.command('projects').description('projects in an organization (default: the connected one)').option('--org <slug>', 'organization')).action(
    run(async (o: Common & { org?: string }) => {
      const list = await (await connect(o)).get<SentryProject[]>(`/sentry/projects${qs({ org: o.org })}`);
      print(o, list, () => (list.length ? table(['PROJECT', 'NAME', 'PLATFORM'], list.map((x) => [x.slug, x.name, x.platform ?? '-'])) : 'No projects.'));
    }),
  );

  common(s.command('environments').description('environments seen in the connected projects')).action(
    run(async (o: Common) => {
      const list = await (await connect(o)).get<string[]>('/sentry/environments');
      print(o, list, () => (list.length ? list.join('\n') : 'No environments.'));
    }),
  );

  common(
    s
      .command('config')
      .description('change the connected organization, projects or default environment')
      .option('--org <slug>', 'organization (default: the current one)')
      .option('--projects <slugs>', 'comma list of project slugs; "all" for every project')
      .option('--env <name>', 'default environment; "any" to clear'),
  ).action(
    run(async (o: Common & { org?: string; projects?: string; env?: string }) => {
      const client = await connect(o);
      const st = await client.get<SentryStatus>('/sentry');
      if (!st.config) throw new Error('Sentry is not connected. Run: cox sentry connect');
      if (!o.org && !o.projects && !o.env) return print(o, st, () => sentryStatusText(st));
      const projects = o.projects ? (o.projects === 'all' ? [] : splitList(o.projects)) : st.config.projects;
      const environment = o.env ? (o.env === 'any' ? undefined : o.env) : st.config.environment;
      const res = await client.request<SentryStatus>('PUT', '/sentry', {
        org: o.org ?? st.config.org,
        projects,
        ...(environment ? { environment } : {}),
        host: st.config.host,
      });
      print(o, res, () => `✔ Saved.\n${sentryStatusText(res)}`);
    }),
  );

  common(s.command('disconnect').description('forget the Sentry connection')).action(
    run(async (o: Common) => {
      await (await connect(o)).del('/sentry');
      print(o, { ok: true }, () => '✔ Disconnected Sentry.');
    }),
  );

  common(
    s
      .command('issues')
      .description('Sentry issues')
      .option('--query <text>', 'free text or Sentry search syntax')
      .option('--projects <slugs>', 'comma list of project slugs')
      .option('--repo <repo>', 'workspaces: only this repo')
      .option('--env <name>', 'environment')
      .option('--status <s>', 'unresolved | resolved | ignored | all')
      .option('--level <l>', 'fatal | error | warning | info | debug')
      .option('--assigned <a>', 'me | unassigned | any')
      .option('--mine', 'same as --assigned me')
      .option('--sort <s>', 'date | new | freq | user')
      .option('--period <p>', '24h | 7d | 14d | 30d | 90d')
      .option('--cursor <c>', 'next page (from a previous --json result)'),
  ).action(
    run(async (o: SentryIssueFlags) => {
      const page = await (await connect(o)).get<SentryIssuePage>(
        `/sentry/issues${qs({ query: o.query, projects: o.projects, repo: o.repo, environment: o.env, status: o.status, level: o.level, assigned: o.mine ? 'me' : o.assigned, sort: o.sort, period: o.period, cursor: o.cursor })}`,
      );
      print(o, page, () => `${sentryIssuesText(page.issues)}${page.nextCursor ? `\n\n  More: add --cursor ${page.nextCursor}` : ''}`);
    }),
  );

  common(s.command('show <id>').description('one issue with its latest stack trace (id or short id like WEB-1A2)').option('--refresh', 'skip the cache')).action(
    run(async (id: string, o: Common & { refresh?: boolean }) => {
      const client = await connect(o);
      const d = await client.get<SentryIssueDetail>(`/sentry/issues/${enc(await sentryId(client, id))}${o.refresh ? '?refresh=1' : ''}`);
      print(o, d, () => sentryDetailText(d));
    }),
  );

  handoffOptions(s.command('handoff <id...>').description('give issues to the team: the Team Lead starts a goal, or --bot sends them to one bot')).action(
    run(async (ids: string[], o: HandoffFlags) => {
      const client = await connect(o);
      const issueIds = [];
      for (const id of ids) issueIds.push(await sentryId(client, id));
      const r = await client.post<HandoffResult>('/sentry/handoff', { issueIds, ...handoffBody(o) });
      print(o, r, () => handoffText(r));
    }),
  );

  const startAutopilot = async (id: string, o: Common) => {
    const client = await connect(o);
    const goal = await client.post<Goal>(`/autopilot/sentry/${enc(await sentryId(client, id))}`);
    print(o, goal, () => `✔ Autopilot started as ${goal.id}. It never opens a PR on its own.\n  Follow it: cox goal watch ${goal.id}`);
  };
  const ap = s.command('autopilot').enablePositionalOptions().description('reproduce a production error with a failing test, then fix it (cox sentry autopilot <id>)').argument('[id]', 'issue id or short id');
  common(ap).action(run(async (id: string | undefined, o: Common) => (id ? startAutopilot(id, o) : ap.help())));
  common(ap.command('start <id>').description('start an autopilot run for an issue')).action(run(startAutopilot));
  common(ap.command('status <id>').description("an issue's autopilot runs")).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const runs = await client.get<AutopilotIssueRun[]>(`/autopilot/sentry/${enc(await sentryId(client, id))}`);
      print(o, runs, () => autopilotRunsText(runs));
    }),
  );
}

// ---------------------------------------------------------------- Linear / Jira

interface TrackerSpec {
  id: TrackerId;
  label: string;
}

/** `cox linear` and `cox jira`: one factory over /trackers/:id. */
export function registerTrackers(program: Command) {
  for (const spec of [{ id: 'linear', label: 'Linear' }, { id: 'jira', label: 'Jira' }] satisfies TrackerSpec[]) registerTracker(program, spec);
}

function registerTracker(program: Command, { id, label }: TrackerSpec) {
  const base = `/trackers/${id}`;
  const t = program.command(id).enablePositionalOptions().description(`${label}: connect, browse issues, hand them to the team, move them`);
  const jira = id === 'jira';

  common(t.command('status').description(`is ${label} connected?`)).action(
    run(async (o: Common) => {
      const st = await (await connect(o)).get<TrackerStatus>(base);
      print(o, st, () => trackerStatusText(label, st));
    }),
  );

  const connectCmd = t
    .command('connect')
    .description(jira ? 'save Atlassian credentials (API token piped in or typed hidden)' : 'save a Linear API key (piped in or typed hidden)')
    .option('--token-stdin', jira ? 'read the API token from stdin' : 'read the API key from stdin');
  if (jira) connectCmd.option('--site <site>', 'e.g. acme.atlassian.net').option('--email <email>', 'your Atlassian email');
  connectCmd.option('--scope <key>', jira ? 'project key to use' : 'team key to use');
  common(connectCmd).action(
    run(async (o: Common & { tokenStdin?: boolean; site?: string; email?: string; scope?: string }) => {
      const client = await connect(o);
      const secret = await readSecret({ stdin: o.tokenStdin === true, prompt: `${label} ${jira ? 'API token' : 'API key'} (hidden): ` });
      const body = jira ? { site: o.site, email: o.email, token: secret } : { apiKey: secret };
      const res = await client.request<TrackerStatus & { scopes: TrackerScope[] }>('PUT', `${base}/credentials`, body);
      if (o.scope) await saveScope(client, base, o.scope, res.scopes);
      const st = o.scope ? await client.get<TrackerStatus>(base) : res;
      print(o, { ...st, scopes: res.scopes }, () => `✔ Connected${st.viewer ? ` as ${st.viewer.name}` : ''}.\n${trackerStatusText(label, st)}${o.scope ? '' : `\n\n${scopesText(res.scopes)}\n\n  Pick one: cox ${id} config --scope <key>`}`);
    }),
  );

  common(t.command('disconnect').description(`forget the ${label} credentials on this machine`)).action(
    run(async (o: Common) => {
      await (await connect(o)).del(`${base}/credentials`);
      print(o, { ok: true }, () => `✔ ${label} credentials removed. The project setting stays.`);
    }),
  );

  common(t.command('scopes').description(jira ? 'Jira projects you can pick' : 'Linear teams you can pick')).action(
    run(async (o: Common) => {
      const list = await (await connect(o)).get<TrackerScope[]>(`${base}/scopes`);
      print(o, list, () => scopesText(list));
    }),
  );

  common(
    t
      .command('config')
      .description('choose the scope and what Cox changes in the tracker (no flags: show the setup)')
      .option('--scope <key>', jira ? 'project key' : 'team key')
      .option('--filter <jql>', jira ? 'extra JQL, ANDed to the search; "none" clears' : 'unused for Linear')
      .option('--on-start <state>', 'move the issue to this state when its goal starts; "none" to stop')
      .option('--on-pr <state>', 'move the issue to this state when its PR opens; "none" to stop')
      .option('--comment-pr <on|off>', 'comment the PR link on the issue'),
  ).action(
    run(async (o: Common & { scope?: string; filter?: string; onStart?: string; onPr?: string; commentPr?: string }) => {
      const client = await connect(o);
      const st = await client.get<TrackerStatus>(base);
      if (!o.scope && o.filter === undefined && o.onStart === undefined && o.onPr === undefined && o.commentPr === undefined) return print(o, st, () => trackerStatusText(label, st));
      if (o.scope) await saveScope(client, base, o.scope);
      const fresh = o.scope ? await client.get<TrackerStatus>(base) : st;
      if (!fresh.config) throw new Error(`Pick a scope first: cox ${id} config --scope <key>`);
      const none = (v: string) => (v === 'none' ? null : v);
      const sync = {
        onStart: o.onStart === undefined ? fresh.config.sync.onStart : none(o.onStart),
        onPr: o.onPr === undefined ? fresh.config.sync.onPr : none(o.onPr),
        commentPr: o.commentPr === undefined ? fresh.config.sync.commentPr : parseBool(o.commentPr),
      };
      const c = fresh.config;
      const filter = o.filter === undefined ? c.filter : o.filter === 'none' ? undefined : o.filter;
      const res = await client.request<TrackerStatus>('PUT', `${base}/config`, { scopeId: c.scopeId, scopeKey: c.scopeKey, scopeName: c.scopeName, ...(c.site ? { site: c.site } : {}), ...(filter ? { filter } : {}), sync });
      print(o, res, () => `✔ Saved.\n${trackerStatusText(label, res)}`);
    }),
  );

  common(
    t
      .command('issues')
      .description(`${label} issues`)
      .option('--state <names>', 'comma list of state names (default: all open)')
      .option('--query <text>', 'search text')
      .option('--mine', 'only issues assigned to you')
      .option('--closed', 'include done and canceled')
      .option('--refresh', 'skip the cache'),
  ).action(
    run(async (o: Common & { state?: string; query?: string; mine?: boolean; closed?: boolean; refresh?: boolean }) => {
      const page = await (await connect(o)).get<TrackerIssuesPage>(`${base}/issues${qs({ states: o.state, q: o.query, mine: o.mine ? '1' : undefined, closed: o.closed ? '1' : undefined, refresh: o.refresh ? '1' : undefined })}`);
      print(o, page, () => trackerIssuesText(page));
    }),
  );

  common(t.command('show <issue>').description('one issue with its description and comments (key like ENG-12)')).action(
    run(async (issue: string, o: Common) => {
      const d = await (await connect(o)).get<TrackerIssueDetail>(`${base}/issues/${enc(issue)}`);
      print(o, d, () => trackerDetailText(d));
    }),
  );

  handoffOptions(t.command('handoff <issue...>').description('give issues to the team: the Team Lead starts a goal, or --bot sends them to one bot')).action(
    run(async (issues: string[], o: HandoffFlags) => {
      const client = await connect(o);
      const r = await client.post<HandoffResult>(`${base}/handoff`, { issueIds: issues, ...handoffBody(o) });
      print(o, r, () => handoffText(r));
    }),
  );

  common(t.command('move <issue> <state...>').description(`move an issue to a state in ${label} (changes the real issue)`)).action(
    run(async (issue: string, state: string[], o: Common) => {
      const name = state.join(' ');
      await (await connect(o)).post(`${base}/issues/${enc(issue)}/move`, { state: name });
      print(o, { ok: true, issue, state: name }, () => `✔ Moved ${issue} to ${name}.`);
    }),
  );
}

const scopesText = (list: TrackerScope[]) => (list.length ? table(['KEY', 'NAME'], list.map((s) => [s.key, s.name])) : 'Nothing to pick.');

async function saveScope(client: Client, base: string, input: string, known?: TrackerScope[]) {
  const scopes = known ?? (await client.get<TrackerScope[]>(`${base}/scopes`));
  const s = pickByName(input, scopes.map((x) => ({ ...x, label: x.key, names: [x.key, x.id, x.name] })), 'scope');
  await client.request('PUT', `${base}/config`, { scopeId: s.id, scopeKey: s.key, scopeName: s.name });
}

// ---------------------------------------------------------------- PR review

async function reviewOf(client: Client, input: string): Promise<PrReview> {
  const list = await client.get<PrReview[]>('/reviews');
  return pickByName(
    input.replace(/^#/, ''),
    list.map((r) => ({ r, label: `${r.id} (${r.repo}#${r.number})`, names: [r.id, String(r.number), `${r.repo}#${r.number}`] })),
    'review',
  ).r;
}

const EVENTS: Record<string, PrReviewEvent> = { comment: 'COMMENT', 'request-changes': 'REQUEST_CHANGES', approve: 'APPROVE' };
/** "comment" | "request-changes" | "approve" → the GitHub review event. */
export function parseEvent(v: string): PrReviewEvent {
  // Forgive what a shell line picks up: `request-changes.`, quotes, REQUEST_CHANGES.
  const e = EVENTS[v.trim().toLowerCase().replace(/^['"]|['".,;:!]+$/g, '').replace(/[_ ]/g, '-')];
  if (!e) throw new Error('Review type must be comment, request-changes or approve.');
  return e;
}

/** Open the whole draft in $EDITOR and save what changed. Returns the review as it now stands. */
async function editInEditor(client: Client, rev: PrReview): Promise<PrReview> {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cox-review-')), `${rev.id}.md`);
  fs.writeFileSync(file, draftToText(rev));
  for (;;) {
    openInEditor(file);
    try {
      const patch = textToDraft(fs.readFileSync(file, 'utf8'), rev);
      const what = describeChanges(rev, patch);
      if (!what) {
        console.error('  No changes.');
        return rev;
      }
      const res = await client.patch<PrReview>(`/reviews/${enc(rev.id)}`, patch);
      console.error(`✔ Draft saved: ${what}.`);
      return res;
    } catch (err) {
      // Bad edit: say why and reopen, so nothing typed is lost.
      if (!(await confirm(`  ${(err as Error).message} Open it again?`))) throw err;
    }
  }
}

/** Post one review after asking; `e` edits it in $EDITOR first. Returns a line for the summary. */
async function postInteractively(client: Client, rev: PrReview): Promise<string> {
  let cur = rev;
  for (;;) {
    const event = autoPostEvent(cur.suggestedEvent);
    const note = event !== cur.suggestedEvent ? ' (approve only with: cox review post <id> --event approve)' : '';
    const a = (await ask(`Post ${event} with ${cur.comments.length} findings to ${cur.repo}#${cur.number}${note}? [y]es / [e]dit / [N]o `)).toLowerCase();
    if (a === 'e' || a === 'edit') {
      cur = await editInEditor(client, cur);
      continue;
    }
    if (a !== 'y' && a !== 'yes') return `  ${cur.id} not posted. Later: cox review post ${cur.id}`;
    const res = await client.post<PrReview>(`/reviews/${enc(cur.id)}/post`, { event });
    return `✔ Posted ${event} to ${res.repo}#${res.number}${withPending(res)}: ${res.url}`;
  }
}

/** " together with your pending review (6 of your comments)" when Cox added to the human's own draft. */
const withPending = (r: PrReview) =>
  r.postedWithPending !== undefined ? ` together with your pending GitHub review (${r.postedWithPending} of your comments)` : '';

/** Shown under `cox pr-review --help` and `cox review --help`. */
const PR_REVIEW_HELP = `
Examples:
  cox pr-review https://github.com/acme/app/pull/993   review, then answer: [y]es post / [e]dit / [N]o
  cox pr-review #993 #994                              PR numbers work inside the clone
  cox pr-review other-org/api#12                       a PR in another repo: reviewed in a cached clone,
                                                       by that repo's own blueprint (its default branch);
                                                       its scripts run only after cox review rerun <id> --allow-scripts
  cox review cleanup --clones                          delete those cached clones (posting already removes a PR's checkout)
  cox pr-review <pr> --post                            no questions: post each review when ready
  cox pr-review <pr> --post --event comment            ... always as a plain comment
  cox review list                                      every review and its state
  cox review show R-1                                  read it again (--diff adds the diff)
  cox review edit R-1                                  edit the whole draft in $EDITOR
  cox review edit R-1 --drop 2 --event comment         or change it with flags (scripts)
  cox review post R-1                                  post with the suggested verdict (asks; --yes skips)

Editing in $EDITOR: change the "event:" line, rewrite any text, delete a finding's block to drop it,
or add one under "### [blocker|major|minor|nit] path:line". A mistake reopens the file.

Approvals are never automatic: a suggested approve is posted as a comment unless you pass --event approve.
`;

/** When a review is still working: the server is preparing the PR checkout or the bot is reviewing. */
export const isReviewRunning = (state: string) => state === 'preparing' || state === 'reviewing';

/**
 * The event `--post` sends. The bot's suggestion, except that an AI approval is posted as a comment
 * unless `--event approve` asked for it: an approval can satisfy branch protection, so a person
 * decides that one.
 */
export function autoPostEvent(suggested: PrReviewEvent, explicit?: PrReviewEvent): PrReviewEvent {
  if (explicit) return explicit;
  return suggested === 'APPROVE' ? 'COMMENT' : suggested;
}

/**
 * `cox pr-review <links…>`: the cox-factory PR review. One review per link, checked against the
 * project's blueprint, PRODUCT.md, the PR's description and linked issues; waits and prints each draft.
 * Nothing is posted unless you pass `--post` (or later run `cox review post <id>`).
 */
export function registerPrReview(program: Command) {
  common(
    program
      .command('pr-review <prs...>')
      .description("review pull requests against this project's blueprint, product notes and the PR's own brief (PR links, owner/repo#n or #n); posts only with --post")
      .option('--bot <id>', 'which bot reviews (default: the Reviewer)')
      .option('--post', 'post each review to GitHub when it is ready, no questions (an AI approval is posted as a comment unless --event approve)')
      .option('--event <type>', 'with --post: comment | request-changes | approve (default: what the review suggests)')
      .option('--no-wait', 'start the reviews and return')
      .addHelpText('after', PR_REVIEW_HELP),
  ).action(
    run(async (prs: string[], o: Common & { bot?: string; wait?: boolean; post?: boolean; event?: string }) => {
      const explicit = o.event ? parseEvent(o.event) : undefined;
      if (o.post && o.wait === false) throw new Error('--post needs to wait for the review; drop --no-wait.');
      const client = await connect(o);
      const started: PrReview[] = [];
      for (const pr of prs) {
        const url = prUrl(pr, /^#?\d+$/.test(pr.trim()) ? originRepo() : null);
        started.push(await client.post<PrReview>('/reviews', { url, ...(o.bot ? { botId: o.bot } : {}) }));
        const s = started.at(-1)!;
        if (!o.json) {
          if (s.notice) console.error(`  ℹ ${s.notice}`);
          console.error(`  ${s.id} reviewing ${s.repo}#${s.number}…`);
        }
      }
      if (o.wait === false) return print(o, started, () => started.map((r) => `✔ ${r.id} started for ${r.repo}#${r.number}. Read it: cox review show ${r.id}`).join('\n'));
      const done: PrReviewDetail[] = [];
      for (const r of started) {
        // GET /reviews/:id returns { review, files }: poll the review inside it.
        let detail = await client.get<PrReviewDetail>(`/reviews/${enc(r.id)}`);
        while (isReviewRunning(detail.review.state)) {
          await new Promise((res) => setTimeout(res, 3000));
          detail = await client.get<PrReviewDetail>(`/reviews/${enc(r.id)}`);
        }
        done.push(detail);
      }
      const posted: string[] = [];
      if (o.post) {
        for (const d of done) {
          if (d.review.state !== 'ready') {
            posted.push(`✗ ${d.review.id} not posted: the review ${d.review.state}${d.review.error ? ` (${d.review.error})` : ''}.`);
            continue;
          }
          const event = autoPostEvent(d.review.suggestedEvent, explicit);
          const res = await client.post<PrReview>(`/reviews/${enc(d.review.id)}/post`, { event });
          const note = event !== d.review.suggestedEvent && !explicit ? ` (suggested ${d.review.suggestedEvent}; approve only with --event approve)` : '';
          posted.push(`✔ Posted ${event} to ${res.repo}#${res.number}${withPending(res)}${note}: ${res.url}`);
        }
      }
      const interactive = !o.post && !o.json && process.stdin.isTTY === true;
      print(o, o.post ? { reviews: done, posted } : done, () =>
        [
          ...done.map((d) => reviewDetailText(d)),
          '',
          o.post
            ? posted.join('\n')
            : interactive
              ? ''
              : [
                  '  Nothing was posted. Post it: cox review post <id> (uses the suggested verdict) · change it: cox review edit <id>',
                  '  Next time, post straight away: cox pr-review <pr> --post',
                ].join('\n'),
        ].join('\n\n'),
      );
      if (interactive) {
        const lines: string[] = [];
        for (const d of done) {
          if (d.review.state !== 'ready') continue;
          lines.push(await postInteractively(client, d.review));
        }
        if (lines.length) console.log(lines.join('\n'));
      }
    }),
  );
}

/** `cox review`: AI review of a pull request. Nothing is posted to GitHub until you say so. */
export function registerReview(program: Command) {
  const r = program
    .command('review')
    .enablePositionalOptions()
    .description('PR reviews: read, edit and post the drafts `cox pr-review` made')
    .addHelpText('after', PR_REVIEW_HELP);

  common(r.command('list').description('PR reviews')).action(
    run(async (o: Common) => {
      const list = await (await connect(o)).get<PrReview[]>('/reviews');
      print(o, list, () => reviewListText(list));
    }),
  );

  common(r.command('new <pr>').description('start a review (PR link, owner/repo#n, or a number in this clone)').option('--bot <id>', 'which bot reviews')).action(
    run(async (pr: string, o: Common & { bot?: string }) => {
      const url = prUrl(pr, /^#?\d+$/.test(pr.trim()) ? originRepo() : null);
      const rev = await (await connect(o)).post<PrReview>('/reviews', { url, ...(o.bot ? { botId: o.bot } : {}) });
      print(o, rev, () => `${rev.notice ? `ℹ ${rev.notice}\n` : ''}✔ Review ${rev.id} started for ${rev.repo}#${rev.number}. It posts nothing.\n  Read it when ready: cox review show ${rev.id}`);
    }),
  );

  common(r.command('show <id>').description('a review with its findings (id, prefix, PR number or owner/repo#n)').option('--diff', 'also print the diff')).action(
    run(async (id: string, o: Common & { diff?: boolean }) => {
      const client = await connect(o);
      const d = await client.get<PrReviewDetail>(`/reviews/${enc((await reviewOf(client, id)).id)}`);
      print(o, d, () => `${reviewDetailText(d)}${o.diff ? `\n\n${d.files.map((f) => `--- ${f.path} (+${f.additions} -${f.deletions})\n${f.diff}`).join('\n')}` : ''}`);
    }),
  );

  common(
    r
      .command('edit <id>')
      .description('change the draft before posting; with no flags, opens the whole draft in $EDITOR')
      .option('--summary <text>', 'replace the review body')
      .option('--summary-stdin', 'read the review body from stdin')
      .option('--event <type>', 'comment | request-changes | approve')
      .option('--add <spec>', 'add a finding: path:line:text (repeatable)', many)
      .option('--severity <s>', 'severity for --add: blocker | major | minor | nit', 'minor')
      .option('--set <n=text>', 'rewrite finding number n (repeatable)', many)
      .option('--drop <n>', 'delete finding number n or id prefix (repeatable)', many)
      .option('--note <text>', 'add a general note (repeatable)', many)
      .option('--clear-notes', 'delete all general notes'),
  ).action(
    run(async (id: string, o: Common & { summary?: string; summaryStdin?: boolean; event?: string; add?: string[]; severity: string; set?: string[]; drop?: string[]; note?: string[]; clearNotes?: boolean }) => {
      const client = await connect(o);
      const rev = await reviewOf(client, id);
      const flags = o.summary !== undefined || o.summaryStdin || o.event || o.add?.length || o.set?.length || o.drop?.length || o.note?.length || o.clearNotes;
      if (!flags) {
        if (process.stdin.isTTY !== true) throw new Error('Nothing to change. Pass flags (see --help), or run in a terminal to edit the whole draft in $EDITOR.');
        const res = await editInEditor(client, rev);
        return print(o, res, () => `  ${res.comments.length} findings, suggested ${res.suggestedEvent}. Post it: cox review post ${res.id}`);
      }
      const patch = applyEdits(rev, { ...o, ...(o.summaryStdin ? { summary: (await readStdin()).trim() } : {}) });
      const res = await client.patch<PrReview>(`/reviews/${enc(rev.id)}`, patch);
      print(o, res, () => `✔ Draft updated: ${res.comments.length} findings, suggested ${res.suggestedEvent}.`);
    }),
  );

  common(r.command('rerun <id>').description('run the review again').option('--allow-scripts', "let the PR's own scripts and tests run (needed for forks and other repos' PRs you trust)")).action(
    run(async (id: string, o: Common & { allowScripts?: boolean }) => {
      const client = await connect(o);
      const rev = await reviewOf(client, id);
      const res = await client.post<PrReview>(`/reviews/${enc(rev.id)}/rerun`, { allowScripts: o.allowScripts === true });
      print(o, res, () => `✔ Review ${res.id} is running again.`);
    }),
  );

  common(
    r
      .command('post <id>')
      .description('post the review to GitHub as you (visible to everyone on the PR)')
      .option('--event <type>', 'comment | request-changes | approve (default: what the review suggests; an approval needs --event approve)')
      .option('--yes', 'skip the confirmation'),
  ).action(
    run(async (id: string, o: Common & { event?: string; yes?: boolean }) => {
      const client = await connect(o);
      const rev = await reviewOf(client, id);
      const event = autoPostEvent(rev.suggestedEvent, o.event ? parseEvent(o.event) : undefined);
      if (!o.yes) {
        const ok = await confirm(`Post ${event} with ${rev.comments.length} findings to ${rev.repo}#${rev.number} on GitHub?`);
        if (!ok) throw new Error(process.stdin.isTTY === true ? 'Not posted.' : 'This posts to GitHub. Re-run with --yes to confirm.');
      }
      const res = await client.post<PrReview>(`/reviews/${enc(rev.id)}/post`, { event });
      print(o, res, () => `✔ Posted ${event} to ${res.repo}#${res.number}${withPending(res)}: ${res.url}`);
    }),
  );

  common(
    r
      .command('cleanup [id]')
      .description("remove a review's working copy of the PR (keeps the review); posting does this by itself")
      .option('--clones', "delete the cached clones of other repos' PRs (cloned again when needed)"),
  ).action(
    run(async (id: string | undefined, o: Common & { clones?: boolean }) => {
      const client = await connect(o);
      if (o.clones) {
        const res = await client.del<{ removed: string[]; kept: string[]; bytes: number }>('/review-clones');
        const mb = (res.bytes / 1024 / 1024).toFixed(1);
        return print(o, res, () =>
          [
            res.removed.length ? `✔ Deleted ${res.removed.length} clone(s), ${mb} MB: ${res.removed.join(', ')}` : '✔ No cached clones to delete.',
            res.kept.length ? `  Kept (a review is running): ${res.kept.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }
      if (!id) throw new Error('Name a review (cox review cleanup R-1) or pass --clones.');
      const rev = await reviewOf(client, id);
      await client.post(`/reviews/${enc(rev.id)}/cleanup`);
      print(o, { ok: true }, () => `✔ Cleaned up ${rev.id}.`);
    }),
  );

  common(r.command('remove <id>').alias('rm').description('delete a review from Cox (nothing changes on GitHub)')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const rev = await reviewOf(client, id);
      await client.del(`/reviews/${enc(rev.id)}`);
      print(o, { ok: true }, () => `✔ Removed ${rev.id}.`);
    }),
  );
}

interface Edits {
  summary?: string;
  event?: string;
  add?: string[];
  severity: string;
  set?: string[];
  drop?: string[];
  note?: string[];
  clearNotes?: boolean;
}

/** Turn edit flags into the PATCH body (comments are replaced as a whole list). Pure. */
export function applyEdits(rev: PrReview, e: Edits): { summary?: string; suggestedEvent?: PrReviewEvent; comments?: PrReviewComment[]; general?: string[] } {
  let comments = [...rev.comments];
  const at = (ref: string) => {
    const n = Number(ref);
    if (Number.isInteger(n) && n >= 1 && n <= comments.length) return n - 1;
    const i = comments.findIndex((c) => c.id.startsWith(ref));
    if (i < 0) throw new Error(`No finding "${ref}". Numbers run 1-${comments.length}.`);
    return i;
  };
  let touched = false;
  for (const spec of e.set ?? []) {
    const k = spec.indexOf('=');
    if (k < 1) throw new Error(`--set takes n=text (got "${spec}")`);
    const i = at(spec.slice(0, k));
    comments[i] = { ...comments[i]!, body: spec.slice(k + 1), author: 'human' };
    touched = true;
  }
  const dropped = new Set((e.drop ?? []).map(at));
  if (dropped.size) {
    comments = comments.filter((_, i) => !dropped.has(i));
    touched = true;
  }
  if (!['blocker', 'major', 'minor', 'nit'].includes(e.severity)) throw new Error('Severity must be blocker, major, minor or nit.');
  for (const spec of e.add ?? []) {
    const m = /^(.+?):(\d+):(.+)$/s.exec(spec);
    if (!m) throw new Error(`--add takes path:line:text (got "${spec}")`);
    comments.push({ id: `h${Date.now().toString(36)}${comments.length}`, path: m[1]!, line: Number(m[2]), side: 'RIGHT', body: m[3]!.trim(), severity: e.severity as PrReviewComment['severity'], author: 'human' });
    touched = true;
  }
  const general = e.clearNotes ? [] : e.note?.length ? [...rev.general, ...e.note] : undefined;
  const out = {
    ...(e.summary !== undefined ? { summary: e.summary } : {}),
    ...(e.event ? { suggestedEvent: parseEvent(e.event) } : {}),
    ...(touched ? { comments } : {}),
    ...(general ? { general } : {}),
  };
  if (!Object.keys(out).length) throw new Error('Nothing to change. See: cox review edit --help');
  return out;
}
