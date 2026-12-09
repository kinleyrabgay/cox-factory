import { z } from 'zod';
import type { AsanaService } from '../../ba/asana.service.js';
import type { AsanaTask } from '../../../shared/types/index.js';
import type { HostToolDef } from '../../providers/provider.js';

const line = (t: AsanaTask) =>
  [`${t.gid} [${t.section?.name ?? 'no section'}]${t.completed ? ' ✓' : ''} ${t.name}`, t.assignee ? `@${t.assignee.name}` : 'unassigned', t.dueOn ? `due ${t.dueOn}` : '', t.tags.length ? `tags: ${t.tags.join(', ')}` : ''].filter(Boolean).join(' · ');

/** The linked Asana projects as tools: list, read, create, update (section, assignee, due date, done), comment. Audited. */
export function asanaTools(asana: AsanaService, audit?: (summary: string) => void): HostToolDef[] {
  if (!asana.status().connected || !asana.status().projects.length) return [];
  const project = z.string().optional().describe('Asana project id, when several are linked');
  return [
    {
      name: 'asana_list',
      description: 'Tasks of the linked Asana project, one line each: id [section] name · assignee · due. Open tasks unless completed=true; filter by section or text.',
      schema: { project, section: z.string().optional(), search: z.string().optional(), completed: z.boolean().optional() },
      handler: async ({ project: p, section, search, completed }) => {
        let tasks = await asana.tasks(p, { completed: !!completed });
        if (section) tasks = tasks.filter((t) => t.section?.name.toLowerCase() === section.toLowerCase());
        if (search) tasks = tasks.filter((t) => t.name.toLowerCase().includes(search.toLowerCase()));
        return tasks.length ? tasks.map(line).join('\n') : 'No tasks match.';
      },
    },
    {
      name: 'asana_get',
      description: 'One Asana task in full: description (notes) and comments.',
      schema: { task: z.string() },
      handler: async ({ task }) => {
        const t = await asana.task(task);
        return [line(t), t.url ?? '', '', t.notes || '(no description)', t.comments.length ? `\nComments:\n${t.comments.map((c) => `- ${c.author} (${c.createdAt.slice(0, 10)}): ${c.text}`).join('\n')}` : ''].filter((x) => x !== '').join('\n');
      },
    },
    {
      name: 'asana_create',
      description: 'Create a task in the linked Asana project: name, notes (description), section (column) name, assignee (email, name or "me"), due date (YYYY-MM-DD).',
      schema: { name: z.string(), notes: z.string().optional(), section: z.string().optional(), assignee: z.string().optional(), due_on: z.string().optional(), project },
      handler: async ({ due_on, ...input }) => {
        const t = await asana.create({ ...input, ...(due_on ? { dueOn: due_on } : {}) });
        audit?.(`Created Asana task ${t.gid}: ${t.name}`);
        return `Created ${line(t)}${t.url ? `\n${t.url}` : ''}`;
      },
    },
    {
      name: 'asana_update',
      description: 'Change an Asana task: name, notes, section (move), assignee (null unassigns), due date (null clears), completed.',
      schema: { task: z.string(), name: z.string().optional(), notes: z.string().optional(), section: z.string().optional(), assignee: z.string().nullable().optional(), due_on: z.string().nullable().optional(), completed: z.boolean().optional(), project },
      handler: async ({ task, due_on, ...change }) => {
        const t = await asana.update(task, { ...change, ...(due_on !== undefined ? { dueOn: due_on } : {}) });
        audit?.(`Updated Asana task ${t.gid}`);
        return `Updated ${line(t)}`;
      },
    },
    {
      name: 'asana_comment',
      description: 'Comment on an Asana task.',
      schema: { task: z.string(), text: z.string() },
      handler: async ({ task, text }) => {
        await asana.comment(task, text);
        audit?.(`Commented on Asana task ${task}`);
        return 'Commented.';
      },
    },
  ];
}
