import fs from 'node:fs';
import path from 'node:path';
import type { Goal, PlanEdit, PlanFileName, PlanFolder, Task } from '../../shared/types/index.js';

export type { PlanEdit, PlanFileName, PlanFolder };

/**
 * The committed record of one goal (cox-factory's `.plans/<slug>/`):
 *   brief.md      what the person asked for (readback + their original words)
 *   plan.md       the plan; the person may edit it any time and their edits win
 *   decisions.md  rulings and plan edits, one line each
 *   review.md     QA, security and final review results
 *   .agent-copy.md  the last plan the team wrote (never committed; used to spot the person's edits)
 */

export const PLAN_ROOT = '.plans';
/** Older projects kept plan folders here; an existing goal's folder is still found there. */
export const LEGACY_PLAN_ROOT = '.plan';
export const AGENT_COPY = '.agent-copy.md';
export const PLAN_FILES: readonly PlanFileName[] = ['brief.md', 'plan.md', 'decisions.md', 'review.md'];

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '') || 'goal';

/** `.plans/g-12-export-reports-as-csv` (stable once created: the folder is looked up by goal id first). */
export function planSlug(goal: Pick<Goal, 'id' | 'title'>): string {
  return `${goal.id.toLowerCase()}-${slugify(goal.title)}`;
}

/** The goal's plan folder under `cwd`, reusing an existing one for the goal even if the title changed. */
export function planDir(cwd: string, goal: Pick<Goal, 'id' | 'title'>): string {
  const prefix = `${goal.id.toLowerCase()}-`;
  for (const dir of [PLAN_ROOT, LEGACY_PLAN_ROOT]) {
    const root = path.join(cwd, dir);
    try {
      const found = fs.readdirSync(root).find((d) => d.startsWith(prefix) || d === goal.id.toLowerCase());
      if (found) return path.join(root, found);
    } catch {
      /* no folder yet */
    }
  }
  return path.join(cwd, PLAN_ROOT, planSlug(goal));
}

