import { describe, expect, it } from 'vitest';
import { applyEdits, autoPostEvent, isReviewRunning, parseEvent } from '../src/cli/commands/sources.js';
import { ago, originRepo, pickByName, prUrl, repoFromRemote, splitList } from '../src/cli/sources/helpers.js';
import { githubBoardText, githubStatusText, reviewDetailText, reviewListText, sentryIssuesText, trackerIssuesText, trackerStatusText } from '../src/cli/sources/render.js';
import type { GithubBoard, PrReview, SentryIssue, TrackerIssuesPage, TrackerStatus } from '../src/shared/types/index.js';

const now = '2026-01-01T12:00:00.000Z';
const review = (over: Partial<PrReview> = {}): PrReview =>
  ({
    id: 'rv-abc123',
    url: 'https://github.com/o/r/pull/7',
    repo: 'o/r',
    number: 7,
    title: 'Fix login',
    author: 'x',
    headRef: 'fix',
    baseRef: 'main',
    headSha: 'abc',
    fork: false,
    allowScripts: false,
    state: 'ready',
    botId: 'reviewer',
    additions: 3,
    deletions: 1,
    changedFiles: 2,
    summary: 'Looks fine.',
    suggestedEvent: 'COMMENT',
    comments: [
      { id: 'c1aaaaaa', path: 'a.ts', line: 3, side: 'RIGHT', body: 'Null check', severity: 'major', author: 'bot' },
      { id: 'c2bbbbbb', path: 'b.ts', line: 9, side: 'RIGHT', body: 'Typo', severity: 'nit', author: 'bot' },
    ],
    general: [],
    createdAt: now,
    updatedAt: now,
    ...over,
  }) as PrReview;

