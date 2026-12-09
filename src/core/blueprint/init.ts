import fs from 'node:fs';
import path from 'node:path';
import { BLUEPRINT_DIR, BLUEPRINT_FILE, blueprintDir } from './blueprint.js';
import { factorySkillsDir } from './factory-skills.js';

/**
 * Starter blueprints from cox-factory (skills/blueprint): a stack preset plus the
 * ARCHITECTURE.md and PRODUCT.md templates. The `/blueprint init` skill does a deeper
 * job (reads the repo, drafts the prose); this gives a project a correct skeleton offline.
 */

/** Where the blueprint skill's files are (stack presets and templates). */
export function factoryBlueprintDir(): string | null {
  const skills = factorySkillsDir();
  return skills && fs.existsSync(path.join(skills, 'blueprint', 'stacks')) ? path.join(skills, 'blueprint') : null;
}

export function blueprintStacks(): string[] {
  const dir = factoryBlueprintDir();
  if (!dir) return [];
  return fs.readdirSync(path.join(dir, 'stacks')).filter((f) => f.endsWith('.yaml')).map((f) => f.replace(/\.yaml$/, '')).sort();
}

const has = (root: string, f: string) => fs.existsSync(path.join(root, f));

/** A best guess at the stack from the files in the repo. */
export function detectStack(root: string): string {
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {};
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  } catch {
    /* not a node project */
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (has(root, 'pubspec.yaml')) return 'flutter';
  if (deps['@angular/core']) return 'angular';
  if (deps['react-native'] || deps.expo) return 'react-native';
  if (deps.next) return 'nextjs';
  if (deps.react) return 'react';
  if (deps.express || deps.hono || deps.fastify || deps['@nestjs/core'] || deps.koa) return 'node-api';
  if (has(root, 'pyproject.toml') || has(root, 'requirements.txt') || has(root, 'setup.py')) return 'python';
  return 'generic';
}

function gitBase(root: string): string {
  try {
    const head = fs.readFileSync(path.join(root, '.git', 'refs', 'remotes', 'origin', 'HEAD'), 'utf8');
    return head.trim().split('/').pop() || 'main';
  } catch {
    return 'main';
  }
}

export interface InitResult {
  stack: string;
  created: string[];
  skipped: string[];
}

/** Create `.cox/blueprint/` from a stack preset. Existing files are never overwritten. */
export function initBlueprint(root: string, stack?: string): InitResult {
  const src = factoryBlueprintDir();
  if (!src) throw new Error('The cox-factory blueprint templates are missing from this install.');
  const chosen = stack ?? detectStack(root);
  const preset = path.join(src, 'stacks', `${chosen}.yaml`);
  if (!fs.existsSync(preset)) throw new Error(`Unknown stack "${chosen}". Choose one of: ${blueprintStacks().join(', ')}.`);
  const dir = blueprintDir(root);
  fs.mkdirSync(path.join(dir, 'areas'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'adr'), { recursive: true });
  const body = fs
    .readFileSync(preset, 'utf8')
    .replace(/^#.*\n/gm, '')
    .trim();
  const yaml = [
    `# ${BLUEPRINT_DIR}/${BLUEPRINT_FILE}: how this project is built. Every Cox bot reads it.`,
    `# Started from the "${chosen}" preset. Make the commands and rules match this repo, then run: cox blueprint lint`,
    `version: 1`,
    `name: ${path.basename(root)}`,
    body,
    ``,
    `git:`,
    `  base: ${gitBase(root)}          # the factory works on the branch you run it from; it never creates one`,
    ``,
  ].join('\n');
  const files: [string, () => string][] = [
    [BLUEPRINT_FILE, () => yaml],
    ['ARCHITECTURE.md', () => fs.readFileSync(path.join(src, 'templates', 'ARCHITECTURE.md'), 'utf8')],
    ['PRODUCT.md', () => fs.readFileSync(path.join(src, 'templates', 'PRODUCT.md'), 'utf8')],
  ];
  const created: string[] = [];
  const skipped: string[] = [];
  for (const [name, content] of files) {
    const f = path.join(dir, name);
    const rel = path.join(BLUEPRINT_DIR, name);
    if (fs.existsSync(f)) skipped.push(rel);
    else {
      fs.writeFileSync(f, content());
      created.push(rel);
    }
  }
  return { stack: chosen, created, skipped };
}
