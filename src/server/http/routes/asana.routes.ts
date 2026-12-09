import type { Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import type { AsanaService } from '../../ba/asana.service.js';
import type { HumanAudit } from '../../services/audit.service.js';
import { body, respond } from '../respond.js';

/** Asana: connect a token, the linked projects and their tasks, create, edit, move, comment, delete. */
export function asanaRoutes(app: Hono, asana: AsanaService, audit: HumanAudit) {
  app.get('/ba/asana', (c) => c.json(asana.status()));
  app.put('/ba/asana/token', async (c) => {
    const { token } = await body<{ token?: string }>(c);
    return respond(c, async () => {
      const me = await asana.connect(String(token ?? ''));
      audit(AuditKind.Settings, `Connected Asana as ${me.name}`);
      return me;
    });
  });
  app.get('/ba/asana/projects', (c) => respond(c, () => asana.projects({ fresh: c.req.query('fresh') === '1' })));
  app.get('/ba/asana/projects/:gid/tasks', (c) => respond(c, () => asana.tasks(c.req.param('gid'), { completed: c.req.query('completed') === '1', fresh: c.req.query('fresh') === '1' })));
  app.get('/ba/asana/tasks/:gid', (c) => respond(c, () => asana.task(c.req.param('gid'))));
  app.post('/ba/asana/tasks', async (c) => {
    const input = await body<{ name?: string; notes?: string; project?: string; section?: string; assignee?: string; dueOn?: string }>(c);
    return respond(c, async () => {
      const t = await asana.create({ ...input, name: String(input.name ?? '') });
      audit(AuditKind.Settings, `Created Asana task ${t.gid}: ${t.name}`);
      return t;
    });
  });
  app.patch('/ba/asana/tasks/:gid', async (c) => {
    const change = await body<{ name?: string; notes?: string; completed?: boolean; dueOn?: string | null; assignee?: string | null; section?: string; project?: string }>(c);
    return respond(c, () => asana.update(c.req.param('gid'), change));
  });
  app.post('/ba/asana/tasks/:gid/comments', async (c) => {
    const { text } = await body<{ text?: string }>(c);
    return respond(c, () => asana.comment(c.req.param('gid'), String(text ?? '')));
  });
  app.delete('/ba/asana/tasks/:gid', (c) =>
    respond(c, async () => {
      await asana.remove(c.req.param('gid'));
      audit(AuditKind.Settings, `Deleted Asana task ${c.req.param('gid')}`);
    }),
  );
}
