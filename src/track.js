// Shopee-style tracking of an order: the four steps with their dates, the carrier's tracking and the expected delivery
// window (maker's production days + Printify's shipping estimate for the country, counted in working days).
export const STEPS = ['paid', 'in_production', 'shipped', 'delivered'];
const AT = { created: -1, payment_pending: -1, payment_failed: -1, paid: 0, submitting: 0, submitted: 0, in_production: 1, shipped: 2, delivered: 3 };

export function addWorkdays(date, n) {
  const x = new Date(date);
  let k = 0;
  while (k < n) {
    x.setUTCDate(x.getUTCDate() + 1);
    const w = x.getUTCDay();
    if (w !== 0 && w !== 6) k += 1;
  }
  return x;
}

export function timeline(o) {
  const at = (s) => (o.history || []).find((h) => h.status === s)?.at || null;
  const idx = AT[o.status] ?? -1;
  return STEPS.map((key, i) => ({
    key, done: i <= idx,
    at: key === 'shipped' ? at('shipped') || o.printify?.shipments?.[0]?.at || o.printful?.shipments?.[0]?.at || null : at(key),
  }));
}

// [first, last] expected delivery day (ISO dates) or null when there is nothing to estimate.
export function eta(o) {
  if (!['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'payment_pending'].includes(o.status)) return null;
  const ships = (o.items || []).map((i) => i.days?.ship).filter((s) => Array.isArray(s) && s[1] > 0);
  if (!ships.length) return null;
  const make = Math.max(0, ...(o.items || []).map((i) => Number(i.days?.make) || 0));
  const from = Math.min(...ships.map((s) => s[0])), to = Math.max(...ships.map((s) => s[1]));
  const shipped = timeline(o)[2].at;
  const paid = (o.history || []).find((h) => h.status === 'paid')?.at || o.created;
  const base = shipped ? new Date(shipped) : addWorkdays(new Date(paid), make);
  return [addWorkdays(base, from).toISOString().slice(0, 10), addWorkdays(base, to).toISOString().slice(0, 10)];
}

// What the customer may see about an order (the chat, the order page): no address, no payment details.
export function summary(o) {
  return {
    id: o.id, status: o.status, created: o.created, total: o.total, country: o.country, steps: timeline(o), eta: eta(o),
    items: (o.items || []).map((i) => ({ name: i.name, detail: i.detail, qty: i.qty, image: i.image })),
    shipments: [...(o.printify?.shipments || []), ...(o.printful?.shipments || [])].map((s) => ({ carrier: s.carrier || '', number: s.number || '', url: s.url || '', at: s.at || null })),
    withdrawal: o.withdrawal ? { at: o.withdrawal.at } : null,
  };
}
