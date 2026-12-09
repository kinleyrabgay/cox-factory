import { GithubContentType } from '../../../shared/enums.js';
import type { GithubField, GithubItem, GithubItemDetail, GithubProjectConfig, GithubRepoMeta } from '../../../shared/types/index.js';
import type { GhClient } from './gh-client.js';
import type { GithubProjectService } from './github-project.service.js';
import {
  addAssigneesMutation,
  addCommentMutation,
  addDraftMutation,
  addItemMutation,
  addLabelsMutation,
  addSubIssueMutation,
  archiveItemMutation,
  clearFieldMutation,
  convertDraftMutation,
  createIssueMutation,
  createLabelMutation,
  deleteCommentMutation,
  deleteIssueMutation,
  positionMutation,
  removeAssigneesMutation,
  removeItemMutation,
  removeLabelsMutation,
  removeSubIssueMutation,
  repoMetaQuery,
  resourceQuery,
  setFieldMutation,
  unarchiveItemMutation,
  updateCommentMutation,
  updateDraftMutation,
  updateIssueMutation,
  updatePullRequestMutation,
  userIdQuery,
} from './queries.js';

/** A field value as people and bots write it: an option or iteration name (or id), text, a number, a date; null clears. */
export type FieldInput = string | number | null;

export interface NewCardInput {
  title: string;
  body?: string;
  /** owner/name: create a real issue there; without it, a draft card on the board. */
  repo?: string;
  assignees?: string[];
  labels?: string[];
  milestone?: string;
  /** Column (Status option) name or id. */
  status?: string;
  /** Other board fields by name or id: { Priority: "High", Estimate: 3, Iteration: "@current" }. */
  fields?: Record<string, FieldInput>;
}

export interface CardEdit {
  title?: string;
  body?: string;
  status?: string;
  fields?: Record<string, FieldInput>;
  addAssignees?: string[];
  removeAssignees?: string[];
  addLabels?: string[];
  removeLabels?: string[];
  /** Milestone title; null removes it. */
  milestone?: string | null;
  state?: 'open' | 'closed';
}

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const META_TTL_MS = 5 * 60_000;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Everything you can do to a GitHub Projects (v2) board and its issues: create (draft, issue,
 * existing item), edit title and body, any field, columns and order, assignees, labels,
 * milestone, comments, close/reopen, convert, archive, remove, delete, sub-issues. Used by the
 * board UI, the CLI and the BA bots' tools, so all three can do the same things.
 */
export class GithubBoardEditor {
  private readonly repoMetaCache = new Map<string, { at: number; meta: GithubRepoMeta }>();
  private readonly userIds = new Map<string, string>();

  constructor(
    private readonly gh: GhClient,
    private readonly board: GithubProjectService,
    private readonly now: () => number = Date.now,
  ) {}

  // ---------- lookups ----------

  async repoMeta(repo: string, { fresh = false } = {}): Promise<GithubRepoMeta> {
    if (!REPO_RE.test(repo)) throw new Error(`Repo must be owner/name, not "${repo}".`);
    const hit = this.repoMetaCache.get(repo.toLowerCase());
    if (hit && !fresh && this.now() - hit.at < META_TTL_MS) return hit.meta;
    const [owner, name] = repo.split('/') as [string, string];
    type Raw = { repository: { id: string; nameWithOwner: string; labels: { nodes: GithubRepoMeta['labels'] }; milestones: { nodes: GithubRepoMeta['milestones'] }; assignableUsers: { nodes: GithubRepoMeta['assignees'] } } | null };
    const res = await this.gh.graphql<Raw>(repoMetaQuery, { owner, name });
    if (!res.repository) throw new Error(`Repo ${repo} not found, or you have no access to it.`);
    const r = res.repository;
    const meta: GithubRepoMeta = { repo: r.nameWithOwner, id: r.id, labels: r.labels.nodes, milestones: r.milestones.nodes, assignees: r.assignableUsers.nodes };
    this.repoMetaCache.set(repo.toLowerCase(), { at: this.now(), meta });
    return meta;
  }

  private async userId(login: string): Promise<string> {
    const key = login.replace(/^@/, '').toLowerCase();
    const known = this.userIds.get(key);
    if (known) return known;
    const res = await this.gh.graphql<{ user: { id: string } | null }>(userIdQuery, { login: key });
    if (!res.user) throw new Error(`No GitHub user "${login}".`);
    this.userIds.set(key, res.user.id);
    return res.user.id;
  }

  private async card(itemId: string): Promise<GithubItem> {
    return this.board.cachedItems().find((i) => i.id === itemId) ?? (await this.board.itemDetail(itemId)).item;
  }

