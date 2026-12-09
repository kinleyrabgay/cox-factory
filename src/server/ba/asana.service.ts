import type { AsanaProject, AsanaStatus, AsanaTask, AsanaTaskDetail } from '../../shared/types/index.js';

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const API = 'https://app.asana.com/api/1.0';
export const ASANA_TOKEN_SECRET = 'ASANA_ACCESS_TOKEN';
const TASK_FIELDS = 'name,completed,due_on,assignee.name,assignee.email,memberships.section.name,memberships.section.gid,memberships.project.gid,permalink_url,tags.name,modified_at';

/** `https://app.asana.com/0/<project>/…` or `https://app.asana.com/1/<workspace>/project/<project>/…` → the project id. */
export function asanaProjectGid(url: string): string | null {
  const m = /app\.asana\.com\/0\/(\d+)/.exec(url) ?? /app\.asana\.com\/1\/\d+\/project\/(\d+)/.exec(url);
  return m?.[1] ?? null;
}

export interface AsanaDeps {
  /** The token (local secret, or $ASANA_ACCESS_TOKEN). */
  token: () => string | undefined;
  setToken: (token: string) => void;
  /** Asana links of the project (URLs). */
  urls: () => string[];
  fetch?: Fetch;
}

type Raw = Record<string, any>;

function toTask(t: Raw, projectGid?: string): AsanaTask {
  const membership = (t.memberships ?? []).find((m: Raw) => !projectGid || m.project?.gid === projectGid) ?? t.memberships?.[0];
  return {
    gid: String(t.gid),
    name: String(t.name ?? ''),
    completed: !!t.completed,
    ...(t.due_on ? { dueOn: String(t.due_on) } : {}),
    ...(t.assignee ? { assignee: { gid: String(t.assignee.gid), name: String(t.assignee.name ?? ''), ...(t.assignee.email ? { email: String(t.assignee.email) } : {}) } } : {}),
    ...(membership?.section ? { section: { gid: String(membership.section.gid), name: String(membership.section.name ?? '') } } : {}),
    ...(t.permalink_url ? { url: String(t.permalink_url) } : {}),
    tags: (t.tags ?? []).map((x: Raw) => String(x.name)),
  };
}

/**
 * Asana for business analysis: the linked projects, their sections (as columns) and tasks; read,
 * create, edit, move between sections, assign, complete, comment. A personal access token kept in
 * the local secrets file (never committed).
 */
export class AsanaService {
  private readonly fetch: Fetch;
  private readonly users = new Map<string, string>();
  /** Short-lived caches: Asana is slow to list, and pages are opened often. Writes clear the tasks cache. */
  private projectsCache: { at: number; value: AsanaProject[] } | null = null;
  private readonly tasksCache = new Map<string, { at: number; value: AsanaTask[] }>();
  private nowMs = () => Date.now();

  constructor(private readonly deps: AsanaDeps) {
    this.fetch = deps.fetch ?? ((url, init) => globalThis.fetch(url, init) as ReturnType<Fetch>);
  }

