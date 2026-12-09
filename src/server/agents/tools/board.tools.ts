import { z } from 'zod';
import type { GithubItem, GithubItemDetail } from '../../../shared/types/index.js';
import type { GithubBoardEditor } from '../../integrations/github/board-editor.js';
import type { GithubProjectService } from '../../integrations/github/github-project.service.js';
import type { HostToolDef } from '../../providers/provider.js';

/**
 * Business-analysis integrations the BA bots get as tools. Filled in once the server has built
 * them (the team is created first), so it's a holder, not constructor arguments.
 */
export interface BaToolHolder {
  github?: GithubProjectService;
  editor?: GithubBoardEditor;
  /** Record a write the bot made outside the repo (GitHub, wiki, Asana…). */
  audit?: (botId: string, summary: string) => void;
  /** Tools added by later integrations (wiki, capacity, Asana). */
  more?: ((botId: string) => HostToolDef[])[];
}

const FIELD = z.union([z.string(), z.number(), z.null()]);
const columnName = (gh: GithubProjectService, id: string | null) => gh.config()?.columns.find((c) => c.id === id)?.name ?? '(no status)';

/** `repo#12`, `#12`, a card id (PVTI_…) or a title fragment → the card. */
export function findCard(items: GithubItem[], ref: string): GithubItem {
  const r = ref.trim();
  const byId = items.find((i) => i.id === r);
  if (byId) return byId;
  const m = /^(?:([\w.-]+\/[\w.-]+))?#(\d+)$/.exec(r);
  if (m) {
    const hits = items.filter((i) => i.number === Number(m[2]) && (!m[1] || i.repo?.toLowerCase() === m[1].toLowerCase()));
    if (hits.length === 1) return hits[0]!;
    if (hits.length > 1) throw new Error(`#${m[2]} is in several repos (${hits.map((h) => h.repo).join(', ')}): say which, like ${hits[0]!.repo}#${m[2]}.`);
  }
  const byTitle = items.filter((i) => i.title.toLowerCase().includes(r.toLowerCase()));
  if (byTitle.length === 1) return byTitle[0]!;
  if (byTitle.length > 1) throw new Error(`"${r}" matches ${byTitle.length} cards; use repo#number or the card id. ${byTitle.slice(0, 5).map((i) => cardRef(i)).join(', ')}`);
  throw new Error(`No card "${r}" on the board (refresh with github_board_list).`);
}

const cardRef = (i: GithubItem) => (i.repo && i.number ? `${i.repo}#${i.number}` : `draft "${i.title}" (${i.id})`);

