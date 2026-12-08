import type {
  AutopilotIssueRun,
  GithubBoard,
  GithubItem,
  GithubItemDetail,
  GithubProjectConfig,
  PrReview,
  PrReviewDetail,
  SentryIssue,
  SentryIssueDetail,
  SentryStatus,
  TrackerIssue,
  TrackerIssueDetail,
  TrackerIssuesPage,
  TrackerStatus,
} from '../../shared/types/index.js';
import { clip, table } from '../factory/kit.js';
import { ago } from './helpers.js';

/** Plain-text renderers for the source commands. Pure: data in, string out. */

const yesNo = (v: boolean) => (v ? 'yes' : 'no');

/** Column name of a board item. */
export const columnOf = (cfg: GithubProjectConfig, it: GithubItem) => cfg.columns.find((c) => c.id === it.statusId)?.name ?? 'No status';

export function githubStatusText(project: GithubProjectConfig | null): string {
  if (!project) return 'GitHub is not connected. Connect a project board: cox github connect <project-url>';
  const hidden = project.hiddenColumns.length;
  return [
    `GitHub project: ${project.title} (${project.url})`,
    `  Owner:   ${project.owner} (${project.ownerType})`,
    `  Columns: ${project.columns.map((c) => c.name).join(', ') || 'none'}${hidden ? `  (${hidden} hidden)` : ''}`,
    `  Synced:  ${ago(project.columnsSyncedAt) || 'never'}`,
  ].join('\n');
}

export function githubItemRef(it: GithubItem): string {
  return it.repo && it.number ? `${it.repo}#${it.number}` : it.id.slice(0, 12);
}

