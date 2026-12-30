// The partner programme from the application to the payout, without network and without money: the real Worker with an in-memory R2
// and a fake PayPal. Covered: apply → approve → link → order → commission (product price only, never below the shop's cost) →
// refund, own purchase, held back → payout exactly once → statement; sign-in, one-time link, and what a partner may never see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { sign } from '../src/util.js';
import { LANGS } from '../src/langs.js';
import { quote, leftOver, settings } from '../src/pricing.js';
import { balance, book, commission, recordPayout } from '../src/partner.js';
import { DEFAULTS, partnerSettings } from '../src/partner-config.js';

class R2 {
  constructor() { this.m = new Map(); this.n = 0; }
  async get(k) { const v = this.m.get(k); return v ? { etag: v.etag, uploaded: v.at, body: v.body, json: async () => JSON.parse(v.body), text: async () => v.body, arrayBuffer: async () => new TextEncoder().encode(v.body).buffer } : null; }
  async put(k, body, o = {}) {
    const cur = this.m.get(k);
    if (o.onlyIf?.etagDoesNotMatch === '*' && cur) return null;
    if (o.onlyIf?.etagMatches && (!cur || cur.etag !== o.onlyIf.etagMatches)) return null;
    this.m.set(k, { body: typeof body === 'string' ? body : new TextDecoder().decode(body), etag: `e${++this.n}`, at: new Date() });
    return { etag: `e${this.n}` };
  }
  async delete(k) { for (const x of [].concat(k)) this.m.delete(x); }
  async list({ prefix = '', limit = 1000 } = {}) { return { objects: [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((key) => ({ key, uploaded: this.m.get(key).at })), truncated: false, delimitedPrefixes: [] }; }
}
const env = { DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'k', SITE_URL: 'https://rubiy.de', PAYPAL_CLIENT_ID: 'c', PAYPAL_SECRET: 's', PRINTIFY_API_KEY: 'p', PRINTIFY_SHOP_ID: '7', CONTACT_EMAIL: 'shop@example.com', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
let ip = 1;
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, init), env);
const post = (path, data, cookie = '', from = `10.0.0.${ip}`) => req(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de', cookie, 'cf-connecting-ip': from } });
const exp = Math.floor(Date.now() / 1000) + 3600;
const adminCookie = `rb_admin=${exp}.${await sign(env, 'admin', 'session', exp)}; rb_admin_lang=id`;
const admin = (path, data) => req(path, data ? { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://rubiy.de', cookie: adminCookie } } : { headers: { cookie: adminCookie } });
const doc = (k) => JSON.parse(env.DATA.m.get(k).body);
const cents = (v) => Math.round(Number(v) * 100);

const pp = { orders: new Map(), n: 0, email: 'buyer@example.com' };
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url), method = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : {};
  if (url.pathname === '/v1/oauth2/token') return json({ access_token: 'T', expires_in: 3600 });
  if (url.pathname === '/v1/notifications/verify-webhook-signature') return json({ verification_status: 'SUCCESS' });
  if (url.pathname === '/v2/checkout/orders' && method === 'POST') { const id = `PPX${++pp.n}`; pp.orders.set(id, { id, status: 'APPROVED', unit: body.purchase_units[0] }); return json({ id, status: 'CREATED', links: [] }, 201); }
  const m = url.pathname.match(/^\/v2\/checkout\/orders\/(\w+)(\/capture)?$/), o = m && pp.orders.get(m[1]);
  if (!o) throw new Error(`unexpected network call: ${method} ${url}`);
  const view = (x = {}) => ({ id: o.id, status: o.status, payer: { email_address: pp.email, name: { given_name: 'Erika', surname: 'Muster' } }, purchase_units: [{ custom_id: o.unit.custom_id, amount: o.unit.amount, shipping: { name: { full_name: 'Erika Muster' }, address: { country_code: 'DE', address_line_1: 'Weg 1', admin_area_2: 'Berlin', postal_code: '10115' } }, ...x }] });
  if (m[2]) { o.status = 'COMPLETED'; return json(view({ payments: { captures: [{ id: `CAP${o.id}`, status: 'COMPLETED', amount: o.unit.amount, seller_receivable_breakdown: { paypal_fee: { value: '1.20' }, net_amount: { value: '10.00' } } }] } }), 201); }
  return json(view());
};

await env.DATA.put('rates/current.json', JSON.stringify({ usd: 1.07, vat: { DE: 0.19, FR: 0.2 }, date: '2026-12-28' }));
await env.DATA.put('catalog/current.json', JSON.stringify({ built: '2026-12-28', lines: { 'tasse:441': { title: 'Mug', brand: 'G', text: ['Ceramic'], handling: { value: 3 }, delivery: { DE: [3, 6] }, provider: { title: 'Maker', country: 'DE', city: 'Berlin' }, variants: [{ id: 62327, title: '11oz', cost: 520, ship: { DE: [450, 200], FR: [650, 200] } }] } } }));
const work = { id: 'moderne-90', gallery: 'moderne', token: 90, w: 1600, h: 1600, mw: 6400, mh: 6400, orient: 'S', created: '2026-12-20', title: { de: 'Probe', en: 'Test', fr: 'Essai' }, story: { de: 'T.', en: 'T.', fr: 'T.' } };
await env.DATA.put('works/moderne-90.json', JSON.stringify(work));
await env.DATA.put('index.json', JSON.stringify({ works: [work] }));
await env.DATA.put('config/paypal-webhook-live.json', JSON.stringify({ id: 'WH1' }));
await env.DATA.put('config/impressum.json', JSON.stringify({ operator: 'Rubiy Test', street: 'Weg 2', zip: '10115', city: 'Berlin', country: 'Deutschland', email: 'shop@example.com' }));

const KEY = 'a'.repeat(64), KEY2 = 'b'.repeat(64);
const form = { name: 'Ana Partner', company: '', country: 'DE', web: 'ana.example', about: 'Blog über Kunst', paypal: 'pay@ana.example', email: 'Ana@Example.com', key: KEY, code: 'ana2026', agree: true, lang: 'de' };
const cart = [{ work: 'moderne-90', line: 'tasse', variant: 62327, qty: 2 }];
const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0];
let pid, session;
const buy = async (ref, email = 'buyer@example.com') => {
  pp.email = email;
  const r = await (await post('/api/checkout', { cart, country: 'DE', lang: 'de', ref })).json();
  assert.equal((await post('/api/checkout/capture', { paypal: r.paypal })).status, 200);
  return r.id;
};
const refund = (id, amount) => req('/api/paypal/webhook', { method: 'POST', body: JSON.stringify({ id: `EV${Math.random()}`, event_type: 'PAYMENT.CAPTURE.REFUNDED', resource: { id: `RF${Math.random()}`, custom_id: id, amount: { value: amount.toFixed(2) } } }) });

