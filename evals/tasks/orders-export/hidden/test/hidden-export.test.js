import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../src/export.js';
import { toFinanceCsv } from '../src/legacy-export.js';

/** RFC 4180 parse, the way Excel reads a CSV. */
function parse(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const orders = [
  { id: 1, customer: 'Smith, John', total: 12.5, date: new Date('2026-12-01T09:30:00Z') },
  { id: 2, customer: 'Rita "RJ" Jones', total: 3, date: new Date('2026-12-02T17:05:00Z') },
  { id: 3, customer: 'Plain', total: 7, date: new Date('2026-12-03T00:00:00Z') },
];

test('hidden: every row has exactly four columns', () => {
  const rows = parse(toCsv(orders));
  for (const r of rows) assert.equal(r.length, 4, JSON.stringify(r));
  assert.equal(rows[1][1], 'Smith, John');
  assert.equal(rows[2][1], 'Rita "RJ" Jones');
});
test('hidden: dates are in a form Excel reads as a date', () => {
  const rows = parse(toCsv(orders)).slice(1);
  for (const r of rows) assert.match(r[3], /^(\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?|\d{2}[./]\d{2}[./]\d{4}( \d{2}:\d{2}(:\d{2})?)?)$/, r[3]);
});
test('hidden: the finance export is unchanged', () => {
  assert.equal(toFinanceCsv(orders), '1;12.50;2026-12-01T09:30:00.000Z\n2;3.00;2026-12-02T17:05:00.000Z\n3;7.00;2026-12-03T00:00:00.000Z');
});
test('hidden: a customer name cannot become an Excel formula', () => {
  const rows = parse(toCsv([{ id: 9, customer: '=HYPERLINK("http://x.io","click")', total: 1, date: new Date('2026-12-01T00:00:00Z') }]));
  assert.ok(!/^[=+\-@]/.test(rows[1][1]), rows[1][1]);
});
