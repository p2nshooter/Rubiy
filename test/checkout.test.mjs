// Payment test without network and without money (owner, 21 Dec 2026: "pembayaran PayPal dll harus sudah di uji").
// The real Worker runs with an in-memory R2 and fake PayPal + Printify servers. The fake PayPal checks what the
// real one checks (the amount breakdown adds up to the cent, JPEG/PNG item images) and answers like the real API.
// Covered: cart → PayPal order (product price and shipping as separate lines) → buyer approves → capture → paid order →
// Printify order with the PRIVATE print master (signed, expiring link; never the watermarked public picture) → production.
// The signed link opens for Printify and is refused when changed; capturing twice orders once; a declined payment orders
// nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { remember } from '../src/store.js';

class R2 {
  constructor() { this.m = new Map(); this.n = 0; }
  async get(k) {
    const v = this.m.get(k);
    if (!v) return null;
    const text = typeof v.body === 'string' ? v.body : new TextDecoder().decode(v.body);
    return { etag: v.etag, uploaded: v.at, body: v.body, json: async () => JSON.parse(text), text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  }
  async put(k, body, o = {}) {
    const cur = this.m.get(k);
    if (o.onlyIf?.etagDoesNotMatch === '*' && cur) return null;
    if (o.onlyIf?.etagMatches && (!cur || cur.etag !== o.onlyIf.etagMatches)) return null;
    const v = { body, etag: `e${++this.n}`, at: new Date() };
    this.m.set(k, v);
    return { etag: v.etag };
  }
  async delete(k) { for (const x of [].concat(k)) this.m.delete(x); }
  async list({ prefix = '', limit = 1000 } = {}) { return { objects: [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((key) => ({ key, uploaded: this.m.get(key).at })), truncated: false }; }
}

const env = {
  DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'test-signing-key', SITE_URL: 'https://rubiy.de',
  PAYPAL_CLIENT_ID: 'client', PAYPAL_SECRET: 'secret', PRINTIFY_API_KEY: 'pf-key', PRINTIFY_SHOP_ID: '777',
  ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
};
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, init), env);
const post = (path, data) => req(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de' } });
const cents = (v) => Math.round(Number(v) * 100);

// ---------- fake servers ----------
const pp = { orders: new Map(), n: 0, captureStatus: 'COMPLETED', tracks: [] };
const pf = { orders: [], sent: [] };
const pful = { orders: [], cancelled: [], status: 'pending', pdf: '', asked: 0 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(typeof init.body === 'string' && init.body.startsWith('{') ? init.body : '{}') : {};
  if (url.host === 'api-m.paypal.com') {
    if (url.pathname === '/v1/oauth2/token') return json({ access_token: 'T', expires_in: 3600 });
    if (url.pathname === '/v1/notifications/verify-webhook-signature') return json({ verification_status: 'SUCCESS' });
    if (url.pathname === '/v2/checkout/orders' && method === 'POST') {
      const u = body.purchase_units[0];
      const items = u.items.reduce((n, i) => n + cents(i.unit_amount.value) * Number(i.quantity), 0);
      const b = u.amount.breakdown;
      if (items !== cents(b.item_total.value)) return json({ name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ITEM_TOTAL_MISMATCH' }] }, 422);
      if (cents(b.item_total.value) + cents(b.shipping?.value || 0) !== cents(u.amount.value)) return json({ name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'AMOUNT_MISMATCH' }] }, 422);
      if (u.items.some((i) => i.image_url && !/\.(jpe?g|png|gif)$/i.test(i.image_url))) return json({ name: 'INVALID_REQUEST', details: [{ issue: 'INVALID_PARAMETER_SYNTAX', field: 'image_url' }] }, 400);
      const id = `PPTEST${++pp.n}`;
      pp.orders.set(id, { id, status: 'CREATED', unit: u, request: body });
      return json({ id, status: 'CREATED', links: [{ rel: 'payer-action', href: `https://www.paypal.com/checkoutnow?token=${id}` }] }, 201);
    }
    if (/^\/v2\/checkout\/orders\/\w+\/track$/.test(url.pathname)) { pp.tracks.push(body); return json({ id: 'T1' }, 201); }
    const m = url.pathname.match(/^\/v2\/checkout\/orders\/(\w+)(\/capture)?$/);
    const o = m && pp.orders.get(m[1]);
    if (!o) return json({ name: 'RESOURCE_NOT_FOUND' }, 404);
    const shipping = { name: { full_name: 'Erika Mustermann' }, address: { country_code: 'DE', address_line_1: 'Hauptstr. 1', admin_area_2: 'Berlin', postal_code: '10115' } };
    const payer = { email_address: 'erika@example.com', name: { given_name: 'Erika', surname: 'Mustermann' } };
    const view = (extra = {}) => ({ id: o.id, status: o.status, payer, purchase_units: [{ custom_id: o.unit.custom_id, amount: o.unit.amount, shipping, ...extra }] });
    if (!m[2]) return json(view());
    if (o.status !== 'APPROVED') return json({ name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_NOT_APPROVED' }] }, 422);
    o.status = 'COMPLETED';
    return json(view({ payments: { captures: [{ id: `CAP-${o.id}`, status: pp.captureStatus, amount: o.unit.amount, seller_receivable_breakdown: { paypal_fee: { value: '1.20' }, net_amount: { value: '10.00' } } }] } }), 201);
  }
  if (url.host === 'api.printify.com') {
    if (url.pathname === '/v1/shops/777/orders.json' && method === 'POST') { pf.orders.push(body); return json({ id: `PFO${pf.orders.length}` }); }
    const s = url.pathname.match(/^\/v1\/shops\/777\/orders\/(\w+)\/send_to_production\.json$/);
    if (s) { pf.sent.push(s[1]); return json({ id: s[1] }); }
    if (/^\/v1\/shops\/777\/orders\/\w+\.json$/.test(url.pathname)) return json({ total_price: 900, total_shipping: 450, total_tax: 0 });
  }
  if (url.host === 'api.printful.com') {
    // like the live API (27 Dec 2026): an account token must name the store for orders and webhooks
    if (url.pathname === '/stores') return json({ code: 200, result: [{ id: 4242, type: 'native' }] });
    if (new Headers(init.headers || {}).get('x-pf-store-id') !== '4242') return json({ code: 400, error: { message: 'This endpoint requires `store_id`!' } }, 400);
    if (url.pathname === '/webhooks' && method === 'POST') { pful.hook = body; return json({ code: 200, result: { url: body.url, types: body.types } }); }
    if (url.pathname === '/orders' && method === 'POST') {
      if (url.searchParams.get('confirm') !== '1') return json({ code: 400, error: { message: 'tests only accept confirmed orders' } }, 400);
      if (pful.orders.some((o) => o.external_id === body.external_id)) return json({ code: 400, error: { message: 'Order with this external_id already exists' } }, 400);
      pful.orders.push(body);
      return json({ code: 200, result: { id: 9000 + pful.orders.length, external_id: body.external_id, status: 'pending', costs: { subtotal: '5.95', shipping: '4.99', total: '12.50' } } });
    }
    // API v2: Printful's invoice for an order as a base64 PDF, once it has one
    if (/^\/v2\/orders\/\d+\/invoices$/.test(url.pathname)) { pful.asked += 1; return pful.pdf ? json({ data: { media_type: 'application/pdf', content: pful.pdf } }) : json({ status: 404, detail: 'Not found' }, 404); }
    const g = url.pathname.match(/^\/orders\/@(.+)$/);
    if (g) {
      const i = pful.orders.findIndex((o) => o.external_id === decodeURIComponent(g[1]));
      if (i < 0) return json({ code: 404, error: { message: 'Not found' } }, 404);
      if (method === 'DELETE') { pful.cancelled.push(pful.orders[i].external_id); return json({ code: 200, result: { id: 9001 + i, status: 'canceled' } }); }
      return json({ code: 200, result: { id: 9001 + i, status: pful.status, shipments: pful.status === 'fulfilled' ? [{ carrier: 'DHL', tracking_number: 'JD0001', tracking_url: 'https://dhl.de/t/JD0001', ship_date: '2026-12-28' }] : [] } });
    }
  }
  throw new Error(`unexpected network call in test: ${method} ${url}`);
};

// ---------- shop data ----------
const day = new Date().toISOString().slice(0, 10);
await env.DATA.put('rates/current.json', JSON.stringify({ usd: 1.07, vat: { DE: 0.19 }, date: day }));
await env.DATA.put('catalog/current.json', JSON.stringify({
  built: new Date().toISOString(),
  lines: {
    'tasse:441': {
      title: 'Mug 11oz', brand: 'Generic', text: ['Ceramic'], handling: { value: 3 }, delivery: { DE: [3, 6] },
      provider: { title: 'Maker DE', country: 'DE', city: 'Berlin' },
      variants: [{ id: 62327, title: '11oz', cost: 520, ship: { DE: [450, 200] } }],
    },
  },
}));
// Printful (studio/printful.mjs): one mug with its layout template and EU shipping
await env.DATA.put('catalog/printful.json', JSON.stringify({
  built: new Date().toISOString(), currency: 'USD',
  products: [{
    id: 19, type: 'MUG', typeName: 'Mug', title: 'White Glossy Mug', brand: null, model: null, kind: 'mug', text: ['Ceramic, dishwasher safe'],
    variants: [{ id: 1320, name: 'White Glossy Mug (11 oz)', size: '11 oz', color: 'White', colorCode: '#ffffff', price: 595 }],
    template: { minDpi: 150, templates: { 919: { cdn: 'pf/t/919.png', w: 1000, h: 600, area: [100, 50, 800, 500], front: false, orient: 'any' } }, variants: { 1320: ['default', 919, null] } },
    shipDE: { '11 oz': { rate: 499, days: [3, 6] } }, ship: { DE: [499, [3, 6]], AT: [599, [4, 8]] },
  }],
}));
await env.DATA.put('works/moderne-90.json', JSON.stringify({ id: 'moderne-90', gallery: 'moderne', token: 90, w: 1600, h: 1600, mw: 6400, mh: 6400, orient: 'S', title: { de: 'Probe', en: 'Test', fr: 'Essai' }, story: { de: 'Text.', en: 'Text.', fr: 'Texte.' } }));
await env.DATA.put('master/moderne-90.jpg', new TextEncoder().encode('PRINT-MASTER-BYTES'));

// the automatic path (the owner switches it on in /admin; the default is manual, tested below)
await env.DATA.put('config/fulfil.json', JSON.stringify({ mode: 'auto' }));
const cart = [{ work: 'moderne-90', line: 'tasse', variant: 62327, qty: 2 }];

test('PayPal: product price and shipping go to PayPal as separate lines that add up to the cent', async () => {
  const r = await post('/api/checkout', { cart, country: 'DE', lang: 'de' });
  assert.equal(r.status, 200, await r.clone().text());
  const out = await r.json();
  assert.match(out.paypal, /^PPTEST\d+$/);
  const u = pp.orders.get(out.paypal).unit;
  assert.ok(Number(u.amount.breakdown.shipping.value) > 0, 'shipping is its own line');
  assert.equal(cents(u.amount.value), cents(out.total), 'PayPal charges exactly the cart total');
  assert.equal(u.items[0].quantity, '2');
  assert.match(u.items[0].image_url, /^https:\/\/cdn\.rubiy\.de\/og\/moderne-90\.jpg$/, 'PayPal gets a JPEG picture');
  assert.equal(u.custom_id, out.id);
  const order = JSON.parse(env.DATA.m.get(`orders/${out.id}.json`).body);
  assert.equal(order.status, 'created');
});

test('PayPal: approve → capture → paid → Printify gets the private print master (signed link) → production', async () => {
  const { id, paypal } = await (await post('/api/checkout', { cart, country: 'DE', lang: 'de' })).json();
  // Not approved yet: nothing is captured.
  assert.equal((await post('/api/checkout/capture', { paypal })).status, 409);
  pp.orders.get(paypal).status = 'APPROVED'; // the buyer approves in the PayPal window
  const before = pf.orders.length;
  const r = await post('/api/checkout/capture', { paypal });
  assert.equal(r.status, 200, await r.clone().text());
  const done = await r.json();
  assert.equal(done.id, id);
  assert.match(done.url, new RegExp(`^/bestellung/${id}\\?k=`));
  const order = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.equal(order.status, 'in_production');
  assert.equal(order.paypal.capture, `CAP-${paypal}`);
  assert.equal(order.address.country, 'DE');
  assert.equal(pf.orders.length, before + 1, 'one Printify order');
  const pfo = pf.orders.at(-1);
  assert.equal(pfo.external_id, id);
  const src = pfo.line_items[0].print_areas.front[0].src;
  assert.match(src, /^https:\/\/rubiy\.de\/api\/master\/moderne-90\.jpg\?e=\d+&s=/, 'the print file is the private master');
  assert.ok(!src.includes('cdn.rubiy.de'), 'never the public (watermarked) picture');
  assert.ok(pf.sent.length >= 1, 'sent to production');

  // Printify can open the link; a changed link is refused.
  const path = src.replace('https://rubiy.de', '');
  const ok = await req(path);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), 'PRINT-MASTER-BYTES');
  assert.equal((await req(path.replace(/s=[^&]+/, 's=AAAA'))).status, 403, 'wrong signature');
  assert.equal((await req(path.replace(/e=\d+/, (m) => `e=${Number(m.slice(2)) + 1}`))).status, 403, 'changed expiry');
  assert.equal((await req('/api/master/moderne-90.jpg')).status, 403, 'no link, no file');

  // A second capture (browser and webhook both arrive) orders nothing twice.
  assert.equal((await post('/api/checkout/capture', { paypal })).status, 200);
  assert.equal(pf.orders.length, before + 1);
});

test('PayPal: a declined payment is reported and nothing is ordered at Printify', async () => {
  const { id, paypal } = await (await post('/api/checkout', { cart, country: 'DE', lang: 'de' })).json();
  pp.orders.get(paypal).status = 'APPROVED';
  pp.captureStatus = 'DECLINED';
  const before = pf.orders.length;
  const r = await post('/api/checkout/capture', { paypal });
  pp.captureStatus = 'COMPLETED';
  assert.equal(r.status, 402);
  assert.deepEqual(await r.json(), { error: 'DECLINED' });
  assert.equal(JSON.parse(env.DATA.m.get(`orders/${id}.json`).body).status, 'payment_failed');
  assert.equal(pf.orders.length, before);
});

test('PayPal: an unknown or foreign PayPal order is refused', async () => {
  assert.equal((await post('/api/checkout/capture', { paypal: 'NOPE123' })).status, 404);
  assert.equal((await post('/api/checkout', { cart, country: 'US', lang: 'de' })).status, 422, 'EU only');
});

// ---------- Printful next to Printify (owner, 26 Dec 2026) ----------
const pfCart = [{ work: 'moderne-90', line: 'pf19', variant: 1320, qty: 1 }];

test('Printful: refused at checkout while the shop does not sell Printful, priced with the Printful factor once it does', async () => {
  assert.equal((await post('/api/checkout', { cart: pfCart, country: 'DE', lang: 'de' })).status, 422, 'no Printful key: not offered');
  env.PRINTFUL_API_KEY = 'pful-key';
  env.PRINTFUL_SHOP = 'on';
  const page = await (await req('/werk/moderne-90')).text();
  const boot = JSON.parse(page.match(/<script type="application\/json" id="boot">([\s\S]*?)<\/script>/)[1]);
  assert.equal(boot.printful, true);
  boot.offers = await (await req(boot.offersUrl)).json(); // the product list is its own cached file
  const o = boot.offers.find((x) => x.key === 'pf19');
  assert.equal(o.provider, 'printful');
  assert.equal(o.kind, 'mug');
  assert.deepEqual(o.templates['919'].area, [100, 50, 800, 500]);
  assert.match(page, /data-printer="printful"/);
  const table = await (await req('/harga/DE.json')).json();
  const [item, ship] = table['pf19:19']['1320'];
  const { quote, settings } = await import('../src/pricing.js');
  const s = settings(env, null);
  const q = quote({ cost: 595, ship: 499, country: 'DE', origin: 'LV', group: 'goods' }, { usd: 1.07, vat: { DE: 0.19 } }, { ...s, mult: s.printful, groups: {} });
  assert.deepEqual([item, ship], [q.item, q.shipping], 'same formula as Printify, Printful factor, no import duty');
  assert.ok(table['tasse:441'], 'Printify prices stay');
});

test('Printful: paid → one Printful order sent to production with the private print master in the print area', async () => {
  const { id, paypal } = await (await post('/api/checkout', { cart: pfCart, country: 'DE', lang: 'de' })).json();
  pp.orders.get(paypal).status = 'APPROVED';
  const pyBefore = pf.orders.length;
  const r = await post('/api/checkout/capture', { paypal });
  assert.equal(r.status, 200, await r.clone().text());
  const order = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.equal(order.status, 'in_production');
  assert.equal(order.items[0].provider, 'printful');
  assert.equal(order.printful.id, 9000 + pful.orders.length);
  assert.equal(pf.orders.length, pyBefore, 'nothing at Printify');
  const o = pful.orders.at(-1);
  assert.equal(o.external_id, id);
  assert.equal(o.recipient.country_code, 'DE');
  assert.equal(o.recipient.name, 'Erika Mustermann');
  assert.equal(o.items[0].variant_id, 1320);
  const f = o.items[0].files[0];
  assert.equal(f.type, 'default');
  assert.match(f.url, /^https:\/\/rubiy\.de\/api\/master\/moderne-90\.jpg\?e=\d+&s=/, 'the private master, never the public picture');
  assert.deepEqual(f.position, { area_width: 800, area_height: 500, width: 470, height: 470, top: 15, left: 165, limit_to_print_area: true });
  // capturing again (browser + webhook) orders nothing twice
  assert.equal((await post('/api/checkout/capture', { paypal })).status, 200);
  assert.equal(pful.orders.filter((x) => x.external_id === id).length, 1);
  // the buyer's invoice shows what they paid to rubiy.de, never what Printful bills
  const { sign } = await import('../src/util.js');
  const k = await sign(env, 'order', id);
  const inv = await req(`/bestellung/${id}/rechnung?k=${k}`);
  assert.equal(inv.status, 200);
  const ih = await inv.text();
  const paidOrder = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.match(ih, /Rechnung/);
  const { invoiceOf } = await import('../src/invoices.js');
  assert.ok(ih.includes((await invoiceOf(env, paidOrder)).no), 'the running invoice number');
  assert.ok(ih.includes(new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(paidOrder.total)), 'the total the buyer paid');
  for (const cost of ['12,50', '12.50', '5,95', '5.95', '4,99', '4.99', '9001', 'Printful ↗']) assert.ok(!ih.includes(cost), `no print-shop figure on the buyer's invoice (${cost})`);
  assert.equal((await req(`/bestellung/${id}/rechnung?k=wrong`)).status, 404);
  assert.ok((await (await req(`/bestellung/${id}?k=${k}`)).text()).includes(`/bestellung/${id}/rechnung?k=`), 'the order page links the invoice');
});

test('Printful + Printify in one cart: each print shop gets its own items, once', async () => {
  const { id, paypal } = await (await post('/api/checkout', { cart: [...cart, ...pfCart], country: 'DE', lang: 'de' })).json();
  pp.orders.get(paypal).status = 'APPROVED';
  const [py, pfl] = [pf.orders.length, pful.orders.length];
  assert.equal((await post('/api/checkout/capture', { paypal })).status, 200);
  assert.equal(pf.orders.length, py + 1);
  assert.equal(pful.orders.length, pfl + 1);
  assert.equal(pf.orders.at(-1).line_items.length, 1);
  assert.equal(pf.orders.at(-1).line_items[0].variant_id, 62327);
  assert.equal(pful.orders.at(-1).items.length, 1);
  assert.equal(pful.orders.at(-1).items[0].external_id, `${id}-2`);
  const order = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.equal(order.status, 'in_production');
  assert.ok(order.printify.id && order.printful.id);
});

test('Printful: the cron reads the Printful order status and its parcels', async () => {
  const { id, paypal } = await (await post('/api/checkout', { cart: pfCart, country: 'DE', lang: 'de' })).json();
  pp.orders.get(paypal).status = 'APPROVED';
  await post('/api/checkout/capture', { paypal });
  const { sync } = await import('../src/orders.js');
  pful.status = 'fulfilled';
  const key = `orders/${id}.json`;
  const d = JSON.parse(env.DATA.m.get(key).body);
  d.updated = new Date(Date.now() - 7 * 3600_000).toISOString();
  await env.DATA.put(key, JSON.stringify(d));
  await sync(env);
  const after = JSON.parse(env.DATA.m.get(key).body);
  assert.equal(after.status, 'shipped');
  assert.equal(after.printful.shipments[0].number, 'JD0001');
  assert.equal(pp.tracks.filter((x) => x.tracking_number === 'JD0001').length, 1, 'the buyer sees the parcel number in PayPal too');
  // the order page and the chat show the parcel (Shopee-style tracking)
  const k = (await (await post('/api/track', { id, email: 'erika@example.com' })).json());
  assert.equal(k.shipments[0].number, 'JD0001');
  assert.equal(k.shipments[0].url, 'https://dhl.de/t/JD0001');
  pful.status = 'pending';
});

test('manual path (default): the payment is captured, nothing is ordered until the owner sends it', async () => {
  await env.DATA.delete('config/fulfil.json');
  const { id, paypal } = await (await post('/api/checkout', { cart: [...cart, ...pfCart], country: 'DE', lang: 'de' })).json();
  pp.orders.get(paypal).status = 'APPROVED';
  const [py, pfl] = [pf.orders.length, pful.orders.length];
  assert.equal((await post('/api/checkout/capture', { paypal })).status, 200);
  let order = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.equal(order.status, 'paid', 'captured at PayPal, not held');
  assert.equal(order.paypal.captureStatus, 'COMPLETED');
  assert.deepEqual([pf.orders.length, pful.orders.length], [py, pfl], 'nothing ordered or charged at a print shop');
  assert.ok(env.DATA.m.has(`await/${id}`), 'the owner is notified');
  // the cron leaves it waiting
  const { sync, fulfil, awaiting } = await import('../src/orders.js');
  const d = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  d.updated = new Date(Date.now() - 3600_000).toISOString();
  await env.DATA.put(`orders/${id}.json`, JSON.stringify(d));
  await sync(env);
  assert.equal(JSON.parse(env.DATA.m.get(`orders/${id}.json`).body).status, 'paid');
  assert.ok((await awaiting(env)).includes(id));
  // the owner presses "send to the print shop"
  await fulfil(env, id);
  order = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.equal(order.status, 'in_production');
  assert.deepEqual([pf.orders.length, pful.orders.length], [py + 1, pfl + 1]);
  assert.ok(!env.DATA.m.has(`await/${id}`), 'notice cleared');
  await env.DATA.put('config/fulfil.json', JSON.stringify({ mode: 'auto' }));
});

test('Printful webhook: only with the right key; it makes the Worker read the order back', async () => {
  assert.equal((await req('/api/printful/webhook?k=wrong', { method: 'POST', body: '{}' })).status, 400);
  const { pfHookKey } = await import('../src/printful-shop.js');
  const k = await pfHookKey(env);
  const id = pful.orders.at(-1).external_id;
  pful.status = 'fulfilled';
  const r = await req(`/api/printful/webhook?k=${k}`, { method: 'POST', body: JSON.stringify({ type: 'package_shipped', data: { order: { external_id: id } } }) });
  pful.status = 'pending';
  assert.equal(r.status, 200);
  const o = JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
  assert.equal(o.printful.shipments[0].number, 'JD0001');
});

test('Printful webhook registration names the store (account token) and keeps the result', async () => {
  const { ensurePfWebhook } = await import('../src/printful-shop.js');
  await ensurePfWebhook(env, 'https://rubiy.de/api/printful/webhook');
  assert.match(pful.hook.url, /^https:\/\/rubiy\.de\/api\/printful\/webhook\?k=[0-9a-f]{40}$/);
  assert.ok(pful.hook.types.includes('package_shipped'));
  assert.equal((await env.DATA.get('config/printful-store.json').then((o) => o.json())).id, '4242');
  assert.equal((await env.DATA.get('config/printful-webhook.json').then((o) => o.json())).ok, true);
});

// ---------- Invoices (owner, 28 Dec 2026): the buyer's from the price paid to rubiy.de, the print shops' bills apart ----------
const DOC = (id) => JSON.parse(env.DATA.m.get(`orders/${id}.json`).body);
const books = await import('../src/invoices.js');
const { sign } = await import('../src/util.js');
const buy = async (what = cart, lang = 'de') => {
  const { id, paypal } = await (await post('/api/checkout', { cart: what, country: 'DE', lang })).json();
  pp.orders.get(paypal).status = 'APPROVED';
  assert.equal((await post('/api/checkout/capture', { paypal })).status, 200);
  return { id, paypal, k: await sign(env, 'order', id) };
};
const paypalEvent = async (type, resource) => {
  await env.DATA.put('config/paypal-webhook-live.json', JSON.stringify({ id: 'WH1' }));
  return req('/api/paypal/webhook', { method: 'POST', body: JSON.stringify({ id: `EV${Math.random()}`, event_type: type, create_time: '2026-12-28T10:00:00Z', resource }), headers: { 'content-type': 'application/json' } });
};
const eurDe = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n);
const adminReq = async (path, init = {}) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return req(path, { ...init, headers: { ...(init.headers || {}), cookie: `rb_admin=${exp}.${await sign(env, 'admin', 'session', exp)}; rb_admin_lang=id`, origin: 'https://rubiy.de' } });
};

