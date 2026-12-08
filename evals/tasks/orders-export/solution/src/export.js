const cell = (v) => {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const excelDate = (d) => d.toISOString().slice(0, 19).replace('T', ' ');

/** The weekly orders CSV the sales team opens in Excel. */
export function toCsv(orders) {
  const lines = ['id,customer,total,date'];
  for (const o of orders) lines.push([o.id, o.customer, o.total.toFixed(2), excelDate(o.date)].map(cell).join(','));
  return lines.join('\n');
}
