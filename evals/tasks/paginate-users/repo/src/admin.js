import { listUsers } from './users.js';

/** The badge on the admin sidebar: how many users there are in total. */
export function userCountBadge(users) {
  return `${listUsers(users).length} users`;
}

/** The badge for one role. */
export function roleBadge(users, role) {
  return `${listUsers(users, { role }).length} ${role}s`;
}