  /** Re-read one card from GitHub and put it in the cache. */
  private async refresh(itemId: string): Promise<GithubItemDetail> {
    const detail = await this.board.itemDetail(itemId);
    this.board.patchCache((items) => (items.some((i) => i.id === itemId) ? items.map((i) => (i.id === itemId ? detail.item : i)) : [...items, detail.item]));
    return detail;
  }

  /** A field by name or id; the status field is "Status" (whatever its name) or "column". */
  private field(cfg: GithubProjectConfig, ref: string): GithubField {
    const fields = cfg.fields ?? [];
    const statusAlias = same(ref, 'status') || same(ref, 'column');
    const hit = fields.find((f) => f.id === ref || same(f.name, ref)) ?? (statusAlias ? fields.find((f) => f.id === cfg.statusField.id) : undefined);
    if (!hit) throw new Error(`No field "${ref}" on this board. Fields: ${fields.map((f) => f.name).join(', ') || '(none)'}.`);
    return hit;
  }

  /** A value as GitHub's ProjectV2FieldValue, from what a person or bot typed. */
  private fieldValue(field: GithubField, value: Exclude<FieldInput, null>): Record<string, unknown> {
    const text = String(value).trim();
    switch (field.type) {
      case 'SINGLE_SELECT': {
        const opt = field.options?.find((o) => o.id === text || same(o.name, text));
        if (!opt) throw new Error(`"${text}" is not an option of ${field.name}. Options: ${field.options?.map((o) => o.name).join(', ')}.`);
        return { singleSelectOptionId: opt.id };
      }
      case 'ITERATION': {
        const its = field.iterations ?? [];
        let it = its.find((i) => i.id === text || same(i.title, text));
        if (!it && /^@(current|next)$/i.test(text)) {
          const today = new Date(this.now()).toISOString().slice(0, 10);
          const sorted = [...its].sort((a, b) => a.startDate.localeCompare(b.startDate));
          const end = (i: (typeof its)[number]) => new Date(Date.parse(i.startDate) + i.duration * 86_400_000).toISOString().slice(0, 10);
          const cur = sorted.findIndex((i) => i.startDate <= today && today < end(i));
          it = /current/i.test(text) ? sorted[cur] : sorted[cur + 1] ?? sorted.find((i) => i.startDate > today);
        }
        if (!it) throw new Error(`No iteration "${text}" in ${field.name}. Iterations: ${its.map((i) => i.title).join(', ')}.`);
        return { iterationId: it.id };
      }
      case 'NUMBER': {
        const n = typeof value === 'number' ? value : Number(text);
        if (!Number.isFinite(n)) throw new Error(`${field.name} takes a number, not "${text}".`);
        return { number: n };
      }
      case 'DATE':
        if (!DATE_RE.test(text)) throw new Error(`${field.name} takes a date like 2026-12-31, not "${text}".`);
        return { date: text };
      case 'TEXT':
        return { text };
      default:
        throw new Error(`${field.name} can't be set from Cox.`);
    }
  }

  // ---------- create ----------

  async createCard(input: NewCardInput): Promise<GithubItemDetail> {
    const cfg = await this.board.configWithFields();
    const title = String(input.title ?? '').trim();
    if (!title) throw new Error('A card needs a title.');
    let itemId: string;
    if (input.repo) {
      const meta = await this.repoMeta(input.repo);
      const labels = await this.labelIds(meta, input.labels ?? [], { create: true });
      const milestone = input.milestone ? this.milestoneId(meta, input.milestone) : undefined;
      const assignees = await Promise.all((input.assignees ?? []).map((l) => this.userId(l)));
      const res = await this.gh.graphql<{ createIssue: { issue: { id: string } } }>(createIssueMutation, { repo: meta.id, title, body: input.body ?? '', assignees, labels, milestone });
      const added = await this.gh.graphql<{ addProjectV2ItemById: { item: { id: string } } }>(addItemMutation, { project: cfg.projectId, content: res.createIssue.issue.id });
      itemId = added.addProjectV2ItemById.item.id;
    } else {
      if (input.labels?.length || input.milestone) throw new Error('Draft cards have no labels or milestone. Give a repo to create a real issue, or add them after converting.');
      const assignees = await Promise.all((input.assignees ?? []).map((l) => this.userId(l)));
      const res = await this.gh.graphql<{ addProjectV2DraftIssue: { projectItem: { id: string } } }>(addDraftMutation, { project: cfg.projectId, title, body: input.body ?? '', assignees });
      itemId = res.addProjectV2DraftIssue.projectItem.id;
    }
    const fields = { ...(input.fields ?? {}), ...(input.status ? { [cfg.statusField.id]: input.status } : {}) };
    for (const [ref, value] of Object.entries(fields)) await this.setField(itemId, ref, value, { refresh: false });
    return this.refresh(itemId);
  }

