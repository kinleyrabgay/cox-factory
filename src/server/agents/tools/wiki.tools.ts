import { z } from 'zod';
import type { WikiService } from '../../ba/wiki.service.js';
import type { HostToolDef } from '../../providers/provider.js';

/** The linked GitHub wikis as tools: list, read, search, write (commit and push). Writes are audited. */
export function wikiTools(wiki: WikiService, audit?: (summary: string) => void): HostToolDef[] {
  const one = async (id?: string) => {
    const all = await wiki.list();
    if (!all.length) throw new Error('No wiki is linked. Link one in Settings → Links (https://github.com/<owner>/<repo>/wiki).');
    if (!id) {
      if (all.length > 1) throw new Error(`Several wikis are linked: say which (${all.map((w) => w.id).join(', ')}).`);
      return all[0]!.id;
    }
    return id;
  };
  return [
    {
      name: 'wiki_list',
      description: 'The linked GitHub wikis and their pages.',
      schema: {},
      handler: async () => {
        const all = await wiki.list();
        if (!all.length) return 'No wiki is linked (Settings → Links).';
        return all.map((w) => `${w.id} (${w.url})${w.error ? `: ${w.error}` : `\n${w.pages.map((p) => `- ${p.name}`).join('\n') || '- (no pages)'}`}`).join('\n\n');
      },
    },
    {
      name: 'wiki_read',
      description: 'Read one wiki page (markdown). `wiki` is needed only when several wikis are linked.',
      schema: { page: z.string(), wiki: z.string().optional() },
      handler: async ({ page, wiki: id }) => (await wiki.read(await one(id), page)).text,
    },
    {
      name: 'wiki_search',
      description: 'Find wiki lines mentioning a word or phrase (case-insensitive), across the linked wikis.',
      schema: { query: z.string() },
      handler: async ({ query }) => {
        const hits = await wiki.search(query);
        return hits.length ? hits.map((h) => `${h.wiki} › ${h.page}:${h.line}  ${h.text}`).join('\n') : `Nothing mentions "${query}".`;
      },
    },
    {
      name: 'wiki_write',
      description:
        'Create or replace a wiki page with the full new markdown, then commit and push to GitHub. Read the page first when it exists and keep what should stay. `message` is the change note shown in the wiki history.',
      schema: { page: z.string(), text: z.string(), message: z.string().optional(), wiki: z.string().optional() },
      handler: async ({ page, text, message, wiki: id }) => {
        const w = await one(id);
        const out = await wiki.write(w, page, text, message);
        audit?.(`${out.created ? 'Created' : 'Updated'} wiki page ${w} › ${out.name}`);
        return `${out.created ? 'Created' : 'Updated'} ${out.name} on the ${w} wiki and pushed it.`;
      },
    },
  ];
}
