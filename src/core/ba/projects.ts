import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROJECT_DIR } from '../../shared/constants.js';
import type { BaLink, BaProject } from '../../shared/types/index.js';
import { LINK_KIND_IDS, LINK_KINDS, type LinkKind, type LinkKindMeta } from '../../shared/ba/links.js';
import { readJson, writeJson } from '../fs/json.js';
import { Project } from '../project.js';
import { coxHome } from '../workspaces/workspaces.js';

/**
 * Business-analysis projects: plain folders with a `.cox/` in mode `ba` (no git needed), listed in
 * `~/.cox/ba-projects.json` so the BA UI can show and switch between them. Each project's links
 * (GitHub board and repos, wiki, Asana, Jira, Figma…) live in its own `.cox/config.json`, so they
 * are shared with the team when `.cox/` is.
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

const GH_BOARD = /^https?:\/\/github\.com\/(orgs|users)\/([A-Za-z0-9][A-Za-z0-9-]*)\/projects\/(\d+)(?:[/?#].*)?$/;
const GH_WIKI = /^https?:\/\/github\.com\/([A-Za-z0-9][\w.-]*)\/([\w.-]+?)\/wiki(?:\/.*)?$/;
const GH_REPO = /^https?:\/\/github\.com\/([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:\.git)?\/?(?:[?#].*)?$/;

/**
 * What a URL points at (GitHub board, repo or wiki, Asana, Jira, Confluence, Notion, Google Drive,
 * Figma, Miro, Slack, Teams…), with a label. GitHub links are made canonical; others keep their URL.
 * `kind` forces a kind (an unknown host as "other", or a self-hosted Jira).
 */
export function classifyLink(raw: string, opts: { kind?: LinkKind; label?: string } = {}): BaLink {
  const url = String(raw ?? '').trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a link: ${url || '(empty)'}. Paste a full URL, e.g. https://github.com/orgs/acme/projects/3`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error(`Only web links: ${url}`);
  const label = (fallback: string) => (opts.label?.trim() || fallback).slice(0, 80);
  const host = parsed.hostname.toLowerCase();

  if (host === 'github.com' || host === 'www.github.com') {
    const clean = url.replace('://www.github.com', '://github.com');
    let m = GH_BOARD.exec(clean);
    if (m) return { kind: 'github-board', url: `https://github.com/${m[1]}/${m[2]}/projects/${m[3]}`, label: label(`${m[2]} board #${m[3]}`) };
    m = GH_WIKI.exec(clean);
    if (m) return { kind: 'github-wiki', url: `https://github.com/${m[1]}/${m[2]}/wiki`, label: label(`${m[1]}/${m[2]} wiki`) };
    m = GH_REPO.exec(clean);
    if (m && !['orgs', 'users', 'settings', 'topics', 'marketplace'].includes(m[1]!)) return { kind: 'github-repo', url: `https://github.com/${m[1]}/${m[2]}`, label: label(`${m[1]}/${m[2]}`) };
    if (!opts.kind) throw new Error(`Not a GitHub repo, Projects board or wiki: ${url}. Examples: ${LINK_KINDS['github-repo'].example}, ${LINK_KINDS['github-board'].example}, ${LINK_KINDS['github-wiki'].example}`);
  }

  let kind: LinkKind = opts.kind ?? 'other';
  if (!opts.kind) {
    // Jira and Confluence share *.atlassian.net: the wiki is under /wiki.
    if (/\.atlassian\.net$/.test(host)) kind = parsed.pathname.startsWith('/wiki') ? 'confluence' : 'jira';
    else {
      const hit = LINK_KIND_IDS.find((k) => {
        const meta = LINK_KINDS[k] as LinkKindMeta;
        return meta.host && meta.host.test(host);
      });
      if (hit) kind = hit;
    }
  }
  const name = parsed.pathname.split('/').filter(Boolean).pop();
  const fallback = kind === 'other' ? host.replace(/^www\./, '') : `${LINK_KINDS[kind].label}${name && !/^\d+$/.test(name) && name.length < 40 ? `: ${decodeURIComponent(name).replace(/[-_]+/g, ' ')}` : ''}`;
  return { kind, url, label: label(fallback) };
}

export function linksOf(project: Project): BaLink[] {
  return project.config.get().links.map((l) => ({ ...l }));
}

/** Add links (team config); one already there (same URL) is skipped. Returns all links and the new ones. */
export function addLinks(project: Project, input: (string | { url: string; kind?: LinkKind; label?: string })[]): { links: BaLink[]; added: BaLink[] } {
  const links = linksOf(project);
  const added: BaLink[] = [];
  for (const item of input) {
    const { url, ...opts } = typeof item === 'string' ? { url: item } : item;
    if (!String(url ?? '').trim()) continue;
    const link = classifyLink(url, opts);
    if (links.some((l) => l.url === link.url)) continue;
    links.push(link);
    added.push(link);
  }
  if (added.length) project.config.update({ links }, 'team');
  return { links, added };
}

/** Rename a link, change its kind, or point it at another URL (re-checked; must not duplicate another link). */
export function editLink(project: Project, url: string, change: { label?: string; kind?: LinkKind; url?: string }): BaLink[] {
  const links = linksOf(project);
  const i = links.findIndex((l) => l.url === url);
  if (i < 0) throw new Error(`No link ${url}`);
  let next: BaLink = { ...links[i]! };
  if (change.url !== undefined && change.url.trim() !== url) {
    const moved = classifyLink(change.url, change.kind && change.kind in LINK_KINDS ? { kind: change.kind } : {});
    if (links.some((l, k) => k !== i && l.url === moved.url)) throw new Error('That URL is already linked.');
    // Keep a name the person chose; a generated one follows the new URL.
    const custom = next.label !== classifyLink(next.url, { kind: next.kind }).label;
    next = { ...moved, ...(custom ? { label: next.label } : {}) };
  }
  if (change.label?.trim()) next.label = change.label.trim().slice(0, 80);
  if (change.kind && change.kind in LINK_KINDS) next.kind = change.kind;
  links[i] = next;
  project.config.update({ links }, 'team');
  return links;
}

export function removeLink(project: Project, url: string): BaLink[] {
  const links = linksOf(project).filter((l) => l.url !== String(url ?? '').trim());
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
    links: exists ? linksOf(project) : [],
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
