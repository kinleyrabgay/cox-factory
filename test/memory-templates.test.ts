import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { ProjectPaths } from '../src/core/paths.js';
import { MemoryRepository, parseMemory, formatMemory, MEMORY_CONTEXT_LIMIT } from '../src/core/repositories/memory.repository.js';
import { GoalTemplateRepository, composeBrief, parseTemplate } from '../src/core/repositories/goal-template.repository.js';
import { templatesDir } from '../src/core/fs/templates.js';
import { buildContext } from '../src/server/agents/context-builder.js';
import { requireToken } from '../src/server/http/auth.js';
import { GoalStatus, NotificationKind } from '../src/shared/enums.js';
import type { Bot } from '../src/shared/types/index.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cox-extras-'));
const bot = { id: 'developer', name: 'Developer', role: 'developer', dir: '03-developer', order: 3, prompt: '', skills: [], tools: [], localSkills: [] } as unknown as Bot;

describe('bot memory', () => {
  it('round-trips memory.md with pinned notes', () => {
    const md = formatMemory('Developer', [{ text: 'Use yarn', pinned: true }, { text: 'Tests live in libs/**', pinned: false }]);
    expect(parseMemory(md)).toEqual([{ text: 'Use yarn', pinned: true }, { text: 'Tests live in libs/**', pinned: false }]);
  });

  it('keeps or ignores suggestions; only kept ones reach memory.md and the context', () => {
    const repo = new MemoryRepository(new ProjectPaths(tmp()));
    const a = repo.suggest('developer', 'Run yarn nx test opportunity, not the whole suite', 'slow suite');
    const b = repo.suggest('developer', 'Some one-off detail');
    expect(repo.suggest('developer', 'run yarn nx test opportunity, not the whole suite').id).toBe(a.id);
    repo.keep(bot, a.id);
    repo.ignore(bot, b.id);
    const mem = repo.get(bot);
    expect(mem.suggestions).toEqual([]);
    expect(mem.notes.map((n) => n.text)).toEqual(['Run yarn nx test opportunity, not the whole suite']);
    expect(() => repo.keep(bot, a.id)).toThrow(/gone/);

    const ctx = buildContext(bot, [bot], '/nonexistent/CLAUDE.md', [], repo.contextBlock(bot));
    expect(ctx).toContain("## What you've learned about this repo");
    expect(ctx).toContain('Run yarn nx test opportunity');
    expect(ctx).toContain('memory_note');
  });

  it('puts pinned notes first and caps the context size', () => {
    const repo = new MemoryRepository(new ProjectPaths(tmp()));
    const many = Array.from({ length: 40 }, (_, i) => ({ text: `note ${i} ${'x'.repeat(200)}`, pinned: false }));
    repo.setNotes(bot, [...many, { text: 'Never run npm install', pinned: true }]);
    const block = repo.contextBlock(bot);
    expect(block.startsWith('- Never run npm install')).toBe(true);
    expect(block.length).toBeLessThanOrEqual(MEMORY_CONTEXT_LIMIT);
  });
});

describe('goal templates', () => {
  it('ships six parseable defaults and falls back to them', () => {
    const repo = new GoalTemplateRepository(path.join(tmp(), 'goal-templates'));
    const list = repo.list();
    expect(list.builtIn).toBe(true);
    expect(list.templates.map((t) => t.id)).toEqual(['bug-fix', 'new-endpoint', 'refactor', 'dependency-upgrade', 'reproduce-first', 'implement-design']);
    expect(list.templates.find((t) => t.id === 'implement-design')).toMatchObject({ design: true });
    expect(list.templates.find((t) => t.id === 'implement-design')!.fields.find((f) => f.id === 'image')).toMatchObject({ image: true });
    expect(list.templates[0]!.guidance).toMatch(/failing test/);
    expect(fs.existsSync(path.join(templatesDir(), 'goal-templates', 'bug-fix.md'))).toBe(true);
  });

  it('saves defaults into the repo, after which the repo copy is used', () => {
    const dir = path.join(tmp(), 'goal-templates');
    const repo = new GoalTemplateRepository(dir);
    expect(repo.saveDefaults().length).toBe(6);
    fs.writeFileSync(path.join(dir, 'zz-custom.md'), '---\nname: Spike\norder: 9\nfields:\n  - id: question\n    label: Question\n    required: true\n---\nTimebox to one hour.\n');
    const list = repo.list();
    expect(list.builtIn).toBe(false);
    expect(list.templates.at(-1)).toMatchObject({ id: 'zz-custom', name: 'Spike', guidance: 'Timebox to one hour.' });
  });

  it('composes the brief from fields and enforces required ones', () => {
    const t = parseTemplate('bug-fix', fs.readFileSync(path.join(templatesDir(), 'goal-templates', 'bug-fix.md'), 'utf8'));
    expect(() => composeBrief(t, { reproduce: 'click logout' })).toThrow(/What breaks\?" is required/);
    const brief = composeBrief(t, { problem: 'Logout stalls on 504', reproduce: 'Click logout while API is down' }, 'See WEB-4X');
    expect(brief.split('\n')[0]).toBe('Bug fix: Logout stalls on 504');
    expect(brief).toContain('**How to reproduce**\nClick logout while API is down');
    expect(brief).toContain('See WEB-4X');
  });
});