test('partner pages: every language, complete, with real examples and no cost figures', async () => {
  for (const l of LANGS) {
    const p = l === 'de' ? '' : `/${l}`;
    for (const path of ['/partner', '/partner/bedingungen', '/partner/konto']) {
      const r = await req(`${p}${path}`), html = (await r.text()).replace(/<script type="application\/json"[\s\S]*?<\/script>/g, '');
      assert.equal(r.status, 200, `${l} ${path}`);
      assert.doesNotMatch(html, /undefined|\{[rdhmcatuna]\}|\[object/, `${l} ${path} has no missing text`);
    }
    assert.match(await (await req(`${p}/partner`)).text(), /15|١٥/, `${l}: the rate`);
  }
  const html = await (await req('/partner')).text();
  const q = quote({ cost: 520, ship: 450, country: 'DE', origin: 'DE' }, { usd: 1.07, vat: { DE: 0.19 } }, settings(env));
  assert.ok(html.includes(new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(q.item)), 'the example shows the shop price');
  for (const secret of [q.margin, q.printify, leftOver(q)]) assert.ok(!html.includes(String(secret).replace('.', ',')), 'no cost or margin on the page');
  assert.match(await (await req('/sitemap.xml')).text(), /rubiy\.de\/partner</);
  assert.match(await (await req('/robots.txt')).text(), /Disallow: \/partner\/konto/);
  assert.match(await (await req('/')).text(), /href="\/partner"/, 'the footer leads there');
});

test('partner texts: every language has every text with the same placeholders', async () => {
  const { pt } = await import('../src/partner-text.js');
  const holes = (v) => (String(v).match(/\{\/?\w+\}/g) || []).sort().join(',');
  const walk = (a, b, path) => {
    if (typeof a === 'string') { assert.equal(typeof b, 'string', path); assert.ok(b.trim(), path); assert.equal(holes(b), holes(a), path); return; }
    assert.deepEqual(Object.keys(b), Object.keys(a), path);
    for (const k of Object.keys(a)) walk(a[k], b[k], `${path}.${k}`);
  };
  for (const l of LANGS) walk(pt('en'), pt(l), l);
});

test('application: checked, stored without the password, waits for the owner', async () => {
  for (const [bad, error] of [[{ name: '' }, 'INPUT'], [{ email: 'x' }, 'INPUT'], [{ paypal: '' }, 'INPUT'], [{ key: 'short' }, 'PW'], [{ agree: false }, 'TERMS'], [{ code: 'ab' }, 'CODE'], [{ code: 'rubiy' }, 'CODE'], [{ web: 'javascript:alert(1)' }, 'INPUT']]) {
    ip += 1;
    const r = await post('/api/partner/daftar', { ...form, email: 'other@example.com', ...bad });
    assert.equal((await r.json()).error, error, JSON.stringify(bad));
  }
  assert.deepEqual(await (await post('/api/partner/daftar', { ...form, fax: 'x' })).json(), { ok: true });
  assert.equal((await env.DATA.list({ prefix: 'partners/p/' })).objects.length, 0, 'nothing stored so far');
  ip += 1;
  const r = await post('/api/partner/daftar', form);
  assert.equal(r.status, 200, await r.clone().text());
  session = cookieOf(r);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  const [{ key }] = (await env.DATA.list({ prefix: 'partners/p/' })).objects;
  const p = doc(key);
  pid = p.id;
  assert.equal(p.status, 'pending'); assert.equal(p.code, 'ANA2026'); assert.equal(p.email, 'ana@example.com'); assert.equal(p.web, 'https://ana.example/');
  assert.ok(!env.DATA.m.get(key).body.includes(KEY), 'the key from the browser is not stored');
  ip += 1;
  assert.equal((await (await post('/api/partner/daftar', { ...form, code: '' })).json()).error, 'EMAIL', 'one account per address');
  assert.equal((await (await post('/api/partner/daftar', { ...form, email: 'second@example.com' })).json()).error, 'CODE', 'a code is given once');
  assert.equal((await post('/api/partner/klik', { code: 'ANA2026', first: true })).status, 404, 'no credit before the approval');
  const own = await (await req('/partner/konto', { headers: { cookie: session } })).text();
  assert.match(own, /Bewerbung ist eingegangen/); assert.doesNotMatch(own, /\?ref=/);
  assert.match(await (await admin('/admin')).text(), /Mitra<\/span><em class="badge">1<\/em>/, 'the owner sees that someone waits');
});

test('sign-in: wrong password refused, five tries lock only partners, not the owner', async () => {
  ip += 1;
  const from = `10.1.0.${ip}`;
  assert.equal((await post('/api/partner/masuk', { email: form.email, key: KEY }, '', from)).status, 200);
  for (let i = 0; i < 5; i += 1) assert.equal((await post('/api/partner/masuk', { email: form.email, key: KEY2 }, '', from)).status, 401);
  assert.equal((await post('/api/partner/masuk', { email: form.email, key: KEY }, '', from)).status, 429);
  assert.equal((await env.DATA.list({ prefix: 'auth/fail/' })).objects.filter((o) => !/fail\/partner(-new)?\//.test(o.key)).length, 0, 'the owner’s counter is untouched');
  assert.match(await (await req('/partner/konto', { headers: { cookie: session.replace(/.$/, (c) => (c === '0' ? '1' : '0')) } })).text(), /data-partner-login/, 'a changed cookie is no session');
  assert.equal((await post('/api/partner/profil', { name: 'X', paypal: 'x@x.xx' })).status, 401);
});

test('approval in /admin, then a sale through the link earns 15% of the product price', async () => {
  let html = await (await admin(`/admin/mitra/${pid}`)).text();
  assert.match(html, /Setujui/); assert.match(html, /Ana Partner/);
  assert.equal((await admin(`/admin/mitra/${pid}`, { action: 'active' })).status, 303);
  html = await (await admin(`/admin/mitra/${pid}`)).text();
  assert.match(html, /mailto:ana@example\.com\?subject=Willkommen/);
  assert.doesNotMatch(await (await admin('/admin')).text(), /Mitra<\/span><em/);
  const k = await (await post('/api/partner/klik', { code: 'ana2026', first: true, lang: 'id' })).json();
  assert.equal(k.code, 'ANA2026'); assert.match(k.ask, /ANA2026.*30 hari/);
  assert.ok(!('id' in k) && !('rate' in k), 'the visitor’s browser learns nothing about the partner’s terms');
  const q = await (await post('/api/quote', { cart, country: 'DE', lang: 'de', ref: 'ana2026' })).json();
  assert.equal(q.partner.by, 'Empfohlen von ANA2026');
  assert.deepEqual(Object.keys(q.partner), ['code', 'by', 'drop']);
  assert.equal(q.total, (await (await post('/api/quote', { cart, country: 'DE', lang: 'de' })).json()).total, 'the price is the same with and without a partner');
  const id = await buy('ANA2026');
  const o = doc(`orders/${id}.json`), item = o.items[0];
  assert.equal(o.partner.base, Math.round((item.unit - item.ship) * 200) / 100, 'the product price without shipping');
  assert.equal(o.partner.amount, Math.floor(o.partner.base * 15 + 1e-9) / 100);
  const l = doc(`ledger/${pid}.json`);
  assert.equal(l.entries[id].net, o.partner.amount);
  assert.equal(Date.parse(l.entries[id].due) - Date.parse(l.entries[id].at), DEFAULTS.holdDays * 86400_000);
  assert.equal(balance(l).ready, 0); assert.equal(balance(l).wait, o.partner.amount);
  const own = await (await req('/partner/konto', { headers: { cookie: session } })).text();
  assert.match(own, /V-0001/); assert.match(own, /rubiy\.de\/\?ref=ANA2026/);
  for (const secret of [id, 'buyer@example.com', 'Erika', 'Muster', 'Berlin']) assert.ok(!own.includes(secret), `a partner never sees ${secret}`);
  assert.equal(doc(`orders/${await buy('NOBODY99')}.json`).partner, undefined, 'an unknown code changes nothing');
  assert.equal(doc(`orders/${await buy(undefined)}.json`).partner, undefined);
});

test('refunds lower or cancel the commission; own purchases earn nothing; a withdrawal holds it', async () => {
  const a = await buy('ANA2026'), full = doc(`orders/${a}.json`);
  await refund(a, full.total / 2);
  let e = doc(`ledger/${pid}.json`).entries[a];
  assert.ok(Math.abs(e.net - full.partner.amount / 2) <= 0.01, 'half refunded, half the commission');
  await refund(a, full.total - Math.round(full.total * 50) / 100);
  e = doc(`ledger/${pid}.json`).entries[a];
  assert.equal(e.net, 0); assert.equal(balance(doc(`ledger/${pid}.json`)).rows.find((r) => r.id === a).state, 'back');
  const b = await buy('ANA2026', 'PAY@ana.example');
  assert.equal(doc(`ledger/${pid}.json`).entries[b].self, true); assert.equal(doc(`orders/${b}.json`).partner.amount, 0);
  const c = await buy('ANA2026');
  await post('/api/widerruf', { name: 'E', order: c, email: 'buyer@example.com', scope: 'all', lang: 'de' });
  const later = balance(doc(`ledger/${pid}.json`), Date.now() + 40 * 86400_000);
  assert.equal(later.rows.find((r) => r.id === c).state, 'hold');
  await admin(`/admin/mitra/${pid}`, { action: 'release', order: c });
  assert.equal(balance(doc(`ledger/${pid}.json`), Date.now() + 40 * 86400_000).rows.find((r) => r.id === c).state, 'ready');
  // the hourly check may write the same order again and again: nothing is counted twice, the owner's release stays
  const before = JSON.stringify(doc(`ledger/${pid}.json`).entries);
  await book(env, doc(`orders/${c}.json`));
  assert.equal(JSON.stringify(doc(`ledger/${pid}.json`).entries), before);
});

test('payout: only what is free, exactly once, with a statement; a later refund is taken off the next one', async () => {
  assert.equal((await recordPayout(env, pid, { seen: 0, amount: 5, tx: 'T' })).error, 'CHANGED', 'nothing is free yet');
  const l = doc(`ledger/${pid}.json`);
  for (const e of Object.values(l.entries)) e.due = '2026-01-01T00:00:00.000Z';
  await env.DATA.put(`ledger/${pid}.json`, JSON.stringify(l));
  const free = balance(l).ready;
  assert.ok(free > 0);
  assert.match(await (await admin(`/admin/mitra/${pid}`)).text(), /name="amount" value="[\d.]+"/);
  assert.match((await admin(`/admin/mitra/${pid}`, { action: 'payout', seen: 0, amount: free + 1, tx: 'TX123456' })).headers.get('location'), /payChanged/);
  const [x, y] = await Promise.all([0, 1].map(() => admin(`/admin/mitra/${pid}`, { action: 'payout', seen: 0, amount: free, tx: 'TX123456' })));
  assert.deepEqual([x, y].map((r) => /paySaved/.test(r.headers.get('location'))).sort(), [false, true], 'pressed twice, recorded once');
  const after = doc(`ledger/${pid}.json`);
  assert.equal(after.payouts.length, 1); assert.equal(after.payouts[0].total, free); assert.equal(after.payouts[0].to, 'pay@ana.example');
  assert.equal(balance(after).ready, 0); assert.equal(balance(after).paid, free);
  const no = after.payouts[0].no;
  const st = await (await req(`/partner/abrechnung/${no}`, { headers: { cookie: session } })).text();
  assert.match(st, /Provisionsabrechnung/); assert.match(st, /V-0001/); assert.doesNotMatch(st, /RB-\d{6}/);
  assert.equal((await req(`/partner/abrechnung/${no}`)).status, 404, 'only for the partner');
  assert.equal((await admin(`/admin/mitra/${pid}/${no}`)).status, 200);
  const paid = after.payouts[0].lines[0];
  await refund(paid.order, doc(`orders/${paid.order}.json`).total);
  assert.equal(balance(doc(`ledger/${pid}.json`)).ready, -paid.amount, 'refunded after the payout: owed back');
  await buy('ANA2026');
  const b = balance(doc(`ledger/${pid}.json`), Date.now() + 40 * 86400_000);
  assert.equal(cents(b.ready), 0, 'the next commission settles it first');
});

test('commission never takes an order below its cost', () => {
  const rates = { usd: 1.07, vat: { DE: 0.19 }, pricing: null };
  const catalog = { lines: { 'tasse:441': { provider: { country: 'DE' }, variants: [{ id: 1, title: '11oz', cost: 520, ship: { DE: [450, 200] } }] } } };
  for (const mult of [1.5, 2, 4, 10]) for (const vatDue of [false, true]) {
    const r = { ...rates, pricing: { mult } }, q = quote({ cost: 520, ship: 450, country: 'DE', origin: 'DE', group: 'goods' }, r, settings(env, { mult }));
    for (const rate of [0.15, 0.5, 0.95]) {
      const c = commission(env, [{ line: 'tasse', bp: 441, variant: 1, unit: q.total, ship: q.shipping, qty: 3 }], { catalog, rates: r, country: 'DE', rate, floor: 0.05, vatDue });
      const left = leftOver(q, vatDue) * 3 - c.amount;
      assert.ok(left >= 0.05 * q.item * 3 - 0.02 || c.amount === 0, `factor ${mult}, rate ${rate}: ${left.toFixed(2)} left`);
      if (rate === 0.15 && mult >= 2) assert.equal(c.amount, Math.floor(q.item * 45 + 1e-6) / 100, 'the full 15% fits');
    }
  }
});

test('settings: saved from /admin inside their limits, wrong ones refused', async () => {
  assert.deepEqual(partnerSettings(null), partnerSettings({}));
  assert.match((await admin('/admin/mitra', { action: 'settings', open: '1', rate: '80', hold: '30', ref: '30', floor: '5' })).headers.get('location'), /m=bad/);
  assert.match((await admin('/admin/mitra', { action: 'settings', rate: '12,5', hold: '14', ref: '20', floor: '5' })).headers.get('location'), /m=saved/);
  assert.deepEqual(partnerSettings(doc('config/partner.json')), { affiliate: { open: false, rate: 0.125 }, shop: DEFAULTS.shop, holdDays: 14, refDays: 20, floor: 0.05 });
  assert.equal((await admin('/admin/mitra')).status, 200);
  assert.equal((await req('/admin/mitra')).headers.get('set-cookie'), null);
  assert.doesNotMatch(await (await req(`/admin/mitra/${pid}`)).text(), /ana@example/, 'without the owner’s session only the sign-in page');
});

test('new password: one-time link from the owner; older sessions end', async () => {
  const html = await (await admin(`/admin/mitra/${pid}`, { action: 'reset' })).text();
  const link = html.match(/https:\/\/rubiy\.de(\/partner\/passwort\?[^<"]+)<\/code>/)[1].replace(/&amp;/g, '&');
  const page = await (await req(link)).text();
  assert.match(page, /data-partner-reset/);
  const u = new URL(link, 'https://rubiy.de'), send = () => post('/api/partner/sandi', { p: u.searchParams.get('p'), e: u.searchParams.get('e'), s: u.searchParams.get('s'), next: KEY2 });
  const r = await send();
  assert.equal(r.status, 200);
  assert.equal((await send()).status, 403, 'used once');
  assert.equal((await req(link)).status, 403);
  assert.match(await (await req('/partner/konto', { headers: { cookie: session } })).text(), /data-partner-login/, 'the old session is over');
  session = cookieOf(r);
  const save = (d) => post('/api/partner/profil', { name: 'Ana P.', company: 'Ana GmbH', web: '', paypal: 'pay@ana.example', ...d }, session, '10.9.9.9');
  assert.equal((await save({})).status, 200);
  assert.equal((await save({ paypal: 'new@ana.example' })).status, 401, 'a new payout address needs the password');
  assert.equal((await save({ paypal: 'new@ana.example', key: KEY2 })).status, 200);
  assert.equal(doc(`partners/p/${pid}.json`).paypal, 'new@ana.example');
});

test('a partner on hold earns nothing new; one with sales cannot be deleted, one without can', async () => {
  await admin(`/admin/mitra/${pid}`, { action: 'blocked' });
  assert.equal(doc(`orders/${await buy('ANA2026')}.json`).partner, undefined);
  assert.match((await admin(`/admin/mitra/${pid}`, { action: 'delete' })).headers.get('location'), /m=bad/);
  await env.DATA.put('config/partner.json', JSON.stringify({ affiliate: { open: true } }));
  const { remember } = await import('../src/store.js');
  remember('config/partner.json', { affiliate: { open: true } });
  ip += 1;
  assert.equal((await post('/api/partner/daftar', { ...form, email: 'b@example.com', code: '', name: 'Bo Ü' })).status, 200);
  const b = (await env.DATA.list({ prefix: 'partners/p/' })).objects.map((o) => doc(o.key)).find((p) => p.email === 'b@example.com');
  assert.match(b.code, /^BOU[A-Z0-9]{3}$/);
  assert.match((await admin(`/admin/mitra/${b.id}`, { action: 'delete' })).headers.get('location'), /m=gone/);
  assert.equal([...env.DATA.m.values()].filter((v) => v.body.includes('b@example.com')).length, 0, 'nothing of them is left');
});
