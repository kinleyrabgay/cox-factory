import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROJECT_DIR } from '../../shared/constants.js';
import type { BaLink, BaLinks, BaProject } from '../../shared/types/index.js';
import { readJson, writeJson } from '../fs/json.js';
import { Project } from '../project.js';
import { coxHome } from '../workspaces/workspaces.js';

/**
 * Business-analysis projects: plain folders with a `.cox/` in mode `ba` (no git needed), listed in
 * `~/.cox/ba-projects.json` so the BA UI can show and switch between them. Each project's GitHub
 * links (repos, Projects boards, wikis) live in its own `.cox/config.json`, so they are shared
 * with the team when `.cox/` is.
 */

interface Registry {
  projects: { root: string; addedAt: string }[];
}

export const baRegistryFile = () => path.join(coxHome(), 'ba-projects.json');
/** Where new projects go unless you say otherwise. */
export const DEFAULT_BA_PARENT = path.join(os.homedir(), 'Desktop');

const readRegistry = (): Registry => {
  const r = readJson<Registry>(baRegistryFile(), { projects: [] });
  return { projects: Array.isArray(r.projects) ? r.projects.filter((p) => p && typeof p.root === 'string') : [] };
};
const writeRegistry = (r: Registry) => {
  fs.mkdirSync(path.dirname(baRegistryFile()), { recursive: true });
  writeJson(baRegistryFile(), r);
};

const expandHome = (p: string) => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);

// ── links ────────────────────────────────────────────────────────────────────────────────────────

