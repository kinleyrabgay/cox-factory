import type { Hono } from 'hono';
import type { RequirementsService } from '../../requirements/requirements.service.js';
import { body, respond } from '../respond.js';

/** Business-analyst requirements packs: write one from an idea, edit it, hand it to the team as a goal. */
export function requirementsRoutes(app: Hono, packs: RequirementsService) {
  app.get('/requirements', (c) => respond(c, () => packs.list()));
  app.get('/requirements/:id', (c) => respond(c, () => packs.get(c.req.param('id'))));
  /** Starts writing and returns the pack at once (state "writing"); `wait: true` returns when it is done. */
  app.post('/requirements', async (c) => {
    const b = await body<{ idea?: string; title?: string; botId?: string; wait?: boolean }>(c);
    return respond(c, async () => {
      let first: unknown;
      const done = packs.create(String(b.idea ?? ''), { ...(b.botId ? { botId: b.botId } : {}), ...(b.title ? { title: b.title } : {}), started: (p) => (first = p) });
      if (b.wait) return done;
      done.catch(() => {});
      return first;
    });
  });
  /** Run a failed pack again; returns at once (state "writing"). */
  app.post('/requirements/:id/retry', (c) =>
    respond(c, () => {
      let first: unknown;
      packs.retry(c.req.param('id'), { started: (p) => (first = p) }).catch(() => {});
      return first;
    }),
  );
  app.patch('/requirements/:id', async (c) => {
    const { text } = await body<{ text?: string }>(c);
    return respond(c, () => packs.edit(c.req.param('id'), String(text ?? '')));
  });
  /** The Story Reviewer checks the stories again (the analyst fixes what it finds, two rounds at most). */
  app.post('/requirements/:id/review', (c) => respond(c, () => packs.review(c.req.param('id'))));
  /** Each story becomes (or updates) a card on the GitHub board. */
  app.post('/requirements/:id/publish', async (c) => {
    const b = await body<{ repo?: string; draft?: boolean; stories?: string[]; target?: 'github' | 'asana'; section?: string }>(c);
    return respond(c, () =>
      packs.publish(c.req.param('id'), {
        ...(b.repo ? { repo: b.repo } : {}),
        ...(b.draft ? { draft: true } : {}),
        ...(Array.isArray(b.stories) ? { stories: b.stories.map(String) } : {}),
        ...(b.target === 'asana' ? { target: 'asana' as const } : {}),
        ...(b.section ? { section: b.section } : {}),
      }),
    );
  });
  app.post('/requirements/:id/goal', (c) => respond(c, () => packs.toGoal(c.req.param('id'))));
  app.delete('/requirements/:id', (c) => respond(c, () => (packs.remove(c.req.param('id')), { ok: true })));
}
