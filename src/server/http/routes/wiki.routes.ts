import type { Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import type { WikiService } from '../../ba/wiki.service.js';
import type { HumanAudit } from '../../services/audit.service.js';
import { body, respond } from '../respond.js';

/** The linked GitHub wikis: pages, read, write (commit and push), delete, search. */
export function wikiRoutes(app: Hono, wiki: WikiService, audit: HumanAudit) {
  app.get('/ba/wiki', (c) => respond(c, () => wiki.list({ fresh: c.req.query('fresh') === '1' })));
  app.get('/ba/wiki/search', (c) => respond(c, () => wiki.search(c.req.query('q') ?? '')));
  app.post('/ba/wiki/:id/sync', (c) =>
    respond(c, async () => {
      await wiki.sync(c.req.param('id'), { force: true });
      return wiki.pages(c.req.param('id'));
    }),
  );
  app.get('/ba/wiki/:id/pages/:page', (c) => respond(c, () => wiki.read(c.req.param('id'), c.req.param('page'))));
  app.put('/ba/wiki/:id/pages/:page', async (c) => {
    const { text, message } = await body<{ text?: string; message?: string }>(c);
    return respond(c, async () => {
      const out = await wiki.write(c.req.param('id'), c.req.param('page'), String(text ?? ''), message);
      audit(AuditKind.Settings, `${out.created ? 'Created' : 'Updated'} wiki page ${c.req.param('id')} › ${out.name}`);
      return out;
    });
  });
  app.delete('/ba/wiki/:id/pages/:page', (c) =>
    respond(c, async () => {
      await wiki.remove(c.req.param('id'), c.req.param('page'));
      audit(AuditKind.Settings, `Deleted wiki page ${c.req.param('id')} › ${c.req.param('page')}`);
    }),
  );
}
