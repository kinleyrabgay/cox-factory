import path from 'node:path';
import type { Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import type { Project } from '../../../core/project.js';
import type { LinkKind } from '../../../shared/ba/links.js';
import { addBaProject, addLinks, editLink, createBaProject, DEFAULT_BA_PARENT, linksOf, listBaProjects, removeBaProject, removeLink } from '../../../core/ba/projects.js';
import type { CapacityService } from '../../ba/capacity.service.js';
import type { HumanAudit } from '../../services/audit.service.js';
import { body, respond } from '../respond.js';

export interface BaRouteDeps {
  project: Project;
  audit: HumanAudit;
  /** URL of the server running for a folder, or null. */
  liveUrl: (root: string) => Promise<string | null>;
  /** Start Cox for a folder in the background and return its URL. */
  launch: (root: string) => Promise<string>;
  /** Connect the GitHub board (the first board link, when none is connected yet). */
  connectBoard?: (url: string) => Promise<unknown>;
  boardConnected?: () => boolean;
  /** Who has work and who is free (GitHub). */
  capacity?: CapacityService;
}

/** Business-analysis projects (list, create, add, open, remove) and this project's links (GitHub, Asana, wiki…). */
export function baRoutes(app: Hono, deps: BaRouteDeps) {
  const here = deps.project.root;

  app.get('/ba/projects', (c) => respond(c, () => ({ projects: listBaProjects(here), defaultParent: DEFAULT_BA_PARENT })));

  app.post('/ba/projects', async (c) => {
    const { name, parent, links } = await body<{ name?: string; parent?: string; links?: string[] }>(c);
    return respond(c, () => {
      const out = createBaProject({ name: String(name ?? ''), ...(parent ? { parent: String(parent) } : {}), links: Array.isArray(links) ? links.map(String) : [] });
      deps.audit(AuditKind.Settings, `Created BA project ${out.project.root}`);
      return out;
    });
  });

  app.post('/ba/projects/add', async (c) => {
    const { root } = await body<{ root?: string }>(c);
    return respond(c, () => {
      const project = addBaProject(String(root ?? ''));
      deps.audit(AuditKind.Settings, `Added BA project ${project.root}`);
      return { project };
    });
  });

  app.post('/ba/projects/remove', async (c) => {
    const { root } = await body<{ root?: string }>(c);
    return respond(c, () => {
      const target = path.resolve(String(root ?? ''));
      if (target === path.resolve(here)) throw new Error('This is the project you have open. Switch to another one first.');
      removeBaProject(target);
      deps.audit(AuditKind.Settings, `Removed BA project ${target} from the list (files kept)`);
      return { projects: listBaProjects(here) };
    });
  });

  // Switch: the server already running for that folder, or one started in the background.
  app.post('/ba/projects/open', async (c) => {
    const { root } = await body<{ root?: string }>(c);
    return respond(c, async () => {
      const target = path.resolve(String(root ?? ''));
      if (target === path.resolve(here)) return { url: null, current: true, started: false };
      const project = listBaProjects(here).find((p) => path.resolve(p.root) === target);
      if (!project) throw new Error(`Not a BA project on your list: ${target}`);
      if (!project.exists) throw new Error(`The folder or its .cox/ is gone: ${target}`);
      const running = await deps.liveUrl(target);
      if (running) return { url: running, current: false, started: false };
      const url = await deps.launch(target);
      deps.audit(AuditKind.Settings, `Started BA project ${target}`);
      return { url, current: false, started: true };
    });
  });

  app.get('/ba/capacity', (c) =>
    respond(c, () => {
      if (!deps.capacity) throw new Error('Capacity needs GitHub: link a board or repo first.');
      return deps.capacity.team({ refresh: c.req.query('refresh') === '1' });
    }),
  );

  app.get('/ba/links', (c) => respond(c, () => ({ links: linksOf(deps.project) })));

  app.post('/ba/links', async (c) => {
    const { urls, url, kind, label } = await body<{ urls?: string[]; url?: string; kind?: LinkKind; label?: string }>(c);
    return respond(c, async () => {
      const list = Array.isArray(urls) ? urls.map(String) : url ? [{ url: String(url), ...(kind ? { kind } : {}), ...(label ? { label: String(label) } : {}) }] : [];
      const out = addLinks(deps.project, list);
      // The first GitHub board linked becomes the Board page's board.
      const board = out.added.find((l) => l.kind === 'github-board');
      let boardError: string | undefined;
      if (board && deps.connectBoard && !deps.boardConnected?.()) {
        try {
          await deps.connectBoard(board.url);
        } catch (err) {
          boardError = (err as Error).message;
        }
      }
      if (out.added.length) deps.audit(AuditKind.Settings, `Linked ${out.added.map((l) => l.url).join(', ')}`);
      return { ...out, ...(boardError ? { boardError } : {}) };
    });
  });

  app.patch('/ba/links', async (c) => {
    const { url, label, kind, newUrl } = await body<{ url?: string; label?: string; kind?: LinkKind; newUrl?: string }>(c);
    return respond(c, () => ({ links: editLink(deps.project, String(url ?? ''), { ...(label !== undefined ? { label } : {}), ...(kind ? { kind } : {}), ...(newUrl ? { url: newUrl } : {}) }) }));
  });

  app.post('/ba/links/remove', async (c) => {
    const { url } = await body<{ url?: string }>(c);
    return respond(c, () => {
      const links = removeLink(deps.project, String(url ?? ''));
      deps.audit(AuditKind.Settings, `Unlinked ${url}`);
      return { links };
    });
  });
}
