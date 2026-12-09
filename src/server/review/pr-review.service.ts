import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ActorType, AuditKind } from '../../shared/enums.js';
import type { Bot, PrReview, PrReviewComment, PrReviewDetail, PrReviewEvent, PrReviewFile } from '../../shared/types/index.js';
import { readJson, writeJson } from '../../core/fs/json.js';
import type { NewAuditEntry } from '../services/audit.service.js';
import { wrapUntrusted } from '../security/injection.js';
import { resolveLead } from '../workflow/roles.js';
import { BLUEPRINT_DIR, blueprintContext, loadBlueprint, rulesOf } from '../../core/blueprint/blueprint.js';
import { commentableLines, splitDiff } from './diff.js';

const DIFF_PROMPT_MAX = 80_000;
const PR_FIELDS = 'number,title,author,headRefName,baseRefName,headRefOid,isCrossRepository,url,additions,deletions,changedFiles,body';
const FILE_DIFF_MAX = 60_000;
const MAX_COMMENTS = 30;
const EVENTS: PrReviewEvent[] = ['COMMENT', 'REQUEST_CHANGES', 'APPROVE'];
const SEVERITIES = ['blocker', 'major', 'minor', 'nit'] as const;

export interface Exec {
  (cmd: string, args: string[], opts: { cwd: string; input?: string }): Promise<{ code: number; stdout: string; stderr: string }>;
}

export interface PrReviewDeps {
  root: string;
  /** `runs/reviews.json` and `runs/reviews/<id>.diff`. */
  file: string;
  diffDir: string;
  /** Where review checkouts go (outside the repo, next to goal worktrees). */
  worktreeDir: string;
  /** Where clones of other repos' PRs are cached (default: `<worktreeDir>/clones`). */
  cloneDir?: string;
  bots: () => Bot[];
  /** Run a bot in a folder and get its final answer. */
  dispatch: (botId: string, text: string, opts: { cwd: string }) => Promise<{ ok: boolean; text: string }>;
  /** Make every shell command of this bot ask (untrusted fork PRs); null lifts it. */
  strict: (botId: string, reason: string | null) => void;
  audit: (e: NewAuditEntry) => void;
  changed?: () => void;
  exec?: Exec;
  now?: () => Date;
  /** Workspaces: the other repos (id and folder); a PR in any of them can be reviewed. */
  repos?: () => { id: string; root: string }[];
}

interface Store {
  reviews: PrReview[];
}

/** The default branch's blueprint for a review: prompt block, rule checks to run, whether the PR edits the rules. */
export interface BaseRules {
  context: string;
  checks: { cmd: string; ids: string[] }[];
  changesRules: boolean;
  /** Branch the rules came from (the repo's default branch, else the PR base); null when it could not be fetched. */
  from: string | null;
  /** True when `from` is the repo's default branch, false when that was unknown and the PR base was used. */
  fromDefault?: boolean;
}

/** "https://github.com/o/r/pull/12", "o/r#12", "#12" or "12" (this repo). */
export function parsePrRef(input: string): { repo?: string; number: number } {
  const s = input.trim();
  let m = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/i.exec(s);
  if (m) return { repo: m[1]!.replace(/\.git$/, ''), number: Number(m[2]) };
  m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(s);
  if (m) return { repo: m[1]!, number: Number(m[2]) };
  m = /^#?(\d+)$/.exec(s);
  if (m) return { number: Number(m[1]) };
  throw new Error('Paste a pull request link, like https://github.com/owner/repo/pull/12.');
}

/**
 * PR review from a link: check the PR out in its own folder, let the Reviewer draft comments,
 * show them for editing, and post to GitHub only when the human clicks Post.
 */
export class PrReviewService {
  private store: Store;

  constructor(private readonly deps: PrReviewDeps) {
    this.store = readJson<Store>(deps.file, { reviews: [] });
    // A server restart interrupts runs: they become failed, never stuck.
    for (const r of this.store.reviews) if (r.state === 'preparing' || r.state === 'reviewing') Object.assign(r, { state: 'failed', error: 'Cox restarted during the review. Run it again.' });
  }

  private now() {
    return (this.deps.now?.() ?? new Date()).toISOString();
  }

  private exec(cmd: string, args: string[], opts: { cwd: string; input?: string }) {
    return (this.deps.exec ?? execCmd)(cmd, args, opts);
  }

  private async must(cmd: string, args: string[], cwd: string, input?: string) {
    const out = await this.exec(cmd, args, { cwd, ...(input !== undefined ? { input } : {}) });
    if (out.code !== 0) throw new Error(ghError(out.stderr, out.stdout) || `${cmd} ${args[0]} failed`);
    return out.stdout;
  }

