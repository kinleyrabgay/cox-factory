#!/usr/bin/env node
// Validate both plugins in this repo (cox-factory at the root, cox-ba in ba/) without Claude:
// manifests, versions, skill and agent frontmatter, links between skills, hooks, and that the
// READMEs list every skill a person can type. Plain Node, no dependencies; runs in CI.
//
//   node scripts/validate-plugin.mjs          # exit 1 on errors
//   node scripts/validate-plugin.mjs --json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Frontmatter keys Claude Code documents for skills; anything else is silently ignored, so it is a typo. */
export const SKILL_KEYS = new Set(['name', 'description', 'when_to_use', 'argument-hint', 'arguments', 'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell', 'metadata', 'license', 'compatibility', 'user-invocable', 'disable-model-invocation']);
export const AGENT_KEYS = new Set(['name', 'description', 'tools', 'disallowedTools', 'model', 'color', 'effort', 'skills', 'memory', 'isolation', 'background', 'maxTurns']);
export const DESCRIPTION_MAX = 600;
/**
 * Every skill must start from the project's own rules, so a skill run on its own still follows them.
 * cox skills load the blueprint; cox-ba skills read .cox/ba/. Exempt: skills that create
 * those rules, and ones that touch no code or stories.
 */
export const RULE_SOURCE = {
  cox: { mark: /references\/blueprint\.md|## 0\. Load the blueprint/, hint: 'reference ../mode/references/blueprint.md', exempt: ['blueprint', 'setup', 'tasks'] },
  'cox-ba': { mark: /\.cox\/ba\//, hint: 'read .cox/ba/ first', exempt: [] },
};
const NAME = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Parse YAML frontmatter strictly enough to catch what makes Claude Code skip a file: no fences,
 * duplicate keys, an unquoted value containing ": " or starting with a YAML indicator, an
 * unterminated quote. Returns { data, errors }. Values are strings (quotes removed).
 */
export function parseFrontmatter(text) {
  const errors = [];
  const data = {};
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
  if (!m) return { data, errors: ['no frontmatter (--- fences at the top)'] };
  for (const [i, line] of m[1].split(/\r?\n/).entries()) {
    if (!line.trim() || /^\s*#/.test(line) || /^\s/.test(line)) continue; // blank, comment, nested
    const kv = line.match(/^([A-Za-z0-9_-]+):(?:\s+(.*))?$/);
    if (!kv) {
      errors.push(`line ${i + 2}: not "key: value"`);
      continue;
    }
    const [, key, raw = ''] = kv;
    if (key in data) errors.push(`duplicate key "${key}"`);
    let value = raw.trim();
    if (/^'/.test(value)) {
      if (!/^'(?:[^']|'')*'$/.test(value)) errors.push(`${key}: unterminated single quote`);
      value = value.slice(1, -1).replace(/''/g, "'");
    } else if (/^"/.test(value)) {
      if (!/^"(?:[^"\\]|\\.)*"$/.test(value)) errors.push(`${key}: unterminated double quote`);
      value = value.slice(1, -1);
    } else if (value) {
      if (/^[[{&*!|>%@`]/.test(value) && !/^\[.*\]$/.test(value)) errors.push(`${key}: starts with a YAML indicator; quote it`);
      if (/: /.test(value)) errors.push(`${key}: contains ": " unquoted; quote the value`);
      if (/ #/.test(value)) value = value.replace(/ #.*$/, '');
    }
    data[key] = value;
  }
  return { data, errors };
}

/** Paths a skill file points at inside the plugin: ../<skill>/SKILL.md, references/…, playbooks/…, templates/…. */
export function localLinks(text) {
  const out = new Set();
  const re = /(?:\.\.\/[a-z0-9-]+\/)?(?:SKILL\.md|(?:references|playbooks|templates|stacks)\/[A-Za-z0-9._/-]+\.(?:md|ya?ml|mjs))/g;
  for (const m of text.matchAll(re)) {
    const prev = text[m.index - 1] ?? '';
    if (prev && /[A-Za-z0-9_.<>/-]/.test(prev)) continue; // part of a longer or placeholder path
    out.add(m[0]);
  }
  return [...out];
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** The newest released version in a Keep a Changelog file (`## [x.y.z]`), or null. */
export function changelogVersion(file) {
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8').match(/^## \[(\d+\.\d+\.\d+)\]/m)?.[1] ?? null;
}

function dirs(d) {
  return fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
}

/** Check one plugin folder. */
function checkPlugin(dir, add) {
  const rel = (p) => path.relative(ROOT, p) || '.';
  const manifestFile = path.join(dir, '.claude-plugin', 'plugin.json');
  let manifest = {};
  try {
    manifest = readJson(manifestFile);
  } catch (err) {
    add(rel(manifestFile), `unreadable: ${err.message}`);
    return null;
  }
  if (!manifest.name || !NAME.test(manifest.name)) add(rel(manifestFile), '`name` missing or not kebab-case');
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) add(rel(manifestFile), '`version` must be x.y.z');
  if (!manifest.description) add(rel(manifestFile), '`description` missing');
  const logged = changelogVersion(path.join(dir, 'CHANGELOG.md'));
  if (logged && manifest.version && logged !== manifest.version) add(rel(manifestFile), `version ${manifest.version} but CHANGELOG.md's newest release is ${logged}`);

  const skills = [];
  for (const name of dirs(path.join(dir, 'skills'))) {
    const file = path.join(dir, 'skills', name, 'SKILL.md');
    if (!fs.existsSync(file)) {
      add(rel(path.join(dir, 'skills', name)), 'no SKILL.md');
      continue;
    }
    const text = fs.readFileSync(file, 'utf8');
    const { data, errors } = parseFrontmatter(text);
    for (const e of errors) add(rel(file), e);
    for (const k of Object.keys(data)) if (!SKILL_KEYS.has(k)) add(rel(file), `unknown frontmatter key "${k}" (ignored by Claude Code)`);
    if (data.name !== name) add(rel(file), `name "${data.name ?? ''}" must equal its folder "${name}"`);
    if (!data.description) add(rel(file), '`description` missing');
    else if (data.description.length > DESCRIPTION_MAX) add(rel(file), `description is ${data.description.length} characters (max ${DESCRIPTION_MAX}); every session pays for it`);
    for (const flag of ['user-invocable', 'disable-model-invocation']) if (flag in data && !['true', 'false'].includes(data[flag])) add(rel(file), `${flag} must be true or false`);
    const skillDir = path.dirname(file);
    const files = [file, ...['references', 'playbooks'].flatMap((sub) => (fs.existsSync(path.join(skillDir, sub)) ? fs.readdirSync(path.join(skillDir, sub)).filter((f) => f.endsWith('.md')).map((f) => path.join(skillDir, sub, f)) : []))];
    for (const f of files) {
      for (const link of localLinks(fs.readFileSync(f, 'utf8'))) {
        const target = path.resolve(link.startsWith('../') ? skillDir : f === file ? skillDir : skillDir, link);
        if (!target.startsWith(dir + path.sep) && target !== dir) add(rel(f), `"${link}" points outside the plugin`);
        else if (!fs.existsSync(target)) add(rel(f), `"${link}" does not exist`);
      }
    }
    const rules = RULE_SOURCE[manifest.name];
    if (rules && !rules.exempt.includes(name) && !rules.mark.test(text)) add(rel(file), `doesn't load the project's rules first (${rules.hint})`);
    skills.push({ name, userInvocable: data['user-invocable'] !== 'false' });
  }

  const agentsDir = path.join(dir, 'agents');
  if (fs.existsSync(agentsDir)) {
    for (const f of fs.readdirSync(agentsDir).filter((x) => x.endsWith('.md'))) {
      const file = path.join(agentsDir, f);
      const { data, errors } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
      for (const e of errors) add(rel(file), e);
      for (const k of Object.keys(data)) if (!AGENT_KEYS.has(k)) add(rel(file), `unknown frontmatter key "${k}"`);
      if (data.name !== f.replace(/\.md$/, '')) add(rel(file), `name "${data.name ?? ''}" must equal the file name`);
      if (!data.description) add(rel(file), '`description` missing');
    }
  }

  for (const cfg of ['hooks/hooks.json', '.mcp.json']) {
    const file = path.join(dir, cfg);
    if (!fs.existsSync(file)) continue;
    let json;
    try {
      json = readJson(file);
    } catch (err) {
      add(rel(file), `not valid JSON: ${err.message}`);
      continue;
    }
    for (const m of JSON.stringify(json).matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^"\\ ]+)/g)) {
      if (!fs.existsSync(path.join(dir, m[1]))) add(rel(file), `${m[1]} does not exist`);
    }
  }

  const readme = path.join(dir, 'README.md');
  const readmeText = fs.existsSync(readme) ? fs.readFileSync(readme, 'utf8') : '';
  for (const s of skills.filter((x) => x.userInvocable)) {
    if (!new RegExp('(?:/|:|`)' + s.name + '(?![a-z0-9-])').test(readmeText)) add(rel(readme), `doesn't mention the skill "${s.name}"`);
  }
  return manifest;
}

export function validate(root = ROOT) {
  const issues = [];
  const add = (where, message) => issues.push({ where, message });
  let market;
  try {
    market = readJson(path.join(root, '.claude-plugin', 'marketplace.json'));
  } catch (err) {
    add('.claude-plugin/marketplace.json', `unreadable: ${err.message}`);
    return issues;
  }
  const names = new Set();
  for (const entry of market.plugins ?? []) {
    if (names.has(entry.name)) add('.claude-plugin/marketplace.json', `duplicate plugin "${entry.name}"`);
    names.add(entry.name);
    if (!/^\.\/?/.test(entry.source ?? '') || /\.\./.test(entry.source ?? '')) {
      add('.claude-plugin/marketplace.json', `${entry.name}: source must be a relative "./" path inside the repo`);
      continue;
    }
    const dir = path.resolve(root, entry.source);
    const manifest = checkPlugin(dir, add);
    if (!manifest) continue;
    if (manifest.name !== entry.name) add('.claude-plugin/marketplace.json', `entry "${entry.name}" but ${entry.source} is "${manifest.name}"`);
    if (entry.version && entry.version !== manifest.version) add('.claude-plugin/marketplace.json', `${entry.name} is ${entry.version} here but ${manifest.version} in its plugin.json`);
  }
  return issues;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const issues = validate();
  if (process.argv.includes('--json')) console.log(JSON.stringify(issues, null, 2));
  else if (!issues.length) console.log('✔ both plugins are valid');
  else for (const i of issues) console.log(`✖ ${i.where}: ${i.message}`);
  if (issues.length) process.exitCode = 1;
}