export function cardLine(gh: GithubProjectService, i: GithubItem): string {
  const fields = Object.entries(i.fields ?? {})
    .filter(([id]) => id !== gh.config()?.statusField.id)
    .map(([id, v]) => `${gh.config()?.fields?.find((f) => f.id === id)?.name ?? id}=${v.display}`);
  return [
    `${cardRef(i)} [${columnName(gh, i.statusId)}] ${i.title}`,
    i.assignees.length ? `@${i.assignees.map((a) => a.login).join(' @')}` : 'unassigned',
    i.labels.length ? `labels: ${i.labels.map((l) => l.name).join(', ')}` : '',
    i.milestone ? `milestone: ${i.milestone}` : '',
    fields.length ? fields.join(' ') : '',
    i.state && i.state !== 'OPEN' ? i.state.toLowerCase() : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function detailText(gh: GithubProjectService, d: GithubItemDetail): string {
  return [
    cardLine(gh, d.item),
    d.item.url ?? '',
    d.parent ? `Parent: #${d.parent.number} ${d.parent.title}` : '',
    d.subIssues?.length ? `Sub-issues:\n${d.subIssues.map((s) => `- ${s.repo}#${s.number} [${s.state.toLowerCase()}] ${s.title}`).join('\n')}` : '',
    '',
    d.body || '(no description)',
    d.comments.length ? `\nComments:\n${d.comments.map((c) => `- @${c.author} (${c.createdAt.slice(0, 10)}): ${c.body}`).join('\n')}` : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/**
 * The GitHub Projects board as tools: read it, create cards and issues, edit any field, move,
 * assign, label, comment, archive, nest sub-issues. Writes are recorded in the audit log.
 * Removing cards and deleting issues stay with people (the UI asks for confirmation).
 */
export function githubBoardTools(botId: string, ba: BaToolHolder): HostToolDef[] {
  const gh = ba.github;
  const ed = ba.editor;
  if (!gh || !ed || !gh.config()) return [];
  const items = async () => (await gh.board()).items;
  const wrote = (summary: string) => ba.audit?.(botId, summary);
  const card = async (ref: string) => findCard(await items(), ref);

  return [
    {
      name: 'github_board_list',
      description: 'List cards on the GitHub Projects board, one line each: repo#number [column] title · assignees · labels · fields. Filter by column, assignee login or text.',
      schema: { column: z.string().optional(), assignee: z.string().optional(), search: z.string().optional(), refresh: z.boolean().optional(), limit: z.number().int().min(1).max(300).optional() },
      handler: async ({ column, assignee, search, refresh, limit }) => {
        const board = await gh.board({ refresh: !!refresh });
        const cols = board.project.columns;
        let list = board.items;
        if (column) {
          const col = cols.find((c) => c.name.toLowerCase() === column.toLowerCase() || c.id === column);
          if (!col) return `No column "${column}". Columns: ${cols.map((c) => c.name).join(', ')}.`;
          list = list.filter((i) => i.statusId === col.id);
        }
        if (assignee) list = list.filter((i) => i.assignees.some((a) => a.login.toLowerCase() === assignee.replace(/^@/, '').toLowerCase()));
        if (search) list = list.filter((i) => i.title.toLowerCase().includes(search.toLowerCase()));
        const shown = list.slice(0, limit ?? 100);
        return [`${board.project.title}: ${list.length} card(s)${list.length > shown.length ? `, first ${shown.length}` : ''}. Columns: ${cols.map((c) => c.name).join(' → ')}`, ...shown.map((i) => cardLine(gh, i))].join('\n');
      },
    },
    {
      name: 'github_board_get',
      description: 'One card in full: description, comments, field values, parent and sub-issues. `item`: repo#number, #number, the card id or a title fragment.',
      schema: { item: z.string() },
      handler: async ({ item }) => detailText(gh, await gh.itemDetail((await card(item)).id)),
    },
    {
      name: 'github_board_fields',
      description: "The board's columns and fields with their options and iterations (what github_board_create / _update accept), plus labels, milestones and people of a repo when `repo` is given.",
      schema: { repo: z.string().optional() },
      handler: async ({ repo }) => {
        const cfg = await gh.configWithFields();
        const lines = (cfg.fields ?? []).map((f) => `- ${f.name} (${f.type.toLowerCase()})${f.options ? `: ${f.options.map((o) => o.name).join(' | ')}` : ''}${f.iterations ? `: ${f.iterations.map((i) => `${i.title} from ${i.startDate}`).join(' | ')} (or @current / @next)` : ''}`);
        if (repo) {
          const meta = await ed.repoMeta(repo);
          lines.push(`\n${meta.repo}`, `- labels: ${meta.labels.map((l) => l.name).join(', ') || '(none)'}`, `- milestones: ${meta.milestones.map((m) => m.title).join(', ') || '(none)'}`, `- people: ${meta.assignees.map((a) => a.login).join(', ')}`);
        }
        return [`Status field: ${cfg.statusField.name} (columns: ${cfg.columns.map((c) => c.name).join(', ')})`, ...lines].join('\n');
      },
    },
    {
      name: 'github_board_create',
      description:
        'Create a card. With `repo` (owner/name) it is a real issue in that repo, added to the board; without, a draft card. Set the column with `status`, other fields with `fields` ({"Priority": "High", "Estimate": 3, "Iteration": "@current"}). Labels that do not exist are created. Check github_board_fields first for valid names.',
      schema: {
        title: z.string(),
        body: z.string().optional(),
        repo: z.string().optional(),
        status: z.string().optional(),
        assignees: z.array(z.string()).optional(),
        labels: z.array(z.string()).optional(),
        milestone: z.string().optional(),
        fields: z.record(z.string(), FIELD).optional(),
      },
      handler: async (input) => {
        const d = await ed.createCard(input);
        wrote(`Created ${cardRef(d.item)}: ${d.item.title}`);
        return `Created ${cardLine(gh, d.item)}${d.item.url ? `\n${d.item.url}` : ''}`;
      },
    },
    {
      name: 'github_board_add',
      description: 'Put an existing issue or pull request (by URL) on the board, optionally in a column.',
      schema: { url: z.string(), status: z.string().optional() },
      handler: async ({ url, status }) => {
        const d = await ed.addExisting(url, status ? { status } : {});
        wrote(`Added ${cardRef(d.item)} to the board`);
        return `Added ${cardLine(gh, d.item)}`;
      },
    },
    {
      name: 'github_board_update',
      description:
        'Change a card: title, body (the full new text), column (`status`), any field (`fields`, null clears), assignees and labels (add/remove by login or name), milestone (null removes), or close/reopen (`state`). Only what you pass changes.',
      schema: {
        item: z.string(),
        title: z.string().optional(),
        body: z.string().optional(),
        status: z.string().optional(),
        fields: z.record(z.string(), FIELD).optional(),
        add_assignees: z.array(z.string()).optional(),
        remove_assignees: z.array(z.string()).optional(),
        add_labels: z.array(z.string()).optional(),
        remove_labels: z.array(z.string()).optional(),
        milestone: z.string().nullable().optional(),
        state: z.enum(['open', 'closed']).optional(),
      },
      handler: async ({ item, add_assignees, remove_assignees, add_labels, remove_labels, ...rest }) => {
        const c = await card(item);
        const d = await ed.edit(c.id, {
          ...rest,
          ...(add_assignees ? { addAssignees: add_assignees } : {}),
          ...(remove_assignees ? { removeAssignees: remove_assignees } : {}),
          ...(add_labels ? { addLabels: add_labels } : {}),
          ...(remove_labels ? { removeLabels: remove_labels } : {}),
        });
        wrote(`Updated ${cardRef(d.item)}`);
        return `Updated ${cardLine(gh, d.item)}`;
      },
    },
    {
      name: 'github_board_comment',
      description: 'Comment on an issue or PR card (markdown). Drafts have no comments.',
      schema: { item: z.string(), body: z.string() },
      handler: async ({ item, body }) => {
        const c = await card(item);
        await ed.comment(c.id, body);
        wrote(`Commented on ${cardRef(c)}`);
        return `Commented on ${cardRef(c)}.`;
      },
    },
    {
      name: 'github_board_sub_issue',
      description: 'Make `child` (repo#number, card id or issue URL) a sub-issue of `parent`, or undo it with remove=true. Use for epics and story breakdowns.',
      schema: { parent: z.string(), child: z.string(), remove: z.boolean().optional() },
      handler: async ({ parent, child, remove }) => {
        const p = await card(parent);
        const childRef = /^https?:\/\//.test(child) ? child : (await card(child)).id;
        await ed.subIssue(p.id, childRef, !remove);
        wrote(`${remove ? 'Detached' : 'Attached'} sub-issue ${child} ${remove ? 'from' : 'to'} ${cardRef(p)}`);
        return `${remove ? 'Removed' : 'Added'} sub-issue.`;
      },
    },
    {
      name: 'github_board_archive',
      description: 'Archive a card (hides it from the board; nothing is deleted). Unarchive with archived=false.',
      schema: { item: z.string(), archived: z.boolean().optional() },
      handler: async ({ item, archived }) => {
        const c = await card(item);
        await ed.archive(c.id, archived !== false);
        wrote(`${archived === false ? 'Unarchived' : 'Archived'} ${cardRef(c)}`);
        return `${archived === false ? 'Unarchived' : 'Archived'} ${cardRef(c)}.`;
      },
    },
  ];
}