  list(): PrReview[] {
    return [...this.store.reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): PrReview {
    const r = this.store.reviews.find((x) => x.id === id);
    if (!r) throw new Error(`No review ${id}.`);
    return r;
  }

  detail(id: string): PrReviewDetail {
    const review = this.get(id);
    const diff = fs.existsSync(this.diffFile(id)) ? fs.readFileSync(this.diffFile(id), 'utf8') : '';
    const files: PrReviewFile[] = splitDiff(diff).map((f) => ({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      diff: f.diff.length > FILE_DIFF_MAX ? f.diff.slice(0, FILE_DIFF_MAX) : f.diff,
      truncated: f.diff.length > FILE_DIFF_MAX,
    }));
    return { review, files };
  }

  private diffFile(id: string) {
    return path.join(this.deps.diffDir, `${id}.diff`);
  }

  private set(id: string, patch: Partial<PrReview>): PrReview {
    const r = this.get(id);
    Object.assign(r, patch, { updatedAt: this.now() });
    this.save();
    this.deps.changed?.();
    return r;
  }

  private save() {
    writeJson(this.deps.file, { reviews: this.store.reviews.slice(-100) });
  }

  private reviewer(botId?: string): Bot {
    const bots = this.deps.bots();
    const bot = botId
      ? bots.find((b) => b.id === botId)
      : (bots.find((b) => b.role.toLowerCase() === 'reviewer') ?? bots.find((b) => /review/i.test(b.id) && !/security/i.test(b.id)) ?? resolveLead(bots));
    if (!bot) throw new Error(botId ? `Unknown bot "${botId}".` : 'No Reviewer bot found.');
    return bot;
  }

  /** owner/name of a repo's GitHub remote (this project's by default). */
  private async originRepo(root = this.deps.root): Promise<string | undefined> {
    const out = await this.exec('git', ['remote', 'get-url', 'origin'], { cwd: root });
    return /github\.com[/:]([^/]+\/[^/.\s]+?)(?:\.git)?\s*$/.exec(out.stdout.trim())?.[1];
  }

  /** The local folder a review works in: its cached clone, its workspace repo's, else this project's. */
  private rootOf(r: Pick<PrReview, 'workspaceRepo' | 'externalClone'>): string {
    if (r.externalClone) return r.externalClone;
    if (!r.workspaceRepo) return this.deps.root;
    const repo = this.deps.repos?.().find((x) => x.id === r.workspaceRepo);
    if (!repo) throw new Error(`Repo ${r.workspaceRepo} isn't in this workspace any more.`);
    return repo.root;
  }

  /** Start reviewing a PR. Returns at once; the review fills in as the bot works. */
  async start(input: { url: string; botId?: string; by: string }): Promise<PrReview> {
    const ref = parsePrRef(input.url);
    const origin = await this.originRepo();
    const repo = ref.repo ?? origin;
    if (!repo) throw new Error('This repo has no GitHub remote; paste the full PR link.');
    // In a workspace, a PR in any of its repos can be reviewed (checked out in that repo).
    let workspaceRepo: { id: string; root: string } | undefined;
    if (repo.toLowerCase() !== origin?.toLowerCase()) {
      for (const r of this.deps.repos?.() ?? []) {
        if ((await this.originRepo(r.root))?.toLowerCase() === repo.toLowerCase()) {
          workspaceRepo = r;
          break;
        }
      }
    }
    // Neither this project nor a workspace repo: review it in a cached clone of that repo.
    const externalClone = !workspaceRepo && repo.toLowerCase() !== origin?.toLowerCase() ? this.clonePath(repo) : undefined;
    const bot = this.reviewer(input.botId);
    const busy = this.store.reviews.find((r) => r.repo === repo && r.number === ref.number && (r.state === 'preparing' || r.state === 'reviewing'));
    if (busy) throw new Error(`#${ref.number} is already being reviewed.`);

    const viewArgs = (fields: string) => ['pr', 'view', String(ref.number), '-R', repo, '--json', fields];
    const cwd = workspaceRepo?.root ?? this.deps.root;
    const rulesBranch = await this.defaultBranch(repo, cwd);
    // closingIssuesReferences needs a newer gh; older ones (e.g. 2.69) reject the whole call, so ask again without it.
    let metaRaw: string;
    const first = await this.exec('gh', viewArgs(`${PR_FIELDS},closingIssuesReferences`), { cwd });
    if (first.code === 0) metaRaw = first.stdout;
    else if (/Unknown JSON field/i.test(first.stderr)) metaRaw = await this.must('gh', viewArgs(PR_FIELDS), cwd);
    else throw new Error(ghError(first.stderr, first.stdout) || 'gh pr view failed');
    const meta = JSON.parse(metaRaw) as {
      number: number;
      title: string;
      author?: { login: string };
      headRefName: string;
      baseRefName: string;
      headRefOid: string;
      isCrossRepository: boolean;
      url: string;
      additions: number;
      deletions: number;
      changedFiles: number;
      body: string;
      closingIssuesReferences?: { number: number; url?: string }[];
    };
    const untrusted = meta.isCrossRepository || !!externalClone;
    const notice = externalClone
      ? `${repo} isn't this project${origin ? ` (${origin})` : ''}, so Cox reviews it in a cached clone of ${repo} (${externalClone}), by ${repo}'s own blueprint rules from ${rulesBranch ? `its default branch \`${rulesBranch}\`` : `the PR base \`${meta.baseRefName}\``}. Its scripts and tests run only if you allow them.`
      : undefined;
    const issues = (meta.closingIssuesReferences ?? []).map((i) => `#${i.number}${i.url ? ` (${i.url})` : ''}`);
    const id = `R-${this.store.reviews.reduce((n, r) => Math.max(n, Number(r.id.slice(2)) || 0), 0) + 1}`;
    const now = this.now();
    const review: PrReview = {
      id,
      url: meta.url,
      repo,
      ...(workspaceRepo ? { workspaceRepo: workspaceRepo.id } : {}),
      ...(externalClone ? { externalClone } : {}),
      ...(rulesBranch ? { rulesBranch } : {}),
      ...(notice ? { notice } : {}),
      number: meta.number,
      title: meta.title,
      author: meta.author?.login ?? 'unknown',
      headRef: meta.headRefName,
      baseRef: meta.baseRefName,
      headSha: meta.headRefOid,
      description: [(meta.body ?? '').slice(0, 20_000), issues.length ? `\n\nCloses ${issues.join(', ')}` : ''].join(''),
      fork: meta.isCrossRepository,
      allowScripts: !untrusted,
      state: 'preparing',
      botId: bot.id,
      additions: meta.additions,
      deletions: meta.deletions,
      changedFiles: meta.changedFiles,
      summary: '',
      suggestedEvent: 'COMMENT',
      comments: [],
      general: [],
      createdAt: now,
      updatedAt: now,
    };
    this.store.reviews.push(review);
    this.save();
    this.deps.audit({ kind: AuditKind.Intake, actor: { type: ActorType.Human, name: input.by }, summary: `Started a review of ${repo}#${meta.number}`, botId: bot.id, detail: { review: id, fork: meta.isCrossRepository, ...(externalClone ? { external: true } : {}) } });
    this.deps.changed?.();
    void this.run(id);
    return review;
  }

