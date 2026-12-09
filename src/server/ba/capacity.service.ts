import { readJson, writeJson } from '../../core/fs/json.js';
import type { GithubItem, PersonCapacity, TeamCapacity, CapacityLoad } from '../../shared/types/index.js';
import type { GhClient } from '../integrations/github/gh-client.js';
import type { GithubProjectService } from '../integrations/github/github-project.service.js';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const PER_QUERY = 4;
/** Batches in flight at once. */
const PARALLEL = 3;
const MAX_PEOPLE = 40;
const CACHE_MS = 10 * 60_000;
const WINDOW_DAYS = 14;
/** Columns that mean "being worked on". */
const ACTIVE_COLUMN = /progress|doing|review|wip|develop|testing|qa/i;
/** Number fields that hold an estimate. */
const ESTIMATE_FIELD = /estimate|points|story ?points|size|effort/i;

export interface CapacityDeps {
  gh: GhClient;
  board: GithubProjectService;
  /** Repos linked to the project (owner/name), to find people and the org. */
  repos: () => string[];
  cacheFile: string;
  now?: () => number;
}

type SearchHit = { number?: number; title?: string; url?: string; isDraft?: boolean; repository?: { nameWithOwner: string } };
type Search = { issueCount: number; nodes?: (SearchHit | null)[] };
type UserRow = { name?: string | null; avatarUrl?: string } | null;

const LOAD_ORDER: Record<CapacityLoad, number> = { free: 0, light: 1, busy: 2, overloaded: 3 };
const sortPeople = (people: PersonCapacity[]) =>
  [...people].sort((a, b) => LOAD_ORDER[a.load] - LOAD_ORDER[b.load] || a.assignedOpen - b.assignedOpen || a.login.localeCompare(b.login));

/** Load from the numbers, with the reasons behind it (so people can disagree with it). */
export function loadOf(p: Pick<PersonCapacity, 'assignedOpen' | 'inProgress' | 'openPrs' | 'reviewRequests' | 'activity14d'>): { load: CapacityLoad; reasons: string[] } {
  const active = p.inProgress.length + p.openPrs;
  const reasons: string[] = [];
  if (p.inProgress.length) reasons.push(`${p.inProgress.length} in progress on this board`);
  if (p.openPrs) reasons.push(`${p.openPrs} open PR${p.openPrs === 1 ? '' : 's'}`);
  if (p.reviewRequests) reasons.push(`${p.reviewRequests} review${p.reviewRequests === 1 ? '' : 's'} waiting`);
  reasons.push(`${p.assignedOpen} open issue${p.assignedOpen === 1 ? '' : 's'} assigned across the org`);
  if (p.activity14d === 0) reasons.push(p.assignedOpen > 0 ? 'no activity in 14 days (away?)' : 'no activity in 14 days (inactive, or away?)');
  let load: CapacityLoad;
  // Active work (in-progress cards, open PRs) weighs most; old issues left assigned only count in bulk.
  if (p.assignedOpen === 0 && active === 0) load = 'free';
  else if (active <= 1 && p.assignedOpen <= 5 && p.reviewRequests <= 3) load = 'light';
  else if (active <= 3 && p.assignedOpen <= 15 && p.reviewRequests <= 10) load = 'busy';
  else load = 'overloaded';
  return { load, reasons };
}

/**
 * Who has work and who is free, from GitHub: for each person, open issues assigned across the
 * org, open PRs and review requests, recent activity, and what they have in progress on this
 * project's board. People are the board's assignees (the linked repos' people when no board is connected).
 */
export class CapacityService {
  constructor(private readonly deps: CapacityDeps) {}

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  /** The org (or user) whose repos count: the board's owner, else the first linked repo's owner. */
  owner(): { login: string; type: 'org' | 'user' } | null {
    const cfg = this.deps.board.config();
    if (cfg) return { login: cfg.owner, type: cfg.ownerType };
    const repo = this.deps.repos()[0];
    return repo ? { login: repo.split('/')[0]!, type: 'org' } : null;
  }

  private pending: Promise<TeamCapacity> | null = null;

