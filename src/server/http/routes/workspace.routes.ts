import type { Context, Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import type { WorkspaceService } from '../../workspaces/workspace.service.js';
import type { HumanAudit } from '../../services/audit.service.js';
import { body, respond } from '../respond.js';

/** The open project (null on a plain folder), its merged map and syncing every repo; plus Settings → Projects. */
export function workspaceRoutes(app: Hono, workspace: WorkspaceService, audit: HumanAudit, humanName: () => string = () => 'human') {
  // `null` outside a workspace (respond() would turn it into `{ ok: true }`, which the UI reads as a workspace).
  app.get('/workspace', (c) => c.json(workspace.view() ?? null));
  app.get('/workspace/graph', (c) => respond(c, () => workspace.graph({ hidden: c.req.query('hidden') === '1' })));
  app.get('/workspace/edges', (c) => respond(c, () => workspace.crossEdges({ hidden: c.req.query('hidden') === '1' })));

  // ----- Settings → Projects (owner only: the team room's access policy denies members) -----
  app.get('/workspaces', (c) => respond(c, () => workspace.workspaces()));
  // Home: open another saved project (its running server, or one started in the background).
  app.post('/workspaces/open', async (c) => {
    const { ref } = await body<{ ref?: string }>(c);
    return respond(c, async () => {
      const out = await workspace.open(String(ref ?? ''));
      if (out.started) audit(AuditKind.Settings, `Started project ${ref} from Home`);
      return out;
    });
  });
  app.post('/workspaces', async (c) => {
    const { name } = await body<{ name?: string }>(c);
    return respond(c, () => {
      const created = workspace.createWorkspace(String(name ?? ''));
      audit(AuditKind.Settings, `Created workspace ${created.name}`);
      return { workspace: created };
    });
  });
  app.post('/projects', async (c) => {
    const { name, paths, primary, workspace: ws } = await body<{ name?: string; paths?: string[]; primary?: string; workspace?: string }>(c);
    return respond(c, () => {
      const { project, sharedWith } = workspace.create(String(name ?? ''), Array.isArray(paths) ? paths : [], { ...(primary ? { primary } : {}), ...(ws ? { workspace: ws } : {}) });
      const ref = `${project.workspace}/${project.name}`;
      audit(AuditKind.Settings, `Created project ${ref} (${project.repos.map((r) => r.id).join(', ')})`);
      return { project, sharedWith, start: `cox start --project ${ref}` };
    });
  });
  const editProject = async (c: Context, ref: string | undefined) => {
    const change = await body<{ add?: string; remove?: string; primary?: string; repo?: string; devCommand?: string; url?: string }>(c);
    return respond(c, () => {
      const next = workspace.edit(ref, change);
      const what = change.add ? `added ${change.add}` : change.remove ? `removed ${change.remove}` : change.primary ? `primary is now ${change.primary}` : `app settings of ${change.repo}`;
      audit(AuditKind.Settings, `Project ${next.workspace}/${next.name}: ${what}`);
      return { project: next, view: workspace.view() };
    });
  };
  app.patch('/projects', (c) => editProject(c, undefined));
  app.patch('/projects/:workspace/:name', (c) => editProject(c, `${c.req.param('workspace')}/${c.req.param('name')}`));

  // ----- cross-repo links: confirm, hide, add (committed in the primary repo) -----
  app.post('/workspace/links', async (c) => {
    const { key, action } = await body<{ key?: string; action?: 'confirm' | 'hide' | 'reset' }>(c);
    return respond(c, () => {
      const out = workspace.decideLink(String(key ?? ''), action ?? 'confirm');
      audit(AuditKind.Settings, `Workspace link ${action ?? 'confirm'}: ${key}`);
      return out;
    });
  });
  app.post('/workspace/links/manual', async (c) => {
    const input = await body<{ fromRepo?: string; from?: string; toRepo?: string; to?: string; note?: string }>(c);
    return respond(c, () => {
      // The links file is committed: keep the name, not the email.
      const out = workspace.addLink(input, humanName().replace(/\s*<[^>]*>\s*$/, ''));
      audit(AuditKind.Settings, `Workspace link added: ${input.fromRepo}:${input.from} → ${input.toRepo}:${input.to}`);
      return out;
    });
  });
  app.delete('/workspace/links/manual', async (c) => {
    const key = c.req.query('key') ?? '';
    return respond(c, () => {
      const out = workspace.removeLink(key);
      audit(AuditKind.Settings, `Workspace link removed: ${key}`);
      return out;
    });
  });
  app.post('/workspace/sync', async (c) => {
    const { cards } = await body<{ cards?: boolean }>(c);
    return respond(c, () => {
      const repos = workspace.registry.list();
      audit(AuditKind.Settings, `Workspace context sync started for ${repos.map((r) => r.id).join(', ')}${cards ? ' (with cards)' : ''}`);
      // Runs in the background, repo by repo; each repo's progress arrives over the live channel.
      void (async () => {
        for (const r of repos) await workspace.context(r.id).sync({ cards: cards === true }).catch(() => {});
      })();
      return workspace.view();
    });
  });
}