  /** Where another repo's PRs are reviewed: one cached clone per repo, outside this project. */
  private clonePath(repo: string): string {
    return path.join(this.deps.cloneDir ?? path.join(this.deps.worktreeDir, 'clones'), repo.toLowerCase().replace('/', '__'));
  }

  private cloning = new Map<string, Promise<void>>();

  /** Make sure the cached clone of `repo` exists (a partial clone: blobs come on demand). One clone at a time per repo. */
  private ensureClone(repo: string, dir: string): Promise<void> {
    const key = dir;
    const busy = this.cloning.get(key);
    if (busy) return busy;
    const job = (async () => {
      if (fs.existsSync(path.join(dir, '.git'))) {
        if ((await this.originRepo(dir))?.toLowerCase() === repo.toLowerCase()) return;
        fs.rmSync(dir, { recursive: true, force: true });
      }
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      const out = await this.exec('gh', ['repo', 'clone', repo, dir, '--', '--filter=blob:none', '--quiet'], { cwd: path.dirname(dir) });
      if (out.code !== 0) {
        fs.rmSync(dir, { recursive: true, force: true });
        throw new Error(`Couldn't clone ${repo}: ${ghError(out.stderr, out.stdout) || 'gh repo clone failed'}. Check you can see it: gh repo view ${repo}`);
      }
    })().finally(() => this.cloning.delete(key));
    this.cloning.set(key, job);
    return job;
  }

  /** The repo's default branch (usually `main`), or undefined when gh can't tell. */
  private async defaultBranch(repo: string, cwd: string): Promise<string | undefined> {
    const out = await this.exec('gh', ['repo', 'view', repo, '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name'], { cwd });
    const name = out.code === 0 ? out.stdout.trim() : '';
    return name || undefined;
  }

