import fs from 'node:fs';
import path from 'node:path';
import type { Bot, Goal, RequirementsPack, RequirementsPackDetail } from '../../shared/types/index.js';
import { readJson, writeJson } from '../../core/fs/json.js';
import { slugify } from '../../core/slug.js';
import { requirementsOf, requirementsPrompt } from '../workflow/prompts.js';
import { isAnalystRole } from '../workflow/roles.js';
import { parseStories, reviseStoriesPrompt, storyReviewPrompt, verdictOf } from './stories.js';
import type { CardEdit, NewCardInput } from '../integrations/github/board-editor.js';
import type { GithubItemDetail } from '../../shared/types/index.js';

/** Review rounds before the stories go to the person as they are. */
const REVIEW_ROUNDS = 2;

/** Where published stories go: the GitHub board, with the project's defaults. */
export interface StoryPublisher {
  createCard(input: NewCardInput): Promise<GithubItemDetail>;
  edit(itemId: string, change: CardEdit): Promise<GithubItemDetail>;
  /** Linked repos (owner/name), the status for new stories and labels, from links and the BA blueprint. */
  defaults(): { repos: string[]; status?: string; readyStatus?: string; labels: string[] };
}

const TITLE_MAX = 80;

export interface RequirementsDeps {
  root: string;
  /** Index with each pack's state (`runs/requirements.json`, local). */
  file: string;
  /** Where the markdown packs go (`.cox/requirements/`, shared through git). */
  dir: string;
  bots: () => Bot[];
  /** Run a bot in the project folder and get its final answer. */
  dispatch: (botId: string, text: string, opts: { cwd: string }) => Promise<{ ok: boolean; text: string }>;
  /** Hand a finished pack to the team as a goal (requirements already written: Discover is skipped). */
  startGoal: (brief: string, title: string, requirements: string) => Goal;
  changed?: (packs: RequirementsPack[]) => void;
  now?: () => Date;
  /** Publish stories as board cards (BA projects with a connected board). */
  publisher?: StoryPublisher;
  /** Publish stories as Asana tasks (BA projects with a linked Asana project). */
  asana?: {
    create(input: { name: string; notes?: string; section?: string }): Promise<{ gid: string; url?: string }>;
    update(gid: string, change: { name?: string; notes?: string }): Promise<{ gid: string; url?: string }>;
  };
}

interface Store {
  next: number;
  packs: RequirementsPack[];
}

/**
 * Business-analyst mode without a goal: the analyst writes a requirements pack (problem, users,
 * as-is/to-be flow, user stories, rules, open questions) from an idea. Nothing is planned or built
 * until the person hands the pack to the team.
 */
export class RequirementsService {
  private store: Store;

  constructor(private readonly deps: RequirementsDeps) {
    this.store = readJson<Store>(deps.file, { next: 1, packs: [] });
    // A restart interrupts runs: they become failed, never stuck.
    for (const p of this.store.packs) if (p.state === 'writing' || p.state === 'reviewing' || p.state === 'revising') Object.assign(p, { state: 'failed', error: 'Cox restarted while the pack was being written. Run it again.' });
  }

