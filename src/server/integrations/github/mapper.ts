import { GithubContentType } from '../../../shared/enums.js';
import type { GithubColumn, GithubComment, GithubField, GithubFieldType, GithubFieldValue, GithubItem } from '../../../shared/types/index.js';

// ---------- raw GraphQL shapes (only what we read) ----------

interface RawFieldRef { id?: string; name?: string }
export interface RawFieldValue {
  __typename: string;
  optionId?: string;
  iterationId?: string;
  name?: string;
  title?: string;
  text?: string;
  number?: number;
  date?: string;
  field?: RawFieldRef;
}
interface RawNodes<T> { nodes: (T | null)[] }
export interface RawContent {
  __typename: string;
  id?: string;
  number?: number;
  title?: string;
  url?: string;
  state?: string;
  updatedAt?: string;
  milestone?: { title: string } | null;
  repository?: { nameWithOwner: string };
  labels?: RawNodes<{ name: string; color: string }>;
  assignees?: RawNodes<{ login: string; avatarUrl: string }>;
  closedByPullRequestsReferences?: RawNodes<{ number: number; url: string; state: string; title?: string }>;
}
export interface RawItem {
  id: string;
  updatedAt?: string;
  isArchived?: boolean;
  fieldValues?: RawNodes<RawFieldValue>;
  content?: RawContent | null;
}
export interface RawSingleSelectField {
  __typename?: string;
  id?: string;
  name?: string;
  dataType?: string;
  options?: { id: string; name: string; color?: string }[];
  configuration?: { iterations?: RawIteration[]; completedIterations?: RawIteration[] };
}
interface RawIteration { id: string; title: string; startDate: string; duration: number }

const FIELD_TYPES = new Set<GithubFieldType>(['SINGLE_SELECT', 'ITERATION', 'TEXT', 'NUMBER', 'DATE']);
/** Built-in fields edited elsewhere (title, people, labels…), not as board fields. */
const BUILT_IN = new Set(['TITLE', 'ASSIGNEES', 'LABELS', 'LINKED_PULL_REQUESTS', 'REVIEWERS', 'REPOSITORY', 'MILESTONE', 'TRACKS', 'TRACKED_BY', 'PARENT_ISSUE', 'SUB_ISSUES_PROGRESS']);

/** The board's editable fields (Status, Priority, Iteration, Estimate, dates…). */
export function toFields(raw: RawSingleSelectField[]): GithubField[] {
  return raw
    .filter((f) => f?.id && f.name && !BUILT_IN.has(String(f.dataType)))
    .map((f) => {
      const type = (FIELD_TYPES.has(f.dataType as GithubFieldType) ? f.dataType : 'OTHER') as GithubFieldType;
      const its = [...(f.configuration?.iterations ?? []), ...(f.configuration?.completedIterations ?? [])];
      return {
        id: f.id!,
        name: f.name!,
        type,
        ...(f.options ? { options: f.options.map((o) => ({ id: o.id, name: o.name, ...(o.color ? { color: o.color } : {}) })) } : {}),
        ...(its.length ? { iterations: its.map((i) => ({ id: i.id, title: i.title, startDate: i.startDate, duration: i.duration })) } : {}),
      };
    });
}

/** One card's field values, by field id. */
export function toFieldValues(values: RawFieldValue[]): Record<string, GithubFieldValue> {
  const out: Record<string, GithubFieldValue> = {};
  for (const v of values) {
    const id = v.field?.id;
    if (!id) continue;
    if (v.optionId) out[id] = { optionId: v.optionId, display: v.name ?? '' };
    else if (v.iterationId) out[id] = { iterationId: v.iterationId, display: v.title ?? '' };
    else if (typeof v.text === 'string') out[id] = { text: v.text, display: v.text };
    else if (typeof v.number === 'number') out[id] = { number: v.number, display: String(v.number) };
    else if (typeof v.date === 'string') out[id] = { date: v.date, display: v.date };
  }
  return out;
}

const nodes = <T>(c: RawNodes<T> | undefined): T[] => (c?.nodes ?? []).filter((n): n is T => !!n);

/** The board's columns: the single-select field named "Status", else the first single-select field. */
export function pickStatusField(fields: RawSingleSelectField[]): { id: string; name: string; columns: GithubColumn[] } | null {
  const selects = fields.filter((f) => f?.id && Array.isArray(f.options));
  const field = selects.find((f) => f.name?.toLowerCase() === 'status') ?? selects[0];
  if (!field?.id) return null;
  return {
    id: field.id,
    name: field.name ?? 'Status',
    columns: (field.options ?? []).map((o) => ({ id: o.id, name: o.name, ...(o.color ? { color: o.color } : {}) })),
  };
}

const CONTENT_TYPES: Record<string, GithubItem['type']> = {
  Issue: GithubContentType.Issue,
  PullRequest: GithubContentType.PullRequest,
  DraftIssue: GithubContentType.DraftIssue,
};

/** Raw project item → board card. */
export function toItem(raw: RawItem, statusFieldId: string): GithubItem {
  const c = raw.content ?? { __typename: 'DraftIssue' };
  const values = nodes(raw.fieldValues);
  const status = values.find((v) => v.__typename === 'ProjectV2ItemFieldSingleSelectValue' && v.field?.id === statusFieldId);
  const priority = values.find((v) => v.__typename === 'ProjectV2ItemFieldSingleSelectValue' && /priority/i.test(v.field?.name ?? ''));
  const iteration = values.find((v) => v.__typename === 'ProjectV2ItemFieldIterationValue');
  return {
    id: raw.id,
    ...(c.id ? { contentId: c.id } : {}),
    type: CONTENT_TYPES[c.__typename] ?? GithubContentType.DraftIssue,
    ...(c.repository ? { repo: c.repository.nameWithOwner } : {}),
    ...(c.number !== undefined ? { number: c.number } : {}),
    title: c.title ?? '(untitled)',
    ...(c.url ? { url: c.url } : {}),
    ...(c.state ? { state: c.state } : {}),
    statusId: status?.optionId ?? null,
    ...(priority?.name ? { priority: priority.name } : {}),
    ...(iteration?.title ? { iteration: iteration.title } : {}),
    labels: nodes(c.labels).map((l) => ({ name: l.name, color: l.color })),
    assignees: nodes(c.assignees).map((a) => ({ login: a.login, avatarUrl: a.avatarUrl })),
    linkedPrs: nodes(c.closedByPullRequestsReferences).map((p) => ({ number: p.number, url: p.url, state: p.state, ...(p.title ? { title: p.title } : {}) })),
    updatedAt: c.updatedAt ?? raw.updatedAt ?? new Date(0).toISOString(),
    fields: toFieldValues(values),
    ...(c.milestone?.title ? { milestone: c.milestone.title } : {}),
    ...(raw.isArchived ? { archived: true } : {}),
  };
}

type RawComment = { id?: string; author?: { login: string } | null; body: string; createdAt: string; viewerCanUpdate?: boolean; viewerCanDelete?: boolean };

export function toComments(raw: { nodes?: (RawComment | null)[] } | undefined): GithubComment[] {
  return (raw?.nodes ?? [])
    .filter((n): n is RawComment => !!n)
    .map((n) => ({
      ...(n.id ? { id: n.id } : {}),
      ...(n.viewerCanUpdate || n.viewerCanDelete ? { canEdit: true } : {}),
      author: n.author?.login ?? 'ghost',
      body: n.body,
      createdAt: n.createdAt,
    }));
}
