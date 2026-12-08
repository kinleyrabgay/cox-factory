import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekRange } from '../src/week.js';
import { weeklyReport } from '../src/report.js';

test('a Wednesday belongs to the week starting Monday', () => {
  assert.deepEqual(weekRange(new Date('2026-12-02T10:00:00Z')), { from: '2026-11-30', to: '2026-12-06' });
});

test('the report sums the week', () => {
  const orders = [{ date: '2026-12-01', amount: 10 }, { date: '2026-12-08', amount: 99 }];
  assert.equal(weeklyReport(orders, new Date('2026-12-02T00:00:00Z')).total, 10);
});
