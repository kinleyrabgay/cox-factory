import { spawnSync } from 'node:child_process';
import type { Command } from 'commander';
import { width } from '../tui/screen.js';
import { CoxClient } from './client.js';

/** Shared plumbing for the commands that talk to a running Cox server. */

export interface Common {
  project?: string;
  json?: boolean;
}

/** `--project` and `--json`, on every server-backed command. */
export const common = (c: Command) => c.option('--project <ref>', 'saved project <workspace>/<name> (default: the repo you are in)').option('--json', 'machine-readable output');

/** Connect to the project's server, starting it in the background when it isn't running. */
export async function connect(o: Common) {
  return CoxClient.connect({
    ...(o.project ? { project: o.project } : {}),
    onStart: (t) => {
      if (!o.json) console.error(`  Starting Cox for ${t.ref ?? t.root} in the background…`);
    },
  });
}

/** Print `value` as JSON with `--json`, else the text. */
export const print = (o: Common, value: unknown, text: () => string) => console.log(o.json ? JSON.stringify(value, null, 2) : text());

/** Run a command; errors print as one line and set exit code 1. */
export const run =
  <A extends unknown[]>(fn: (...a: A) => Promise<void>) =>
  async (...a: A) => {
    try {
      await fn(...a);
    } catch (err) {
      console.error(`✖ ${(err as Error).message}`);
      process.exitCode = 1;
    }
  };

/** Parse a repeatable `key=value` option (`--field`, `--env`, `--header`) into an object. */
export const collectFor =
  (flag: string) =>
  (v: string, prev: Record<string, string> = {}) => {
    const i = v.indexOf('=');
    if (i < 1) throw new Error(`${flag} takes key=value (got "${v}")`);
    return { ...prev, [v.slice(0, i).trim()]: v.slice(i + 1) };
  };

export const collect = collectFor('--field');

/** Open `file` in $VISUAL/$EDITOR (which may carry arguments, e.g. `code --wait`) and wait for it to close. */
export function openInEditor(file: string): void {
  const editor = process.env.VISUAL || process.env.EDITOR || 'vi';
  const parts = (editor.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((p) => p.replace(/^(["'])(.*)\1$/, '$2'));
  const [cmd, ...args] = parts;
  if (!cmd) throw new Error('$VISUAL/$EDITOR is empty.');
  const r = spawnSync(cmd, [...args, file], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.error) throw new Error(`Couldn't start ${editor}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${editor} exited with ${r.status}.`);
}

/** Repeatable plain option (`--tag a --tag b`). */
export const many = (v: string, prev: string[] = []) => [...prev, v];

/** Squash whitespace and cut to `n` characters. */
export const clip = (s: string | undefined | null, n: number) => {
  const one = (s ?? '').replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

/** Fixed-width text table. `rows` are already strings; the last column is not padded. */
export function table(head: string[], rows: string[][]): string {
  const all = [head, ...rows];
  const widths = head.map((_, i) => Math.max(...all.map((r) => width(r[i] ?? ''))));
  const line = (r: string[]) =>
    r
      .map((c, i) => (i === r.length - 1 ? c : (c ?? '') + ' '.repeat(Math.max(0, (widths[i] ?? 0) - width(c ?? '')))))
      .join('  ')
      .trimEnd();
  return [line(head), ...rows.map(line)].join('\n');
}

/** "on"/"off", "true"/"false", "yes"/"no" → boolean. */
export function parseBool(v: string): boolean {
  const s = v.trim().toLowerCase();
  if (['on', 'true', 'yes', '1', 'enable', 'enabled'].includes(s)) return true;
  if (['off', 'false', 'no', '0', 'disable', 'disabled'].includes(s)) return false;
  throw new Error(`Expected on/off (got "${v}")`);
}

/** `key=value` pairs → object, with JSON-ish values (numbers, booleans, null, JSON) parsed. */
export function parsePairs(pairs: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of pairs) {
    const i = p.indexOf('=');
    if (i < 1) throw new Error(`Expected key=value (got "${p}")`);
    const key = p.slice(0, i).trim();
    const raw = p.slice(i + 1);
    let value: unknown = raw;
    try {
      value = JSON.parse(raw);
    } catch {
      /* plain string */
    }
    setPath(out, key, value);
  }
  return out;
}

/** `a.b.c` = v on a nested object. */
function setPath(obj: Record<string, unknown>, key: string, value: unknown) {
  const parts = key.split('.');
  let cur = obj;
  for (const part of parts.slice(0, -1)) {
    if (typeof cur[part] !== 'object' || cur[part] === null) cur[part] = {};
    cur = cur[part] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]!] = value;
}

/** Read all of stdin (for `-` arguments and piped secrets). */
export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
