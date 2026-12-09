import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GhClient } from '../src/server/integrations/github/gh-client.js';
import { GithubProjectService } from '../src/server/integrations/github/github-project.service.js';
import { GithubBoardEditor } from '../src/server/integrations/github/board-editor.js';
import { findCard, githubBoardTools } from '../src/server/agents/tools/board.tools.js';
import { toFieldValues, toFields } from '../src/server/integrations/github/mapper.js';

type Call = { query: string; vars: Record<string, unknown> };
const op = (q: string) => /(?:mutation|query)[^{]*\{\s*(\w+)/.exec(q)?.[1] ?? '';

const FIELDS = [
  { __typename: 'ProjectV2Field', id: 'T', name: 'Title', dataType: 'TITLE' },
  { __typename: 'ProjectV2SingleSelectField', id: 'S', name: 'Status', dataType: 'SINGLE_SELECT', options: [{ id: 'todo', name: 'Todo' }, { id: 'doing', name: 'In progress' }, { id: 'done', name: 'Done' }] },
  { __typename: 'ProjectV2SingleSelectField', id: 'P', name: 'Priority', dataType: 'SINGLE_SELECT', options: [{ id: 'hi', name: 'High' }, { id: 'lo', name: 'Low' }] },
  { __typename: 'ProjectV2Field', id: 'E', name: 'Estimate', dataType: 'NUMBER' },
  { __typename: 'ProjectV2Field', id: 'D', name: 'Due', dataType: 'DATE' },
  { __typename: 'ProjectV2Field', id: 'N', name: 'Notes', dataType: 'TEXT' },
  {
    __typename: 'ProjectV2IterationField',
    id: 'I',
    name: 'Sprint',
    dataType: 'ITERATION',
    configuration: { iterations: [{ id: 'it1', title: 'Sprint 1', startDate: '2026-12-01', duration: 14 }, { id: 'it2', title: 'Sprint 2', startDate: '2026-12-15', duration: 14 }], completedIterations: [] },
  },
];

const issue = (id: string, n: number, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  isArchived: false,
  fieldValues: { nodes: [{ __typename: 'ProjectV2ItemFieldSingleSelectValue', optionId: 'todo', name: 'Todo', field: { id: 'S', name: 'Status' } }, { __typename: 'ProjectV2ItemFieldNumberValue', number: 3, field: { id: 'E', name: 'Estimate' } }] },
  content: { __typename: 'Issue', id: `I_${id}`, number: n, title, url: `https://github.com/acme/web/issues/${n}`, state: 'OPEN', repository: { nameWithOwner: 'acme/web' }, labels: { nodes: [] }, assignees: { nodes: [] }, milestone: null, ...extra },
});

class FakeGh implements GhClient {
  calls: Call[] = [];
  items = [issue('PVTI_1', 12, 'Export invoices'), { id: 'PVTI_2', fieldValues: { nodes: [] }, content: { __typename: 'DraftIssue', id: 'DI_2', title: 'Draft idea', assignees: { nodes: [] } } }];
  async graphql<T>(query: string, vars: Record<string, unknown> = {}): Promise<T> {
    this.calls.push({ query, vars });
    const name = op(query);
    if (query.includes('fields(first: 50)')) return { owner: { projectV2: { id: 'PVT', title: 'Board', fields: { nodes: FIELDS } } } } as T;
    if (query.includes('items(first: 100')) return { viewer: { login: 'me', avatarUrl: '' }, owner: { projectV2: { items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: this.items } } } } as T;
    if (query.includes('node(id:')) {
      const it = this.items.find((i) => i.id === vars.id) ?? issue(String(vars.id), 99, 'New one');
      return { node: { ...it, body: { body: 'desc', comments: { nodes: [{ id: 'C1', author: { login: 'pm' }, body: 'hi', createdAt: '2026-12-01T00:00:00Z', viewerCanUpdate: true }] }, parent: null, subIssues: { nodes: [] } } } } as T;
    }
    if (name === 'repository') return { repository: { id: 'R_web', nameWithOwner: 'acme/web', labels: { nodes: [{ id: 'L_bug', name: 'bug', color: 'f00' }] }, milestones: { nodes: [{ id: 'M1', title: 'v1' }] }, assignableUsers: { nodes: [{ id: 'U_sonam', login: 'sonam', avatarUrl: '' }] } } } as T;
    if (name === 'user') return { user: { id: `U_${vars.login}` } } as T;
    if (name === 'createIssue') return { createIssue: { issue: { id: 'I_new' } } } as T;
    if (name === 'addProjectV2ItemById') return { addProjectV2ItemById: { item: { id: 'PVTI_new' } } } as T;
    if (name === 'addProjectV2DraftIssue') return { addProjectV2DraftIssue: { projectItem: { id: 'PVTI_draft' } } } as T;
    if (name === 'createLabel') return { createLabel: { label: { id: 'L_new', name: String(vars.name), color: 'ededed' } } } as T;
    if (name === 'resource') return { resource: { __typename: 'Issue', id: 'I_ext' } } as T;
    return {} as T;
  }
  ops() {
    return this.calls.map((c) => op(c.query)).filter((n) => !['owner', 'viewer', 'node'].includes(n));
  }
  last(name: string) {
    return [...this.calls].reverse().find((c) => op(c.query) === name)?.vars;
  }
}

