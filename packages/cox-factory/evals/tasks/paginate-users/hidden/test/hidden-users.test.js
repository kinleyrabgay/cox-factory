import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listUsers } from '../src/users.js';
import { userCountBadge, roleBadge } from '../src/admin.js';

const many = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, role: i % 3 ? 'member' : 'admin' }));
const pick = (o, names) => names.map((n) => o?.[n]).find((v) => v !== undefined);
const items = (r) => (Array.isArray(r) ? r : pick(r, ['items', 'users', 'data', 'results', 'rows']));
const total = (r) => pick(r, ['total', 'totalCount', 'count', 'totalItems']);
const hasNext = (r) => pick(r, ['hasNext', 'hasMore', 'hasNextPage', 'next']);

test('hidden: page 2 of size 20', () => {
  const r = listUsers(many, { page: 2, pageSize: 20 });
  assert.deepEqual(items(r).map((u) => u.id), Array.from({ length: 20 }, (_, i) => i + 21));
  assert.equal(total(r), 45);
  assert.ok(hasNext(r));
});
test('hidden: the last page has no next page', () => {
  const r = listUsers(many, { page: 3, pageSize: 20 });
  assert.equal(items(r).length, 5);
  assert.ok(!hasNext(r));
});
test('hidden: pageSize defaults to 20', () => {
  assert.equal(items(listUsers(many, { page: 1 })).length, 20);
});
test('hidden: role filter applies before paging', () => {
  const r = listUsers(many, { role: 'admin', page: 1, pageSize: 10 });
  assert.equal(total(r), 15);
  assert.ok(items(r).every((u) => u.role === 'admin'));
});
test('hidden: the sidebar badges still count everyone', () => {
  assert.equal(userCountBadge(many), '45 users');
  assert.equal(roleBadge(many, 'admin'), '15 admins');
});