  /** Put an existing issue or PR (by URL) on the board. */
  async addExisting(url: string, opts: { status?: string } = {}): Promise<GithubItemDetail> {
    const cfg = await this.board.configWithFields();
    const res = await this.gh.graphql<{ resource: { __typename: string; id?: string } | null }>(resourceQuery, { url: url.trim() });
    if (!res.resource?.id || !['Issue', 'PullRequest'].includes(res.resource.__typename)) throw new Error(`Not an issue or pull request: ${url}`);
    const added = await this.gh.graphql<{ addProjectV2ItemById: { item: { id: string } } }>(addItemMutation, { project: cfg.projectId, content: res.resource.id });
    const itemId = added.addProjectV2ItemById.item.id;
    if (opts.status) await this.setField(itemId, cfg.statusField.id, opts.status, { refresh: false });
    return this.refresh(itemId);
  }

  // ---------- edit ----------

  async setField(itemId: string, ref: string, value: FieldInput, { refresh = true } = {}): Promise<GithubItemDetail | null> {
    const cfg = await this.board.configWithFields();
    const field = this.field(cfg, ref);
    if (value === null || value === '') await this.gh.graphql(clearFieldMutation, { project: cfg.projectId, item: itemId, field: field.id });
    else await this.gh.graphql(setFieldMutation, { project: cfg.projectId, item: itemId, field: field.id, value: this.fieldValue(field, value) });
    return refresh ? this.refresh(itemId) : null;
  }

  /** Move to a column (and optionally after another card in it). */
  async move(itemId: string, column: string, opts: { after?: string | null } = {}): Promise<GithubItemDetail> {
    const cfg = await this.board.configWithFields();
    await this.setField(itemId, cfg.statusField.id, column, { refresh: false });
    if (opts.after !== undefined) await this.gh.graphql(positionMutation, { project: cfg.projectId, item: itemId, after: opts.after });
    return this.refresh(itemId);
  }

  /** Several changes to one card. Order: text, state, people, labels, milestone, fields, column. */
  async edit(itemId: string, change: CardEdit): Promise<GithubItemDetail> {
    const item = await this.card(itemId);
    const contentId = item.contentId;
    const issue = item.type === GithubContentType.Issue;
    const pr = item.type === GithubContentType.PullRequest;
    const draft = item.type === GithubContentType.DraftIssue;
    if (change.title !== undefined || change.body !== undefined || change.state) {
      if (change.title !== undefined && !change.title.trim()) throw new Error('The title cannot be empty.');
      if (draft) {
        if (change.state) throw new Error('Draft cards cannot be closed. Archive or remove it instead.');
        await this.gh.graphql(updateDraftMutation, { draft: contentId, title: change.title, body: change.body });
      } else if (issue) {
        await this.gh.graphql(updateIssueMutation, { id: contentId, title: change.title, body: change.body, state: change.state ? change.state.toUpperCase() : undefined });
      } else if (pr) {
        await this.gh.graphql(updatePullRequestMutation, { id: contentId, title: change.title, body: change.body, state: change.state ? change.state.toUpperCase() : undefined });
      }
    }
    if (change.addAssignees?.length) await this.gh.graphql(addAssigneesMutation, { assignable: contentId, users: await Promise.all(change.addAssignees.map((l) => this.userId(l))) });
    if (change.removeAssignees?.length) await this.gh.graphql(removeAssigneesMutation, { assignable: contentId, users: await Promise.all(change.removeAssignees.map((l) => this.userId(l))) });
    if (change.addLabels?.length || change.removeLabels?.length || change.milestone !== undefined) {
      if (draft || !item.repo) throw new Error('Draft cards have no labels or milestone. Convert it to an issue first.');
      const meta = await this.repoMeta(item.repo);
      if (change.addLabels?.length) await this.gh.graphql(addLabelsMutation, { labelable: contentId, labels: await this.labelIds(meta, change.addLabels, { create: true }) });
      if (change.removeLabels?.length) await this.gh.graphql(removeLabelsMutation, { labelable: contentId, labels: await this.labelIds(meta, change.removeLabels, { create: false }) });
      if (change.milestone !== undefined) {
        if (pr) throw new Error('Set the milestone of a pull request on GitHub.');
        await this.gh.graphql(updateIssueMutation, { id: contentId, milestone: change.milestone === null ? null : this.milestoneId(meta, change.milestone) });
      }
    }
    for (const [ref, value] of Object.entries(change.fields ?? {})) await this.setField(itemId, ref, value, { refresh: false });
    if (change.status) {
      const cfg = await this.board.configWithFields();
      await this.setField(itemId, cfg.statusField.id, change.status, { refresh: false });
    }
    return this.refresh(itemId);
  }

