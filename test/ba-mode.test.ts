import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Project } from '../src/core/project.js';
import { BA_SKILLS } from '../src/core/blueprint/factory-skills.js';
import { loadBlueprint, rulesOf } from '../src/core/blueprint/blueprint.js';
import { analystGuard, ANALYST_WRITABLE, BA_PROJECT_WRITABLE } from '../src/server/safety/analyst-guard.js';
import { isAnalystRole, isBaRole, resolveAnalyst } from '../src/server/workflow/roles.js';
import { parseMode } from '../src/cli/context.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cox-mode-'));

describe('business-analysis mode', () => {
  it('scaffolds a BA project: two BA bots, a story blueprint and only the BA skills, no git needed', () => {
    const root = tmp();
    const p = new Project(root);
    p.init({ mode: 'ba' });
    expect(p.mode()).toBe('ba');
    expect(p.bots.list().map((b) => [b.id, b.role])).toEqual([
      ['business-analyst', 'analyst'],
      ['story-reviewer', 'story-reviewer'],
    ]);
    const skills = p.library.list().map((s) => s.name).sort();
    expect(skills).toEqual([...BA_SKILLS].sort());
    expect(skills).not.toContain('build-slice');
    expect(p.bots.get('story-reviewer')!.skills).toEqual(expect.arrayContaining(['story-review', 'user-stories']));
    const bp = loadBlueprint(root)!;
    expect(bp.data).toMatchObject({ kind: 'ba' });
    expect(rulesOf(bp).map((r) => r.id)).toEqual(['STORY-1', 'STORY-2', 'STORY-3', 'STORY-4', 'STORY-5']);
    expect(fs.existsSync(path.join(root, '.cox', 'blueprint', 'GLOSSARY.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.git'))).toBe(false);
  });

  it('keeps the dev template as it was: no BA bots', () => {
    const p = new Project(tmp());
    p.init();
    expect(p.mode()).toBe('dev');
    expect(p.bots.list().some(isBaRole)).toBe(false);
    expect(p.bots.list().map((b) => b.id)).toContain('developer');
  });

  it('refuses to mix modes, and switches only on request without deleting anything', () => {
    const p = new Project(tmp());
    p.init({ mode: 'ba' });
    expect(() => p.init({ mode: 'dev' })).toThrow(/set up for business analysis, not the dev team/);
    expect(p.init()).toEqual([]); // no mode given: keeps the project's own
    const added = p.setMode('dev');
    expect(p.mode()).toBe('dev');
    expect(added).toEqual(expect.arrayContaining([path.join('.cox', 'bots', '03-developer', 'bot.md')]));
    expect(p.bots.get('business-analyst')).toBeTruthy();
  });

  it('parses --mode', () => {
    expect(parseMode(undefined)).toBeUndefined();
    expect(parseMode('BA')).toBe('ba');
    expect(() => parseMode('qa')).toThrow(/dev or ba/);
  });

  it('guards story reviewers like analysts, and lets BA projects keep product notes and the wiki', () => {
    const reviewer = { id: 'story-reviewer', role: 'story-reviewer' } as never;
    expect(isBaRole(reviewer)).toBe(true);
    expect(isAnalystRole(reviewer)).toBe(false); // never runs Discover/Accept
    expect(resolveAnalyst([reviewer])).toBeUndefined();
    const root = tmp();
    const write = (file: string, writable = ANALYST_WRITABLE) => analystGuard('Write', { file_path: path.join(root, file) }, [root], writable);
    expect(analystGuard('Bash', { command: 'ls' }, [root], BA_PROJECT_WRITABLE)).toMatchObject({ block: expect.stringMatching(/shell/) });
    expect(write('.cox/blueprint/GLOSSARY.md')).toMatchObject({ block: expect.any(String) });
    expect(write('.cox/blueprint/GLOSSARY.md', BA_PROJECT_WRITABLE)).toBeNull();
    expect(write('.cox/wiki/web/Home.md', BA_PROJECT_WRITABLE)).toBeNull();
    expect(write('.cox/config.json', BA_PROJECT_WRITABLE)).toMatchObject({ block: expect.stringMatching(/\.cox\/wiki/) });
  });
});
