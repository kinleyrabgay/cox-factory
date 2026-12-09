import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listUsers } from '../src/users.js';
import { userCountBadge } from '../src/admin.js';

const users = [{ id: 1, role: 'admin' }, { id: 2, role: 'member' }, { id: 3, role: 'member' }];

test('filters by role', () => {
  assert.deepEqual(listUsers(users, { role: 'member' }).map((u) => u.id), [2, 3]);
});
test('the badge counts users', () => {
  assert.equal(userCountBadge(users), '3 users');
});