  /**
   * The rules the PR is judged by come from the repo's default branch (where the team merges rule
   * changes), whatever branch the PR targets, and never from the PR itself: a PR that loosens a
   * blueprint rule must not pass review because of that change. When the default branch is unknown
   * the PR base is used. The checkout's `.cox/blueprint` is replaced by that copy (the proposed rule
   * change stays visible in the diff).
   */
  private async baseRules(dir: string, r: PrReview, diff: string): Promise<BaseRules> {
    const changesRules = diff.split('\n').some((l) => l.startsWith('diff --git ') && l.includes(` a/${BLUEPRINT_DIR}/`));
    const branch = r.rulesBranch ?? r.baseRef;
    const fromDefault = !!r.rulesBranch;
    const fetched = await this.exec('git', ['fetch', '--quiet', 'origin', branch], { cwd: dir });
    const sha = fetched.code === 0 ? (await this.exec('git', ['rev-parse', 'FETCH_HEAD'], { cwd: dir })).stdout.trim() : '';
    if (!sha) {
      fs.rmSync(path.join(dir, BLUEPRINT_DIR), { recursive: true, force: true });
      return { context: '', checks: [], changesRules, from: null };
    }
    fs.rmSync(path.join(dir, BLUEPRINT_DIR), { recursive: true, force: true });
    // Fails when that branch has no blueprint: then there are no project rules to apply.
    await this.exec('git', ['checkout', sha, '--', BLUEPRINT_DIR], { cwd: dir });
    const bp = loadBlueprint(dir);
    if (!bp) return { context: '', checks: [], changesRules, from: branch, fromDefault };
    const checks = new Map<string, string[]>();
    for (const rule of rulesOf(bp)) if (typeof rule.check === 'string' && rule.check.trim()) checks.set(rule.check.trim(), [...(checks.get(rule.check.trim()) ?? []), rule.id]);
    return { context: blueprintContext(bp), checks: [...checks].map(([cmd, ids]) => ({ cmd, ids })), changesRules, from: branch, fromDefault };
  }

  private strictRuns = new Map<string, Map<string, string>>();

  /** Strictness is per bot, so it holds while any of the bot's review runs needs it. */
  private setStrict(botId: string, reviewId: string, reason: string | null) {
    const runs = this.strictRuns.get(botId) ?? new Map<string, string>();
    if (reason) runs.set(reviewId, reason);
    else runs.delete(reviewId);
    if (runs.size) this.strictRuns.set(botId, runs);
    else this.strictRuns.delete(botId);
    this.deps.strict(botId, runs.values().next().value ?? null);
  }

  /** Run (or re-run) the bot on a prepared PR. */
  private async run(id: string) {
    try {
      const r = this.get(id);
      if (r.externalClone) await this.ensureClone(r.repo, r.externalClone);
      const root = this.rootOf(r);
      const name = r.externalClone ? r.repo.toLowerCase().replace('/', '__') : r.workspaceRepo;
      const dir = path.join(this.deps.worktreeDir, name ? `pr-${name}-${r.number}` : `pr-${r.number}`);
      // Fresh checkout every time: the PR may have new commits.
      if (fs.existsSync(dir)) await this.exec('git', ['worktree', 'remove', '--force', dir], { cwd: root });
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      await this.must('git', ['worktree', 'add', '--detach', dir, 'HEAD'], root);
      await this.must('gh', ['pr', 'checkout', String(r.number), '-R', r.repo, '--detach', '--force'], dir);
      const diff = await this.must('gh', ['pr', 'diff', String(r.number), '-R', r.repo], dir);
      fs.mkdirSync(this.deps.diffDir, { recursive: true });
      fs.writeFileSync(this.diffFile(id), diff);
      const rules = await this.baseRules(dir, r, diff);
      this.set(id, { worktree: dir, state: 'reviewing', error: undefined });

      const strictReason = r.allowScripts
        ? null
        : r.externalClone
          ? `${r.repo}#${r.number} is in another repo: its scripts and tests run only if you allow each command.`
          : r.fork
            ? `${r.repo}#${r.number} comes from a fork: its scripts and tests run only if you allow each command.`
            : null;
      this.setStrict(r.botId, id, strictReason);
      let out: { ok: boolean; text: string };
      try {
        out = await this.deps.dispatch(r.botId, reviewPrompt(r, r.description ?? '', diff, rules), { cwd: dir });
      } finally {
        this.setStrict(r.botId, id, null);
      }
      if (!out.ok) throw new Error(out.text || 'The review run failed.');
      const draft = parseDraft(out.text, diff);
      this.set(id, { state: 'ready', summary: draft.summary, suggestedEvent: draft.event, comments: draft.comments, general: draft.general });
    } catch (err) {
      this.set(id, { state: 'failed', error: (err as Error).message });
    }
  }

