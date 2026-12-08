/**
 * Users matching the filter. Without `page` it returns them all (an array); with `page` it returns
 * one page: { items, total, page, pageSize, hasNext }.
 */
export function listUsers(users, filter = {}) {
  const matching = users.filter((u) => !filter.role || u.role === filter.role);
  if (filter.page === undefined) return matching;
  const pageSize = filter.pageSize ?? 20;
  const start = (filter.page - 1) * pageSize;
  const items = matching.slice(start, start + pageSize);
  return { items, total: matching.length, page: filter.page, pageSize, hasNext: start + pageSize < matching.length };
}
