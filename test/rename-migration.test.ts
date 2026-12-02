import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { upsertContextBlock } from '../src/core/context/export.js';
import { readBlocks } from '../src/core/context/docs.js';
import { migrateHome, migrateProjectDir } from '../src/core/migrations.js';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

describe('AgentRoom → Cox upgrade', () => {
  let tmp: string;
  let savedHome: string | undefined;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-rename-'));
    savedHome = process.env.COX_HOME;
    delete process.env.COX_HOME;
  });
  afterEach(() => {
    if (savedHome === undefined) delete process.env.COX_HOME;
    else process.env.COX_HOME = savedHome;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('renames .agentroom/ to .cox/ and fixes ignore entries', () => {
    git(tmp, 'init', '-q');
    fs.mkdirSync(path.join(tmp, '.agentroom', 'bots'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.agentroom', 'config.json'), '{}');
    fs.writeFileSync(path.join(tmp, '.gitignore'), 'node_modules/\n.agentroom/runs/\n');
    const exclude = path.join(tmp, '.git', 'info', 'exclude');
    fs.writeFileSync(exclude, '# agentroom (private)\n/.agentroom/\n');

    expect(migrateProjectDir(tmp)).toMatch(/Renamed \.agentroom\/ to \.cox\//);
    expect(fs.existsSync(path.join(tmp, '.agentroom'))).toBe(false);
    expect(fs.readFileSync(path.join(tmp, '.cox', 'config.json'), 'utf8')).toBe('{}');
    expect(fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8')).toBe('node_modules/\n.cox/runs/\n');
    expect(fs.readFileSync(exclude, 'utf8')).toBe('# cox (private)\n/.cox/\n');
    expect(migrateProjectDir(tmp)).toBeNull();
  });

  it('never overwrites an existing .cox/', () => {
    fs.mkdirSync(path.join(tmp, '.agentroom'));
    fs.mkdirSync(path.join(tmp, '.cox'));
    fs.writeFileSync(path.join(tmp, '.cox', 'keep'), 'x');
    expect(migrateProjectDir(tmp)).toMatch(/^Warning: both/);
    expect(fs.existsSync(path.join(tmp, '.agentroom'))).toBe(true);
    expect(fs.readFileSync(path.join(tmp, '.cox', 'keep'), 'utf8')).toBe('x');
  });

  it('moves ~/.agentroom to ~/.cox and repairs goal worktrees', () => {
    const home = path.join(tmp, 'home');
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo, { recursive: true });
    git(repo, 'init', '-q');
    git(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
    const oldWt = path.join(home, '.agentroom', 'worktrees', 'repo-abc', 'g-1');
    fs.mkdirSync(path.dirname(oldWt), { recursive: true });
    git(repo, 'worktree', 'add', '-q', '-b', 'cox/g-1', oldWt);

    expect(migrateHome(home)).toMatch(/Moved ~\/\.agentroom to ~\/\.cox/);
    const newWt = path.join(home, '.cox', 'worktrees', 'repo-abc', 'g-1');
    expect(fs.existsSync(newWt)).toBe(true);
    expect(git(newWt, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('cox/g-1');
    expect(git(repo, 'worktree', 'list')).toContain(fs.realpathSync(newWt));
    expect(migrateHome(home)).toBeNull();
  });

  it('merges ~/.agentroom into an existing ~/.cox without overwriting', () => {
    const home = path.join(tmp, 'home');
    fs.mkdirSync(path.join(home, '.agentroom', 'workspaces', 'test'), { recursive: true });
    fs.writeFileSync(path.join(home, '.agentroom', 'workspaces', 'test', 'workspace.json'), '{"name":"test"}');
    fs.mkdirSync(path.join(home, '.agentroom', 'worktrees', 'old-repo'), { recursive: true });
    fs.mkdirSync(path.join(home, '.agentroom', 'worktrees', 'clash'), { recursive: true });
    fs.mkdirSync(path.join(home, '.cox', 'worktrees', 'clash'), { recursive: true });

    expect(migrateHome(home)).toMatch(/1 item already existed/);
    expect(fs.readFileSync(path.join(home, '.cox', 'workspaces', 'test', 'workspace.json'), 'utf8')).toBe('{"name":"test"}');
    expect(fs.existsSync(path.join(home, '.cox', 'worktrees', 'old-repo'))).toBe(true);
    expect(fs.existsSync(path.join(home, '.agentroom', 'worktrees', 'clash'))).toBe(true);
    expect(fs.existsSync(path.join(home, '.agentroom', 'workspaces'))).toBe(false);
  });

  it('skips the home move when COX_HOME is set', () => {
    fs.mkdirSync(path.join(tmp, '.agentroom'));
    process.env.COX_HOME = path.join(tmp, 'elsewhere');
    expect(migrateHome(tmp)).toBeNull();
    expect(fs.existsSync(path.join(tmp, '.agentroom'))).toBe(true);
  });

  it('replaces context blocks written with AgentRoom markers instead of adding a second one', () => {
    const old = '# Notes\n\n<!-- agentroom:context -->\nold map\n<!-- /agentroom:context -->\n';
    const next = upsertContextBlock(old, 'new map');
    expect(next).toContain('new map');
    expect(next).not.toContain('old map');
    expect(next).not.toContain('agentroom');
    expect(next.match(/<!-- cox:context -->/g)).toHaveLength(1);
  });

  it('reads doc blocks written with AgentRoom markers', () => {
    const doc = '<!-- agentroom:begin overview -->\n## Overview\n\nhello\n<!-- agentroom:end overview -->\n';
    expect(readBlocks(doc)).toEqual({ overview: '## Overview\n\nhello' });
  });
});