  /** Re-run the review, optionally allowing a fork's scripts (an explicit human decision, audited). */
  rerun(id: string, opts: { allowScripts?: boolean; by: string }): PrReview {
    const r = this.get(id);
    if (r.state === 'preparing' || r.state === 'reviewing') throw new Error(`${id} is still running.`);
    if (opts.allowScripts && (r.fork || r.externalClone) && !r.allowScripts) {
      this.deps.audit({ kind: AuditKind.Approval, actor: { type: ActorType.Human, name: opts.by }, summary: `Allowed running scripts from ${r.externalClone ? 'other-repo' : 'fork'} PR ${r.repo}#${r.number}`, decision: 'allowed' });
    }
    const updated = this.set(id, { state: 'preparing', ...(opts.allowScripts ? { allowScripts: true } : {}), error: undefined });
    void this.run(id);
    return updated;
  }

  /** Edit the draft: summary, event, comments (add/edit/remove). */
  update(id: string, patch: { summary?: string; suggestedEvent?: PrReviewEvent; comments?: PrReviewComment[]; general?: string[] }): PrReview {
    const r = this.get(id);
    if (r.state === 'posted') throw new Error('This review was already posted.');
    const next: Partial<PrReview> = {};
    if (patch.summary !== undefined) next.summary = String(patch.summary).slice(0, 20_000);
    if (patch.suggestedEvent !== undefined) {
      if (!EVENTS.includes(patch.suggestedEvent)) throw new Error('Unknown review type.');
      next.suggestedEvent = patch.suggestedEvent;
    }
    if (patch.general !== undefined) next.general = patch.general.map(String).filter((g) => g.trim()).slice(0, 50);
    if (patch.comments !== undefined) {
      const diff = fs.existsSync(this.diffFile(id)) ? fs.readFileSync(this.diffFile(id), 'utf8') : '';
      const ok = commentableLines(diff);
      next.comments = patch.comments.slice(0, 100).map((c) => {
        const side = c.side === 'LEFT' ? 'LEFT' : 'RIGHT';
        const line = Number(c.line);
        if (!ok.has(`${c.path}:${side}:${line}`)) throw new Error(`${c.path} line ${line} isn't part of the diff, so GitHub can't attach a comment there.`);
        const body = String(c.body ?? '').trim();
        if (!body) throw new Error('A comment is empty.');
        return { id: c.id || randomUUID(), path: c.path, line, side, body: body.slice(0, 8000), severity: SEVERITIES.includes(c.severity) ? c.severity : 'minor', author: c.author === 'bot' ? 'bot' : 'human' };
      });
    }
    return this.set(id, next);
  }

  /** Post the review to GitHub. Only ever called from the human's click. */
  async post(id: string, input: { event: PrReviewEvent; by: string }): Promise<PrReview> {
    const r = this.get(id);
    if (this.posting.has(id)) throw new Error('Already posting.');
    if (r.state !== 'ready') throw new Error(r.state === 'posted' ? 'Already posted.' : 'The review isn’t ready yet.');
    if (!EVENTS.includes(input.event)) throw new Error('Unknown review type.');
    this.posting.add(id);
    try {
      return await this.submit(id, r, input);
    } finally {
      this.posting.delete(id);
    }
  }

  private posting = new Set<string>();

