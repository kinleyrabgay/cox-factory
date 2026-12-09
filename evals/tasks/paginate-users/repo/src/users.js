/** Users matching the filter, in the order given. */
export function listUsers(users, filter = {}) {
  return users.filter((u) => !filter.role || u.role === filter.role);
}
