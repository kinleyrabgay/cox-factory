import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter, stringifyFrontmatter } from '../fs/frontmatter.js';
import type { Project } from '../project.js';

/**
 * cox-factory's skills in Cox. One copy of each method (plan, build-slice, review, prove,
 * security-pass, debug, readback, blueprint) lives in packages/cox-factory/skills; Claude Code
 * loads it as a plugin and Cox installs it into `.cox/skills/` and gives it to bots by role.
 */

const here = path.dirname(fileURLToPath(import.meta.url));

export const FACTORY_SOURCE = 'cox-factory';
/** Claude Code only: in Cox the goal runner is the Lead. */
const NOT_IN_COX = new Set(['cox-mode']);

/** Which factory skills each role uses (matched on the bot's role, lowercased). */
const ANALYST_ALIASES = new Set(['analyst', 'ba', 'business-analyst', 'business analyst']);

export const ROLE_SKILLS: Record<string, string[]> = {
  lead: ['review', 'blueprint', 'triage', 'sentry-triage', 'teach-me'],
  analyst: ['discover', 'user-stories', 'process-map', 'gap-analysis', 'acceptance', 'readback', 'triage', 'teach-me', 'ba-ops'],
  planner: ['readback', 'plan', 'investigate'],
  developer: ['build-slice', 'debug', 'babysit-pr'],
  qa: ['prove'],
  reviewer: ['review', 'pr-review'],
  security: ['security-pass'],
  'story-reviewer': ['story-review', 'user-stories', 'readback'],
};

/** The only factory skills a business-analysis project (`mode: ba`) installs: no build, debug or code review. */
export const BA_SKILLS = [...new Set([...ROLE_SKILLS.analyst!, ...ROLE_SKILLS['story-reviewer']!])];

/** The cox-factory skills folder: next to the built CLI (dist/factory/skills) or in the repo. */
export function factorySkillsDir(): string | null {
  const candidates = [path.join(here, 'factory', 'skills'), path.resolve(here, '../../../packages/cox-factory/skills')];
  return candidates.find((d) => fs.existsSync(path.join(d, 'plan', 'SKILL.md'))) ?? null;
}

/** Names of the factory skills Cox installs. */
export function factorySkillNames(): string[] {
  const dir = factorySkillsDir();
  if (!dir) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !NOT_IN_COX.has(e.name) && fs.existsSync(path.join(dir, e.name, 'SKILL.md')))
    .map((e) => e.name)
    .sort();
}

function factoryVersion(): string {
  const dir = factorySkillsDir();
  try {
    return String(JSON.parse(fs.readFileSync(path.join(dir!, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version ?? '');
  } catch {
    return '';
  }
}

const hash = (s: string) => createHash('sha256').update(s.trim()).digest('hex').slice(0, 16);

function copyDir(src: string, dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

/** Install one skill folder and stamp its SKILL.md with where it came from and a hash of its body. */
function install(src: string, dest: string, version: string) {
  fs.rmSync(dest, { recursive: true, force: true });
  copyDir(src, dest);
  const file = path.join(dest, 'SKILL.md');
  const { data, body } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, stringifyFrontmatter({ ...data, source: FACTORY_SOURCE, ...(version ? { version } : {}), sha256: hash(body) }, body));
}

type InstalledState = 'missing' | 'current' | 'outdated' | 'edited' | 'foreign';

/** Compare an installed skill with the packaged one. */
function stateOf(installedFile: string, packagedBody: string): InstalledState {
  if (!fs.existsSync(installedFile)) return 'missing';
  const { data, body } = parseFrontmatter(fs.readFileSync(installedFile, 'utf8'));
  if (data.source !== FACTORY_SOURCE) return 'foreign';
  if (typeof data.sha256 === 'string' && data.sha256 !== hash(body)) return 'edited';
  return hash(body) === hash(packagedBody) ? 'current' : 'outdated';
}

interface FactoryState {
  /** `botId:skill` pairs already assigned once; never re-added if you remove them. */
  assigned: string[];
}

function readState(project: Project): FactoryState {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(project.paths.dir, 'factory.json'), 'utf8'));
    return { assigned: Array.isArray(s.assigned) ? s.assigned.map(String) : [] };
  } catch {
    return { assigned: [] };
  }
}

export interface FactorySyncResult {
  added: string[];
  updated: string[];
  /** Skills you edited (or a same-named skill of your own): left as they are. */
  kept: string[];
  /** `botId: skill` assignments made. */
  assigned: string[];
}

/**
 * Bring the project's skill library in line with cox-factory: add missing skills, update ones
 * you haven't edited, and give each bot its role's skills once. Your edits and removals stick;
 * `force` overwrites edited factory skills too (never a skill of your own with the same name).
 */
export function syncFactorySkills(project: Project, opts: { force?: boolean; assign?: boolean } = {}): FactorySyncResult {
  const out: FactorySyncResult = { added: [], updated: [], kept: [], assigned: [] };
  const src = factorySkillsDir();
  if (!src) return out;
  const version = factoryVersion();
  const ba = project.config?.get().mode === 'ba';
  for (const name of factorySkillNames().filter((n) => !ba || BA_SKILLS.includes(n))) {
    const dest = path.join(project.paths.skills, name);
    const packaged = parseFrontmatter(fs.readFileSync(path.join(src, name, 'SKILL.md'), 'utf8')).body;
    const state = stateOf(path.join(dest, 'SKILL.md'), packaged);
    if (state === 'current' || state === 'foreign' || (state === 'edited' && !opts.force)) {
      if (state !== 'current') out.kept.push(name);
      continue;
    }
    install(path.join(src, name), dest, version);
    (state === 'missing' ? out.added : out.updated).push(name);
  }

  if (opts.assign !== false && project.bots) {
    const st = readState(project);
    const library = new Set(project.library.list().map((s) => s.name));
    for (const bot of project.bots.list()) {
      const role = bot.role.toLowerCase();
      const wanted = (ROLE_SKILLS[ANALYST_ALIASES.has(role) ? 'analyst' : role] ?? []).filter((s) => library.has(s) && !st.assigned.includes(`${bot.id}:${s}`));
      if (!wanted.length) continue;
      const add = wanted.filter((s) => !bot.skills.includes(s));
      if (add.length) project.bots.update(bot.id, { skills: [...bot.skills, ...add] });
      st.assigned.push(...wanted.map((s) => `${bot.id}:${s}`));
      out.assigned.push(...add.map((s) => `${bot.id}: ${s}`));
    }
    fs.writeFileSync(path.join(project.paths.dir, 'factory.json'), JSON.stringify({ ...st, note: 'cox-factory skills given to bots once each; remove one from a bot and it stays removed.' }, null, 2) + '\n');
  }
  return out;
}