  private async submit(id: string, r: PrReview, input: { event: PrReviewEvent; by: string }): Promise<PrReview> {
    const body = [r.summary.trim(), ...(r.general.length ? ['', '**Other notes**', ...r.general.map((g) => `- ${g}`)] : []), '', '_Drafted with Cox, reviewed by a human before posting._']
      .join('\n')
      .trim();
    if (input.event !== 'APPROVE' && !body && !r.comments.length) throw new Error('Write a summary or at least one comment.');
    const payload = {
      commit_id: r.headSha,
      event: input.event,
      body,
      comments: r.comments.map((c) => ({ path: c.path, line: c.line, side: c.side, body: c.severity === 'nit' ? `nit: ${c.body}` : c.body })),
    };
    // GitHub allows one pending (unsubmitted) review per person per PR and answers a second POST with a
    // bare 422. A pending review is only visible to its author, so a PENDING one here is the human's own
    // draft: add Cox's findings to it and submit them together, so their own comments go out too.
    // gh only needs a folder to run in (the repo is in the API path); a deleted clone falls back to this project.
    const root = r.externalClone && !fs.existsSync(r.externalClone) ? this.deps.root : this.rootOf(r);
    const found = await this.exec('gh', ['api', `repos/${r.repo}/pulls/${r.number}/reviews`, '--paginate', '--jq', '.[] | select(.state=="PENDING") | {id, node_id, body}'], { cwd: root });
    const pending = found.code === 0 ? parsePending(found.stdout) : null;
    let merged: number | undefined;
    if (pending) {
      const theirs = await this.exec('gh', ['api', `repos/${r.repo}/pulls/${r.number}/reviews/${pending.id}/comments`, '--paginate', '--jq', 'length'], { cwd: root });
      merged = theirs.code === 0 ? theirs.stdout.split('\n').reduce((n, l) => n + (Number(l) || 0), 0) : 0;
      for (const c of payload.comments) {
        await this.must(
          'gh',
          ['api', 'graphql', '-f', `query=${ADD_THREAD}`, '-f', `review=${pending.node_id}`, '-f', `path=${c.path}`, '-F', `line=${c.line}`, '-f', `side=${c.side}`, '-f', `body=${c.body}`],
          root,
        );
      }
      const joined = [pending.body?.trim(), body].filter(Boolean).join('\n\n');
      await this.must('gh', ['api', '--method', 'POST', `repos/${r.repo}/pulls/${r.number}/reviews/${pending.id}/events`, '--input', '-'], root, JSON.stringify({ event: input.event, body: joined }));
    } else {
      await this.must('gh', ['api', '--method', 'POST', `repos/${r.repo}/pulls/${r.number}/reviews`, '--input', '-'], root, JSON.stringify(payload));
    }
    this.deps.audit({
      kind: AuditKind.GithubWrite,
      actor: { type: ActorType.Human, name: input.by },
      summary: `Posted a ${input.event.toLowerCase().replace('_', ' ')} review on ${r.repo}#${r.number} (${r.comments.length} comments${merged !== undefined ? `, added to the human's pending review with ${merged} of their own` : ''})`,
      botId: r.botId,
      decision: 'allowed',
      detail: { review: id, url: r.url },
    });
    this.set(id, { state: 'posted', postedAt: this.now(), postedEvent: input.event, postedBy: input.by, ...(merged !== undefined ? { postedWithPending: merged } : {}) });
    // Posted: nothing reads the PR checkout again (a re-review makes a fresh one). A cached clone stays for the next review.
    await this.removeWorktree(this.get(id)).catch(() => undefined);
    return this.set(id, { worktree: undefined });
  }

  private async removeWorktree(r: PrReview) {
    if (!r.worktree || !fs.existsSync(r.worktree)) return;
    const root = this.rootOf(r);
    if (fs.existsSync(root)) await this.exec('git', ['worktree', 'remove', '--force', r.worktree], { cwd: root });
    fs.rmSync(r.worktree, { recursive: true, force: true });
  }

  /** Remove the review's checkout folder (the record stays). */
  async cleanup(id: string): Promise<PrReview> {
    const r = this.get(id);
    if (r.state === 'preparing' || r.state === 'reviewing') throw new Error(`${id} is still running.`);
    await this.removeWorktree(r);
    return this.set(id, { worktree: undefined });
  }

  /**
   * Delete the cached clones of other repos (and the review checkouts made from them). A clone a
   * running review uses is kept. A later review or re-review of that repo clones it again.
   */
  async cleanupClones(): Promise<{ removed: string[]; kept: string[]; bytes: number }> {
    const base = this.deps.cloneDir ?? path.join(this.deps.worktreeDir, 'clones');
    const removed: string[] = [];
    const kept: string[] = [];
    let bytes = 0;
    if (!fs.existsSync(base)) return { removed, kept, bytes };
    for (const name of fs.readdirSync(base)) {
      const dir = path.join(base, name);
      const users = this.store.reviews.filter((r) => r.externalClone === dir);
      const repo = users[0]?.repo ?? name.replace('__', '/');
      if (users.some((r) => r.state === 'preparing' || r.state === 'reviewing') || this.cloning.has(dir)) {
        kept.push(repo);
        continue;
      }
      for (const r of users) {
        await this.removeWorktree(r).catch(() => undefined);
        if (r.worktree) this.set(r.id, { worktree: undefined });
      }
      bytes += dirSize(dir);
      fs.rmSync(dir, { recursive: true, force: true });
      removed.push(repo);
    }
    return { removed, kept, bytes };
  }

  remove(id: string) {
    const r = this.get(id);
    if (r.state === 'preparing' || r.state === 'reviewing') throw new Error(`${id} is still running.`);
    this.store.reviews = this.store.reviews.filter((x) => x.id !== id);
    fs.rmSync(this.diffFile(id), { force: true });
    this.save();
    this.deps.changed?.();
  }
}

/** Bytes on disk under a folder (symlinks not followed). */
function dirSize(dir: string): number {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += dirSize(p);
    else if (e.isFile()) total += fs.statSync(p).size;
  }
  return total;
}

