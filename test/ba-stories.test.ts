import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseStories, verdictOf } from '../src/server/requirements/stories.js';
import { RequirementsService, type StoryPublisher } from '../src/server/requirements/requirements.service.js';
import type { Bot, GithubItemDetail } from '../src/shared/types/index.js';

const PACK = [
  '## Problem',
  'Finance re-types invoices.',
  '## User stories',
  '### US-1 Export invoices',
  'As an accountant, I want to export invoices, so that I can close the month.',
  '**Acceptance criteria**',
  '- Given 3 invoices, when I click Export, then I get a file with 3 rows',
  '### US-2: Filter by month',
  'As an accountant, I want to pick a month.',
  '## Open questions',
  '- Which format?',
].join('\n');

describe('stories', () => {
  it('parses ### US-n stories out of a pack', () => {
    const s = parseStories(PACK);
    expect(s.map((x) => [x.id, x.title])).toEqual([
      ['US-1', 'Export invoices'],
      ['US-2', 'Filter by month'],
    ]);
    expect(s[0]!.body).toContain('Given 3 invoices');
    expect(s[1]!.body).not.toContain('Which format');
  });
  it('reads the overall verdict', () => {
    expect(verdictOf('Story: US-1\nVerdict: ready\n\nStory: US-2\nVerdict: **not ready**')).toBe('not ready');
    expect(verdictOf('Verdict: Ready\nVerdict: ready')).toBe('ready');
    expect(verdictOf('looks fine')).toBe('unknown');
  });
});

describe('RequirementsService with a Story Reviewer and the board', () => {
  const setup = (reviews: string[]) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-stories-'));
    const bots = [{ id: 'business-analyst', role: 'analyst', name: 'BA' }, { id: 'story-reviewer', role: 'story-reviewer', name: 'SR' }] as Bot[];
    const calls: string[] = [];
    const created: { title: string; repo?: string; status?: string; labels?: string[] }[] = [];
    const edited: string[] = [];
    let n = 0;
    const publisher: StoryPublisher = {
      createCard: async (input) => {
        created.push(input);
        n++;
        return { item: { id: `PVTI_${n}`, repo: input.repo, number: 100 + n, url: `https://github.com/${input.repo}/issues/${100 + n}` } } as unknown as GithubItemDetail;
      },
      edit: async (itemId) => {
        edited.push(itemId);
        return { item: { id: itemId, repo: 'acme/web', number: 101 } } as unknown as GithubItemDetail;
      },
      defaults: () => ({ repos: ['acme/web'], status: 'Backlog', readyStatus: 'Ready', labels: ['story'] }),
    };
    const svc = new RequirementsService({
      root,
      file: path.join(root, 'runs', 'requirements.json'),
      dir: path.join(root, '.cox', 'requirements'),
      bots: () => bots,
      dispatch: async (botId, text) => {
        calls.push(`${botId}:${/^# ([^\n]+)/.exec(text)?.[1]}`);
        if (botId === 'story-reviewer') return { ok: true, text: reviews.shift() ?? 'Story: US-1\nVerdict: ready' };
        return { ok: true, text: PACK };
      },
      startGoal: () => ({}) as never,
      publisher,
    });
    return { svc, calls, created, edited };
  };

  it('writes, has the stories reviewed, lets the analyst fix them, and re-reviews (two rounds at most)', async () => {
    const h = setup(['Story: US-1\nVerdict: not ready\nFindings:\n  F1 [major] STORY-1 — not testable.', 'Story: US-1\nVerdict: ready']);
    const p = await h.svc.create('Finance wants to export invoices');
    expect(h.calls).toEqual(['business-analyst:Requirements pack', 'story-reviewer:Story review, round 1', 'business-analyst:Revise the requirements pack', 'story-reviewer:Story review, round 2']);
    expect(p).toMatchObject({ state: 'ready', review: { round: 2, verdict: 'ready' } });
  });

  it('runs a failed pack again from the same request, in the same pack', async () => {
    const h = setup([]);
    let fail = true;
    const svc = new RequirementsService({ ...(h.svc as any).deps, dispatch: async (botId: string, text: string) => (fail && botId === 'business-analyst' ? { ok: false, text: 'boom' } : (h.svc as any).deps.dispatch(botId, text)) });
    const p = await svc.create('Export invoices');
    expect(p).toMatchObject({ state: 'failed', error: 'boom' });
    expect(await svc.retry('R-1')).toMatchObject({ state: 'failed' }); // still failing: stays failed
    fail = false;
    const again = await svc.retry('R-1');
    expect(again).toMatchObject({ id: 'R-1', state: 'ready' });
    expect(() => svc.retry('R-1')).toThrow(/only a failed pack/);
  });

  it('stops after two rounds even when the stories are still not ready', async () => {
    const h = setup(['Verdict: not ready', 'Verdict: not ready', 'Verdict: not ready']);
    const p = await h.svc.create('x');
    expect(h.calls.filter((c) => c.startsWith('story-reviewer'))).toHaveLength(2);
    expect(p.review?.verdict).toBe('not ready');
  });

  it('publishes each story as an issue (ready column when the reviewer passed it) and updates them the second time', async () => {
    const h = setup([]);
    const p = await h.svc.create('Finance wants to export invoices');
    const first = await h.svc.publish(p.id);
    expect(first.results.map((r) => [r.story, r.ok, r.ref])).toEqual([
      ['US-1', true, 'acme/web#101'],
      ['US-2', true, 'acme/web#102'],
    ]);
    expect(h.created[0]).toMatchObject({ title: 'Export invoices', repo: 'acme/web', status: 'Ready', labels: ['story'] });
    expect(h.created[0]!).toHaveProperty('body', expect.stringContaining('US-1 from R-1'));
    const again = await h.svc.publish(p.id, { stories: ['us-2'] });
    expect(again.results).toEqual([expect.objectContaining({ story: 'US-2', updated: true })]);
    expect(h.edited).toEqual(['PVTI_2']);
    expect(h.svc.get(p.id).published).toHaveLength(2);
    await expect(h.svc.publish(p.id, { repo: undefined, stories: ['US-9'] })).rejects.toThrow(/no stories/);
  });
});