  /**
   * Stale-while-revalidate: a cached result is returned at once (and refreshed in the background
   * when older than 10 minutes); with no cache, a quick board-only result (`partial: true`) comes
   * back while the GitHub searches run; call again for the full one. `wait` blocks for the full
   * result (CLI, bot tool, tests).
   */
  async team({ refresh = false, wait = false } = {}): Promise<TeamCapacity> {
    const cached = readJson<TeamCapacity | null>(this.deps.cacheFile, null);
    const fresh = cached && this.now() - Date.parse(cached.fetchedAt) < CACHE_MS;
    if (cached && fresh && !refresh) return cached;
    const full = (this.pending ??= this.compute().finally(() => (this.pending = null)));
    if (wait) return full;
    if (cached && !refresh) {
      full.catch(() => {});
      return { ...cached, refreshing: true };
    }
    // Nothing cached (or a refresh was asked): answer with what the board knows, fill in later.
    full.catch(() => {});
    const quick = await Promise.race([full, new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
    return quick ?? (await this.boardOnly());
  }

  /** People and their cards from the board alone (no GitHub searches): instant, marked partial. */
  private async boardOnly(): Promise<TeamCapacity> {
    const owner = this.owner();
    if (!owner) throw new Error('Link a GitHub board or repo to this project first (Settings → Links).');
    const items = this.deps.board.config() ? (await this.deps.board.board()).items : [];
    const logins = await this.people(items);
    const scope = owner.type === 'org' ? `org:${owner.login}` : `user:${owner.login}`;
    const people = logins.map((login) => this.person(login, {}, 0, items));
    return { owner: owner.login, scope, windowDays: WINDOW_DAYS, people: sortPeople(people), fetchedAt: new Date(this.now()).toISOString(), partial: true };
  }

  private async compute(): Promise<TeamCapacity> {
    const owner = this.owner();
    if (!owner) throw new Error('Link a GitHub board or repo to this project first (Settings → Links).');
    if (!LOGIN.test(owner.login)) throw new Error(`Unexpected GitHub owner "${owner.login}".`);

    const items = this.deps.board.config() ? (await this.deps.board.board()).items : [];
    const logins = await this.people(items);
    const to = new Date(this.now());
    const from = new Date(this.now() - WINDOW_DAYS * 86_400_000);
    const scope = owner.type === 'org' ? `org:${owner.login}` : `user:${owner.login}`;
    const vars = { from: from.toISOString(), to: to.toISOString() };
    const batches: string[][] = [];
    for (let i = 0; i < logins.length; i += PER_QUERY) batches.push(logins.slice(i, i + PER_QUERY));
    // A few GitHub calls at once: much faster than one after another, gentle on rate limits.
    const people: PersonCapacity[] = [];
    for (let i = 0; i < batches.length; i += PARALLEL) {
      const done = await Promise.all(batches.slice(i, i + PARALLEL).map((b) => this.batch(b, scope, vars, items)));
      people.push(...done.flat());
    }
    const out: TeamCapacity = { owner: owner.login, scope, windowDays: WINDOW_DAYS, people: sortPeople(people), fetchedAt: to.toISOString() };
    writeJson(this.deps.cacheFile, out);
    return out;
  }

  /** One GraphQL call for a few people; GitHub times out (502) on heavy searches, so a failing batch is split. */
  private async batch(batch: string[], scope: string, vars: { from: string; to: string }, items: GithubItem[]): Promise<PersonCapacity[]> {
    const q = batch
      .map(
        (login, k) => `
  p${k}_issues: search(query: "is:open is:issue assignee:${login} ${scope}", type: ISSUE, first: 20) { issueCount nodes { ... on Issue { number title url repository { nameWithOwner } } } }
  p${k}_prs: search(query: "is:open is:pr author:${login} ${scope}", type: ISSUE, first: 20) { issueCount nodes { ... on PullRequest { number title url isDraft repository { nameWithOwner } } } }
  p${k}_reviews: search(query: "is:open is:pr review-requested:${login} ${scope}", type: ISSUE, first: 1) { issueCount }
  p${k}_active: search(query: "involves:${login} ${scope} updated:>=${vars.from.slice(0, 10)}", type: ISSUE, first: 1) { issueCount }
  p${k}_merged: search(query: "is:pr is:merged author:${login} ${scope} merged:>=${vars.from.slice(0, 10)}", type: ISSUE, first: 1) { issueCount }
  p${k}_user: user(login: "${login}") { name avatarUrl }`,
      )
      .join('\n');
    try {
      const res = await this.deps.gh.graphql<Record<string, Search | UserRow>>(`query {${q}\n}`);
      return batch.map((login, k) => this.person(login, res, k, items));
    } catch (err) {
      if (batch.length > 1 && /502|504|timeout|timed out|something went wrong/i.test((err as Error).message)) {
        const half = Math.ceil(batch.length / 2);
        return [...(await this.batch(batch.slice(0, half), scope, vars, items)), ...(await this.batch(batch.slice(half), scope, vars, items))];
      }
      throw err;
    }
  }

  private person(login: string, res: Record<string, Search | UserRow>, k: number, items: GithubItem[]): PersonCapacity {
    const issues = res[`p${k}_issues`] as Search | undefined;
    const prs = res[`p${k}_prs`] as Search | undefined;
    const reviews = res[`p${k}_reviews`] as Search | undefined;
    const user = res[`p${k}_user`] as UserRow | undefined;
    // Issues and PRs they touched lately (contribution counts leave out private org work).
    const active = (res[`p${k}_active`] as Search | undefined)?.issueCount ?? 0;
    const merged = (res[`p${k}_merged`] as Search | undefined)?.issueCount ?? 0;
    const cfg = this.deps.board.config();
    const activeCols = new Set((cfg?.columns ?? []).filter((col) => ACTIVE_COLUMN.test(col.name)).map((col) => col.id));
    const estimateField = cfg?.fields?.find((f) => f.type === 'NUMBER' && ESTIMATE_FIELD.test(f.name));
    const mine = items.filter((i) => i.state !== 'CLOSED' && i.state !== 'MERGED' && i.assignees.some((a) => a.login.toLowerCase() === login.toLowerCase()));
    const inProgress = mine.filter((i) => i.statusId && activeCols.has(i.statusId));
    const ref = (i: GithubItem) => ({ id: i.id, title: i.title, ...(i.url ? { url: i.url } : {}), ref: i.repo && i.number ? `${i.repo}#${i.number}` : i.title });
    const base = {
      login,
      ...(user?.name ? { name: user.name } : {}),
      avatarUrl: user?.avatarUrl ?? `https://github.com/${login}.png`,
      assignedOpen: issues?.issueCount ?? 0,
      openPrs: (prs?.nodes ?? []).filter((n) => n && !n.isDraft).length,
      reviewRequests: reviews?.issueCount ?? 0,
      activity14d: active,
      mergedPrs14d: merged,
      onBoard: mine.map(ref),
      inProgress: inProgress.map(ref),
      ...(estimateField ? { estimateOnBoard: mine.reduce((n, i) => n + (i.fields?.[estimateField.id]?.number ?? 0), 0) } : {}),
      elsewhere: (issues?.nodes ?? [])
        .filter((n): n is SearchHit => !!n?.url && !items.some((i) => i.url === n.url))
        .slice(0, 10)
        .map((n) => ({ ref: `${n.repository?.nameWithOwner}#${n.number}`, title: n.title ?? '', url: n.url! })),
    };
    return { ...base, ...loadOf(base) };
  }

  /**
   * The team is whoever works on the board: everyone assigned to a card. Without a board, the
   * linked repos' assignable users (capped).
   */
  private async people(items: GithubItem[]): Promise<string[]> {
    const set = new Map<string, string>();
    for (const i of items) for (const a of i.assignees) set.set(a.login.toLowerCase(), a.login);
    if (!set.size && !this.deps.board.config()) {
      for (const repo of this.deps.repos().slice(0, 5)) {
        const [owner, name] = repo.split('/');
        if (!owner || !name) continue;
        try {
          const res = await this.deps.gh.graphql<{ repository: { assignableUsers: { nodes: { login: string }[] } } | null }>(
            `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { assignableUsers(first: 100) { nodes { login } } } }`,
            { owner, name },
          );
          for (const u of res.repository?.assignableUsers.nodes ?? []) set.set(u.login.toLowerCase(), u.login);
        } catch {
          // A repo we can't read just adds no one.
        }
      }
    }
    return [...set.values()].filter((l) => LOGIN.test(l) && !/\[bot\]$/.test(l)).slice(0, MAX_PEOPLE);
  }
}
