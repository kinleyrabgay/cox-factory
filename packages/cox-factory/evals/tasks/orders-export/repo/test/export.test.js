import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../src/export.js';

test('has a header and a row per order', () => {
  const csv = toCsv([{ id: 1, customer: 'Ada', total: 5, date: new Date('2026-12-01T09:30:00Z') }]);
  assert.equal(csv.split('\n').length, 2);
  assert.match(csv, /^id,customer,total,date/);
});