let gh: FakeGh;
let board: GithubProjectService;
let editor: GithubBoardEditor;
beforeEach(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-board-'));
  gh = new FakeGh();
  board = new GithubProjectService(gh, { projectFile: path.join(dir, 'project.json'), itemsCache: path.join(dir, 'items.json') }, () => Date.parse('2026-12-09T00:00:00Z'));
  await board.connect('https://github.com/orgs/acme/projects/3');
  await board.board({ refresh: true });
  editor = new GithubBoardEditor(gh, board, () => Date.parse('2026-12-09T00:00:00Z'));
});

describe('loading the board', () => {
  it('loads open work only by default, everything when asked', async () => {
    const pageVars = () => gh.calls.filter((c) => c.query.includes('items(first: 100')).map((c) => c.vars.query);
    expect(pageVars().at(-1)).toBe('is:open');
    board.setIncludeClosed(true);
    await board.board({ refresh: true });
    expect(pageVars().at(-1)).toBeUndefined();
  });
});

describe('board fields', () => {
  it('lists editable fields (not built-ins) and reads every value type', () => {
    expect(toFields(FIELDS).map((f) => [f.name, f.type])).toEqual([
      ['Status', 'SINGLE_SELECT'],
      ['Priority', 'SINGLE_SELECT'],
      ['Estimate', 'NUMBER'],
      ['Due', 'DATE'],
      ['Notes', 'TEXT'],
      ['Sprint', 'ITERATION'],
    ]);
    expect(toFieldValues([{ __typename: 'x', iterationId: 'it1', title: 'Sprint 1', field: { id: 'I' } }, { __typename: 'x', date: '2026-12-31', field: { id: 'D' } }, { __typename: 'x', text: '', field: { id: 'N' } }])).toEqual({
      I: { iterationId: 'it1', display: 'Sprint 1' },
      D: { date: '2026-12-31', display: '2026-12-31' },
      N: { text: '', display: '' },
    });
    expect(board.cachedItems()[0]!.fields).toMatchObject({ E: { number: 3 } });
  });
});

