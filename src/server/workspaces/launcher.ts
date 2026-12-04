import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { ProjectPaths } from '../../core/paths.js';
import { BIND_HOST } from '../../shared/constants.js';
import { liveSession } from '../runner/background.js';

/**
 * Opening another project from Home: Cox runs one project per server, so "open" finds the server
 * already running for that project (its primary repo's `runs/session.json`) or starts one in the
 * background with `cox start --project <ref> --no-open`, then hands back its URL.
 */

/** URL of the Cox server running for this repo, or null. */
export async function liveUrl(root: string): Promise<string | null> {
  return (await liveSession(new ProjectPaths(root).sessionFile))?.url ?? null;
}

/** A port nothing listens on right now. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, BIND_HOST, () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Start `ref` in the background (detached, survives this server) and wait for its session. */
export function launchProject(ref: string, root: string, opts: { cli?: string; timeoutMs?: number } = {}): Promise<string> {
  return launchServer(root, { ...opts, ref });
}

/**
 * Start Cox for `root` (or the saved project `ref`) in the background and wait for its session.
 * The server's output goes to `logFile` when given, so a failed start can be looked into.
 */
export async function launchServer(root: string, opts: { ref?: string; cli?: string; timeoutMs?: number; logFile?: string } = {}): Promise<string> {
  const cli = opts.cli ?? fs.realpathSync(process.argv[1] ?? '');
  const how = `cox start${opts.ref ? ` --project ${opts.ref}` : ''}`;
  const what = opts.ref ?? root;
  if (!cli || !fs.existsSync(cli)) throw new Error(`Couldn't find the cox CLI to start ${what}. Run: ${how}`);
  const port = await freePort();
  const env = { ...process.env };
  delete env.COX_DAEMON;
  let out: number | 'ignore' = 'ignore';
  if (opts.logFile) {
    fs.mkdirSync(path.dirname(opts.logFile), { recursive: true });
    out = fs.openSync(opts.logFile, 'a');
  }
  const args = [cli, 'start', ...(opts.ref ? ['--project', opts.ref] : []), '--no-open', '--port', String(port)];
  const child = spawn(process.execPath, args, { cwd: root, detached: true, stdio: ['ignore', out, out], env });
  if (typeof out === 'number') fs.closeSync(out);
  let exited: number | null = null;
  child.on('exit', (code) => (exited = code ?? 1));
  child.unref();
  const deadline = Date.now() + (opts.timeoutMs ?? 20_000);
  const logHint = opts.logFile ? ` (log: ${opts.logFile})` : '';
  while (Date.now() < deadline) {
    const url = await liveUrl(root);
    if (url) return url;
    if (exited !== null) throw new Error(`Cox couldn't start ${what} (exit code ${exited})${logHint}. Run it yourself to see why: ${how}`);
    await sleep(300);
  }
  throw new Error(`${what} is taking long to start${logHint}. Run it yourself to see why: ${how}`);
}
