import fs from 'node:fs';
import path from 'node:path';
import type { Bot, Goal, RequirementsPack, RequirementsPackDetail } from '../../shared/types/index.js';
import { readJson, writeJson } from '../../core/fs/json.js';
import { slugify } from '../../core/slug.js';
import { requirementsOf, requirementsPrompt } from '../workflow/prompts.js';
import { isAnalystRole } from '../workflow/roles.js';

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
    for (const p of this.store.packs) if (p.state === 'writing') Object.assign(p, { state: 'failed', error: 'Cox restarted while the pack was being written. Run it again.' });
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
    return this.deps
      .dispatch(bot.id, requirementsPrompt(text), { cwd: this.deps.root })
      .then((out) => {
        if (!out.ok) throw new Error(out.text || `${bot.name} stopped.`);
        const body = requirementsOf(out.text);
        if (!body) throw new Error(`${bot.name} didn't write any requirements.`);
        this.write(pack, body);
        return this.patch(id, { state: 'ready', error: undefined });
      })
      .catch((err: Error) => this.patch(id, { state: 'failed', error: err.message }))
      .then(() => this.get(id));
  }

  /** The person edits the pack (it is theirs now; the analyst's version isn't kept). */
  edit(id: string, text: string): RequirementsPackDetail {
    const p = this.require(id);
    if (p.state === 'writing') throw new Error(`${id} is still being written.`);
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
