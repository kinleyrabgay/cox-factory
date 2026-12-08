import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { BlueprintIssue, BlueprintRule, BlueprintSummary } from '../../shared/types/index.js';

export type { BlueprintIssue, BlueprintRule, BlueprintSummary };

/**
 * The project blueprint (cox-factory): `.cox/blueprint/` says how this project is built
 * (blueprint.yaml, ARCHITECTURE.md) and who it is for (PRODUCT.md). Every bot reads it,
 * so the same team follows Angular rules in one repo and Flutter rules in the next.
 */

export const BLUEPRINT_DIR = path.join('.cox', 'blueprint');
export const BLUEPRINT_FILE = 'blueprint.yaml';

export interface BlueprintData {
  name?: string;
  stack?: string;
  commands?: Record<string, string>;
  surfaces?: Record<string, Record<string, unknown>>;
  rules?: BlueprintRule[];
  protected?: string[];
  generated?: string[];
  mirror?: Record<string, string>;
  git?: { base?: string; branch?: string };
  commit?: { style?: string; scopes?: string[] };
  pr?: { template?: string; draft?: boolean };
  tracker?: string;
}

export interface Blueprint {
  /** Absolute path of `.cox/blueprint/`. */
  dir: string;
  /** blueprint.yaml as written ('' when the file is missing). */
  yaml: string;
  data: BlueprintData;
  architecture: string;
  product: string;
  /** Area notes (areas/*.md): name → text. */
  areas: { name: string; file: string; text: string }[];
  /** Architecture decision records (adr/*.md), by file name. */
  adrs: string[];
  /** Problems found while reading (bad YAML). */
  errors: string[];
}

export function blueprintDir(root: string) {
  return path.join(root, BLUEPRINT_DIR);
}

const read = (file: string) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

const mdFiles = (dir: string) => {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  } catch {
    return [];
  }
};

/** Parse blueprint YAML (gray-matter ships js-yaml; front matter is just YAML between fences). */
export function parseBlueprintYaml(yaml: string): { data: BlueprintData; error?: string } {
  if (!yaml.trim()) return { data: {} };
  try {
    const data = matter(`---\n${yaml}\n---\n`).data as BlueprintData;
    return { data: data && typeof data === 'object' ? data : {} };
  } catch (err) {
    return { data: {}, error: `blueprint.yaml: ${(err as Error).message.split('\n')[0]}` };
  }
}

/** Read the project's blueprint, or null when it has none. */
export function loadBlueprint(root: string): Blueprint | null {
  const dir = blueprintDir(root);
  if (!fs.existsSync(dir)) return null;
  const yaml = read(path.join(dir, BLUEPRINT_FILE));
  const { data, error } = parseBlueprintYaml(yaml);
  return {
    dir,
    yaml,
    data,
    architecture: read(path.join(dir, 'ARCHITECTURE.md')),
    product: read(path.join(dir, 'PRODUCT.md')),
    areas: mdFiles(path.join(dir, 'areas')).map((f) => ({ name: f.replace(/\.md$/, ''), file: path.join(BLUEPRINT_DIR, 'areas', f), text: read(path.join(dir, 'areas', f)) })),
    adrs: mdFiles(path.join(dir, 'adr')),
    errors: error ? [error] : [],
  };
}

/** The blueprint's rules, with malformed entries dropped. */
export function rulesOf(bp: Blueprint): BlueprintRule[] {
  return (Array.isArray(bp.data.rules) ? bp.data.rules : []).filter((r): r is BlueprintRule => !!r && typeof r === 'object' && typeof r.id === 'string' && typeof r.rule === 'string');
}

/** "lint: npm run lint · test: npx vitest run" for the commands a builder must run. */
export function commandsLine(bp: Blueprint, keys = ['lint', 'types', 'test', 'build']): string {
  const cmds = bp.data.commands ?? {};
  return keys.filter((k) => typeof cmds[k] === 'string' && cmds[k]).map((k) => `${k}: \`${cmds[k]}\``).join(' · ');
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n… (cut; read the file for the rest)` : s);

/**
 * The blueprint as a system-prompt block. It is stable between runs, so it stays in the
 * cached prompt prefix. Long prose is clipped; areas are listed by path for bots to read.
 */
export function blueprintContext(bp: Blueprint, limit = 14_000): string {
  const d = bp.data;
  const list = (xs?: string[]) => (Array.isArray(xs) && xs.length ? xs.map((x) => `\`${x}\``).join(', ') : '');
  const rules = rulesOf(bp);
  const mirror = Object.entries(d.mirror ?? {}).filter(([, v]) => typeof v === 'string');
  const machine = [
    `## Project blueprint (${BLUEPRINT_DIR})`,
    `This project's blueprint is the house style. Follow it over your own habits. If the code contradicts it, say so instead of guessing.`,
    d.stack ? `**Stack:** ${d.stack}${d.name ? ` (${d.name})` : ''}` : '',
    commandsLine(bp, Object.keys(d.commands ?? {})) ? `**Commands:** ${commandsLine(bp, Object.keys(d.commands ?? {}))}` : '',
    rules.length ? `**Rules** (block = review fails, warn = review notes it; cite the id):\n${rules.map((r) => `- ${r.id} [${r.level}] ${r.rule}${r.paths?.length ? ` (${r.paths.join(', ')})` : ''}`).join('\n')}` : '',
    list(d.protected) ? `**Protected** (ask before editing): ${list(d.protected)}` : '',
    list(d.generated) ? `**Generated** (never edit; regenerate${d.commands?.generate ? ` with \`${d.commands.generate}\`` : ''}): ${list(d.generated)}` : '',
    mirror.length ? `**Mirror files** (copy their structure for new work of that kind):\n${mirror.map(([k, v]) => `- ${k}: \`${v}\``).join('\n')}` : '',
    d.commit?.style ? `**Commits:** ${d.commit.style}${d.commit.scopes?.length ? `, scopes: ${d.commit.scopes.join(', ')}` : ''}` : '',
    bp.areas.length ? `**Area notes** (read the one for the code you touch): ${bp.areas.map((a) => `\`${a.file}\``).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const left = Math.max(0, limit - machine.length);
  const product = bp.product.trim() ? `### PRODUCT.md (who this is for, what good looks like, what we said no to)\n${clip(bp.product.trim(), Math.floor(left * 0.4))}` : '';
  const arch = bp.architecture.trim() ? `### ARCHITECTURE.md\n${clip(bp.architecture.trim(), left - product.length)}` : '';
  return [machine, product, arch].filter(Boolean).join('\n\n');
}