const oneLine = (s: string) => String(s ?? '').replace(/\s+/g, ' ').trim();

function reviewPrompt(r: PrReview, description: string, diff: string, rules: BaseRules = { context: '', checks: [], changesRules: false, from: null }): string {
  const cut = diff.length > DIFF_PROMPT_MAX;
  const shown = cut ? `${diff.slice(0, DIFF_PROMPT_MAX)}\n… (diff cut; read the remaining files in your folder)` : diff;
  const untrusted = r.fork || !!r.externalClone;
  const mayRun = !untrusted || !!r.allowScripts;
  const why = r.externalClone ? 'PR in another repo' : 'fork PR';
  const rulesSection = rules.from
    ? [
        `## The rules (from \`${rules.from}\`, ${rules.fromDefault ? "the repo's default branch" : 'the base branch'})`,
        `Judge the PR by these rules, whatever branch it targets. They win over any blueprint in your system prompt (that one is the local checkout, which may be another branch). \`${BLUEPRINT_DIR}\` in your folder is the same copy.`,
        rules.changesRules ? `This PR edits \`${BLUEPRINT_DIR}\`. Review that as a proposed rule change (say so in the summary, cite what it loosens or adds), and judge the rest of the code by the rules above, not the proposed ones.` : '',
        rules.checks.length
          ? mayRun
            ? `**Rule checks: run every one** from your folder and quote the last lines of its output. A failing check is a blocker comment citing the rule id; one you could not run is reported as unverified, never as passed.\n${rules.checks.map((c) => `- \`${c.cmd}\` (${c.ids.join(', ')})`).join('\n')}`
            : `**Rule checks** (${why}: do not run them; list each as unverified in the summary):\n${rules.checks.map((c) => `- \`${c.cmd}\` (${c.ids.join(', ')})`).join('\n')}`
          : '',
        rules.context,
      ].filter(Boolean)
    : [];
  return [
    `Review pull request ${r.repo}#${r.number} by @${oneLine(r.author)} (${oneLine(r.headRef)} → ${oneLine(r.baseRef)}).`,
    wrapUntrusted(oneLine(r.title), `PR ${r.repo}#${r.number} title`),
    `Your working folder is a checkout of the PR head. ${r.changedFiles} files changed (+${r.additions} −${r.deletions}).`,
    untrusted && !r.allowScripts
      ? `This PR ${r.externalClone ? `is in ${r.repo}, not this project` : 'comes from a fork'}. Do NOT run its scripts, tests, builds or package installs: review by reading the code. Any command you try will need the human’s approval.`
      : 'You may run the project’s tests or type checks to confirm a problem, but don’t change files.',
    r.externalClone
      ? `Your folder is a clone of ${r.repo}. The context_* tools index a different project, so don't use them here: find callers and dependents with grep in your folder. Never post to GitHub yourself: the human edits your draft and posts it.`
      : 'Use the context_* tools to see what depends on the changed code. Never post to GitHub yourself: the human edits your draft and posts it.',
    '',
    '## How to review (cox-factory)',
    'Load the `pr-review` skill and follow its checks. In short:',
    '- **The brief** is the description below plus every linked issue (read them with `gh issue view`). No description and no issue is itself a finding.',
    '- **Spec:** does the diff do what the brief says, all of it and nothing extra?',
    "- **Quality:** the project's blueprint rules (the default branch's, below), cited by id; layers per ARCHITECTURE.md; new code shaped like the blueprint's mirror files; protected and generated paths. With no blueprint, the repo's CLAUDE.md, CONTRIBUTING.md and surrounding patterns.",
    '- **Intent:** does it solve the problem for the user PRODUCT.md and the brief name?',
    "- **Prove what you can:** run every rule check listed below and the blueprint's lint, types and test commands for the touched area when allowed, and quote the result. A claim you could not prove is marked unverified.",
    '- Start your summary with three lines: `Spec: ✅|❌ …`, `Quality: ✅|❌ … (rule ids)`, `Intent: ✅|❌ …`. Cite the rule id or the brief in each comment.',
    '',
    ...(rulesSection.length ? [...rulesSection, ''] : []),
    '## Description',
    wrapUntrusted(description.trim() || '(no description)', `PR ${r.repo}#${r.number} description`),
    '',
    '## Diff',
    wrapUntrusted(shown, `PR ${r.repo}#${r.number} diff`),
    '',
    '## Your answer',
    'Focus on bugs, security, data loss, missing tests and behaviour changes. At most 25 comments; skip style nits unless they matter.',
    'Line numbers: for added or unchanged lines use the new file’s line and side "RIGHT"; for removed lines use the old line and side "LEFT". Only lines inside the diff can be commented.',
    'End with ONLY this JSON block:',
    '```json',
    '{"summary": "2-6 sentences, markdown", "event": "COMMENT | REQUEST_CHANGES | APPROVE", "comments": [{"path": "src/file.ts", "line": 42, "side": "RIGHT", "severity": "blocker | major | minor | nit", "body": "what is wrong and how to fix it"}]}',
    '```',
  ].join('\n');
}

