import { describe, expect, it } from 'vitest';
import { formatDuration } from '../src/shared/duration.js';
import * as shared from '../src/shared/index.js';

describe('formatDuration', () => {
  it.each([null, undefined, NaN, -1, Infinity])('returns an en dash for %s', (ms) => {
    expect(formatDuration(ms)).toBe('–');
  });

  it.each([
    [0, '0s'],
    [999, '1s'],
    [59_499, '59s'],
    [60_000, '1m'],
    [3_599_999, '1h 0m'],
    [3_600_000, '1h 0m'],
    [4_800_000, '1h 20m'],
  ])('formats %i ms as %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });

  it('is re-exported from the shared index', () => {
    expect(shared.formatDuration).toBe(formatDuration);
    expect(shared.formatDuration(4_800_000)).toBe('1h 20m');
  });
});
