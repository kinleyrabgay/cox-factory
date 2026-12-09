import type { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ServerMessageKind, StateType } from '../../../shared/enums.js';
import type { FeedMessage, Goal, ServerMessage } from '../../../shared/types/index.js';
import type { InboxService } from '../../inbox/inbox.service.js';
import type { Hub } from '../../realtime/hub.js';
import { body, respond } from '../respond.js';

/** How many past events of a goal a new feed replays. */
const REPLAY = 200;
const KEEPALIVE_MS = 15_000;

/** What's waiting on the human, answered from the CLI or Claude Code instead of the browser. */
export function inboxRoutes(app: Hono, inbox: InboxService) {
  app.get('/inbox', (c) => respond(c, () => inbox.view()));
  app.post('/inbox/questions/:id', async (c) => {
    const b = await body<{ answer?: string }>(c);
    return respond(c, () => inbox.answer(c.req.param('id'), String(b.answer ?? '')));
  });
  app.post('/inbox/approvals/:id', async (c) => {
    const b = await body<{ allow?: boolean; always?: boolean }>(c);
    return respond(c, () => inbox.decide(c.req.param('id'), b.allow === true, b.always === true));
  });
}

/**
 * GET /api/feed?goal=<id>: the live channel as server-sent events, for clients without a WebSocket
 * (the CLI). Bot events (of one goal, or all), goal changes, and notifications. A goal feed first
 * replays that goal's recent events.
 */
export function feedRoutes(app: Hono, hub: Hub) {
  app.get('/feed', (c) => {
    const goalId = c.req.query('goal') || undefined;
    const replay = c.req.query('replay') !== '0';
    return streamSSE(c, async (stream) => {
      const queue: FeedMessage[] = [];
      let wake: (() => void) | null = null;
      const push = (m: FeedMessage) => {
        queue.push(m);
        wake?.();
      };
      const seen = new Map<string, string>();
      const goalChanged = (g: Goal) => {
        const key = `${g.status}|${g.updatedAt}`;
        if (seen.get(g.id) === key) return false;
        seen.set(g.id, key);
        return true;
      };
      const client = {
        watcher: true,
        send(raw: string) {
          const msg = JSON.parse(raw) as ServerMessage;
          if (msg.kind === ServerMessageKind.Hello) {
            if (replay && goalId) for (const e of msg.history.filter((x) => x.goalId === goalId).slice(-REPLAY)) push({ kind: 'event', event: e });
          } else if (msg.kind === ServerMessageKind.Event) {
            if (!goalId || msg.event.goalId === goalId) push({ kind: 'event', event: msg.event });
          } else if (msg.kind === ServerMessageKind.State && msg.event.type === StateType.Goals) {
            for (const g of msg.event.goals) if ((!goalId || g.id === goalId) && goalChanged(g)) push({ kind: 'goal', goal: g });
          } else if (msg.kind === ServerMessageKind.Notification) {
            if (!goalId || !msg.notification.goalId || msg.notification.goalId === goalId) push({ kind: 'notification', notification: msg.notification });
          }
        },
      };
      let open = true;
      stream.onAbort(() => {
        open = false;
        wake?.();
      });
      hub.add(client);
      const keepalive = setInterval(() => void stream.write(': keepalive\n\n').catch(() => (open = false)), KEEPALIVE_MS);
      try {
        while (open) {
          while (queue.length && open) await stream.writeSSE({ data: JSON.stringify(queue.shift()) });
          if (!open) break;
          await new Promise<void>((r) => (wake = r));
          wake = null;
        }
      } finally {
        clearInterval(keepalive);
        hub.remove(client);
      }
    });
  });
}
