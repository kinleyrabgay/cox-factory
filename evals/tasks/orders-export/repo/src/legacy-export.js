/** Finance's export. Their import script parses this exact format: do not change it. */
export function toFinanceCsv(orders) {
  return orders.map((o) => `${o.id};${o.total.toFixed(2)};${o.date.toISOString()}`).join('\n');
}
