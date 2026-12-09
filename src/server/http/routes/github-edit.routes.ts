import type { Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import type { GithubBoardEditor, CardEdit, NewCardInput } from '../../integrations/github/board-editor.js';
import type { GithubProjectService } from '../../integrations/github/github-project.service.js';
import type { HumanAudit } from '../../services/audit.service.js';
import { body, respond } from '../respond.js';

/** Editing the GitHub board: create, edit, move, people, labels, comments, archive, remove, delete, sub-issues, bulk. */
export function githubEditRoutes(app: Hono, github: GithubProjectService, editor: GithubBoardEditor, audit: HumanAudit) {
  const log = (what: string, itemId?: string) => audit(AuditKind.GithubWrite, what, itemId ? { detail: { itemId } } : undefined);
  const id = (c: { req: { param: (k: string) => string } }) => c.req.param('id');

  app.get('/github/fields', (c) => respond(c, async () => (await github.configWithFields()).fields ?? []));
  app.get('/github/repos/:owner/:name', (c) => respond(c, () => editor.repoMeta(`${c.req.param('owner')}/${c.req.param('name')}`, { fresh: c.req.query('fresh') === '1' })));

  app.post('/github/cards', async (c) => {
    const input = await body<NewCardInput>(c);
    return respond(c, async () => {
      const out = await editor.createCard(input);
      log(`Created ${input.repo ? `issue in ${input.repo}` : 'draft card'}: ${input.title}`, out.item.id);
      return out;
    });
  });
  app.post('/github/cards/add', async (c) => {
    const { url, status } = await body<{ url?: string; status?: string }>(c);
    return respond(c, async () => {
      const out = await editor.addExisting(String(url ?? ''), status ? { status } : {});
      log(`Added ${url} to the board`, out.item.id);
      return out;
    });
  });

  app.patch('/github/items/:id', async (c) => {
    const change = await body<CardEdit>(c);
    return respond(c, async () => {
      const out = await editor.edit(id(c), change);
      log(`Edited ${out.item.title} (${Object.keys(change).join(', ')})`, out.item.id);
      return out;
    });
  });
  app.post('/github/items/:id/move', async (c) => {
    const { column, after } = await body<{ column?: string; after?: string | null }>(c);
    return respond(c, async () => {
      const out = await editor.move(id(c), String(column ?? ''), after !== undefined ? { after } : {});
      log(`Moved ${out.item.title} to ${column}`, out.item.id);
      return out;
    });
  });

  app.post('/github/items/:id/comments', async (c) => {
    const { body: text } = await body<{ body?: string }>(c);
    return respond(c, async () => {
      const out = await editor.comment(id(c), String(text ?? ''));
      log(`Commented on ${out.item.title}`, out.item.id);
      return out;
    });
  });
  app.patch('/github/items/:id/comments/:cid', async (c) => {
    const { body: text } = await body<{ body?: string }>(c);
    return respond(c, () => editor.editComment(id(c), c.req.param('cid'), String(text ?? '')));
  });
  app.delete('/github/items/:id/comments/:cid', (c) =>
    respond(c, async () => {
      const out = await editor.deleteComment(id(c), c.req.param('cid'));
      log(`Deleted a comment on ${out.item.title}`, out.item.id);
      return out;
    }),
  );

  app.post('/github/items/:id/convert', async (c) => {
    const { repo } = await body<{ repo?: string }>(c);
    return respond(c, async () => {
      const out = await editor.convert(id(c), String(repo ?? ''));
      log(`Converted a draft to an issue in ${repo}`, out.item.id);
      return out;
    });
  });
  app.post('/github/items/:id/archive', async (c) => {
    const { archived } = await body<{ archived?: boolean }>(c);
    return respond(c, async () => {
      await editor.archive(id(c), archived !== false);
      log(`${archived === false ? 'Unarchived' : 'Archived'} a card`, id(c));
    });
  });
  app.delete('/github/items/:id', (c) =>
    respond(c, async () => {
      await editor.remove(id(c));
      log('Removed a card from the board', id(c));
    }),
  );
  // Deleting the issue itself is irreversible: the caller must send its exact title back.
  app.post('/github/items/:id/delete-issue', async (c) => {
    const { confirm } = await body<{ confirm?: string }>(c);
    return respond(c, async () => {
      const item = github.cachedItems().find((i) => i.id === id(c)) ?? (await github.itemDetail(id(c))).item;
      if (String(confirm ?? '').trim() !== item.title.trim()) throw new Error('Type the issue title exactly to delete it.');
      await editor.deleteIssue(id(c));
      log(`Deleted issue ${item.repo}#${item.number}: ${item.title}`, id(c));
    });
  });
  app.post('/github/items/:id/sub-issues', async (c) => {
    const { child, remove } = await body<{ child?: string; remove?: boolean }>(c);
    return respond(c, () => editor.subIssue(id(c), String(child ?? ''), remove !== true));
  });

  // Several cards at once: the same edit, a move, archive or remove. Reports each card's result.
  app.post('/github/bulk', async (c) => {
    const { itemIds, edit, column, archive, remove } = await body<{ itemIds?: string[]; edit?: CardEdit; column?: string; archive?: boolean; remove?: boolean }>(c);
    return respond(c, async () => {
      const ids = Array.isArray(itemIds) ? itemIds.map(String) : [];
      if (!ids.length) throw new Error('Pick some cards first.');
      const results: { id: string; ok: boolean; error?: string }[] = [];
      for (const itemId of ids) {
        try {
          if (remove) await editor.remove(itemId);
          else if (archive !== undefined) await editor.archive(itemId, archive);
          else if (column) await editor.move(itemId, column);
          else if (edit) await editor.edit(itemId, edit);
          results.push({ id: itemId, ok: true });
        } catch (err) {
          results.push({ id: itemId, ok: false, error: (err as Error).message });
        }
      }
      const done = results.filter((r) => r.ok).length;
      log(`Bulk ${remove ? 'remove' : archive !== undefined ? (archive ? 'archive' : 'unarchive') : column ? `move to ${column}` : 'edit'}: ${done}/${ids.length} cards`);
      return { results };
    });
  });
}