  list(): RequirementsPack[] {
    return [...this.store.packs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): RequirementsPackDetail {
    const p = this.require(id);
    return { ...p, text: this.read(p) };
  }

  /** Start writing a pack. Resolves when the analyst is done; `started` gets the pack right away. */
  create(idea: string, opts: { botId?: string; title?: string; started?: (p: RequirementsPack) => void } = {}): Promise<RequirementsPackDetail> {
    const text = idea.trim();
    if (!text) throw new Error('Describe the idea or request first.');
    const bot = this.analyst(opts.botId);
    const id = `R-${this.store.next++}`;
    const title = (opts.title?.trim() || text.split('\n')[0]!.trim()).slice(0, TITLE_MAX);
    const file = path.relative(this.deps.root, path.join(this.deps.dir, `${id}-${slugify(title, 'requirements').slice(0, 50)}.md`)).split(path.sep).join('/');
    const now = this.now();
    const pack: RequirementsPack = { id, title, idea: text, state: 'writing', botId: bot.id, file, createdAt: now, updatedAt: now };
    this.store.packs.push(pack);
    this.save();
    opts.started?.(pack);
    return this.write_(pack, bot);
  }

  /** Write a failed pack again from the same request (same id and file). */
  retry(id: string, opts: { started?: (p: RequirementsPack) => void } = {}): Promise<RequirementsPackDetail> {
    const p = this.require(id);
    if (p.state !== 'failed') throw new Error(`${id} is ${p.state}; only a failed pack can be run again.`);
    const bot = this.analyst(p.botId);
    const pack = this.patch(id, { state: 'writing', error: undefined, review: undefined });
    opts.started?.(pack);
    return this.write_(pack, bot);
  }

  /** The analyst writes the pack, then the review loop; the pack ends ready or failed. */
  private write_(pack: RequirementsPack, bot: Bot): Promise<RequirementsPackDetail> {
    const { id } = pack;
    const text = pack.idea;
    return this.deps
      .dispatch(bot.id, requirementsPrompt(text), { cwd: this.deps.root })
      .then(async (out) => {
        if (!out.ok) throw new Error(out.text || `${bot.name} stopped.`);
        const body = requirementsOf(out.text);
        if (!body) throw new Error(`${bot.name} didn't write any requirements.`);
        this.write(pack, body);
        await this.reviewLoop(id, bot);
        return this.patch(id, { state: 'ready', error: undefined });
      })
      .catch((err: Error) => this.patch(id, { state: 'failed', error: err.message }))
      .then(() => this.get(id));
  }

  /**
   * The Story Reviewer checks the stories; the analyst fixes blockers and majors; at most
   * REVIEW_ROUNDS rounds. No reviewer on the team: nothing happens. The last report is kept on the pack.
   */
  private async reviewLoop(id: string, analyst: Bot): Promise<void> {
    const reviewer = this.deps.bots().find((b) => b.role.toLowerCase() === 'story-reviewer');
    if (!reviewer) return;
    let previous: string | undefined;
    for (let round = 1; round <= REVIEW_ROUNDS; round++) {
      const p = this.require(id);
      this.patch(id, { state: 'reviewing' });
      const out = await this.deps.dispatch(reviewer.id, storyReviewPrompt(p.idea, stripTitle(this.read(p)), round, previous), { cwd: this.deps.root });
      if (!out.ok) throw new Error(out.text || `${reviewer.name} stopped.`);
      const report = out.text.trim();
      const verdict = verdictOf(report);
      this.patch(id, { review: { round, verdict, report, at: this.now() } });
      if (verdict !== 'not ready' || round === REVIEW_ROUNDS) return;
      this.patch(id, { state: 'revising' });
      const fixed = await this.deps.dispatch(analyst.id, reviseStoriesPrompt(p.idea, stripTitle(this.read(p)), report), { cwd: this.deps.root });
      if (!fixed.ok) throw new Error(fixed.text || `${analyst.name} stopped.`);
      const body = requirementsOf(fixed.text);
      if (body) this.write(this.require(id), body);
      previous = report;
    }
  }

  /** Review the stories again (after the person edited them). */
  async review(id: string): Promise<RequirementsPackDetail> {
    const p = this.require(id);
    if (p.state !== 'ready') throw new Error(`${id} is ${p.state}; wait for it to finish.`);
    const analyst = this.analyst(p.botId);
    try {
      await this.reviewLoop(id, analyst);
      this.patch(id, { state: 'ready', error: undefined });
    } catch (err) {
      this.patch(id, { state: 'failed', error: (err as Error).message });
    }
    return this.get(id);
  }

  /**
   * Publish each story as a card on the GitHub board: an issue in the repo (the only linked one,
   * or `repo`), else a draft. A story already published is updated, not duplicated. Stories the
   * reviewer passed go to the "ready" column when one is set; others to the draft column.
   */
  async publish(id: string, opts: { repo?: string; draft?: boolean; stories?: string[]; target?: 'github' | 'asana'; section?: string } = {}): Promise<{ pack: RequirementsPack; results: { story: string; ok: boolean; ref?: string; url?: string; updated?: boolean; error?: string }[] }> {
    if (opts.target === 'asana') return this.publishToAsana(id, opts);
    const pub = this.deps.publisher;
    if (!pub) throw new Error('Connect a GitHub Projects board first (Settings → Links).');
    const p = this.require(id);
    if (p.state !== 'ready') throw new Error(`${id} is ${p.state}; wait for it to finish.`);
    const all = parseStories(this.read(p));
    const stories = opts.stories?.length ? all.filter((s) => opts.stories!.some((x) => x.toUpperCase() === s.id)) : all;
    if (!stories.length) throw new Error(`${id} has no stories (### US-n headings) to publish.`);
    const d = pub.defaults();
    const repo = opts.draft ? undefined : (opts.repo ?? (d.repos.length === 1 ? d.repos[0] : undefined));
    if (!opts.draft && !repo && d.repos.length > 1) throw new Error(`Several repos are linked (${d.repos.join(', ')}): choose one, or publish as drafts.`);
    const status = p.review?.verdict === 'ready' && d.readyStatus ? d.readyStatus : d.status;
    const published = [...(p.published ?? [])];
    const results: { story: string; ok: boolean; ref?: string; url?: string; updated?: boolean; error?: string }[] = [];
    for (const s of stories) {
      const title = `${s.title}`;
      const body = `${s.body}

---
_${s.id} from ${p.id}: ${p.title} (\`${p.file}\`)._`;
      const prev = published.find((x) => x.story === s.id);
      try {
        const out = prev ? await pub.edit(prev.itemId, { title, body }) : await pub.createCard({ title, body, ...(repo ? { repo, labels: d.labels } : {}), ...(status ? { status } : {}) });
        const ref = out.item.repo && out.item.number ? `${out.item.repo}#${out.item.number}` : `draft ${out.item.id}`;
        const entry = { story: s.id, itemId: out.item.id, ref, ...(out.item.url ? { url: out.item.url } : {}), at: this.now() };
        if (prev) Object.assign(prev, entry);
        else published.push(entry);
        results.push({ story: s.id, ok: true, ref, ...(out.item.url ? { url: out.item.url } : {}), ...(prev ? { updated: true } : {}) });
      } catch (err) {
        results.push({ story: s.id, ok: false, error: (err as Error).message });
      }
    }
    return { pack: this.patch(id, { published }), results };
  }

  /** Each story as an Asana task in the linked project (`section` for the column); updated, not duplicated, the next time. */
  private async publishToAsana(id: string, opts: { stories?: string[]; section?: string }) {
    const asana = this.deps.asana;
    if (!asana) throw new Error('Link an Asana project and connect Asana first.');
    const p = this.require(id);
    if (p.state !== 'ready') throw new Error(`${id} is ${p.state}; wait for it to finish.`);
    const all = parseStories(this.read(p));
    const stories = opts.stories?.length ? all.filter((s) => opts.stories!.some((x) => x.toUpperCase() === s.id)) : all;
    if (!stories.length) throw new Error(`${id} has no stories (### US-n headings) to publish.`);
    const published = [...(p.published ?? [])];
    const results: { story: string; ok: boolean; ref?: string; url?: string; updated?: boolean; error?: string }[] = [];
    for (const s of stories) {
      const notes = `${s.body}\n\n---\n${s.id} from ${p.id}: ${p.title} (${p.file})`;
      const key = `asana:${s.id}`;
      const prev = published.find((x) => x.story === key);
      try {
        const t = prev ? await asana.update(prev.itemId, { name: s.title, notes }) : await asana.create({ name: s.title, notes, ...(opts.section ? { section: opts.section } : {}) });
        const entry = { story: key, itemId: t.gid, ref: `asana ${t.gid}`, ...(t.url ? { url: t.url } : {}), at: this.now() };
        if (prev) Object.assign(prev, entry);
        else published.push(entry);
        results.push({ story: s.id, ok: true, ref: entry.ref, ...(t.url ? { url: t.url } : {}), ...(prev ? { updated: true } : {}) });
      } catch (err) {
        results.push({ story: s.id, ok: false, error: (err as Error).message });
      }
    }
    return { pack: this.patch(id, { published }), results };
  }

  /** The person edits the pack (it is theirs now; the analyst's version isn't kept). */
  edit(id: string, text: string): RequirementsPackDetail {
    const p = this.require(id);
    if (p.state === 'writing' || p.state === 'reviewing' || p.state === 'revising') throw new Error(`${id} is still being written.`);
    this.write(p, text.trim());
    this.patch(id, { state: 'ready', error: undefined });
    return this.get(id);
  }

  /** Hand the pack to the team: a goal whose requirements are this pack (Plan comes next, not Discover). */
  toGoal(id: string): { goal: Goal; pack: RequirementsPack } {
    const p = this.require(id);
    if (p.state !== 'ready') throw new Error(`${id} isn't ready (it is ${p.state}).`);
    if (p.goalId) throw new Error(`${id} is already goal ${p.goalId}.`);
    const goal = this.deps.startGoal(p.idea, p.title, stripTitle(this.read(p)));
    return { goal, pack: this.patch(id, { goalId: goal.id }) };
  }

  remove(id: string): void {
    const p = this.require(id);
    if (p.state === 'writing') throw new Error(`${id} is still being written.`);
    fs.rmSync(path.join(this.deps.root, p.file), { force: true });
    this.store.packs = this.store.packs.filter((x) => x.id !== id);
    this.save();
  }

  private analyst(botId?: string): Bot {
    const bots = this.deps.bots();
    if (botId) {
      const b = bots.find((x) => x.id === botId);
      if (!b) throw new Error(`No bot "${botId}".`);
      return b;
    }
    const b = bots.find(isAnalystRole);
    if (!b) throw new Error('The team has no business analyst. Add one: run `cox init` again (it adds the Business Analyst without touching your bots), or give a bot the role "analyst".');
    return b;
  }

  private read(p: RequirementsPack): string {
    try {
      return fs.readFileSync(path.join(this.deps.root, p.file), 'utf8');
    } catch {
      return '';
    }
  }

  private write(p: RequirementsPack, body: string) {
    const abs = path.join(this.deps.root, p.file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const head = `# ${p.id}: ${p.title}\n\n> Requirements pack by the business analyst. Edit freely; hand it to the team with \`cox ba goal ${p.id}\`.\n\n`;
    fs.writeFileSync(abs, (body.startsWith(`# ${p.id}:`) ? body : head + body).trimEnd() + '\n');
  }

  private patch(id: string, patch: Partial<RequirementsPack>): RequirementsPack {
    const p = this.require(id);
    Object.assign(p, patch, { updatedAt: this.now() });
    for (const k of Object.keys(patch) as (keyof RequirementsPack)[]) if (patch[k] === undefined) delete p[k];
    this.save();
    return p;
  }

  private require(id: string): RequirementsPack {
    const p = this.store.packs.find((x) => x.id.toLowerCase() === id.trim().toLowerCase());
    if (!p) throw new Error(`No requirements pack "${id}".`);
    return p;
  }

  private save() {
    writeJson(this.deps.file, this.store);
    this.deps.changed?.(this.list());
  }

  private now() {
    return (this.deps.now?.() ?? new Date()).toISOString();
  }
}

/** The pack without its own title and note (the goal has its own). */
function stripTitle(md: string): string {
  return md.replace(/^# R-\d+:.*\n+(> .*\n+)?/, '').trim();
}
