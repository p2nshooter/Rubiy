// Printify: orders with exact image placement, sending to production, and Printify's own webhooks (registered by the
// Worker, signed with an HMAC secret derived from SIGNING_KEY – nothing to set up by hand).
import { getJSON, putJSON } from './store.js';
import { hmac, same } from './util.js';

const API = 'https://api.printify.com/v1';
export const printifyReady = (env) => Boolean(env.PRINTIFY_API_KEY);

export async function pf(env, path, { method = 'GET', body } = {}) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${env.PRINTIFY_API_KEY}`, 'content-type': 'application/json', 'User-Agent': 'Rubiy-Worker' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch { j = { text }; }
  if (!r.ok) throw Object.assign(new Error(`printify ${method} ${path.split('?')[0]}: ${r.status} ${(j.message || j.errors?.reason || text).toString().slice(0, 200)}`), { status: r.status, body: j });
  return j;
}

export async function shopId(env, catalog) {
  if (env.PRINTIFY_SHOP_ID) return env.PRINTIFY_SHOP_ID;
  if (catalog?.shop) return catalog.shop;
  const shops = await pf(env, '/shops.json');
  return (shops.find((s) => /api|custom/i.test(s.sales_channel || '')) || shops[0])?.id;
}

// address from PayPal (purchase_units[0].shipping) → Printify address_to
export function addressTo(ship, payer) {
  const a = ship?.address || {};
  const full = (ship?.name?.full_name || `${payer?.name?.given_name || ''} ${payer?.name?.surname || ''}`).trim();
  const parts = full.split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : '-';
  return {
    first_name: parts.join(' ') || full || 'Kunde', last_name: last,
    email: ship?.email_address || payer?.email_address || '',
    phone: ship?.phone_number?.national_number || payer?.phone?.phone_number?.national_number || '',
    country: a.country_code, region: a.admin_area_1 || '', address1: a.address_line_1 || '', address2: a.address_line_2 || '',
    city: a.admin_area_2 || '', zip: a.postal_code || '',
  };
}

export async function createOrder(env, shop, order, lineItems, address) {
  return pf(env, `/shops/${shop}/orders.json`, {
    method: 'POST',
    body: { external_id: order.id, label: order.id, line_items: lineItems, shipping_method: 1, send_shipping_notification: true, address_to: address },
  });
}

export const sendToProduction = (env, shop, id) => pf(env, `/shops/${shop}/orders/${id}/send_to_production.json`, { method: 'POST' });
export const getOrder = (env, shop, id) => pf(env, `/shops/${shop}/orders/${id}.json`);
export const cancelOrder = (env, shop, id) => pf(env, `/shops/${shop}/orders/${id}/cancel.json`, { method: 'POST' });

// When a create call failed after Printify had accepted it (409 on retry), find the order by our external id.
export async function findByExternal(env, shop, external) {
  for (let page = 1; page <= 5; page += 1) {
    const j = await pf(env, `/shops/${shop}/orders.json?limit=50&page=${page}`);
    const hit = (j.data || []).find((o) => o.metadata?.shop_order_id === external || o.label === external);
    if (hit) return hit;
    if (!j.next_page_url) break;
  }
  return null;
}

// ---------- Webhooks ----------
export const TOPICS = ['order:updated', 'order:sent-to-production', 'order:shipment:created', 'order:shipment:delivered'];
export const webhookSecret = (env) => hmac(env.SIGNING_KEY, 'printify-webhook-secret-v1').then((h) => h.slice(0, 40));

export async function ensureWebhooks(env, shop, url) {
  const key = 'config/printify-webhooks.json';
  const have = await getJSON(env.DATA, key);
  if (have?.url === url && have?.shop === shop && TOPICS.every((t) => have.topics?.[t])) return have;
  const secret = await webhookSecret(env);
  const list = await pf(env, `/shops/${shop}/webhooks.json`);
  const topics = {};
  for (const t of TOPICS) {
    const hit = (list || []).find((w) => w.topic === t && w.url === url);
    if (hit) {
      // re-create so the secret is surely ours (Printify never returns the secret)
      await pf(env, `/shops/${shop}/webhooks/${hit.id}.json?host=${encodeURIComponent(new URL(url).host)}`, { method: 'DELETE' }).catch(() => {});
    }
    const w = await pf(env, `/shops/${shop}/webhooks.json`, { method: 'POST', body: { topic: t, url, secret } });
    topics[t] = w.id;
  }
  const doc = { shop, url, topics, at: new Date().toISOString() };
  await putJSON(env.DATA, key, doc);
  return doc;
}

export async function verifyWebhook(env, request, raw) {
  const sig = request.headers.get('x-pfy-signature') || '';
  const expected = `sha256=${await hmac(await webhookSecret(env), raw)}`;
  return same(sig, expected);
}