describe('GithubBoardEditor', () => {
  it('creates a real issue with labels (creating missing ones), milestone, people, column and fields', async () => {
    const d = await editor.createCard({ title: 'Bulk export', body: 'As finance…', repo: 'acme/web', assignees: ['sonam'], labels: ['bug', 'story'], milestone: 'v1', status: 'In progress', fields: { Priority: 'high', Estimate: '5', Sprint: '@current', Due: '2026-12-31' } });
    expect(gh.last('createIssue')).toMatchObject({ repo: 'R_web', title: 'Bulk export', assignees: ['U_sonam'], labels: ['L_bug', 'L_new'], milestone: 'M1' });
    expect(gh.last('createLabel')).toMatchObject({ name: 'story' });
    const sets = gh.calls.filter((c) => op(c.query) === 'updateProjectV2ItemFieldValue').map((c) => [c.vars.field, c.vars.value]);
    expect(sets).toEqual(
      expect.arrayContaining([
        ['P', { singleSelectOptionId: 'hi' }],
        ['E', { number: 5 }],
        ['I', { iterationId: 'it1' }],
        ['D', { date: '2026-12-31' }],
        ['S', { singleSelectOptionId: 'doing' }],
      ]),
    );
    expect(d.item.id).toBe('PVTI_new');
    expect(board.cachedItems().some((i) => i.id === 'PVTI_new')).toBe(true);
  });

  it('creates drafts, but refuses labels on them', async () => {
    await editor.createCard({ title: 'Idea' });
    expect(gh.last('addProjectV2DraftIssue')).toMatchObject({ project: 'PVT', title: 'Idea' });
    await expect(editor.createCard({ title: 'x', labels: ['bug'] })).rejects.toThrow(/Draft cards have no labels/);
  });

  it('explains bad field values with the valid ones', async () => {
    await expect(editor.setField('PVTI_1', 'Priority', 'Urgent')).rejects.toThrow(/Options: High, Low/);
    await expect(editor.setField('PVTI_1', 'Estimate', 'lots')).rejects.toThrow(/takes a number/);
    await expect(editor.setField('PVTI_1', 'Due', '31/12')).rejects.toThrow(/2026-12-31/);
    await expect(editor.setField('PVTI_1', 'Colour', 'x')).rejects.toThrow(/Fields: Status, Priority/);
    await editor.setField('PVTI_1', 'Sprint', '@next');
    expect(gh.last('updateProjectV2ItemFieldValue')).toMatchObject({ value: { iterationId: 'it2' } });
    await editor.setField('PVTI_1', 'Estimate', null);
    expect(gh.last('clearProjectV2ItemFieldValue')).toMatchObject({ field: 'E' });
  });

  it('edits text, state, people, labels and milestone of an issue in one call', async () => {
    await editor.edit('PVTI_1', { title: 'Export all invoices', state: 'closed', addAssignees: ['@sonam'], removeLabels: ['bug'], milestone: null, status: 'done' });
    expect(gh.last('updateIssue')).toMatchObject({ id: 'I_PVTI_1', milestone: null });
    expect(gh.calls.find((c) => op(c.query) === 'updateIssue' && c.vars.title)?.vars).toMatchObject({ title: 'Export all invoices', state: 'CLOSED' });
    expect(gh.last('addAssigneesToAssignable')).toMatchObject({ users: ['U_sonam'] });
    expect(gh.last('removeLabelsFromLabelable')).toMatchObject({ labels: ['L_bug'] });
    expect(gh.last('updateProjectV2ItemFieldValue')).toMatchObject({ field: 'S', value: { singleSelectOptionId: 'done' } });
  });

  it('edits drafts through the draft API and blocks what drafts cannot have', async () => {
    await editor.edit('PVTI_2', { body: 'More detail' });
    expect(gh.last('updateProjectV2DraftIssue')).toMatchObject({ draft: 'DI_2', body: 'More detail' });
    await expect(editor.edit('PVTI_2', { state: 'closed' })).rejects.toThrow(/cannot be closed/);
    await expect(editor.comment('PVTI_2', 'hi')).rejects.toThrow(/no comments/);
    await editor.convert('PVTI_2', 'acme/web');
    expect(gh.last('convertProjectV2DraftIssueItemToIssue')).toMatchObject({ item: 'PVTI_2', repo: 'R_web' });
  });

  it('comments, moves with position, archives, removes, adds by URL and nests sub-issues', async () => {
    await editor.comment('PVTI_1', 'Looks good');
    expect(gh.last('addComment')).toMatchObject({ subject: 'I_PVTI_1', body: 'Looks good' });
    await editor.editComment('PVTI_1', 'C1', 'Edited');
    await editor.deleteComment('PVTI_1', 'C1');
    await editor.move('PVTI_1', 'In progress', { after: null });
    expect(gh.last('updateProjectV2ItemPosition')).toMatchObject({ item: 'PVTI_1', after: null });
    await editor.addExisting('https://github.com/acme/web/issues/77', { status: 'Todo' });
    expect(gh.last('addProjectV2ItemById')).toMatchObject({ content: 'I_ext' });
    await editor.subIssue('PVTI_1', 'https://github.com/acme/web/issues/77');
    expect(gh.last('addSubIssue')).toMatchObject({ parent: 'I_PVTI_1', child: 'I_ext' });
    await editor.archive('PVTI_1');
    expect(board.cachedItems().some((i) => i.id === 'PVTI_1')).toBe(false);
    await editor.remove('PVTI_2');
    expect(gh.last('deleteProjectV2Item')).toMatchObject({ item: 'PVTI_2' });
  });
});

