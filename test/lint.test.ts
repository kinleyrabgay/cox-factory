import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasBlock, isModel, lint, readMirror, readModels, readRules, topScalar } from '../scripts/lint.mjs';

const YAML = `version: 1
stack: react   # comment
commands:
  test: pnpm test
surfaces:
  ui:
    kind: browser
rules:
  - id: ARCH-1
    level: block
    rule: "Components never fetch data."
  - id: ARCH-1
    level: maybe
    rule: Dup.
  - level: warn
protected:
  - package.json
mirror:
  hook: src/missing.ts
models:
  planner: opus   # thinks
  writer: haiku
  builder: gpt-5
  painter: sonnet
`;

function repo(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-lint-'));
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['add', '.'], { cwd: dir });
  return dir;
}

describe('cox-factory lint script', () => {
  it('reads scalars, blocks, rules and mirror entries', () => {
    expect(topScalar(YAML, 'stack')).toBe('react');
    expect(hasBlock(YAML, 'surfaces')).toBe(true);
    expect(hasBlock(YAML, 'nothing')).toBe(false);
    expect(readRules(YAML)).toEqual([
      { id: 'ARCH-1', level: 'block', rule: 'Components never fetch data.' },
      { id: 'ARCH-1', level: 'maybe', rule: 'Dup.' },
      { level: 'warn' },
    ]);
    expect(readMirror(YAML)).toEqual([['hook', 'src/missing.ts']]);
    expect(readModels(YAML)).toEqual([['planner', 'opus'], ['writer', 'haiku'], ['builder', 'gpt-5'], ['painter', 'sonnet']]);
    expect(['opus', 'sonnet', 'haiku', 'inherit', 'claude-sonnet-5-5'].every(isModel)).toBe(true);
    expect(['gpt-5', 'Opus', 'big', ''].some(isModel)).toBe(false);
  });

  it('reports a missing blueprint', () => {
    expect(lint(repo({ 'package.json': '{}' }))).toEqual([expect.objectContaining({ level: 'error', where: '.cox/blueprint/blueprint.yaml' })]);
  });

  it('flags bad rules, missing mirrors, bad links and secrets', () => {
    const dir = repo({
      'package.json': '{}',
      '.cox/blueprint/blueprint.yaml': YAML,
      '.cox/blueprint/ARCHITECTURE.md': '# A',
      '.cox/blueprint/PRODUCT.md': '# P',
      '.cox/links.json': '[1]',
      '.cox/notes.md': 'ghp_abcdefghijklmnopqrstuvwxyz0123',
    });
    const messages = lint(dir).map((i) => `${i.level} ${i.message}`);
    expect(messages).toEqual(
      expect.arrayContaining([
        'error ARCH-1: duplicate id.',
        'error ARCH-1: `level` must be block or warn.',
        'error rule #3: no `id`.',
        'error rule #3: no `rule` text.',
        'warn mirror.hook "src/missing.ts" does not exist.',
        'error models.builder: "gpt-5" is not a model. Use opus, sonnet, haiku, inherit or a full model id.',
        expect.stringMatching(/^error models\.painter: unknown role/),
        'error must be a JSON object.',
        expect.stringMatching(/^error looks like it contains a token/),
      ]),
    );
    expect(messages.some((m) => m.includes('protected'))).toBe(false);
  });

  it('passes a complete setup', () => {
    const ok = YAML.replace(/  - id: ARCH-1\n    level: maybe\n    rule: Dup.\n  - level: warn\n/, '').replace('src/missing.ts', 'package.json').replace(/  builder: gpt-5\n  painter: sonnet\n/, '');
    const dir = repo({ 'package.json': '{}', '.cox/blueprint/blueprint.yaml': ok, '.cox/blueprint/ARCHITECTURE.md': '#', '.cox/blueprint/PRODUCT.md': '#', '.cox/links.json': '{"github":{"repo":"a/b"}}' });
    expect(lint(dir)).toEqual([]);
  });
});
