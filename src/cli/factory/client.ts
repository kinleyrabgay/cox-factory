import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ProjectPaths } from '../../core/paths.js';
import { formatAddress, loadProject, primaryOf, projectsWithRepo } from '../../core/workspaces/index.js';
import { API_PREFIX, TOKEN_HEADER, TOKEN_QUERY, WS_PATH } from '../../shared/constants.js';
import { liveSession, readSession, type SessionInfo } from '../../server/runner/background.js';
import { launchServer } from '../../server/workspaces/launcher.js';
import type { ClientMessage, FeedMessage, ServerMessage } from '../../shared/types/index.js';

/** The realtime channel, as the CLI sees it. */
export interface CoxSocket {
  send(msg: ClientMessage): void;
  close(): void;
  /** Resolves when the socket closes. */
  closed: Promise<void>;
}

/** Which Cox server a command talks to: a saved project (by its primary repo) or a plain repo. */
export interface Target {
  /** The repo the server runs in (a project's primary repo). */
  root: string;
  /** `<workspace>/<project>` when it's a saved project. */
  ref?: string;
}

/** The git repo that holds `dir`, or `dir` itself. */
function repoRoot(dir: string): string {
  try {
    return fs.realpathSync(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
  } catch {
    return fs.realpathSync(dir);
  }
}

/**
 * `--project <ref>` wins. Otherwise the folder you're in: a repo of a saved project (any of its
 * repos, not only the primary) means that project; anything else runs Cox for the repo itself.
 */
export function resolveTarget(ref?: string, cwd = process.cwd()): Target {
  if (ref) {
    const p = loadProject(ref);
    return { root: primaryOf(p).path, ref: formatAddress({ workspace: p.workspace, project: p.name }) };
  }
  const root = repoRoot(cwd);
  const [first] = projectsWithRepo(root);
  if (first) {
    const p = loadProject(formatAddress(first));
    return { root: primaryOf(p).path, ref: formatAddress(first) };
  }
  return { root };
}

/** Error from the Cox API, with the HTTP status. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface ConnectOptions {
  project?: string;
  /** Start the server in the background when none is running (default true). */
  start?: boolean;
  /** Told when a server is being started (to print a line). */
  onStart?: (t: Target) => void;
  cwd?: string;
}

/** Talks to a running Cox server over its token-guarded REST API and live feed. */
export class CoxClient {
  constructor(
    readonly session: SessionInfo,
    readonly target: Target,
    /** True when this command started the server. */
    readonly started = false,
  ) {}

  static async connect(opts: ConnectOptions = {}): Promise<CoxClient> {
    const target = resolveTarget(opts.project, opts.cwd);
    const file = new ProjectPaths(target.root).sessionFile;
    const live = await liveSession(file);
    if (live) return new CoxClient(live, target);
    if (opts.start === false) throw new Error(`Cox isn't running for ${target.ref ?? target.root}. Start it: cox start${target.ref ? ` --project ${target.ref}` : ''}`);
    opts.onStart?.(target);
    await launchServer(target.root, { ...(target.ref ? { ref: target.ref } : {}), logFile: path.join(new ProjectPaths(target.root).runs, 'server.log') });
    const s = readSession(file);
    if (!s) throw new Error('Cox started but left no session file.');
    return new CoxClient(s, target, true);
  }

  get label() {
    return this.target.ref ?? path.basename(this.target.root);
  }

  private get base() {
    return `http://127.0.0.1:${this.session.port}${API_PREFIX}`;
  }

  /** Link to a view in the web UI (with the session token, so it opens signed in). */
  webUrl(hash = ''): string {
    return hash ? `${this.session.url}#${hash.replace(/^#/, '')}` : this.session.url;
  }

  async request<T>(method: string, route: string, body?: unknown): Promise<T> {
    const res = await fetch(this.base + route, {
      method,
      headers: { [TOKEN_HEADER]: this.session.token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    if (!res.ok) {
      const msg = json && typeof json === 'object' && 'error' in json ? String((json as { error: unknown }).error) : text || res.statusText;
      throw new ApiError(msg, res.status);
    }
    return json as T;
  }

  get = <T>(route: string) => this.request<T>('GET', route);
  post = <T>(route: string, body: unknown = {}) => this.request<T>('POST', route, body);
  patch = <T>(route: string, body: unknown) => this.request<T>('PATCH', route, body);
  put = <T>(route: string, body: unknown) => this.request<T>('PUT', route, body);
  del = <T>(route: string) => this.request<T>('DELETE', route);

  /**
   * Open the realtime channel the web UI uses (chat with bots, live state pushes). Never sends
   * Focus, so a terminal never becomes the tab that runs in-app browser commands.
   */
  async socket(onMessage: (m: ServerMessage) => void, opts: { signal?: AbortSignal } = {}): Promise<CoxSocket> {
    const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
    if (!WS) throw new Error('Live chat needs Node 22 or newer (global WebSocket).');
    const url = `ws://127.0.0.1:${this.session.port}${WS_PATH}?${TOKEN_QUERY}=${encodeURIComponent(this.session.token)}`;
    const ws = new WS(url);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error("Couldn't open the live channel to Cox.")), { once: true });
    });
    ws.addEventListener('message', (e) => {
      try {
        onMessage(JSON.parse(String(e.data)) as ServerMessage);
      } catch {
        /* skip a malformed message */
      }
    });
    const closed = new Promise<void>((resolve) => ws.addEventListener('close', () => resolve(), { once: true }));
    opts.signal?.addEventListener('abort', () => ws.close(), { once: true });
    return {
      send: (msg) => ws.send(JSON.stringify(msg)),
      close: () => ws.close(),
      closed,
    };
  }

  /**
   * Follow the live feed (one goal, or everything) until `signal` aborts or the server goes away.
   * Resolves when the stream ends.
   */
  async feed(opts: { goalId?: string; replay?: boolean; signal?: AbortSignal }, onMessage: (m: FeedMessage) => void): Promise<void> {
    const q = new URLSearchParams();
    if (opts.goalId) q.set('goal', opts.goalId);
    if (opts.replay === false) q.set('replay', '0');
    const res = await fetch(`${this.base}/feed?${q}`, { headers: { [TOKEN_HEADER]: this.session.token, accept: 'text/event-stream' }, ...(opts.signal ? { signal: opts.signal } : {}) });
    if (!res.ok || !res.body) throw new ApiError(`Couldn't open the live feed (${res.status}).`, res.status);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buf += decoder.decode(value, { stream: true });
        for (const msg of parseSse(buf)) onMessage(msg);
        const end = buf.lastIndexOf('\n\n');
        if (end >= 0) buf = buf.slice(end + 2);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      throw err;
    }
  }
}

/** Complete `data:` messages in an SSE buffer (everything up to the last blank line). */
export function parseSse(buf: string): FeedMessage[] {
  const end = buf.lastIndexOf('\n\n');
  if (end < 0) return [];
  const out: FeedMessage[] = [];
  for (const block of buf.slice(0, end).split('\n\n')) {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data) continue;
    try {
      out.push(JSON.parse(data) as FeedMessage);
    } catch {
      /* skip a malformed message */
    }
  }
  return out;
}

/** "3", "g-3" and "G-3" all mean goal G-3. */
export function goalId(input: string): string {
  const s = String(input).trim();
  if (/^\d+$/.test(s)) return `G-${s}`;
  if (/^g-\d+$/i.test(s)) return `G-${s.slice(2)}`;
  return s;
}
