import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { main, sessionContext } from '../hooks/session-start.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ss-'));

describe('session-start hook', () => {
  it('points at setup when there is no blueprint', () => {
    const ctx = sessionContext(tmp());
    expect(ctx).toContain('/cox:mode');
    expect(ctx).toContain('/cox:setup');
  });

  it('points at the blueprint, links and plans when they exist', () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, '.cox/blueprint'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.cox/blueprint/blueprint.yaml'), 'stack: react\n');
    fs.writeFileSync(path.join(dir, '.cox/links.json'), '{}');
    fs.mkdirSync(path.join(dir, '.plans'));
    const ctx = sessionContext(dir);
    expect(ctx).toContain('.cox/blueprint/blueprint.yaml');
    expect(ctx).not.toContain('/cox:setup');
    expect(ctx).toContain('.cox/links.json');
    expect(ctx).toContain('.plans/');
  });

  it('emits SessionStart JSON for CLAUDE_PROJECT_DIR', () => {
    const out = JSON.parse(main({ CLAUDE_PROJECT_DIR: tmp() }));
    expect(out.hookSpecificOutput.hookEventName).toBe('SessionStart');
    expect(out.hookSpecificOutput.additionalContext).toContain('cox plugin');
  });

  it('runs as a script and exits 0', () => {
    const out = execFileSync('node', [path.join(__dirname, '../hooks/session-start.mjs')], { env: { ...process.env, CLAUDE_PROJECT_DIR: tmp() } }).toString();
    expect(JSON.parse(out).hookSpecificOutput.additionalContext).toContain('/cox:mode');
  });
});
