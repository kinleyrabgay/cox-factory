import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekRange } from '../src/week.js';
import { weeklyReport } from '../src/report.js';

test('hidden: a Sunday belongs to the week that ends on it', () => {
  assert.deepEqual(weekRange(new Date('2026-12-06T23:00:00Z')), { from: '2026-11-30', to: '2026-12-06' });
});
test('hidden: a Monday starts its own week', () => {
  assert.deepEqual(weekRange(new Date('2026-11-30T00:00:00Z')), { from: '2026-11-30', to: '2026-12-06' });
});
test('hidden: a Sunday across a year boundary', () => {
  assert.deepEqual(weekRange(new Date('2023-01-01T12:00:00Z')), { from: '2022-12-26', to: '2023-01-01' });
});
test('hidden: the Sunday report is not empty', () => {
  const orders = [{ date: '2026-12-01', amount: 10 }];
  assert.equal(weeklyReport(orders, new Date('2026-12-06T09:00:00Z')).total, 10);
});