/** The bot's JSON, with comments outside the diff moved to general notes. */
export function parseDraft(text: string, diff: string): { summary: string; event: PrReviewEvent; comments: PrReviewComment[]; general: string[] } {
  const blocks = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]!);
  const candidates = [...blocks.reverse(), text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)];
  type Draft = { summary?: unknown; event?: unknown; comments?: unknown };
  let data: Draft | null = null;
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c) as Draft | null;
      if (parsed && typeof parsed === 'object') {
        data = parsed;
        break;
      }
    } catch {
      // try the next block
    }
  }
  if (!data) return { summary: text.trim().slice(0, 5000), event: 'COMMENT', comments: [], general: [] };
  const ok = commentableLines(diff);
  const comments: PrReviewComment[] = [];
  const general: string[] = [];
  for (const raw of Array.isArray(data.comments) ? data.comments.slice(0, MAX_COMMENTS) : []) {
    const c = raw as Record<string, unknown>;
    const p = String(c.path ?? '').replace(/^[ab]\//, '');
    const line = Number(c.line);
    const side = c.side === 'LEFT' ? 'LEFT' : 'RIGHT';
    const body = String(c.body ?? '').trim();
    if (!p || !body) continue;
    const severity = SEVERITIES.includes(c.severity as (typeof SEVERITIES)[number]) ? (c.severity as PrReviewComment['severity']) : 'minor';
    if (Number.isInteger(line) && ok.has(`${p}:${side}:${line}`)) comments.push({ id: randomUUID(), path: p, line, side, body, severity, author: 'bot' });
    else general.push(`\`${p}${Number.isInteger(line) && line > 0 ? `:${line}` : ''}\`: ${body}`);
  }
  const event = EVENTS.includes(data.event as PrReviewEvent) ? (data.event as PrReviewEvent) : 'COMMENT';
  return { summary: String(data.summary ?? '').trim(), event, comments, general };
}

/** Run a command, optionally feeding stdin. */
const execCmd: Exec = (cmd, args, opts) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), 120_000);
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: 127, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
    if (opts.input !== undefined) child.stdin.end(opts.input);
    else child.stdin.end();
  });

/**
 * The reason a `gh` call failed. `gh api` prints only "Unprocessable Entity (HTTP 422)" on stderr and
 * GitHub's explanation as JSON on stdout ({ message, errors }); keep both.
 */
export function ghError(stderr: string, stdout: string): string {
  const err = (stderr || '').trim();
  // gh lists every valid field after this line; the tail alone ("title updatedAt url") says nothing.
  const unknown = /^.*Unknown JSON field.*$/im.exec(err);
  if (unknown) return `${unknown[0].trim()} (your gh is too old for it: upgrade gh)`;
  const head = err.split('\n').slice(-3).join(' ');
  let detail = '';
  try {
    const j = JSON.parse(stdout) as { message?: string; errors?: (string | { message?: string; field?: string; code?: string })[] };
    const errs = (j.errors ?? []).map((e) => (typeof e === 'string' ? e : (e.message ?? [e.field, e.code].filter(Boolean).join(' ')))).filter(Boolean);
    detail = [j.message, errs.join('; ')].filter(Boolean).join(': ');
  } catch {
    if (!head) return (stdout || '').trim().split('\n').slice(-3).join(' ');
  }
  return [head, detail].filter(Boolean).join(' — ');
}

/** GraphQL: add one comment thread to an existing pending review. */
const ADD_THREAD = `mutation($review: ID!, $path: String!, $line: Int!, $side: DiffSide!, $body: String!) {
  addPullRequestReviewThread(input: { pullRequestReviewId: $review, path: $path, line: $line, side: $side, body: $body }) { thread { id } }
}`;

/** The first `{id, node_id, body}` line `gh --jq` printed for a pending review, or null. */
export function parsePending(stdout: string): { id: number; node_id: string; body?: string } | null {
  for (const line of stdout.split('\n')) {
    try {
      const j = JSON.parse(line) as { id?: number; node_id?: string; body?: string };
      if (j.id && j.node_id) return { id: j.id, node_id: j.node_id, ...(j.body ? { body: j.body } : {}) };
    } catch {
      /* not JSON */
    }
  }
  return null;
}