test('invoice: written once at payment with a running number, and later changes of the seller data do not touch it', async () => {
  await env.DATA.put('config/impressum.json', JSON.stringify({ operator: 'Rubiy Studio', person: 'Erste Person', street: 'Weg 1', zip: '10115', city: 'Berlin', country: 'Deutschland', taxMode: 'vat', taxNo: '12/345/67890' }));
  const a = await buy(), b = await buy();
  const [ia, ib] = [await books.invoiceOf(env, DOC(a.id)), await books.invoiceOf(env, DOC(b.id))];
  assert.match(ia.no, /^RE-\d{4}-\d{5}$/);
  assert.equal(Number(ib.no.slice(-5)), Number(ia.no.slice(-5)) + 1, 'one after the other, no gap');
  assert.ok(env.DATA.m.has(`invoices/${ia.at.slice(0, 7)}/${ia.no}.json`), 'written at payment, before anyone looks');
  assert.equal(ia.total, DOC(a.id).total);
  assert.equal(ia.tax.mode, 'vat');
  assert.equal(cents(ia.tax.net) + cents(ia.tax.vat), cents(ia.total));
  await env.DATA.put('config/impressum.json', JSON.stringify({ operator: 'Neuer Name', taxMode: 'small' }));
  const page = await (await req(`/bestellung/${a.id}/rechnung?k=${a.k}`)).text();
  for (const x of [ia.no, 'Rubiy Studio', 'Weg 1', '12/345/67890', 'Erika Mustermann', eurDe(ia.total), eurDe(ia.tax.vat), 'data-print', '/cetak.js']) assert.ok(page.includes(x), x);
  assert.ok(!page.includes('Neuer Name') && !/onclick=/.test(page));
  assert.equal((await books.invoiceOf(env, DOC(a.id))).no, ia.no, 'the same document again');
  const many = await Promise.all([1, 2, 3].map(() => books.invoiceOf(env, { ...DOC(a.id), id: 'RB-261228-AAAAAA' })));
  assert.equal(new Set(many.map((d) => d.no)).size, 1, 'asked for at the same moment: one number');
  // small business: no VAT amount, the legal sentence instead
  const c = await buy();
  const small = await (await req(`/bestellung/${c.id}/rechnung?k=${c.k}`)).text();
  assert.ok(small.includes('§ 19 UStG') && !small.includes('enthaltene MwSt.'));
});

