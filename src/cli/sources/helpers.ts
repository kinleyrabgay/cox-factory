import { execFileSync } from 'node:child_process';
import { readStdin } from '../factory/kit.js';

/** Small pure helpers for the source commands (GitHub, Sentry, trackers, PR reviews). */

export interface Idable {
  /** Every string that may name this record (id, short id, key, number…). */
  names: string[];
  label: string;
}

/** Find one record by exact name, else by unique prefix. Throws a plain-language error otherwise. */
export function pickByName<T extends Idable>(input: string, rows: T[], what: string): T {
  const q = input.trim().toLowerCase();
  if (!q) throw new Error(`Say which ${what}.`);
  const exact = rows.filter((r) => r.names.some((n) => n.toLowerCase() === q));
  if (exact.length === 1) return exact[0]!;
  if (exact.length > 1) throw new Error(`"${input}" matches ${exact.length} ${what}s: ${exact.map((r) => r.label).join(', ')}. Use a longer id.`);
  const pre = rows.filter((r) => r.names.some((n) => n.toLowerCase().startsWith(q)));
  if (pre.length === 1) return pre[0]!;
  if (pre.length > 1) throw new Error(`"${input}" matches ${pre.length} ${what}s: ${pre.slice(0, 5).map((r) => r.label).join(', ')}${pre.length > 5 ? ', …' : ''}. Use a longer id.`);
  throw new Error(`No ${what} matches "${input}".`);
}

/** Split a comma list ("a, b,,c") into clean parts. */
export const splitList = (v: string | undefined): string[] => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Add `ago`-style age: "3h", "2d". */
export function ago(iso: string | undefined, now = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 90) return 'now';
  const m = Math.round(s / 60);
  if (m < 90) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d` : `${Math.round(d / 30)}mo`;
}

/** `owner/repo` from a git remote URL (https or ssh), else null. */
export function repoFromRemote(url: string): string | null {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

/** A PR reference ("https://github.com/o/r/pull/7", "o/r#7", "7", "#7") → a PR URL. `repo` backs bare numbers. */
export function prUrl(input: string, repo?: string | null): string {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) return s;
  const full = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/.exec(s);
  if (full) return `https://github.com/${full[1]}/pull/${full[2]}`;
  const num = /^#?(\d+)$/.exec(s);
  if (num) {
    if (!repo) throw new Error(`Can't tell which repo PR ${s} is in. Pass the PR link, or run from a clone with a GitHub "origin".`);
    return `https://github.com/${repo}/pull/${num[1]}`;
  }
  throw new Error(`Expected a PR link, owner/repo#number or a number (got "${input}").`);
}

/** The GitHub repo of the current clone's "origin", or null. */
export function originRepo(cwd = process.cwd()): string | null {
  try {
    return repoFromRemote(execFileSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    return null;
  }
}

/** Read a secret from stdin (piped) or a hidden prompt (TTY). Never echoed. */
export async function readSecret(opts: { stdin?: boolean; prompt: string }): Promise<string> {
  const tty = process.stdin.isTTY === true;
  let value: string;
  if (opts.stdin || !tty) value = (await readStdin()).split(/\r?\n/)[0] ?? '';
  else value = await hiddenPrompt(opts.prompt);
  value = value.trim();
  if (!value) throw new Error('No secret given. Pipe it in, or use --token-stdin.');
  return value;
}

function hiddenPrompt(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stderr.write(prompt);
    let buf = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const done = (fn: () => void) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      process.stderr.write('\n');
      fn();
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(() => resolve(buf));
        if (ch === '\u0003') return done(() => reject(new Error('Cancelled.')));
        if (ch === '\u007f' || ch === '\b') buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    stdin.on('data', onData);
  });
}

/** Ask a free-text question on a TTY; '' when not interactive. */
export async function ask(question: string): Promise<string> {
  if (process.stdin.isTTY !== true) return '';
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/** Ask a yes/no question on a TTY. Resolves false when not interactive. */
export async function confirm(question: string): Promise<boolean> {
  if (process.stdin.isTTY !== true) return false;
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
  } finally {
    rl.close();
  }
}