export function githubBoardText(board: GithubBoard, opts: { column?: string; mine?: boolean; query?: string } = {}): string {
  const col = opts.column?.toLowerCase();
  const q = opts.query?.toLowerCase();
  const items = board.items.filter((it) => {
    if (col && !columnOf(board.project, it).toLowerCase().includes(col)) return false;
    if (opts.mine && !it.assignees.some((a) => a.login === board.viewer?.login)) return false;
    if (q && !`${it.title} ${githubItemRef(it)} ${it.labels.map((l) => l.name).join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });
  if (!items.length) return 'No cards match.';
  const rows = items.map((it) => [githubItemRef(it), columnOf(board.project, it), it.assignees.map((a) => a.login).join(',') || '-', ago(it.updatedAt), clip(it.title, 70)]);
  return `${table(['CARD', 'COLUMN', 'ASSIGNED', 'AGE', 'TITLE'], rows)}${board.stale ? `\n\n  Showing cached data (${board.stale.reason}).` : ''}`;
}

export function githubItemText(d: GithubItemDetail, cfg?: GithubProjectConfig): string {
  const it = d.item;
  const head = [
    `${githubItemRef(it)}  ${it.title}`,
    `  Id:       ${it.id}`,
    ...(cfg ? [`  Column:   ${columnOf(cfg, it)}`] : []),
    ...(it.state ? [`  State:    ${it.state}`] : []),
    `  Assigned: ${it.assignees.map((a) => a.login).join(', ') || 'nobody'}`,
    ...(it.labels.length ? [`  Labels:   ${it.labels.map((l) => l.name).join(', ')}`] : []),
    ...(it.linkedPrs.length ? [`  PRs:      ${it.linkedPrs.map((p) => `#${p.number} ${p.state}`).join(', ')}`] : []),
    ...(it.url ? [`  Link:     ${it.url}`] : []),
  ];
  const comments = d.comments.map((c) => `  - ${c.author} (${ago(c.createdAt)}): ${clip(c.body, 200)}`);
  return [head.join('\n'), d.body.trim() ? `\n${d.body.trim()}` : '', comments.length ? `\nComments\n${comments.join('\n')}` : ''].join('\n').trim();
}

export function sentryStatusText(s: SentryStatus): string {
  const c = s.config;
  return [
    `Sentry token: ${s.hasToken ? 'saved on this machine' : 'not set'}`,
    c ? `Connected:    ${c.orgName ?? c.org} (${c.host})` : 'Connected:    no. Run: cox sentry connect --org <slug>',
    ...(c ? [`Projects:     ${c.projects.join(', ') || 'every project'}`, `Environment:  ${c.environment ?? 'any'}`] : []),
  ].join('\n');
}

export function sentryIssuesText(issues: SentryIssue[]): string {
  if (!issues.length) return 'No issues match.';
  return table(
    ['ISSUE', 'LEVEL', 'STATUS', 'EVENTS', 'USERS', 'SEEN', 'TITLE'],
    issues.map((i) => [i.shortId, i.level, i.status, String(i.count), String(i.userCount), ago(i.lastSeen), clip(i.title, 60)]),
  );
}

export function sentryDetailText(d: SentryIssueDetail): string {
  const i = d.issue;
  const lines = [
    `${i.shortId}  ${i.title}`,
    `  Id:       ${i.id}`,
    `  Level:    ${i.level}   Status: ${i.status}${i.unhandled ? '   (unhandled)' : ''}`,
    `  Project:  ${i.project.slug}`,
    `  Events:   ${i.count} (${i.userCount} users)   First: ${ago(i.firstSeen)}   Last: ${ago(i.lastSeen)}`,
    ...(i.culprit ? [`  Culprit:  ${i.culprit}`] : []),
    ...(i.assignee ? [`  Assigned: ${i.assignee.name}`] : []),
    `  Link:     ${i.permalink}`,
  ];
  const ex = d.event?.exceptions[0];
  if (ex) {
    lines.push('', `${ex.type}: ${clip(ex.value, 200)}`);
    const frames = ex.frames.filter((f) => f.inApp).slice(-6).reverse();
    for (const f of frames.length ? frames : ex.frames.slice(-4).reverse()) lines.push(`  at ${f.function ?? '?'} (${f.filename}${f.lineNo ? `:${f.lineNo}` : ''})`);
  }
  const tags = d.tags.slice(0, 5).map((t) => `${t.key}=${t.top[0]?.value ?? '?'}`);
  if (tags.length) lines.push('', `Tags: ${tags.join('  ')}`);
  return lines.join('\n');
}

export function autopilotRunsText(runs: AutopilotIssueRun[]): string {
  if (!runs.length) return 'No autopilot runs for this issue yet.';
  return table(
    ['GOAL', 'AUTOPILOT', 'GOAL STATUS', 'CONFIDENCE', 'PR', 'STARTED'],
    runs.map((r) => [r.goalId, r.status, r.goalStatus, r.confidence === undefined ? '-' : `${Math.round(r.confidence <= 1 ? r.confidence * 100 : r.confidence)}%`, r.pr ?? '-', ago(r.startedAt)]),
  );
}

export function trackerStatusText(label: string, s: TrackerStatus): string {
  const c = s.config;
  return [
    `${label} credentials: ${s.hasToken ? `saved on this machine${s.viewer ? ` (${s.viewer.name})` : ''}` : 'not set'}`,
    c ? `Scope:       ${c.scopeName} (${c.scopeKey})${c.site ? ` on ${c.site}` : ''}` : `Scope:       not chosen. See: cox ${s.tracker} scopes`,
    ...(c?.filter ? [`Filter:      ${c.filter}`] : []),
    ...(c ? [`On start:    ${c.sync.onStart ?? 'no change'}`, `On PR:       ${c.sync.onPr ?? 'no change'}`, `Comment PR:  ${yesNo(c.sync.commentPr)}`] : []),
  ].join('\n');
}

export function trackerIssuesText(page: TrackerIssuesPage): string {
  if (!page.issues.length) return 'No issues match.';
  return table(
    ['ISSUE', 'STATE', 'PRIORITY', 'ASSIGNED', 'AGE', 'TITLE'],
    page.issues.map((i: TrackerIssue) => [i.key, i.state.name, i.priority?.label ?? '-', i.assignee?.name ?? '-', ago(i.updatedAt), clip(i.title, 60)]),
  );
}

export function trackerDetailText(d: TrackerIssueDetail): string {
  const i = d.issue;
  const head = [
    `${i.key}  ${i.title}`,
    `  State:    ${i.state.name}${i.type ? `   Type: ${i.type}` : ''}`,
    ...(i.priority ? [`  Priority: ${i.priority.label}`] : []),
    `  Assigned: ${i.assignee?.name ?? 'nobody'}`,
    ...(i.labels.length ? [`  Labels:   ${i.labels.join(', ')}`] : []),
    `  Link:     ${i.url}`,
  ].join('\n');
  const comments = d.comments.map((c) => `  - ${c.author} (${ago(c.createdAt)}): ${clip(c.body, 200)}`);
  return [head, d.description.trim() ? `\n${d.description.trim()}` : '', comments.length ? `\nComments\n${comments.join('\n')}` : ''].join('\n').trim();
}

export function reviewListText(reviews: PrReview[]): string {
  if (!reviews.length) return 'No PR reviews yet. Start one: cox review new <pr-link>';
  return table(
    ['ID', 'PR', 'STATE', 'FINDINGS', 'SUGGEST', 'TITLE'],
    reviews.map((r) => [r.id, `${r.repo}#${r.number}`, r.state, String(r.comments.length), r.suggestedEvent, clip(r.title, 50)]),
  );
}

export function reviewDetailText(d: PrReviewDetail): string {
  const r = d.review;
  const lines = [
    `${r.repo}#${r.number}  ${r.title}`,
    `  Id:       ${r.id}`,
    `  State:    ${r.state}${r.error ? `  (${r.error})` : ''}`,
    `  Branch:   ${r.headRef} -> ${r.baseRef}   +${r.additions} -${r.deletions} in ${r.changedFiles} files${r.fork ? '   (fork)' : ''}`,
    `  Suggest:  ${r.suggestedEvent}`,
    `  Link:     ${r.url}`,
  ];
  if (r.postedAt) lines.push(`  Posted:   ${r.postedEvent ?? ''} by ${r.postedBy ?? 'you'} ${ago(r.postedAt)} ago${r.postedWithPending !== undefined ? `, with ${r.postedWithPending} of your pending comments` : ''}`);
  if (r.summary.trim()) lines.push('', 'Summary', r.summary.trim());
  if (r.comments.length) {
    lines.push('', `Findings (${r.comments.length})`);
    r.comments.forEach((c, i) => lines.push(`  ${i + 1}. [${c.severity}] ${c.path}:${c.line} (${c.id.slice(0, 8)}, ${c.author})`, `     ${clip(c.body, 300)}`));
  }
  if (r.general.length) lines.push('', 'General notes', ...r.general.map((g) => `  - ${clip(g, 300)}`));
  return lines.join('\n');
}