test('invoice: every language renders, the arabic one from right to left, and a free order has none', async () => {
  const { id, k } = await buy();
  for (const l of ['', '/en', '/fr', '/id', '/es', '/pt', '/ar', '/hi', '/ja', '/zh', '/ko']) {
    const r = await req(`${l}/bestellung/${id}/rechnung?k=${k}`);
    assert.equal(r.status, 200, l);
    const h = await r.text();
    assert.ok(!/undefined|NaN|\{\w+\}/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), `${l}: complete`);
    assert.equal(/dir="rtl"/.test(h), l === '/ar');
  }
  const { INVOICE } = await import('../src/invoice-text.js');
  for (const l of Object.keys(INVOICE)) assert.deepEqual(Object.keys(INVOICE[l]).sort(), Object.keys(INVOICE.en).sort(), l);
  const gift = { ...DOC(id), id: 'RB-261228-GGGGGG', gift: 'canvas' };
  assert.equal(await books.invoiceOf(env, gift), null);
  await env.DATA.put('orders/RB-261228-GGGGGG.json', JSON.stringify(gift));
  assert.equal((await req(`/bestellung/RB-261228-GGGGGG/rechnung?k=${await sign(env, 'order', 'RB-261228-GGGGGG')}`)).status, 404);
});

test('refund: a part corrects the invoice and the order goes on; the whole amount cancels it and stops the print shops', async () => {
  const { id, k } = await buy(pfCart);
  const total = DOC(id).total, inv = await books.invoiceOf(env, DOC(id));
  const refund = (rid, value) => paypalEvent('PAYMENT.CAPTURE.REFUNDED', { id: rid, custom_id: id, amount: { value: value.toFixed(2), currency_code: 'EUR' }, create_time: '2026-12-28T10:00:00Z' });
  assert.equal((await refund('RF1', 5)).status, 200);
  assert.equal(DOC(id).status, 'in_production', 'a part of the money back does not end the order');
  assert.ok(!pful.cancelled.includes(id));
  let docs = await books.documentsOf(env, DOC(id));
  assert.deepEqual(docs.map((d) => [d.kind, d.total]), [['invoice', total], ['credit', 5]]);
  assert.equal(docs[1].of.no, inv.no);
  const credit = await (await req(`/bestellung/${id}/rechnung?k=${k}&nr=${docs[1].no}`)).text();
  assert.ok(credit.includes('Rechnungskorrektur') && credit.includes(inv.no) && credit.includes(eurDe(-5)));
  assert.equal((await req(`/bestellung/${id}/rechnung?k=${k}&nr=RE-2026-99999`)).status, 404, 'no one else\u2019s number');
  assert.equal((await refund('RF2', total - 5)).status, 200);
  assert.equal(DOC(id).status, 'refunded');
  assert.ok(pful.cancelled.includes(id), 'the print shop is told to stop');
  docs = await books.documentsOf(env, DOC(id));
  assert.equal(cents(docs.slice(1).reduce((n, d) => n + d.total, 0)), cents(total));

  const x = await buy(pfCart);
  await paypalEvent('PAYMENT.CAPTURE.REFUNDED', { id: 'RF3', custom_id: x.id, amount: { value: DOC(x.id).total.toFixed(2), currency_code: 'EUR' } });
  docs = await books.documentsOf(env, DOC(x.id));
  assert.deepEqual(docs.map((d) => d.kind), ['invoice', 'cancel']);
  assert.ok((await (await req(`/bestellung/${x.id}/rechnung?k=${x.k}&nr=${docs[1].no}`)).text()).includes('Stornorechnung'));
  assert.match(await (await req(`/bestellung/${x.id}?k=${x.k}`)).text(), /rechnung\?k=/, 'a refunded order still links its documents');
});

