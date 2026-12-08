/** The weekly orders CSV the sales team opens in Excel. */
export function toCsv(orders) {
  const lines = ['id,customer,total,date'];
  for (const o of orders) lines.push([o.id, o.customer, o.total.toFixed(2), o.date.toISOString()].join(','));
  return lines.join('\n');
}