describe('source helpers', () => {
  const rows = [
    { label: 'A', names: ['PVTI_abc1', '12'] },
    { label: 'B', names: ['PVTI_abd2', '120'] },
  ];
  it('picks by exact name, then unique prefix', () => {
    expect(pickByName('12', rows, 'card').label).toBe('A');
    expect(pickByName('PVTI_abd', rows, 'card').label).toBe('B');
  });
  it('explains ambiguous and missing ids', () => {
    expect(() => pickByName('PVTI_ab', rows, 'card')).toThrow(/matches 2 cards/);
    expect(() => pickByName('zzz', rows, 'card')).toThrow(/No card matches/);
  });
  it('splits lists', () => expect(splitList('a, b,,c')).toEqual(['a', 'b', 'c']));
  it('reads repos from remotes', () => {
    expect(repoFromRemote('git@github.com:acme/app.git')).toBe('acme/app');
    expect(repoFromRemote('https://github.com/acme/app')).toBe('acme/app');
    expect(repoFromRemote('https://gitlab.com/a/b')).toBeNull();
    expect(originRepo('/')).toBeNull();
  });
  it('turns PR references into links', () => {
    expect(prUrl('https://github.com/o/r/pull/1')).toBe('https://github.com/o/r/pull/1');
    expect(prUrl('o/r#4')).toBe('https://github.com/o/r/pull/4');
    expect(prUrl('#9', 'o/r')).toBe('https://github.com/o/r/pull/9');
    expect(() => prUrl('9')).toThrow(/Can't tell which repo/);
    expect(() => prUrl('nope')).toThrow(/Expected a PR link/);
  });
  it('formats ages', () => {
    const t = Date.parse(now);
    expect(ago('2026-01-01T11:00:00.000Z', t)).toBe('60m');
    expect(ago('2025-12-30T12:00:00.000Z', t)).toBe('2d');
    expect(ago(undefined, t)).toBe('');
  });
});

describe('source renderers', () => {
  const project = { url: 'https://github.com/orgs/o/projects/1', owner: 'o', ownerType: 'org', number: 1, title: 'Roadmap', projectId: 'P', statusField: { id: 'f', name: 'Status' }, columns: [{ id: 'todo', name: 'Todo' }, { id: 'done', name: 'Done' }], hiddenColumns: ['done'], columnsSyncedAt: now } as const;
  const board = {
    project,
    viewer: { login: 'me', avatarUrl: '' },
    fetchedAt: 0,
    items: [
      { id: 'PVTI_1', type: 'issue', repo: 'o/r', number: 5, title: 'Fix bug', statusId: 'todo', labels: [], assignees: [{ login: 'me', avatarUrl: '' }], linkedPrs: [], updatedAt: now },
      { id: 'PVTI_2', type: 'issue', repo: 'o/r', number: 6, title: 'Other', statusId: 'done', labels: [], assignees: [], linkedPrs: [], updatedAt: now },
    ],
  } as unknown as GithubBoard;

  it('renders github status and filtered board', () => {
    expect(githubStatusText(null)).toMatch(/not connected/);
    expect(githubStatusText({ ...project, columns: [...project.columns], hiddenColumns: [...project.hiddenColumns] })).toContain('Roadmap');
    expect(githubBoardText(board, { mine: true })).toContain('o/r#5');
    expect(githubBoardText(board, { mine: true })).not.toContain('o/r#6');
    expect(githubBoardText(board, { column: 'done' })).toContain('o/r#6');
    expect(githubBoardText(board, { query: 'zzz' })).toBe('No cards match.');
  });

  it('renders sentry and tracker lists', () => {
    const i = { id: '1', shortId: 'WEB-1', title: 'Boom', level: 'error', status: 'unresolved', count: 4, userCount: 2, lastSeen: now } as SentryIssue;
    expect(sentryIssuesText([i])).toContain('WEB-1');
    expect(sentryIssuesText([])).toBe('No issues match.');
    const page = { issues: [{ id: 'a', key: 'ENG-1', title: 'T', url: '', state: { id: 's', name: 'Todo', category: 'todo' }, labels: [], updatedAt: now }], states: [], fetchedAt: now } as TrackerIssuesPage;
    expect(trackerIssuesText(page)).toContain('ENG-1');
    const st = { tracker: 'linear', hasToken: true, config: null } as TrackerStatus;
    const text = trackerStatusText('Linear', st);
    expect(text).toContain('saved on this machine');
    expect(text).not.toMatch(/key|secret/i);
  });

  it('renders reviews', () => {
    expect(reviewListText([])).toMatch(/No PR reviews/);
    expect(reviewListText([review()])).toContain('o/r#7');
    const t = reviewDetailText({ review: review(), files: [] });
    expect(t).toContain('[major] a.ts:3');
    expect(t).toContain('Looks fine.');
  });
});

describe('review edits', () => {
  it('parses review types', () => {
    expect(parseEvent('request-changes')).toBe('REQUEST_CHANGES');
    expect(parseEvent('APPROVE')).toBe('APPROVE');
    expect(() => parseEvent('lgtm')).toThrow(/comment, request-changes or approve/);
  });
  it('drops, rewrites and adds findings', () => {
    const p = applyEdits(review(), { severity: 'minor', drop: ['1'], set: ['2=Better text'], add: ['c.ts:4:Rename this'] });
    expect(p.comments?.map((c) => c.path)).toEqual(['b.ts', 'c.ts']);
    expect(p.comments?.[0]?.body).toBe('Better text');
    expect(p.comments?.[1]?.author).toBe('human');
  });
  it('finds findings by id prefix and rejects bad refs', () => {
    expect(applyEdits(review(), { severity: 'minor', drop: ['c2bb'] }).comments).toHaveLength(1);
    expect(() => applyEdits(review(), { severity: 'minor', drop: ['9'] })).toThrow(/No finding/);
    expect(() => applyEdits(review(), { severity: 'minor' })).toThrow(/Nothing to change/);
    expect(() => applyEdits(review(), { severity: 'bad', add: ['a:1:x'] })).toThrow(/Severity/);
  });
  it('sets summary, event and notes without touching findings', () => {
    const p = applyEdits(review({ general: ['old'] }), { severity: 'minor', summary: 'New', event: 'approve', note: ['n'] });
    expect(p).toEqual({ summary: 'New', suggestedEvent: 'APPROVE', general: ['old', 'n'] });
  });
});

describe('cox pr-review --post', () => {
  it('waits while the review is preparing or reviewing', () => {
    expect(isReviewRunning('preparing')).toBe(true);
    expect(isReviewRunning('reviewing')).toBe(true);
    for (const s of ['ready', 'posted', 'failed']) expect(isReviewRunning(s)).toBe(false);
  });
  it('posts what the review suggests, but never an AI approval unless asked', () => {
    expect(autoPostEvent('REQUEST_CHANGES')).toBe('REQUEST_CHANGES');
    expect(autoPostEvent('COMMENT')).toBe('COMMENT');
    expect(autoPostEvent('APPROVE')).toBe('COMMENT');
    expect(autoPostEvent('APPROVE', 'APPROVE')).toBe('APPROVE');
    expect(autoPostEvent('REQUEST_CHANGES', 'COMMENT')).toBe('COMMENT');
  });
});
