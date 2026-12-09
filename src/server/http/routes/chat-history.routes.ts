import type { Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import type { ChatHistoryService } from '../../ba/chat-history.service.js';
import type { HumanAudit } from '../../services/audit.service.js';
import { body, respond } from '../respond.js';

/** Past conversations with the BA bots, read from the run logs: list, open, delete (for real), clear. Owner-only (not in the members' read list). */
export function chatHistoryRoutes(app: Hono, chats: ChatHistoryService, audit: HumanAudit) {
  const ids = (raw: unknown): string[] => {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500 || raw.some((x) => typeof x !== 'string')) throw new Error('Send "ids": a list of conversation ids.');
    return raw as string[];
  };

  app.get('/ba/chats', (c) => respond(c, () => ({ chats: chats.list(c.req.query('bot') || undefined) })));

  app.post('/ba/chats/delete', async (c) => {
    const { ids: raw } = await body<{ ids?: unknown }>(c);
    return respond(c, async () => {
      const out = await chats.remove(ids(raw));
      audit(AuditKind.Settings, `Deleted ${ids(raw).length} chat conversation(s)`);
      return out;
    });
  });

  app.post('/ba/chats/clear', async (c) => {
    const { bot } = await body<{ bot?: unknown }>(c);
    return respond(c, async () => {
      if (typeof bot !== 'string' || !bot) throw new Error('Send "bot": the bot whose chats to clear.');
      const out = await chats.clear(bot);
      audit(AuditKind.Settings, `Cleared all chat history of ${bot}`);
      return out;
    });
  });

  app.get('/ba/chats/:id', (c) => respond(c, () => chats.get(c.req.param('id'))));

  app.delete('/ba/chats/:id', (c) =>
    respond(c, async () => {
      const out = await chats.remove([c.req.param('id')]);
      audit(AuditKind.Settings, 'Deleted a chat conversation');
      return out;
    }),
  );
}
