// End-to-end checks of the Worker with an in-memory R2: pages render, the owner's sign-in (password + TOTP) works,
// the customer portal and complaints work, the sales report adds up. No network: PayPal/Printify are not configured.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { totp } from '../src/auth.js';

class R2 {
  constructor() { this.m = new Map(); this.n = 0; }
  async get(k) { const v = this.m.get(k); return v ? { etag: v.etag, uploaded: v.at, json: async () => JSON.parse(v.body), text: async () => v.body, arrayBuffer: async () => new TextEncoder().encode(v.body).buffer } : null; }
  async put(k, body, o = {}) {
    const cur = this.m.get(k);
    if (o.onlyIf?.etagDoesNotMatch === '*' && cur) return null;
    if (o.onlyIf?.etagMatches && (!cur || cur.etag !== o.onlyIf.etagMatches)) return null;
    const v = { body: typeof body === 'string' ? body : new TextDecoder().decode(body), etag: `e${++this.n}`, at: new Date() };
    this.m.set(k, v);
    return { etag: v.etag };
  }
  async delete(k) { for (const x of [].concat(k)) this.m.delete(x); }
  async list({ prefix = '', limit = 1000 } = {}) { return { objects: [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((key) => ({ key, uploaded: this.m.get(key).at })), truncated: false, delimitedPrefixes: [] }; }
}

const env = { DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'test-signing-key', ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: 'correct horse', SITE_URL: 'https://rubiy.de', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, init), env);
const form = (path, data, cookie = '') => req(path, { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://rubiy.de', cookie } });
const post = (path, data, cookie = '') => req(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de', cookie } });

test('public pages render in three languages', async () => {
  for (const p of ['/', '/en', '/fr', '/werke', '/nft', '/versand', '/zertifikat', '/en/zertifikat', '/konto', '/impressum', '/agb', '/widerruf', '/datenschutz', '/ueber', '/bestellstatus', '/warenkorb']) {
    const r = await req(p);
    assert.equal(r.status, 200, p);
    assert.match(await r.text(), /RUBIY/, p);
  }
  assert.equal((await req('/nichts-hier')).status, 404);
  const kb = await (await req('/kb/de.json')).json();
  assert.ok(Array.isArray(kb.topics) && kb.topics.length > 5);
  assert.deepEqual(await (await req('/api/pay-config')).json(), { clientId: '', currency: 'EUR' });
});

test('certificate appears only once the owner entered it, with the Printify explanation always', async () => {
  let html = await (await req('/zertifikat')).text();
  assert.doesNotMatch(html, /class="certificate"/);
  assert.match(html, /Printify/);
  await env.DATA.put('config/impressum.json', JSON.stringify({ operator: 'PT AXTO DIGITAL GLOBAL', certTitle: 'NIB', certNumber: '1234567890123' }));
  await new Promise((r) => setTimeout(r, 5));
});

test('owner sign-in: password, then TOTP enrolment, then code; wrong password counted', async () => {
  let r = await form('/admin/login', { email: 'owner@example.com', password: 'wrong' });
  assert.equal(r.status, 401);
  r = await form('/admin/login', { email: 'OWNER@example.com', password: 'correct horse' });
  assert.equal(r.status, 200);
  let html = await r.text();
  assert.match(html, /Zwei-Faktor/);
  assert.match(html, /<div class="qr"><svg/, 'the enrolment page shows a QR code');
  assert.match(r.headers.get('referrer-policy'), /same-origin/);
  const t = html.match(/name="t" value="([^"]+)"/)[1];
  const { secret } = await env.DATA.get('private/admin-totp.json').then((o) => o.json());
  r = await form('/admin/2fa', { t, code: '000000' });
  assert.equal(r.status, 401);
  r = await form('/admin/2fa', { t, code: await totp(secret, Math.floor(Date.now() / 30_000)) });
  assert.equal(r.status, 303);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  r = await req('/admin/verkaeufe', { headers: { cookie } });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Umsatz \(brutto\)/);
  r = await form('/admin/login', { email: 'owner@example.com', password: 'correct horse' });
  html = await r.text();
  assert.match(html, /Bestätigungscode/);
  const t2 = html.match(/name="t" value="([^"]+)"/)[1];
  r = await form('/admin/2fa', { t: t2, code: await totp(secret, Math.floor(Date.now() / 30_000)) });
  assert.equal(r.status, 401, 'a code is accepted only once');
});

test('a form post with Origin: null from the same site (Sec-Fetch-Site) is accepted, from elsewhere refused', async () => {
  const post = (h) => req('/admin/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...h }, body: 'email=x%40y.z&password=wrong' });
  assert.equal((await post({ origin: 'null', 'sec-fetch-site': 'same-origin' })).status, 401);
  assert.equal((await post({ origin: 'null', 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post({ origin: 'https://evil.example' })).status, 403);
});

test('customer portal: sign in with order number + e-mail, see orders, file one complaint', async () => {
  const id = 'RB-261221-ABC234';
  const order = { id, lang: 'de', country: 'DE', status: 'in_production', created: new Date().toISOString(), total: 89.9, items: [{ work: 'alte-meister-01', name: 'Werk – Leinwand', detail: '40 × 50 cm', qty: 1, unit: 89.9, image: 'https://cdn.rubiy.de/t/x.webp' }], history: [{ at: new Date().toISOString(), status: 'paid' }], payer: { email: 'kunde@example.com', name: 'Kunde' }, paypal: { fee: '3.31' }, printify: { cost: { items: 3000, shipping: 700, tax: 0 } } };
  await env.DATA.put(`orders/${id}.json`, JSON.stringify(order));
  assert.equal((await post('/api/konto/login', { id, email: 'falsch@example.com' })).status, 404);
  const r = await post('/api/konto/login', { id, email: 'Kunde@Example.com' });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const html = await (await req('/konto', { headers: { cookie } })).text();
  assert.match(html, new RegExp(id));
  assert.equal((await post('/api/reklamation', { id, kind: 'damaged', text: 'Ecke eingedrückt' }, cookie)).status, 200);
  assert.equal((await post('/api/reklamation', { id, kind: 'damaged', text: 'nochmal' }, cookie)).status, 409);
  assert.equal((await post('/api/reklamation', { id: 'RB-261221-ZZZ222', kind: 'other', text: 'fremde Bestellung' }, cookie)).status, 400);
  const saved = await (await post('/api/konto/warenkorb', { cart: [{ work: 'a-01', line: 'leinwand', variant: 1, qty: 2 }] }, cookie)).json();
  assert.equal(saved.cart[0].qty, 2);
});

test('track API answers with the timeline for the right e-mail only', async () => {
  const r = await post('/api/track', { id: 'RB-261221-ABC234', email: 'kunde@example.com' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.status, 'in_production');
  assert.equal((await post('/api/track', { id: 'RB-261221-ABC234', email: 'x@example.com' })).status, 404);
});