describe('BA board tools', () => {
  it('finds cards by repo#number, #number, id or title, and asks when it is ambiguous', () => {
    const items = board.cachedItems();
    expect(findCard(items, 'acme/web#12').id).toBe('PVTI_1');
    expect(findCard(items, '#12').id).toBe('PVTI_1');
    expect(findCard(items, 'draft idea').id).toBe('PVTI_2');
    expect(() => findCard(items, 'nothing')).toThrow(/No card/);
  });

  it('gives BA bots board tools that read and write, and audits the writes', async () => {
    const audits: string[] = [];
    const tools = githubBoardTools('business-analyst', { github: board, editor, audit: (_b, s) => audits.push(s) });
    const tool = (n: string) => tools.find((t) => t.name === n)!;
    expect(tools.map((t) => t.name)).not.toContain('github_board_delete');
    expect(await tool('github_board_list').handler({ column: 'Todo' })).toMatch(/acme\/web#12 \[Todo\] Export invoices · unassigned · Estimate=3/);
    expect(await tool('github_board_fields').handler({ repo: 'acme/web' })).toMatch(/Sprint \(iteration\): Sprint 1 from 2026-12-01.*@current/);
    await tool('github_board_update').handler({ item: '#12', status: 'Done', add_labels: ['story'] });
    await tool('github_board_create').handler({ title: 'Login with SSO', repo: 'acme/web', status: 'Todo' });
    expect(audits).toEqual(['Updated acme/web#12', expect.stringMatching(/^Created acme\/web#99: New one/)]);
    expect(githubBoardTools('x', {})).toEqual([]);
  });
});

describe('BA hand-off', () => {
  it('sends cards to the bot with the chosen action, never a goal, in a BA project', async () => {
    const { HandoffService } = await import('../src/server/integrations/github/handoff.service.js');
    const sent: [string, string][] = [];
    let goals = 0;
    const svc = new HandoffService({
      root: os.tmpdir(),
      bots: () => [{ id: 'business-analyst', role: 'analyst', name: 'BA' }] as never,
      itemDetail: (id: string) => board.itemDetail(id),
      startGoal: () => ((goals += 1), {} as never),
      sendToBot: (b, t) => sent.push([b, t]),
      noGoals: () => true,
    });
    await svc.handoff({ itemIds: ['PVTI_1'], action: 'wiki' });
    await svc.handoff({ itemIds: ['PVTI_1'] });
    expect(goals).toBe(0);
    expect(sent[0]![1]).toMatch(/^Update the wiki from these cards/);
    expect(sent[1]![1]).not.toMatch(/^Update the wiki/);
    await expect(svc.handoff({ itemIds: ['PVTI_1'], action: 'nope' as never })).rejects.toThrow(/Unknown hand-off action/);
  });
});