const REPO = /^https?:\/\/github\.com\/([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:\.git)?\/?(?:[?#].*)?$/;
const WIKI = /^https?:\/\/github\.com\/([A-Za-z0-9][\w.-]*)\/([\w.-]+?)\/wiki(?:\/.*)?$/;
const BOARD = /^https?:\/\/github\.com\/(orgs|users)\/([A-Za-z0-9][A-Za-z0-9-]*)\/projects\/(\d+)(?:[/?#].*)?$/;

/** What a GitHub URL points at: a repo, a Projects (v2) board or a repo's wiki, in canonical form. */
export function classifyLink(raw: string): BaLink {
  const url = String(raw ?? '').trim();
  let m = BOARD.exec(url);
  if (m) return { kind: 'board', url: `https://github.com/${m[1]}/${m[2]}/projects/${m[3]}`, label: `${m[2]} #${m[3]}` };
  m = WIKI.exec(url);
  if (m) return { kind: 'wiki', url: `https://github.com/${m[1]}/${m[2]}/wiki`, label: `${m[1]}/${m[2]} wiki` };
  m = REPO.exec(url);
  if (m && !['orgs', 'users', 'settings', 'topics'].includes(m[1]!)) return { kind: 'repo', url: `https://github.com/${m[1]}/${m[2]}`, label: `${m[1]}/${m[2]}` };
  throw new Error(`Not a GitHub repo, Projects board or wiki link: ${url || '(empty)'}. Examples: https://github.com/acme/web, https://github.com/orgs/acme/projects/3, https://github.com/acme/web/wiki`);
}

const KEY: Record<BaLink['kind'], keyof BaLinks> = { repo: 'repos', board: 'boards', wiki: 'wikis' };

export function linksOf(project: Project): BaLinks {
  const l = project.config.get().links;
  return { repos: [...l.repos], boards: [...l.boards], wikis: [...l.wikis] };
}

/** Add links (team config). Returns the links as saved and the ones that were new. */
export function addLinks(project: Project, urls: string[]): { links: BaLinks; added: BaLink[] } {
  const links = linksOf(project);
  const added: BaLink[] = [];
  for (const raw of urls.map((u) => u.trim()).filter(Boolean)) {
    const link = classifyLink(raw);
    const list = links[KEY[link.kind]];
    if (!list.includes(link.url)) {
      list.push(link.url);
      added.push(link);
    }
  }
  if (added.length) project.config.update({ links }, 'team');
  return { links, added };
}

export function removeLink(project: Project, raw: string): BaLinks {
  const link = classifyLink(raw);
  const links = linksOf(project);
  links[KEY[link.kind]] = links[KEY[link.kind]].filter((u) => u !== link.url);
  project.config.update({ links }, 'team');
  return links;
}

// ── projects ─────────────────────────────────────────────────────────────────────────────────────

function describe(root: string, addedAt: string, current?: string): BaProject {
  const project = new Project(root);
  const exists = fs.existsSync(root) && project.exists();
  return {
    name: path.basename(root),
    root,
    addedAt,
    exists,
    mode: exists ? project.mode() : null,
    links: exists ? linksOf(project) : { repos: [], boards: [], wikis: [] },
    current: !!current && path.resolve(current) === path.resolve(root),
  };
}

/** Every registered BA project, newest first; `current` marks the one this server runs. */
export function listBaProjects(current?: string): BaProject[] {
  const reg = readRegistry();
  if (current && !reg.projects.some((p) => path.resolve(p.root) === path.resolve(current)) && new Project(current).exists() && new Project(current).mode() === 'ba') {
    reg.projects.push({ root: path.resolve(current), addedAt: new Date().toISOString() });
    writeRegistry(reg);
  }
  return reg.projects.map((p) => describe(p.root, p.addedAt, current)).sort((a, b) => Number(b.current) - Number(a.current) || b.addedAt.localeCompare(a.addedAt));
}

function register(root: string) {
  const reg = readRegistry();
  if (!reg.projects.some((p) => path.resolve(p.root) === root)) {
    reg.projects.push({ root, addedAt: new Date().toISOString() });
    writeRegistry(reg);
  }
}

const NAME = /^[\w][\w .-]{0,79}$/;

/**
 * New BA project: makes `<parent>/<name>/`, sets up `.cox/` for business analysis and saves the
 * links. Refuses a folder that already has a dev `.cox/`.
 */
export function createBaProject(input: { name: string; parent?: string; links?: string[] }): { project: BaProject; created: string[] } {
  const name = String(input.name ?? '').trim();
  if (!NAME.test(name) || name === '.' || name === '..') throw new Error('Give the project a folder name: letters, numbers, spaces, dots, dashes or underscores.');
  const parent = path.resolve(expandHome(String(input.parent ?? '').trim() || DEFAULT_BA_PARENT));
  if (!fs.existsSync(parent)) throw new Error(`The parent folder doesn't exist: ${parent}`);
  const root = path.join(parent, name);
  // Check links before touching the disk, so a typo doesn't leave half a project behind.
  for (const u of input.links ?? []) if (u.trim()) classifyLink(u);
  fs.mkdirSync(root, { recursive: true });
  const project = new Project(root);
  const created = project.init({ mode: 'ba' });
  if (input.links?.length) addLinks(project, input.links);
  register(root);
  return { project: describe(root, new Date().toISOString()), created };
}

/** Add an existing folder: one with a BA `.cox/`, or one without `.cox/` (set up for BA now). */
export function addBaProject(folder: string): BaProject {
  const root = path.resolve(expandHome(String(folder ?? '').trim()));
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`No such folder: ${root}`);
  const project = new Project(root);
  if (project.exists() && project.mode() !== 'ba') throw new Error(`${root} has a ${PROJECT_DIR}/ for the dev team. Use another folder, or switch it with \`cox mode ba\` there.`);
  if (!project.exists()) project.init({ mode: 'ba' });
  register(root);
  return describe(root, new Date().toISOString());
}

/** Take a project off the list. Its folder and files stay. */
export function removeBaProject(folder: string): void {
  const root = path.resolve(expandHome(folder));
  const reg = readRegistry();
  writeRegistry({ projects: reg.projects.filter((p) => path.resolve(p.root) !== root) });
}