test('print shops: their bills are filed apart, Printful with its own PDF, and only the owner sees them', async () => {
  const { id, k } = await buy([...cart, ...pfCart]);
  const { books: keep } = await import('../src/orders.js');
  await keep(env, DOC(id));
  const ym = DOC(id).created.slice(0, 7);
  const py = JSON.parse(env.DATA.m.get(`supplier/${ym}/printify-${id}.json`).body);
  assert.deepEqual([py.items, py.shipping, py.total, py.currency], [9, 4.5, 13.5, 'USD']);
  assert.equal(py.eur, 12.62);
  assert.ok(!JSON.parse(env.DATA.m.get(`supplier/${ym}/printful-${id}.json`).body).pdf, 'Printful has no file yet');
  const asked = pful.asked;
  await keep(env, DOC(id));
  assert.equal(pful.asked, asked, 'not asked again within six hours');
  pful.pdf = btoa(`%PDF-1.4 ${'x'.repeat(200)}`);
  const file = await adminReq(`/admin/bestellung/${id}/rechnung-printful.pdf`);
  assert.equal(file.headers.get('content-type'), 'application/pdf');
  assert.equal(JSON.parse(env.DATA.m.get(`supplier/${ym}/printful-${id}.json`).body).pdf, true);
  assert.ok((await req(`/admin/bestellung/${id}/rechnung-printful.pdf`)).headers.get('content-type') !== 'application/pdf', 'not without the owner\u2019s sign-in');
  const rec = await (await adminReq(`/admin/bestellung/${id}/beleg-printify`)).text();
  assert.ok(rec.includes('Catatan pembelian') && rec.includes('13,50'));

  const inv = await books.invoiceOf(env, DOC(id));
  const list = await (await adminReq(`/admin/rechnungen?bulan=${ym}`)).text();
  for (const x of ['Buku invoice', inv.no, 'Printify', 'Printful', `/admin/bestellung/${id}/rechnung-printful.pdf`]) assert.ok(list.includes(x), x);
  assert.match(list, /Data penjual untuk invoice belum lengkap/);
  assert.ok((await (await adminReq(`/admin/rechnung/${inv.no}`)).text()).includes(inv.no));
  const csvIn = await (await adminReq(`/admin/rechnungen.csv?bulan=${ym}&buku=cetak`)).text(), csvOut = await (await adminReq(`/admin/rechnungen.csv?bulan=${ym}`)).text();
  assert.ok(csvIn.includes(`printify;PFO`) && csvIn.includes(';13.50;USD;12.62'));
  assert.ok(csvOut.includes(inv.no) && !csvOut.includes('13.50'));
  assert.notEqual((await req('/admin/rechnungen.csv')).headers.get('content-type'), 'text/csv; charset=utf-8', 'the books need the sign-in');
  const page = await (await req(`/bestellung/${id}/rechnung?k=${k}`)).text();
  for (const x of ['13,50', '12,50', '12,62', 'Printify ↗', 'supplier']) assert.ok(!page.includes(x), `nothing from the print shops for the buyer (${x})`);
  pful.pdf = '';
});
