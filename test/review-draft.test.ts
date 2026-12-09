import { describe, expect, it } from 'vitest';
import { parseEvent } from '../src/cli/commands/sources.js';
import { describeChanges, draftToText, textToDraft } from '../src/cli/sources/review-draft.js';
import type { PrReview } from '../src/shared/types/index.js';

const rev = {
  id: 'R-1', repo: 'acme/app', number: 993, title: 'Add export', suggestedEvent: 'REQUEST_CHANGES',
  summary: 'Clicking the menu item does nothing.\n\nPlease wire it.',
  comments: [
    { id: 'a1f0c2d3', path: 'src/a.html', line: 403, side: 'RIGHT', severity: 'blocker', author: 'bot', body: '`(exportEvent)` is not handled.\n\nWire it or hide the item.' },
    { id: 'b7e9d4c1', path: 'src/facade.ts', line: 1130, side: 'LEFT', severity: 'major', author: 'bot', body: 'Unused mutation.' },
  ],
  general: ['PR description is the empty template.'],
} as unknown as PrReview;

describe('review draft in $EDITOR', () => {
  it('round-trips unchanged', () => {
    const p = textToDraft(draftToText(rev), rev);
    expect(p).toEqual({ summary: rev.summary, suggestedEvent: 'REQUEST_CHANGES', comments: rev.comments, general: rev.general });
    expect(describeChanges(rev, p)).toBe('');
  });
  it('reads edits: verdict, dropped and rewritten findings, a new one, notes', () => {
    const text = draftToText(rev)
      .replace('event: request-changes', 'event: comment')
      .replace(/### \[major\][\s\S]*?Unused mutation\.\n/, '')
      .replace('Wire it or hide the item.', 'Hide the item until the flow lands.')
      .replace('## General notes', '### [nit] src/b.ts:7\n\nTypo in label.\n\n## General notes');
    const p = textToDraft(text, rev);
    expect(p.suggestedEvent).toBe('COMMENT');
    expect(p.comments.map((c) => [c.path, c.severity, c.author])).toEqual([['src/a.html', 'blocker', 'human'], ['src/b.ts', 'nit', 'human']]);
    expect(p.comments[0]!.id).toBe('a1f0c2d3');
    expect(p.comments[0]!.body).toContain('Hide the item');
    expect(describeChanges(rev, p)).toBe('event comment, 1 finding dropped, 1 added, 1 edited');
  });
  it('keeps "##"/"###" lines inside a finding body or the summary', () => {
    const tricky = {
      ...rev,
      summary: 'Overview.\n\n### Why\n\nBecause.',
      comments: [{ ...rev.comments[0]!, body: 'Broken.\n\n### Suggested fix\n\nWire it.\n\n## Aside\n\nmore' }],
    } as unknown as PrReview;
    const p = textToDraft(draftToText(tricky), tricky);
    expect(p.summary).toBe(tricky.summary);
    expect(p.comments).toEqual(tricky.comments);
  });
  it('says what is wrong, by line', () => {
    expect(() => textToDraft(draftToText(rev).replace('event: request-changes', 'event: lgtm'), rev)).toThrow(/Line \d+: event must be/);
    expect(() => textToDraft(draftToText(rev).replace('### [blocker]', '### [urgent]'), rev)).toThrow(/finding heading is/);
    expect(() => textToDraft(draftToText(rev).replace('Unused mutation.', ''), rev)).toThrow(/has no text/);
  });
});

describe('--event is forgiving about what a shell line picks up', () => {
  it.each(['request-changes.', '"request-changes"', 'REQUEST_CHANGES', 'request changes', ' Request-Changes ']) ('%s', (v) => {
    expect(parseEvent(v)).toBe('REQUEST_CHANGES');
  });
});
