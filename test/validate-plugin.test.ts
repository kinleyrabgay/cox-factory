import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { localLinks, parseFrontmatter, validate } from '../scripts/validate-plugin.mjs';

function plugin(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-vp-'));
  const base: Record<string, string> = {
    '.claude-plugin/marketplace.json': JSON.stringify({ name: 'm', plugins: [{ name: 'p', source: './', version: '1.0.0' }] }),
    '.claude-plugin/plugin.json': JSON.stringify({ name: 'p', version: '1.0.0', description: 'd' }),
    'CHANGELOG.md': '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n',
    'README.md': 'Run `/p:go`.\n',
    'skills/go/SKILL.md': '---\nname: go\ndescription: Go somewhere. See references/a.md.\n---\nBody: ../go/SKILL.md and references/a.md\n',
    'skills/go/references/a.md': '# A\n',
    ...files,
  };
  for (const [f, body] of Object.entries(base)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  return dir;
}
const messages = (dir: string) => validate(dir).map((i) => i.message);

describe('validate-plugin', () => {
  it('this repo is valid', () => {
    expect(validate()).toEqual([]);
  });

  it('accepts a minimal valid plugin', () => {
    expect(validate(plugin({}))).toEqual([]);
  });

  it('requires every cox skill to load the blueprint first', () => {
    const dir = plugin({
      '.claude-plugin/marketplace.json': JSON.stringify({ name: 'm', plugins: [{ name: 'cox', source: './' }] }),
      '.claude-plugin/plugin.json': JSON.stringify({ name: 'cox', version: '1.0.0', description: 'd' }),
      'skills/mode/references/blueprint.md': '# Load the blueprint\n',
      'skills/mode/SKILL.md': '---\nname: mode\ndescription: Route.\n---\n## 0. Load the blueprint\n',
      'skills/go/SKILL.md': '---\nname: go\ndescription: Go.\n---\nNo rules here.\n',
      'skills/ok/SKILL.md': '---\nname: ok\ndescription: Ok.\n---\nFirst ../mode/references/blueprint.md\n',
      'README.md': '`/cox:go` `/cox:ok` `/cox:mode`\n',
    });
    const out = validate(dir);
    expect(out).toEqual([expect.objectContaining({ where: expect.stringContaining('skills/go/SKILL.md'), message: expect.stringMatching(/doesn't load the project's rules/) })]);
  });

  it('parses frontmatter strictly', () => {
    expect(parseFrontmatter('---\nname: a\ndescription: "x: y"\n---\n').errors).toEqual([]);
    expect(parseFrontmatter('---\nname: a\ndescription: x: y\n---\n').errors).toEqual(['description: contains ": " unquoted; quote the value']);
    expect(parseFrontmatter('---\nname: a\nname: b\n---\n').errors).toEqual(['duplicate key "name"']);
    expect(parseFrontmatter("---\nhint: 'open\n---\n").errors).toEqual(['hint: unterminated single quote']);
    expect(parseFrontmatter('no fences').errors).toEqual(['no frontmatter (--- fences at the top)']);
  });

  it('finds local links but not placeholders', () => {
    expect(localLinks('see `../plan/SKILL.md`, references/links.md and <plugin>/scripts/x.mjs, playbooks/<x>.md').sort()).toEqual(['../plan/SKILL.md', 'references/links.md']);
  });

  it('catches the mistakes that break a plugin', () => {
    const dir = plugin({
      '.claude-plugin/plugin.json': JSON.stringify({ name: 'p', version: '1.1.0', description: 'd' }),
      'skills/go/SKILL.md': `---\nname: gone\ndescription: ${'x'.repeat(700)}\nuser_invocable: false\n---\nSee ../nope/SKILL.md\n`,
      'skills/hidden/SKILL.md': '---\nname: hidden\ndescription: Internal.\nuser-invocable: false\n---\n',
      'skills/shown/SKILL.md': '---\nname: shown\ndescription: Not in the README.\n---\n',
    });
    expect(messages(dir)).toEqual(
      expect.arrayContaining([
        'version 1.1.0 but CHANGELOG.md\'s newest release is 1.0.0',
        'name "gone" must equal its folder "go"',
        expect.stringMatching(/^description is 700 characters/),
        'unknown frontmatter key "user_invocable" (ignored by Claude Code)',
        '"../nope/SKILL.md" does not exist',
        'doesn\'t mention the skill "shown"',
        'p is 1.0.0 here but 1.1.0 in its plugin.json',
      ]),
    );
    expect(messages(dir).some((m) => m.includes('"hidden"'))).toBe(false);
  });
});
