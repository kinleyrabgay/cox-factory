import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const GUARD = path.join(__dirname, '../hooks/guard.mjs');
const run = (stdin: string) => spawnSync('node', [GUARD], { input: stdin, encoding: 'utf8' });

describe('guard hook as Claude Code runs it', () => {
  it('fails open on input it cannot read, so a broken payload never blocks the session', () => {
    for (const input of ['', 'not json', '{}', '{"tool_name":"Bash"}']) expect(run(input).status, input).toBe(0);
  });

  it('blocks with exit 2 and a reason on stderr', () => {
    const r = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf /' }, cwd: process.cwd() }));
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/cox-factory guard/);
  });

  it('allows ordinary commands', () => {
    expect(run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls -la' }, cwd: process.cwd() })).status).toBe(0);
  });
});
