import { describe, expect, it } from 'vitest';
import { BaView, baHash, isBaHash, parseBaHash } from '../web/features/ba/lib/ba-paths.js';

describe('BA routes', () => {
  it('tells BA addresses from dev ones', () => {
    expect(isBaHash('#/ba')).toBe(true);
    expect(isBaHash('#/ba/board/I_1')).toBe(true);
    expect(isBaHash('#/ba?x=1')).toBe(true);
    expect(isBaHash('#/banana')).toBe(false);
    expect(isBaHash('#/team')).toBe(false);
    expect(isBaHash('')).toBe(false);
  });
  it('parses and writes #/ba/<view>/<parts>, defaulting to stories', () => {
    expect(parseBaHash('#/ba')).toEqual({ view: BaView.Stories, parts: [] });
    expect(parseBaHash('#/ba/board/PVTI_x')).toEqual({ view: BaView.Board, parts: ['PVTI_x'] });
    expect(parseBaHash('#/ba/nope/x')).toEqual({ view: BaView.Stories, parts: [] });
    expect(parseBaHash('#/ba/wiki/web/Home%20Page?q=1')).toEqual({ view: BaView.Wiki, parts: ['web', 'Home Page'] });
    expect(baHash({ view: BaView.Wiki, parts: ['web', 'Home Page'] })).toBe('#/ba/wiki/web/Home%20Page');
  });
});