/** Cheap structural checks (the /blueprint lint skill goes deeper). */
export function lintBlueprint(root: string, bp: Blueprint): BlueprintIssue[] {
  const out: BlueprintIssue[] = bp.errors.map((message) => ({ level: 'error' as const, message }));
  const d = bp.data;
  if (!bp.yaml.trim()) out.push({ level: 'error', message: `${BLUEPRINT_DIR}/${BLUEPRINT_FILE} is missing.` });
  else {
    if (!d.stack) out.push({ level: 'error', message: 'blueprint.yaml has no `stack`.' });
    if (!d.commands || !Object.keys(d.commands).length) out.push({ level: 'error', message: 'blueprint.yaml has no `commands`; bots will not know how to test.' });
    if (!d.surfaces || !Object.keys(d.surfaces).length) out.push({ level: 'warn', message: 'blueprint.yaml has no `surfaces`; QA will not know where to prove work.' });
  }
  const ids = new Set<string>();
  for (const r of Array.isArray(d.rules) ? d.rules : []) {
    if (!r || typeof r !== 'object' || !r.id) out.push({ level: 'error', message: `A rule has no id: ${JSON.stringify(r).slice(0, 80)}` });
    else if (ids.has(r.id)) out.push({ level: 'error', message: `Rule id ${r.id} is used twice.` });
    else ids.add(r.id);
    if (r && r.level !== 'block' && r.level !== 'warn') out.push({ level: 'warn', message: `Rule ${r.id ?? '?'} level should be block or warn.` });
  }
  for (const [kind, p] of Object.entries(d.mirror ?? {})) {
    if (typeof p === 'string' && !fs.existsSync(path.join(root, p))) out.push({ level: 'warn', message: `Mirror "${kind}" points at ${p}, which does not exist.` });
  }
  const template = (s: string) => /<One paragraph/.test(s);
  if (!bp.architecture.trim()) out.push({ level: 'warn', message: 'ARCHITECTURE.md is missing or empty.' });
  else if (template(bp.architecture)) out.push({ level: 'warn', message: 'ARCHITECTURE.md is still the template; fill it in (or run /blueprint init in Claude Code to draft it).' });
  if (!bp.product.trim()) out.push({ level: 'warn', message: 'PRODUCT.md is missing; readbacks and the intent check have less to go on.' });
  else if (template(bp.product)) out.push({ level: 'warn', message: 'PRODUCT.md is still the template; readbacks and the intent check need it filled in.' });
  return out;
}

export function summarizeBlueprint(root: string): BlueprintSummary {
  const bp = loadBlueprint(root);
  const strs = (xs: unknown) => (Array.isArray(xs) ? xs.map(String) : []);
  if (!bp) {
    return { exists: false, path: BLUEPRINT_DIR, name: null, stack: null, commands: {}, rules: [], protected: [], generated: [], mirror: {}, files: { architecture: false, product: false, areas: [], adrs: [] }, issues: [] };
  }
  return {
    exists: true,
    path: BLUEPRINT_DIR,
    name: bp.data.name ?? null,
    stack: bp.data.stack ?? null,
    commands: Object.fromEntries(Object.entries(bp.data.commands ?? {}).map(([k, v]) => [k, String(v)])),
    rules: rulesOf(bp),
    protected: strs(bp.data.protected),
    generated: strs(bp.data.generated),
    mirror: Object.fromEntries(Object.entries(bp.data.mirror ?? {}).map(([k, v]) => [k, String(v)])),
    files: { architecture: !!bp.architecture.trim(), product: !!bp.product.trim(), areas: bp.areas.map((a) => a.name), adrs: bp.adrs },
    issues: lintBlueprint(root, bp),
  };
}
