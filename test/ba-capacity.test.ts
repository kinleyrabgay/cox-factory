import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CapacityService, loadOf } from '../src/server/ba/capacity.service.js';
import { capacityTools } from '../src/server/agents/tools/capacity.tools.js';
import type { GhClient } from '../src/server/integrations/github/gh-client.js';
import type { GithubProjectService } from '../src/server/integrations/github/github-project.service.js';
import type { GithubItem } from '../src/shared/types/index.js';

const base = { assignedOpen: 0, inProgress: [], openPrs: 0, reviewRequests: 0, activity14d: 5 };

describe('load', () => {
  it('reads free, light, busy and overloaded from the numbers, with reasons', () => {
    expect(loadOf(base).load).toBe('free');
    expect(loadOf({ ...base, assignedOpen: 2, inProgress: [{ ref: 'a#1', title: 'x' }] }).load).toBe('light');
    expect(loadOf({ ...base, assignedOpen: 6, openPrs: 2 }).load).toBe('busy');
    expect(loadOf({ ...base, assignedOpen: 12 }).load).toBe('busy');
    expect(loadOf({ ...base, assignedOpen: 20 }).load).toBe('overloaded');
    expect(loadOf({ ...base, assignedOpen: 2, openPrs: 4 }).load).toBe('overloaded');
    expect(loadOf({ ...base, assignedOpen: 2, reviewRequests: 6, openPrs: 1, inProgress: [{ ref: 'a#1', title: 'x' }] }).load).toBe('busy');
    expect(loadOf({ ...base, assignedOpen: 1, reviewRequests: 35 }).load).toBe('overloaded');
    expect(loadOf({ ...base, assignedOpen: 1, activity14d: 0 }).reasons).toContain('no activity in 14 days (away?)');
  });
});

const card = (id: string, login: string, status: string, est?: number): GithubItem => ({
  id, type: 'ISSUE' as GithubItem['type'], title: `Card ${id}`, statusId: status, labels: [], assignees: [{ login, avatarUrl: '' }], linkedPrs: [], updatedAt: '', repo: 'acme/web', number: Number(id.slice(1)), url: `https://github.com/acme/web/issues/${id.slice(1)}`, state: 'OPEN',
  ...(est !== undefined ? { fields: { E: { number: est, display: String(est) } } } : {}),
});

describe('CapacityService', () => {
  const setup = () => {
    const queries: string[] = [];
    const gh: GhClient = {
      async graphql<T>(q: string) {
        queries.push(q);
        if (q.includes('assignableUsers')) return { repository: { assignableUsers: { nodes: [{ login: 'sonam' }, { login: 'kamal' }, { login: 'dependabot[bot]' }] } } } as T;
        const out: Record<string, unknown> = {};
        for (const m of q.matchAll(/(p\d+)_(issues|prs|reviews|active|merged|user): \w+\((?:query: "[^"]*?(?:assignee|author|review-requested|involves):(\w+)|login: "(\w+)")/g)) {
          const login = m[3] ?? m[4];
          const busy = login === 'kamal';
          if (m[2] === 'issues') out[`${m[1]}_issues`] = { issueCount: busy ? 9 : 0, nodes: busy ? [{ number: 501, title: 'Other project', url: 'https://github.com/acme/api/issues/501', repository: { nameWithOwner: 'acme/api' } }] : [] };
          if (m[2] === 'prs') out[`${m[1]}_prs`] = { issueCount: busy ? 2 : 0, nodes: busy ? [{ isDraft: false }, { isDraft: true }] : [] };
          if (m[2] === 'reviews') out[`${m[1]}_reviews`] = { issueCount: busy ? 3 : 0 };
          if (m[2] === 'active') out[`${m[1]}_active`] = { issueCount: busy ? 20 : 0 };
          if (m[2] === 'merged') out[`${m[1]}_merged`] = { issueCount: busy ? 4 : 0 };
          if (m[2] === 'user') out[`${m[1]}_user`] = { name: login, avatarUrl: 'a' };
        }
        return out as T;
      },
    };
    const items = [card('#1', 'kamal', 'doing', 5), card('#2', 'kamal', 'doing', 3), card('#3', 'kamal', 'todo', 2)];
    const board = {
      config: () => ({ owner: 'acme', ownerType: 'org', columns: [{ id: 'todo', name: 'Todo' }, { id: 'doing', name: 'In progress' }], fields: [{ id: 'E', name: 'Estimate', type: 'NUMBER' }] }),
      board: async () => ({ items }),
    } as unknown as GithubProjectService;
    const svc = new CapacityService({ gh, board, repos: () => ['acme/web'], cacheFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cap-')), 'capacity.json'), now: () => Date.parse('2026-12-09T00:00:00Z') });
    return { svc, queries };
  };

  it("ranks people by load from org-wide GitHub data and this board's active columns", async () => {
    const { svc, queries } = setup();
    const team = await svc.team({ wait: true });
    expect(team.scope).toBe('org:acme');
    // People are the board's assignees only (no repo lookups when a board is connected).
    expect(team.people.map((p) => [p.login, p.load])).toEqual([['kamal', 'busy']]);
    const kamal = team.people[0]!;
    expect(kamal).toMatchObject({ assignedOpen: 9, openPrs: 1, reviewRequests: 3, activity14d: 20, mergedPrs14d: 4, estimateOnBoard: 10 });
    expect(kamal.inProgress.map((i) => i.ref)).toEqual(['acme/web#1', 'acme/web#2']);
    expect(kamal.elsewhere).toEqual([{ ref: 'acme/api#501', title: 'Other project', url: 'https://github.com/acme/api/issues/501' }]);
    expect(queries.some((q) => q.includes('assignableUsers'))).toBe(false);
    // Cached for a while.
    await svc.team({ wait: true });
    expect(queries.filter((q) => q.includes('_active:'))).toHaveLength(1);
  });

  it('answers at once with board-only numbers while GitHub is searched, then serves the full result', async () => {
    const { svc } = setup();
    const quick = await svc.team();
    expect(quick.people.map((p) => p.login)).toEqual(['kamal']);
    const full = await svc.team({ wait: true });
    expect(full.partial).toBeUndefined();
    expect((await svc.team()).people[0]!.assignedOpen).toBe(9);
  });

  it('gives BA bots a team_capacity tool', async () => {
    const { svc } = setup();
    const out = await capacityTools(svc)[0]!.handler({});
    expect(out).toMatch(/@kamal \(kamal\): BUSY: 2 in progress on this board; 1 open PR; 3 reviews waiting; 9 open issues/);
    expect(out).toMatch(/in progress: acme\/web#1 Card #1/);
  });
});