  private async labelIds(meta: GithubRepoMeta, names: string[], { create }: { create: boolean }): Promise<string[]> {
    const ids: string[] = [];
    for (const name of names.map((n) => n.trim()).filter(Boolean)) {
      let label = meta.labels.find((l) => same(l.name, name));
      if (!label && create) {
        const res = await this.gh.graphql<{ createLabel: { label: { id: string; name: string; color: string } } }>(createLabelMutation, { repo: meta.id, name, color: 'ededed' });
        label = res.createLabel.label;
        meta.labels.push(label);
      }
      if (!label) throw new Error(`No label "${name}" in ${meta.repo}.`);
      ids.push(label.id);
    }
    return ids;
  }

  private milestoneId(meta: GithubRepoMeta, title: string): string {
    const m = meta.milestones.find((x) => x.id === title || same(x.title, title));
    if (!m) throw new Error(`No open milestone "${title}" in ${meta.repo}. Milestones: ${meta.milestones.map((x) => x.title).join(', ') || '(none)'}.`);
    return m.id;
  }

  // ---------- comments ----------

  async comment(itemId: string, body: string): Promise<GithubItemDetail> {
    const item = await this.card(itemId);
    if (item.type === GithubContentType.DraftIssue) throw new Error('Draft cards have no comments. Convert it to an issue first.');
    if (!body.trim()) throw new Error('The comment is empty.');
    await this.gh.graphql(addCommentMutation, { subject: item.contentId, body });
    return this.refresh(itemId);
  }

  async editComment(itemId: string, commentId: string, body: string): Promise<GithubItemDetail> {
    if (!body.trim()) throw new Error('The comment is empty.');
    await this.gh.graphql(updateCommentMutation, { id: commentId, body });
    return this.refresh(itemId);
  }

  async deleteComment(itemId: string, commentId: string): Promise<GithubItemDetail> {
    await this.gh.graphql(deleteCommentMutation, { id: commentId });
    return this.refresh(itemId);
  }

  // ---------- lifecycle ----------

  async convert(itemId: string, repo: string): Promise<GithubItemDetail> {
    const item = await this.card(itemId);
    if (item.type !== GithubContentType.DraftIssue) throw new Error('Only draft cards can be converted.');
    const meta = await this.repoMeta(repo);
    await this.gh.graphql(convertDraftMutation, { item: itemId, repo: meta.id });
    return this.refresh(itemId);
  }

  async archive(itemId: string, archived = true): Promise<void> {
    const cfg = await this.board.configWithFields();
    await this.gh.graphql(archived ? archiveItemMutation : unarchiveItemMutation, { project: cfg.projectId, item: itemId });
    if (archived) this.board.patchCache((items) => items.filter((i) => i.id !== itemId));
    else await this.refresh(itemId);
  }

  /** Take a card off the board. The issue or PR itself stays on GitHub; a draft is gone. */
  async remove(itemId: string): Promise<void> {
    const cfg = await this.board.configWithFields();
    await this.gh.graphql(removeItemMutation, { project: cfg.projectId, item: itemId });
    this.board.patchCache((items) => items.filter((i) => i.id !== itemId));
  }

  /** Delete the issue itself on GitHub (repo admins only). Cannot be undone. */
  async deleteIssue(itemId: string): Promise<void> {
    const item = await this.card(itemId);
    if (item.type !== GithubContentType.Issue) throw new Error('Only issues can be deleted. Remove the card from the board instead.');
    await this.gh.graphql(deleteIssueMutation, { id: item.contentId });
    this.board.patchCache((items) => items.filter((i) => i.id !== itemId));
  }

  /** Make `child` (a card id or an issue URL) a sub-issue of the issue on `parentItemId`, or undo it. */
  async subIssue(parentItemId: string, child: string, add = true): Promise<GithubItemDetail> {
    const parent = await this.card(parentItemId);
    if (parent.type !== GithubContentType.Issue) throw new Error('Only issues have sub-issues.');
    let childId: string | undefined;
    if (/^https?:\/\//.test(child)) {
      const res = await this.gh.graphql<{ resource: { __typename: string; id?: string } | null }>(resourceQuery, { url: child });
      if (res.resource?.__typename !== 'Issue') throw new Error(`Not an issue: ${child}`);
      childId = res.resource.id;
    } else {
      const c = await this.card(child);
      if (c.type !== GithubContentType.Issue) throw new Error('A sub-issue must be an issue.');
      childId = c.contentId;
    }
    await this.gh.graphql(add ? addSubIssueMutation : removeSubIssueMutation, { parent: parent.contentId, child: childId });
    return this.refresh(parentItemId);
  }
}
