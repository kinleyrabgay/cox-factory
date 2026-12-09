import { weekRange } from './week.js';

/** Orders placed in the week that contains `today`, with the week's total. */
export function weeklyReport(orders, today = new Date()) {
  const { from, to } = weekRange(today);
  const rows = orders.filter((o) => o.date >= from && o.date <= to);
  return { from, to, rows, total: rows.reduce((sum, o) => sum + o.amount, 0) };
}
