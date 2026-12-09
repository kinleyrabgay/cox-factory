import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { WikiInfo, WikiPage } from '../../shared/types/index.js';

/** Runs a command (argv, never a shell) and resolves with stdout; rejects with stderr. */
export type Run = (cmd: string, args: string[], cwd: string) => Promise<string>;

const defaultRun: Run = (cmd, args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, timeout: 60_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (err, stdout, stderr) => {
      if (err) reject(new Error((String(stderr || '').trim() || err.message).split('\n').slice(-3).join(' ')));
      else resolve(String(stdout));
    });
  });

const WIKI_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/wiki$/;
/** GitHub wiki page names: letters, digits, spaces and a few marks; stored as "Page-name.md". */
const PAGE = /^[\w][\w .,()'&+-]{0,99}$/;

export interface WikiDeps {
  /** Linked wiki URLs (https://github.com/o/r/wiki). */
  urls: () => string[];
  /** Where the clones go (local, not committed): `.cox/runs/wiki/`. */
  dir: string;
  run?: Run;
  now?: () => number;
  author?: () => string;
}

export const wikiId = (url: string) => {
  const m = WIKI_URL.exec(url);
  if (!m) throw new Error(`Not a GitHub wiki URL: ${url}`);
  return `${m[1]}-${m[2]}`.toLowerCase();
};

/** "Release notes" ↔ "Release-notes.md". */
export const pageFile = (name: string) => `${name.trim().replace(/\s+/g, '-')}.md`;
const pageName = (file: string) => file.replace(/\.(md|markdown)$/i, '').replace(/-/g, ' ');

/**
 * The GitHub wikis linked to a BA project, as local git clones: read, search, write (commit and
 * push), delete. Pull before reading lists and before every write; a write whose push is rejected
 * (someone changed the wiki) pulls with rebase and tries once more, else reports the conflict.
 */
export class WikiService {
  private readonly run: Run;
  private readonly synced = new Map<string, number>();
  /** One pull or clone per wiki at a time; callers arriving meanwhile share it (two git pulls at once fail on the lock). */
  private readonly inflight = new Map<string, Promise<void>>();

  constructor(private readonly deps: WikiDeps) {
    this.run = deps.run ?? defaultRun;
  }

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  private target(id: string): { id: string; url: string; repo: string; dir: string } {
    const url = this.deps.urls().find((u) => wikiId(u) === id.toLowerCase());
    if (!url) throw new Error(`No linked wiki "${id}". Link one in Settings → Links (https://github.com/<owner>/<repo>/wiki).`);
    const m = WIKI_URL.exec(url)!;
    return { id: wikiId(url), url, repo: `${m[1]}/${m[2]}`, dir: path.join(this.deps.dir, wikiId(url)) };
  }

  /** Clone on first use, else pull (at most every 30 s unless forced). */
  async sync(id: string, { force = false } = {}): Promise<void> {
    const t = this.target(id);
    const running = this.inflight.get(t.id);
    if (running) return running;
    const p = this.doSync(t, force).finally(() => this.inflight.delete(t.id));
    this.inflight.set(t.id, p);
    return p;
  }

  private async doSync(t: ReturnType<WikiService['target']>, force: boolean): Promise<void> {
    if (!fs.existsSync(path.join(t.dir, '.git'))) {
      fs.mkdirSync(this.deps.dir, { recursive: true });
      try {
        await this.run('gh', ['repo', 'clone', `${t.repo}.wiki`, t.dir, '--', '--quiet'], this.deps.dir);
      } catch (err) {
        throw new Error(/not found|repository .* not exist|does not appear/i.test((err as Error).message) ? `${t.repo} has no wiki pages yet. Create the first page on GitHub (Wiki tab), then sync.` : (err as Error).message);
      }
    } else if (force || this.now() - (this.synced.get(t.id) ?? 0) > 30_000) {
      await this.run('git', ['pull', '--rebase', '--quiet'], t.dir);
    }
    this.synced.set(t.id, this.now());
  }

  /**
   * The linked wikis and their pages. A wiki already cloned answers from the local copy at once and
   * pulls in the background when its copy is older than a couple of minutes (stale-while-revalidate);
   * only the first clone, or `fresh`, waits for GitHub.
   */
  async list({ fresh = false } = {}): Promise<WikiInfo[]> {
    const out: WikiInfo[] = [];
    for (const url of this.deps.urls()) {
      const id = wikiId(url);
      try {
        const cloned = fs.existsSync(path.join(this.target(id).dir, '.git'));
        if (cloned && !fresh) {
          if (this.now() - (this.synced.get(id) ?? 0) > 120_000) void this.sync(id, { force: true }).catch(() => {});
        } else await this.sync(id, { force: fresh });
        out.push({ id, url, pages: this.pages(id), syncedAt: new Date(this.synced.get(id) ?? this.now()).toISOString() });
      } catch (err) {
        out.push({ id, url, pages: [], error: (err as Error).message });
      }
    }
    return out;
  }

  pages(id: string): WikiPage[] {
    const t = this.target(id);
    if (!fs.existsSync(t.dir)) return [];
    return fs
      .readdirSync(t.dir)
      .filter((f) => /\.(md|markdown)$/i.test(f) && !f.startsWith('_'))
      .map((f) => ({ name: pageName(f), file: f, size: fs.statSync(path.join(t.dir, f)).size }))
      .sort((a, b) => (a.name === 'Home' ? -1 : b.name === 'Home' ? 1 : a.name.localeCompare(b.name)));
  }

  /**
   * The file for a page. An existing page is matched by its real file name, so pages created on
   * GitHub with any characters (Unicode dashes, brackets…) open; only a new page's name is checked.
   */
  private file(id: string, page: string): { t: ReturnType<WikiService['target']>; abs: string; file: string } {
    const t = this.target(id);
    const wanted = page.trim();
    const existing = fs.existsSync(t.dir)
      ? fs.readdirSync(t.dir).find((f) => /\.(md|markdown)$/i.test(f) && !f.startsWith('_') && (f === wanted || pageName(f) === wanted || pageName(f) === pageName(wanted)))
      : undefined;
    if (existing) return { t, abs: path.join(t.dir, existing), file: existing };
    const name = wanted.replace(/\.(md|markdown)$/i, '').replace(/-/g, ' ');
    if (!PAGE.test(name)) throw new Error(`"${page}" is not a valid page name (letters, digits, spaces and . , ( ) ' & + - only).`);
    const file = pageFile(name);
    const abs = path.join(t.dir, file);
    if (path.dirname(abs) !== t.dir) throw new Error('Pages live at the top of the wiki.');
    return { t, abs, file };
  }

  async read(id: string, page: string): Promise<{ name: string; file: string; text: string }> {
    await this.sync(id);
    const { abs, file } = this.file(id, page);
    if (!fs.existsSync(abs)) throw new Error(`No page "${page}". Pages: ${this.pages(id).map((p) => p.name).join(', ')}`);
    return { name: pageName(file), file, text: fs.readFileSync(abs, 'utf8') };
  }

  /** Whole-page write: commit and push. `message` is the commit message. */
  async write(id: string, page: string, text: string, message?: string): Promise<{ name: string; file: string; created: boolean }> {
    await this.sync(id, { force: true });
    const { t, abs, file } = this.file(id, page);
    const created = !fs.existsSync(abs);
    fs.writeFileSync(abs, text.endsWith('\n') ? text : `${text}\n`);
    await this.commitAndPush(t.dir, [file], message ?? `${created ? 'Create' : 'Update'} ${pageName(file)}`);
    return { name: pageName(file), file, created };
  }

  async remove(id: string, page: string, message?: string): Promise<void> {
    await this.sync(id, { force: true });
    const { t, abs, file } = this.file(id, page);
    if (!fs.existsSync(abs)) throw new Error(`No page "${page}".`);
    await this.run('git', ['rm', '--quiet', file], t.dir);
    await this.commitAndPush(t.dir, [], message ?? `Delete ${pageName(file)}`);
  }

  /** Lines matching `q` (case-insensitive) across the linked wikis, with page names. */
  async search(q: string, limit = 30): Promise<{ wiki: string; page: string; line: number; text: string }[]> {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const hits: { wiki: string; page: string; line: number; text: string }[] = [];
    for (const w of await this.list()) {
      for (const p of w.pages) {
        const lines = fs.readFileSync(path.join(this.target(w.id).dir, p.file), 'utf8').split('\n');
        lines.forEach((l, i) => {
          if (hits.length < limit && (l.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle))) hits.push({ wiki: w.id, page: p.name, line: i + 1, text: l.trim().slice(0, 200) });
        });
      }
    }
    return hits;
  }

  private async commitAndPush(dir: string, files: string[], message: string) {
    if (files.length) await this.run('git', ['add', '--', ...files], dir);
    const author = this.deps.author?.();
    try {
      await this.run('git', ['-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', message, ...(author ? ['--author', author] : [])], dir);
    } catch (err) {
      if (/nothing to commit|no changes added/i.test((err as Error).message)) return;
      throw err;
    }
    try {
      await this.run('git', ['push', '--quiet'], dir);
    } catch {
      // Someone else changed the wiki: replay ours on top once, then give up with the reason.
      try {
        await this.run('git', ['pull', '--rebase', '--quiet'], dir);
        await this.run('git', ['push', '--quiet'], dir);
      } catch (err) {
        await this.run('git', ['rebase', '--abort'], dir).catch(() => {});
        throw new Error(`The wiki changed on GitHub and your edit conflicts with it: ${(err as Error).message}. Sync, then edit again.`);
      }
    }
  }
}
