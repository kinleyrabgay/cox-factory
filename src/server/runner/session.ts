import fs from 'node:fs';
import path from 'node:path';

/** The running server for a repo (port + token), so `cox start` and the CLI can reuse it. */
export interface SessionInfo {
  port: number;
  token: string;
  url: string;
  pid: number;
  startedAt: string;
}

export function writeSession(file: string, info: SessionInfo) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(info, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

export function readSession(file: string): SessionInfo | null {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8')) as SessionInfo;
    return typeof s.port === 'number' && typeof s.token === 'string' && typeof s.url === 'string' ? s : null;
  } catch {
    return null;
  }
}

/** Remove the session file only if it still describes this process. */
export function clearSession(file: string, pid = process.pid) {
  const s = readSession(file);
  if (s && s.pid === pid) fs.rmSync(file, { force: true });
}

/**
 * The server already running for this repo, if it answers with its token.
 * `cox start` then opens it instead of failing on a busy port.
 */
export async function liveSession(file: string, check: (s: SessionInfo) => Promise<boolean> = pingSession): Promise<SessionInfo | null> {
  const s = readSession(file);
  if (!s) return null;
  return (await check(s).catch(() => false)) ? s : null;
}

async function pingSession(s: SessionInfo): Promise<boolean> {
  const res = await fetch(`http://127.0.0.1:${s.port}/api/info`, { headers: { 'x-cox-token': s.token }, signal: AbortSignal.timeout(2000) });
  return res.ok;
}
