// PayPal Orders v2 for rubiy.de. The webhook is registered by the Worker itself (no manual setup, no GitHub step):
// ensureWebhook() runs from the cron and stores the webhook id in R2.
import { META } from './langs.js';
import { getJSON, putJSON } from './store.js';

const base = (env) => (env.PAYPAL_MODE === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com');
export const paypalReady = (env) => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET);

let tok = { v: null, exp: 0, mode: null };
async function token(env) {
  if (tok.v && tok.exp > Date.now() + 60_000 && tok.mode === env.PAYPAL_MODE) return tok.v;
  const r = await fetch(`${base(env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`paypal auth ${r.status}`);
  tok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000, mode: env.PAYPAL_MODE };
  return tok.v;
}

export async function pp(env, path, { method = 'GET', body, raw, requestId, prefer = 'return=representation' } = {}) {
  const headers = { Authorization: `Bearer ${await token(env)}`, 'content-type': 'application/json', Prefer: prefer };
  if (requestId) headers['PayPal-Request-Id'] = requestId;
  const r = await fetch(base(env) + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await r.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch { j = { text }; }
  if (!r.ok) {
    const issue = j.details?.[0]?.issue || j.name || r.status;
    throw Object.assign(new Error(`paypal ${method} ${path.split('?')[0]}: ${r.status} ${issue}`), { status: r.status, issue, body: j });
  }
  return j;
}

const eur = (v) => ({ currency_code: 'EUR', value: v.toFixed(2) });
// PayPal page language: the documented PayPal locales only (Arabic and Hindi pages fall back to English).
const LOCALE = Object.fromEntries(Object.entries(META).map(([l, m]) => [l, m.pp.replace('_', '-')]));

// One purchase unit: the product prices as items and the shipping (paid by the buyer, Printify's rate) as its own
// line, so PayPal shows "Shipping" separately. Orders created before 21 Dec 2026 have no `ship`: then all is item price.
const r2 = (x) => Math.round(x * 100) / 100;
export function purchaseUnit(order) {
  const total = r2(order.items.reduce((n, i) => n + i.unit * i.qty, 0));
  const shipping = r2(order.items.reduce((n, i) => n + (i.ship || 0) * i.qty, 0));
  return {
    reference_id: 'default',
    custom_id: order.id,
    invoice_id: order.id,
    description: `Rubiy ${order.id}`.slice(0, 127),
    soft_descriptor: 'RUBIY',
    amount: { ...eur(total), breakdown: { item_total: eur(r2(total - shipping)), ...(shipping ? { shipping: eur(shipping) } : {}) } },
    items: order.items.map((i) => ({
      name: i.name.slice(0, 127), description: i.detail.slice(0, 127), sku: `${i.work}/${i.line}/${i.variant}`.slice(0, 127),
      unit_amount: eur(r2(i.unit - (i.ship || 0))), quantity: String(i.qty), category: 'PHYSICAL_GOODS',
      image_url: i.image?.replace(/\/t\/([\w-]+)\.webp$/, '/og/$1.jpg'), url: i.url, // PayPal shows JPEG/PNG/GIF only
    })),
  };
}

export async function createOrder(env, order, { returnUrl, cancelUrl }) {
  return pp(env, '/v2/checkout/orders', {
    method: 'POST', requestId: `create-${order.id}`,
    body: {
      intent: 'CAPTURE',
      purchase_units: [purchaseUnit(order)],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: order.brand?.name || 'Rubiy', locale: LOCALE[order.lang] || 'de-DE', landing_page: 'LOGIN',
            shipping_preference: 'GET_FROM_FILE', user_action: 'PAY_NOW', return_url: returnUrl, cancel_url: cancelUrl,
          },
        },
      },
    },
  });
}

/** The one-time fee of a partner's brand shop, in US dollars, paid on PayPal's own page (no goods, no address). */
export const createFee = (env, { ref, usd, text, lang, returnUrl, cancelUrl }) => pp(env, '/v2/checkout/orders', {
  method: 'POST', requestId: `fee-${ref}-${Date.now()}`,
  body: {
    intent: 'CAPTURE',
    purchase_units: [{ reference_id: 'default', custom_id: ref, description: text.slice(0, 127), soft_descriptor: 'RUBIY', amount: { currency_code: 'USD', value: usd.toFixed(2) } }],
    payment_source: { paypal: { experience_context: { brand_name: 'Rubiy', locale: LOCALE[lang] || 'en-GB', landing_page: 'LOGIN', shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', return_url: returnUrl, cancel_url: cancelUrl } } },
  },
});

export const getOrder = (env, id) => pp(env, `/v2/checkout/orders/${encodeURIComponent(id)}`);

export const updateAmount = (env, id, order) => pp(env, `/v2/checkout/orders/${encodeURIComponent(id)}`, {
  method: 'PATCH', prefer: 'return=minimal',
  body: [{ op: 'replace', path: "/purchase_units/@reference_id=='default'", value: { ...purchaseUnit(order), shipping: undefined } }],
});

export const capture = (env, id, orderId) => pp(env, `/v2/checkout/orders/${encodeURIComponent(id)}/capture`, { method: 'POST', requestId: `capture-${orderId}`, raw: '{}' });

const CARRIERS = { dhl: 'DHL', 'dhl express': 'DHL', dpd: 'DPD', gls: 'GLS', ups: 'UPS', usps: 'USPS', fedex: 'FEDEX', 'royal mail': 'ROYAL_MAIL', hermes: 'HERMES', 'deutsche post': 'DEUTSCHE_DE', postnl: 'POSTNL' };
export async function addTracking(env, ppOrder, captureId, number, carrierName) {
  const send = (c) => pp(env, `/v2/checkout/orders/${encodeURIComponent(ppOrder)}/track`, {
    method: 'POST',
    body: { capture_id: captureId, tracking_number: number, carrier: c, ...(c === 'OTHER' ? { carrier_name_other: String(carrierName || 'Carrier').slice(0, 64) } : {}), notify_payer: true },
  });
  const c = CARRIERS[String(carrierName || '').toLowerCase()] || 'OTHER';
  try {
    return await send(c);
  } catch (e) {
    if (c !== 'OTHER' && (e.status === 400 || e.status === 422)) return send('OTHER');
    throw e;
  }
}

// ---------- Webhook (registered by the Worker) ----------
export const WEBHOOK_EVENTS = ['CHECKOUT.ORDER.APPROVED', 'PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.DENIED', 'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED', 'CUSTOMER.DISPUTE.CREATED'];

export async function ensureWebhook(env, url) {
  const key = `config/paypal-webhook-${env.PAYPAL_MODE || 'live'}.json`;
  const have = await getJSON(env.DATA, key);
  if (have?.url === url && have?.id) return have;
  const list = await pp(env, '/v1/notifications/webhooks');
  let hook = (list.webhooks || []).find((w) => w.url === url);
  if (hook) {
    const missing = WEBHOOK_EVENTS.filter((e) => !hook.event_types?.some((t) => t.name === e));
    if (missing.length) {
      hook = await pp(env, `/v1/notifications/webhooks/${hook.id}`, { method: 'PATCH', body: [{ op: 'replace', path: '/event_types', value: WEBHOOK_EVENTS.map((name) => ({ name })) }] });
    }
  } else {
    hook = await pp(env, '/v1/notifications/webhooks', { method: 'POST', body: { url, event_types: WEBHOOK_EVENTS.map((name) => ({ name })) } });
  }
  const doc = { id: hook.id, url, events: WEBHOOK_EVENTS, at: new Date().toISOString() };
  await putJSON(env.DATA, key, doc);
  return doc;
}

// The event must be sent back exactly as received, so the raw body is embedded without re-serialising.
export async function verifyWebhook(env, request, raw) {
  const hook = await getJSON(env.DATA, `config/paypal-webhook-${env.PAYPAL_MODE || 'live'}.json`);
  if (!hook?.id) return false;
  const h = (n) => request.headers.get(n) || '';
  const meta = JSON.stringify({
    auth_algo: h('paypal-auth-algo'), cert_url: h('paypal-cert-url'), transmission_id: h('paypal-transmission-id'),
    transmission_sig: h('paypal-transmission-sig'), transmission_time: h('paypal-transmission-time'), webhook_id: hook.id,
  });
  const body = `${meta.slice(0, -1)},"webhook_event":${raw}}`;
  const j = await pp(env, '/v1/notifications/verify-webhook-signature', { method: 'POST', raw: body, prefer: 'return=minimal' });
  return j.verification_status === 'SUCCESS';
}