const read = (f: string) => {
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

/** Pull `## Heading` sections out of markdown, in the order asked. */
export function sections(md: string, names: string[]): string {
  const out: string[] = [];
  for (const name of names) {
    const re = new RegExp(`^#{2,3}\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'im');
    const m = re.exec(md);
    if (!m) continue;
    const rest = md.slice(m.index + m[0].length);
    const next = rest.search(/^#{1,3}\s+/m);
    const body = (next < 0 ? rest : rest.slice(0, next)).trim();
    if (body) out.push(`## ${name}\n${body}`);
  }
  return out.join('\n\n');
}

/** Readback headings the Planner writes at the top of the overview. */
export const READBACK = ['What I heard', 'Why', 'Done looks like', 'Not included', "I'm assuming", 'Assumptions'];

export function renderBrief(goal: Goal): string {
  const readback = sections(goal.plan ?? '', READBACK);
  return [
    `# ${goal.id}: ${goal.title}`,
    readback || '_The readback appears here once the plan is written._',
    goal.requirements?.trim() ? `## Requirements (business analyst)\n${goal.requirements.trim().replace(/^(#{1,5}) /gm, '#$1 ')}` : '',
    `## Original\n${goal.brief.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n') + '\n';
}

const taskBlock = (t: Task) =>
  [
    `### ${t.id} · ${t.title} (${t.kind}${t.assignee ? `, ${t.assignee}` : ''})`,
    t.description.trim(),
    t.acceptance.length ? `Acceptance:\n${t.acceptance.map((a) => `- [${a.done ? 'x' : ' '}] ${a.text}`).join('\n')}` : '',
    t.files.length ? `Files: ${t.files.map((f) => `\`${f}\``).join(', ')}` : '',
    t.dependsOn.length ? `After: ${t.dependsOn.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

export function renderPlan(goal: Goal, tasks: Task[]): string {
  const ordered = [...tasks].sort((a, b) => a.order - b.order);
  return [
    `# Plan · ${goal.id}: ${goal.title}`,
    `> Edit this file to change the plan. Your edits win: the team reads them before every step and logs what it changed in decisions.md.`,
    goal.plan?.trim() ? `## Overview\n${goal.plan.trim().replace(/^#\s/gm, '### ')}` : '',
    ordered.length ? `## Tasks\n${ordered.map(taskBlock).join('\n\n')}` : '',
    `## Build log`,
  ]
    .filter(Boolean)
    .join('\n\n') + '\n';
}

function ensureIgnore(cwd: string) {
  const f = path.join(cwd, PLAN_ROOT, '.gitignore');
  if (!fs.existsSync(f)) fs.writeFileSync(f, `# The team's last copy of each plan, used to spot your edits. Never committed.\n${AGENT_COPY}\n`);
}

/**
 * Write (or refresh) the plan folder after the team plans. brief.md and plan.md are rewritten
 * (plan.md only when the person hasn't edited it: their edits win until the team takes them in);
 * the build log already in plan.md is kept; decisions.md and review.md are only created.
 */
export function writePlanFolder(cwd: string, goal: Goal, tasks: Task[]): string {
  const dir = planDir(cwd, goal);
  fs.mkdirSync(path.join(dir, 'evidence'), { recursive: true });
  ensureIgnore(cwd);
  fs.writeFileSync(path.join(dir, 'brief.md'), renderBrief(goal));
  if (!personEdits(cwd, goal)) {
    const oldLog = read(path.join(dir, 'plan.md')).split(/^## Build log\s*$/m)[1]?.trim();
    const plan = renderPlan(goal, tasks) + (oldLog ? `${oldLog}\n` : '');
    fs.writeFileSync(path.join(dir, 'plan.md'), plan);
    fs.writeFileSync(path.join(dir, AGENT_COPY), plan);
  }
  const decisions = path.join(dir, 'decisions.md');
  if (!fs.existsSync(decisions)) fs.writeFileSync(decisions, `# Decisions · ${goal.id}\n\nRulings and plan edits, newest last.\n\n`);
  const review = path.join(dir, 'review.md');
  if (!fs.existsSync(review)) fs.writeFileSync(review, `# Review · ${goal.id}\n\n`);
  return dir;
}

/** Line-level difference between two texts (order-insensitive, good enough to show what changed). */
export function lineDiff(before: string, after: string): PlanEdit {
  const count = (text: string) => {
    const m = new Map<string, number>();
    for (const l of text.split('\n').map((x) => x.trimEnd()).filter((x) => x.trim())) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  };
  const a = count(before);
  const b = count(after);
  const added: string[] = [];
  const removed: string[] = [];
  for (const [l, n] of b) for (let i = 0; i < n - (a.get(l) ?? 0); i++) added.push(l);
  for (const [l, n] of a) for (let i = 0; i < n - (b.get(l) ?? 0); i++) removed.push(l);
  return { added, removed };
}

/** The person's edits to plan.md since the team last wrote it, or null when there are none. */
export function personEdits(cwd: string, goal: Pick<Goal, 'id' | 'title'>): PlanEdit | null {
  const dir = planDir(cwd, goal);
  const plan = read(path.join(dir, 'plan.md'));
  const copy = read(path.join(dir, AGENT_COPY));
  if (!plan || !copy || plan === copy) return null;
  const d = lineDiff(copy, plan);
  return d.added.length || d.removed.length ? d : null;
}

/** Record that the team has taken the person's edits in: log them and make plan.md the new baseline. */
export function acceptEdits(cwd: string, goal: Pick<Goal, 'id' | 'title'>, edit: PlanEdit, by = 'cox'): void {
  const dir = planDir(cwd, goal);
  const summary = [...edit.added.map((l) => `+ ${l}`), ...edit.removed.map((l) => `- ${l}`)].slice(0, 12).join(' / ');
  appendDecision(cwd, goal, `Plan edit (by the person, applied): ${summary}`, by);
  fs.copyFileSync(path.join(dir, 'plan.md'), path.join(dir, AGENT_COPY));
}

export function appendDecision(cwd: string, goal: Pick<Goal, 'id' | 'title'>, line: string, by = 'cox'): void {
  const f = path.join(planDir(cwd, goal), 'decisions.md');
  if (!fs.existsSync(path.dirname(f))) return;
  fs.appendFileSync(f, `- ${now()} · ${by} · ${line.replace(/\n+/g, ' ')}\n`);
}

export function appendReview(cwd: string, goal: Pick<Goal, 'id' | 'title'>, heading: string, body: string): void {
  const f = path.join(planDir(cwd, goal), 'review.md');
  if (!fs.existsSync(path.dirname(f))) return;
  fs.appendFileSync(f, `\n## ${heading} · ${now()}\n\n${body.trim()}\n`);
}

/** Append a line to plan.md's build log, keeping the person's edits detectable. */
export function appendBuildLog(cwd: string, goal: Pick<Goal, 'id' | 'title'>, line: string): void {
  const dir = planDir(cwd, goal);
  const planFile = path.join(dir, 'plan.md');
  if (!fs.existsSync(planFile)) return;
  const entry = `- ${now()} · ${line.replace(/\n+/g, ' ')}\n`;
  const edited = personEdits(cwd, goal);
  fs.appendFileSync(planFile, entry);
  // Keep the team's copy in step so its own log lines never look like the person's edits.
  if (!edited) fs.copyFileSync(planFile, path.join(dir, AGENT_COPY));
  else fs.appendFileSync(path.join(dir, AGENT_COPY), entry);
}

export function readPlanFolder(cwd: string, goal: Pick<Goal, 'id' | 'title'>): PlanFolder {
  const dir = planDir(cwd, goal);
  const files: PlanFolder['files'] = {};
  for (const f of PLAN_FILES) {
    const text = read(path.join(dir, f));
    if (text) files[f] = text;
  }
  let evidence: string[] = [];
  try {
    evidence = fs.readdirSync(path.join(dir, 'evidence'), { recursive: true }).map(String).sort();
  } catch {
    /* none yet */
  }
  return { path: path.relative(cwd, dir).split(path.sep).join('/'), abs: dir, exists: fs.existsSync(dir), files, evidence, edited: personEdits(cwd, goal) };
}

/** The person saves plan.md (UI or CLI). Their version wins; the team picks it up before its next step. */
export function savePlan(cwd: string, goal: Pick<Goal, 'id' | 'title'>, text: string): void {
  const dir = planDir(cwd, goal);
  if (!fs.existsSync(path.join(dir, 'plan.md'))) throw new Error(`${goal.id} has no plan folder yet. It is written when the plan is ready.`);
  fs.writeFileSync(path.join(dir, 'plan.md'), text.endsWith('\n') ? text : `${text}\n`);
}
