import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LEGACY_HOME_DIR, LEGACY_PROJECT_DIR, PROJECT_DIR } from '../shared/constants.js';
import type { ProjectPaths } from './paths.js';
import { excludeFile } from './sharing.js';

/**
 * Cox was called AgentRoom up to 0.0.4 and kept its files in `.agentroom/`. Renames that folder to
 * `.cox/` once and fixes the ignore entries that name it. Never overwrites an existing `.cox/`.
 * Returns a one-line message when something happened, else null.
 */
export function migrateProjectDir(root: string): string | null {
  const from = path.join(root, LEGACY_PROJECT_DIR);
  const to = path.join(root, PROJECT_DIR);
  if (!fs.existsSync(from)) return null;
  if (fs.existsSync(to)) {
    return `Warning: both ${LEGACY_PROJECT_DIR}/ and ${PROJECT_DIR}/ exist. Using ${PROJECT_DIR}/; move anything you still need from ${LEGACY_PROJECT_DIR}/ and delete it.`;
  }
  fs.renameSync(from, to);
  for (const file of [excludeFile(root), path.join(root, '.gitignore')]) renameIgnoreEntries(file);
  return `Renamed ${LEGACY_PROJECT_DIR}/ to ${PROJECT_DIR}/ (AgentRoom is now Cox). If the folder is shared with your team, commit the move.`;
}

/** `/.agentroom/` → `/.cox/` and the private-mode marker, in a .gitignore or .git/info/exclude. */
function renameIgnoreEntries(file: string | null) {
  if (!file || !fs.existsSync(file)) return;
  const before = fs.readFileSync(file, 'utf8');
  const after = before
    .split(LEGACY_PROJECT_DIR + '/').join(PROJECT_DIR + '/')
    .replace(/^# agentroom \(private\)$/m, '# cox (private)');
  if (after !== before) fs.writeFileSync(file, after);
}

/**
 * `~/.agentroom` → `~/.cox` (workspaces and goal worktrees). Git keeps the absolute path of every
 * linked worktree, so each moved worktree is repaired with `git worktree repair`. When `~/.cox`
 * already exists, entries are merged in (workspaces and each worktree folder), never overwritten;
 * anything that clashes stays in `~/.agentroom`. Skipped when `$COX_HOME` is set.
 */
export function migrateHome(home = os.homedir()): string | null {
  if (process.env.COX_HOME) return null;
  const from = path.join(home, LEGACY_HOME_DIR);
  const to = path.join(home, '.cox');
  if (!fs.existsSync(from)) return null;
  let kept = 0;
  if (!fs.existsSync(to)) fs.renameSync(from, to);
  else {
    kept = mergeInto(from, to, 2);
    if (!kept) fs.rmSync(from, { recursive: true, force: true });
  }
  let failed = 0;
  for (const dir of linkedWorktrees(path.join(to, 'worktrees'))) {
    try {
      execFileSync('git', ['worktree', 'repair'], { cwd: dir, stdio: 'ignore' });
    } catch {
      failed++;
    }
  }
  const note = failed ? ` ${failed} goal worktree${failed === 1 ? '' : 's'} could not be repaired; run \`git worktree prune\` in those repos.` : '';
  const left = kept ? ` ${kept} item${kept === 1 ? '' : 's'} already existed in ~/.cox and stayed in ~/${LEGACY_HOME_DIR}.` : '';
  return `Moved ~/${LEGACY_HOME_DIR} to ~/.cox (AgentRoom is now Cox).${note}${left}`;
}

/** Move entries of `from` into `to` that `to` lacks, descending `depth` levels into shared folders. Returns how many stayed. */
function mergeInto(from: string, to: string, depth: number): number {
  let kept = 0;
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (!fs.existsSync(dst)) fs.renameSync(src, dst);
    else if (depth > 1 && e.isDirectory() && fs.statSync(dst).isDirectory()) {
      const left = mergeInto(src, dst, depth - 1);
      if (!left) fs.rmSync(src, { recursive: true, force: true });
      kept += left;
    } else kept++;
  }
  return kept;
}

/** Folders up to two levels under `dir` that are linked git worktrees (have a `.git` file). */
function linkedWorktrees(dir: string, depth = 2): string[] {
  if (depth === 0 || !fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = path.join(dir, e.name);
    const dotGit = path.join(p, '.git');
    if (fs.existsSync(dotGit) && fs.statSync(dotGit).isFile()) out.push(p);
    else out.push(...linkedWorktrees(p, depth - 1));
  }
  return out;
}

/**
 * Goals and tasks used to live in `.cox/tasks/board.json` (committed). They are personal
 * working state, so they now live in `runs/board.json`. Moves the old file once; never loses data.
 * Returns a one-line message when something happened, else null.
 */
export function migrateBoard(paths: ProjectPaths): string | null {
  const from = paths.legacyTasksFile;
  const to = paths.tasksFile;
  if (!fs.existsSync(from)) return null;
  if (fs.existsSync(to)) {
    const newer = fs.statSync(from).mtimeMs > fs.statSync(to).mtimeMs ? from : to;
    if (newer === from) {
      return `Warning: both ${rel(paths, from)} and ${rel(paths, to)} exist and the old one is newer. Using ${rel(paths, to)}; check the old file and delete it when done.`;
    }
    return `Warning: ${rel(paths, from)} is no longer used (goals and tasks live in ${rel(paths, to)}). Delete it when you no longer need it.`;
  }
  const raw = fs.readFileSync(from, 'utf8');
  JSON.parse(raw); // refuse to move a broken file
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, raw);
  JSON.parse(fs.readFileSync(to, 'utf8'));
  fs.rmSync(from);
  const dir = path.dirname(from);
  if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
  return `Moved goals and tasks to ${rel(paths, to)} (local, not committed)`;
}

const rel = (paths: ProjectPaths, p: string) => path.relative(paths.root, p);