  private async call<T = Raw>(method: string, path: string, body?: unknown): Promise<T> {
    const token = this.deps.token();
    if (!token) throw new Error('Asana is not connected. Add a personal access token in Settings → Integrations (or `cox ba asana token`).');
    const res = await this.fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify({ data: body }) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message: string }[] };
    if (!res.ok) {
      const msg = json.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
      throw new Error(res.status === 401 ? `Asana refused the token (${msg}). Make a new one at https://app.asana.com/0/my-apps.` : `Asana: ${msg}`);
    }
    return json.data as T;
  }

  /** Check a token and keep it. */
  async connect(token: string): Promise<{ name: string; email?: string; workspaces: string[] }> {
    const t = token.trim();
    if (!t) throw new Error('Paste an Asana personal access token.');
    const me = await new AsanaService({ ...this.deps, token: () => t, fetch: this.fetch }).call<Raw>('GET', '/users/me?opt_fields=name,email,workspaces.name');
    this.deps.setToken(t);
    return { name: String(me.name), ...(me.email ? { email: String(me.email) } : {}), workspaces: (me.workspaces ?? []).map((w: Raw) => String(w.name)) };
  }

  status(): AsanaStatus {
    const gids = this.deps.urls().map(asanaProjectGid).filter((g): g is string => !!g);
    return { connected: !!this.deps.token(), projects: gids };
  }

  /** The linked projects with their sections. */
  async projects({ fresh = false } = {}): Promise<AsanaProject[]> {
    if (!fresh && this.projectsCache && this.nowMs() - this.projectsCache.at < 10 * 60_000) return this.projectsCache.value;
    const out: AsanaProject[] = [];
    for (const url of this.deps.urls()) {
      const gid = asanaProjectGid(url);
      if (!gid) continue;
      try {
        const p = await this.call<Raw>('GET', `/projects/${gid}?opt_fields=name,permalink_url,workspace.gid`);
        const sections = await this.call<Raw[]>('GET', `/projects/${gid}/sections?opt_fields=name`);
        out.push({ gid, name: String(p.name), url: String(p.permalink_url ?? url), sections: sections.map((s) => ({ gid: String(s.gid), name: String(s.name) })), ...(p.workspace?.gid ? { workspace: String(p.workspace.gid) } : {}) });
      } catch (err) {
        out.push({ gid, name: url, url, sections: [], error: (err as Error).message });
      }
    }
    if (out.every((p) => !p.error)) this.projectsCache = { at: this.nowMs(), value: out };
    return out;
  }

  private project(gid?: string): string {
    const gids = this.status().projects;
    if (!gids.length) throw new Error('No Asana project is linked. Add its URL in Settings → Links.');
    if (gid) {
      if (!gids.includes(gid)) throw new Error(`Asana project ${gid} is not linked to this project.`);
      return gid;
    }
    if (gids.length > 1) throw new Error(`Several Asana projects are linked (${gids.join(', ')}): say which.`);
    return gids[0]!;
  }

  /** Open tasks (or all with `completed`), paged through. */
  async tasks(projectGid?: string, opts: { completed?: boolean; fresh?: boolean } = {}): Promise<AsanaTask[]> {
    const gid = this.project(projectGid);
    const key = `${gid}:${opts.completed ? 'all' : 'open'}`;
    const hit = this.tasksCache.get(key);
    if (!opts.fresh && hit && this.nowMs() - hit.at < 2 * 60_000) return hit.value;
    const out: AsanaTask[] = [];
    let offset: string | undefined;
    for (let page = 0; page < 10; page++) {
      const q = new URLSearchParams({ opt_fields: TASK_FIELDS, limit: '100', ...(opts.completed ? {} : { completed_since: 'now' }), ...(offset ? { offset } : {}) });
      const token = this.deps.token();
      if (!token) throw new Error('Asana is not connected.');
      const res = await this.fetch(`${API}/projects/${gid}/tasks?${q}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
      const json = (await res.json()) as { data?: Raw[]; next_page?: { offset: string } | null; errors?: { message: string }[] };
      if (!res.ok) throw new Error(`Asana: ${json.errors?.map((e) => e.message).join('; ') || res.status}`);
      out.push(...(json.data ?? []).map((t) => toTask(t, gid)));
      offset = json.next_page?.offset;
      if (!offset) break;
    }
    this.tasksCache.set(key, { at: this.nowMs(), value: out });
    return out;
  }

  async task(gid: string): Promise<AsanaTaskDetail> {
    const t = await this.call<Raw>('GET', `/tasks/${gid}?opt_fields=${TASK_FIELDS},notes`);
    const stories = await this.call<Raw[]>('GET', `/tasks/${gid}/stories?opt_fields=type,text,created_by.name,created_at`);
    return {
      ...toTask(t),
      notes: String(t.notes ?? ''),
      comments: stories.filter((s) => s.type === 'comment').map((s) => ({ author: String(s.created_by?.name ?? 'someone'), text: String(s.text ?? ''), createdAt: String(s.created_at ?? '') })),
    };
  }

  /** "me", a user gid, an email, or a name in the project's workspace. */
  private async userGid(who: string, projectGid: string): Promise<string> {
    if (who === 'me' || /^\d+$/.test(who)) return who;
    const key = `${projectGid}:${who.toLowerCase()}`;
    const known = this.users.get(key);
    if (known) return known;
    const p = await this.call<Raw>('GET', `/projects/${projectGid}?opt_fields=workspace.gid`);
    const users = await this.call<Raw[]>('GET', `/workspaces/${p.workspace.gid}/users?opt_fields=name,email&limit=100`);
    const hit = users.find((u) => String(u.email ?? '').toLowerCase() === who.toLowerCase() || String(u.name ?? '').toLowerCase() === who.toLowerCase());
    if (!hit) throw new Error(`No Asana user "${who}" in this workspace.`);
    this.users.set(key, String(hit.gid));
    return String(hit.gid);
  }

  private async sectionGid(projectGid: string, section: string): Promise<string> {
    if (/^\d+$/.test(section)) return section;
    const sections = await this.call<Raw[]>('GET', `/projects/${projectGid}/sections?opt_fields=name`);
    const hit = sections.find((s) => String(s.name).toLowerCase() === section.trim().toLowerCase());
    if (!hit) throw new Error(`No section "${section}". Sections: ${sections.map((s) => s.name).join(', ')}.`);
    return String(hit.gid);
  }

  async create(input: { name: string; notes?: string; project?: string; section?: string; assignee?: string; dueOn?: string }): Promise<AsanaTask> {
    this.tasksCache.clear();
    const gid = this.project(input.project);
    if (!input.name?.trim()) throw new Error('A task needs a name.');
    const t = await this.call<Raw>('POST', `/tasks?opt_fields=${TASK_FIELDS}`, {
      name: input.name.trim(),
      ...(input.notes ? { notes: input.notes } : {}),
      projects: [gid],
      ...(input.assignee ? { assignee: await this.userGid(input.assignee, gid) } : {}),
      ...(input.dueOn ? { due_on: input.dueOn } : {}),
    });
    if (input.section) await this.call('POST', `/sections/${await this.sectionGid(gid, input.section)}/addTask`, { task: t.gid });
    return toTask(input.section ? await this.call<Raw>('GET', `/tasks/${t.gid}?opt_fields=${TASK_FIELDS}`) : t, gid);
  }

  async update(gid: string, change: { name?: string; notes?: string; completed?: boolean; dueOn?: string | null; assignee?: string | null; section?: string; project?: string }): Promise<AsanaTask> {
    this.tasksCache.clear();
    const projectGid = this.project(change.project);
    const data: Raw = {};
    if (change.name !== undefined) data.name = change.name;
    if (change.notes !== undefined) data.notes = change.notes;
    if (change.completed !== undefined) data.completed = change.completed;
    if (change.dueOn !== undefined) data.due_on = change.dueOn;
    if (change.assignee !== undefined) data.assignee = change.assignee === null ? null : await this.userGid(change.assignee, projectGid);
    if (Object.keys(data).length) await this.call('PUT', `/tasks/${gid}`, data);
    if (change.section) await this.call('POST', `/sections/${await this.sectionGid(projectGid, change.section)}/addTask`, { task: gid });
    return toTask(await this.call<Raw>('GET', `/tasks/${gid}?opt_fields=${TASK_FIELDS}`), projectGid);
  }

  async comment(gid: string, text: string): Promise<void> {
    this.tasksCache.clear();
    if (!text.trim()) throw new Error('The comment is empty.');
    await this.call('POST', `/tasks/${gid}/stories`, { text });
  }

  async remove(gid: string): Promise<void> {
    this.tasksCache.clear();
    await this.call('DELETE', `/tasks/${gid}`);
  }
}
