import { describe, expect, it } from 'vitest';
import { AsanaService, asanaProjectGid, type Fetch } from '../src/server/ba/asana.service.js';
import { asanaTools } from '../src/server/agents/tools/asana.tools.js';

type Req = { method: string; path: string; body?: unknown; auth?: string };

function fake(opts: { token?: string; bad?: boolean } = {}) {
  const reqs: Req[] = [];
  let token = opts.token;
  const task = (gid: string, name: string, section = 'To do') => ({ gid, name, completed: false, due_on: null, assignee: null, memberships: [{ project: { gid: '111' }, section: { gid: section === 'To do' ? 'S1' : 'S2', name: section } }], permalink_url: `https://app.asana.com/0/111/${gid}`, tags: [{ name: 'story' }] });
  const fetch: Fetch = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace('/api/1.0', '') + (u.search ? u.search : '');
    reqs.push({ method: init.method ?? 'GET', path, body: init.body ? JSON.parse(init.body).data : undefined, auth: init.headers?.Authorization });
    const ok = (data: unknown, extra: Record<string, unknown> = {}) => ({ ok: true, status: 200, json: async () => ({ data, ...extra }) });
    if (opts.bad) return { ok: false, status: 401, json: async () => ({ errors: [{ message: 'Not Authorized' }] }) };
    const p = u.pathname.replace('/api/1.0', '');
    if (p === '/users/me') return ok({ name: 'Rabgay', workspaces: [{ name: 'SELISE' }] });
    if (p === '/projects/111') return ok({ name: 'Portal', permalink_url: 'https://app.asana.com/0/111/list', workspace: { gid: 'W1' } });
    if (p === '/projects/111/sections') return ok([{ gid: 'S1', name: 'To do' }, { gid: 'S2', name: 'Doing' }]);
    if (p === '/projects/111/tasks') return ok([task('T1', 'Export invoices'), task('T2', 'Login', 'Doing')], { next_page: null });
    if (p === '/workspaces/W1/users') return ok([{ gid: 'U9', name: 'Sonam', email: 'sonam@selise.ch' }]);
    if (p === '/tasks' && init.method === 'POST') return ok(task('T3', 'New'));
    if (p.startsWith('/tasks/T') && p.endsWith('/stories') && init.method !== 'POST') return ok([{ type: 'comment', text: 'hi', created_by: { name: 'PM' }, created_at: '2026-12-01' }, { type: 'system', text: 'moved' }]);
    if (p.startsWith('/tasks/')) return ok({ ...task(p.split('/')[2]!, 'Export invoices', 'Doing'), notes: 'As finance…' });
    return ok({});
  };
  const svc = new AsanaService({ token: () => token, setToken: (t) => (token = t), urls: () => ['https://app.asana.com/0/111/list'], fetch });
  return { svc, reqs, token: () => token };
}

describe('Asana', () => {
  it('reads project ids from both URL shapes', () => {
    expect(asanaProjectGid('https://app.asana.com/0/1201234567890/list')).toBe('1201234567890');
    expect(asanaProjectGid('https://app.asana.com/1/987/project/1201/board/55')).toBe('1201');
    expect(asanaProjectGid('https://example.com')).toBeNull();
  });

  it('checks a token before keeping it, and explains a refused one', async () => {
    const h = fake();
    expect(await h.svc.connect(' tok ')).toEqual({ name: 'Rabgay', workspaces: ['SELISE'] });
    expect(h.token()).toBe('tok');
    expect(h.reqs[0]!.auth).toBe('Bearer tok');
    await expect(fake({ bad: true }).svc.connect('x')).rejects.toThrow(/refused the token.*my-apps/);
    await expect(fake().svc.tasks()).rejects.toThrow(/not connected/);
  });

  it('lists projects with sections and open tasks with their section', async () => {
    const h = fake({ token: 't' });
    expect(await h.svc.projects()).toEqual([expect.objectContaining({ gid: '111', name: 'Portal', sections: [{ gid: 'S1', name: 'To do' }, { gid: 'S2', name: 'Doing' }] })]);
    const tasks = await h.svc.tasks();
    expect(tasks.map((t) => [t.name, t.section?.name])).toEqual([
      ['Export invoices', 'To do'],
      ['Login', 'Doing'],
    ]);
    expect(h.reqs.at(-1)!.path).toContain('completed_since=now');
    const d = await h.svc.task('T1');
    expect(d).toMatchObject({ notes: 'As finance…', comments: [{ author: 'PM', text: 'hi' }] });
  });

  it('creates in a section with an assignee by email, moves, and comments', async () => {
    const h = fake({ token: 't' });
    await h.svc.create({ name: 'New', notes: 'n', section: 'doing', assignee: 'sonam@selise.ch', dueOn: '2026-12-31' });
    expect(h.reqs.find((r) => r.method === 'POST' && r.path.startsWith('/tasks?'))!.body).toEqual({ name: 'New', notes: 'n', projects: ['111'], assignee: 'U9', due_on: '2026-12-31' });
    expect(h.reqs.find((r) => r.path === '/sections/S2/addTask')!.body).toEqual({ task: 'T3' });
    await h.svc.update('T1', { section: 'To do', completed: true, assignee: null });
    expect(h.reqs.find((r) => r.method === 'PUT')!.body).toEqual({ completed: true, assignee: null });
    await h.svc.comment('T1', 'Looks good');
    expect(h.reqs.at(-1)).toMatchObject({ method: 'POST', path: '/tasks/T1/stories', body: { text: 'Looks good' } });
    await expect(h.svc.update('T1', { section: 'Nope' })).rejects.toThrow(/Sections: To do, Doing/);
  });

  it('gives BA bots Asana tools only when connected and linked', async () => {
    expect(asanaTools(fake().svc)).toEqual([]);
    const h = fake({ token: 't' });
    const audits: string[] = [];
    const tools = asanaTools(h.svc, (s) => audits.push(s));
    expect(await tools.find((t) => t.name === 'asana_list')!.handler({ section: 'Doing' })).toBe('T2 [Doing] Login · unassigned · tags: story');
    await tools.find((t) => t.name === 'asana_create')!.handler({ name: 'New' });
    expect(audits).toEqual(['Created Asana task T3: New']);
  });
});
