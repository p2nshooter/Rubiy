// Brand shops (white label) from the application to the sale and the refund, without network and without money: the real Worker with
// an in-memory R2 and a fake PayPal. Covered: application → approval → fee (exactly once) → open shop under its own name → sale,
// share and floor → look only after the owner's yes → what a shop must never show or reach → closing → refund of the fee.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { sign } from '../src/util.js';
import { LANGS } from '../src/langs.js';
import { quoteOf } from '../src/catalog.js';
import { leftOver } from '../src/pricing.js';
import { shopProfit } from '../src/brand-partner.js';
import { NAME, SLUG, TAKEN, dress, keep, renamed, slugOf, tones } from '../src/brand.js';
import { bt } from '../src/brand-text.js';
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
const env = { DATA: new R2(), ART: new R2(), BACKUP: new R2(), SIGNING_KEY: 'k', SITE_URL: 'https://rubiy.de', CDN_URL: 'https://cdn.rubiy.de', PAYPAL_CLIENT_ID: 'c', PAYPAL_SECRET: 's', PRINTIFY_API_KEY: 'p', PRINTIFY_SHOP_ID: '7', CONTACT_EMAIL: 'shop@example.com', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
const at = (host, path, init = {}) => worker.fetch(new Request(`https://${host}${path}`, init), env);
const req = (path, init) => at('rubiy.de', path, init);
const post = (path, data, cookie = '', host = 'rubiy.de', ip = '10.1.0.1') => at(host, path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: `https://${host}`, cookie, 'cf-connecting-ip': ip } });
const exp = Math.floor(Date.now() / 1000) + 3600;
const adminCookie = `rb_admin=${exp}.${await sign(env, 'admin', 'session', exp)}; rb_admin_lang=id`;
const admin = (path, data) => req(path, data ? { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://rubiy.de', cookie: adminCookie } } : { headers: { cookie: adminCookie } });
const doc = (k) => JSON.parse(env.DATA.m.get(k).body);
const keys = (p) => [...env.DATA.m.keys()].filter((k) => k.startsWith(p));

const pp = { orders: new Map(), n: 0, captures: 0 };
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url), method = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : {};
  if (url.pathname === '/v1/oauth2/token') return json({ access_token: 'T', expires_in: 3600 });
  if (url.pathname === '/v1/notifications/verify-webhook-signature') return json({ verification_status: 'SUCCESS' });
  if (url.pathname === '/v2/checkout/orders' && method === 'POST') {
    const id = `PPX${++pp.n}`;
    pp.orders.set(id, { id, status: 'APPROVED', unit: body.purchase_units[0], ctx: body.payment_source?.paypal?.experience_context });
    return json({ id, status: 'PAYER_ACTION_REQUIRED', links: [{ rel: 'payer-action', href: `https://www.paypal.com/checkoutnow?token=${id}` }] }, 201);
  }
  const m = url.pathname.match(/^\/v2\/checkout\/orders\/(\w+)(\/capture)?$/), o = m && pp.orders.get(m[1]);
  if (!o) throw new Error(`unexpected network call: ${method} ${url}`);
  const view = (x = {}) => ({ id: o.id, status: o.status, payer: { email_address: 'buyer@example.com', name: { given_name: 'Erika', surname: 'Muster' } }, purchase_units: [{ custom_id: o.unit.custom_id, amount: o.unit.amount, shipping: { name: { full_name: 'Erika Muster' }, address: { country_code: 'DE', address_line_1: 'Weg 1', admin_area_2: 'Berlin', postal_code: '10115' } }, ...(o.status === 'COMPLETED' ? { payments: o.payments } : {}), ...x }] });
  if (m[2]) {
    if (o.status !== 'COMPLETED') { pp.captures += 1; o.status = 'COMPLETED'; o.payments = { captures: [{ id: `CAP${o.id}`, status: 'COMPLETED', amount: o.unit.amount, seller_receivable_breakdown: { paypal_fee: { value: '1.20' }, net_amount: { value: '10.00' } } }] }; }
    return json(view(), 201);
  }
  return json(view());
};

const rates = { usd: 1.07, vat: { DE: 0.19, FR: 0.2 }, date: '2026-12-28' };
const catalog = { built: '2026-12-28', lines: { 'tasse:441': { title: 'Mug', brand: 'G', text: ['Ceramic'], handling: { value: 3 }, delivery: { DE: [3, 6] }, provider: { title: 'Maker', country: 'DE', city: 'Berlin' }, variants: [{ id: 62327, title: '11oz', cost: 520, ship: { DE: [450, 200], FR: [650, 200] } }] } } };
await env.DATA.put('rates/current.json', JSON.stringify(rates));
await env.DATA.put('catalog/current.json', JSON.stringify(catalog));
const work = { id: 'moderne-90', gallery: 'moderne', token: 90, w: 1600, h: 1600, mw: 6400, mh: 6400, orient: 'S', created: '2026-12-20', title: { de: 'Probe', en: 'Test', fr: 'Essai' }, story: { de: 'T.', en: 'T.', fr: 'T.' } };
const later = { ...work, id: 'moderne-91', token: 91, created: '2026-12-29' };
for (const w of [work, later]) await env.DATA.put(`works/${w.id}.json`, JSON.stringify(w));
await env.DATA.put('index.json', JSON.stringify({ works: [work, later] }));
await env.DATA.put('brand/pictures.json', JSON.stringify({ v: 1, until: '2026-12-25', skip: [] }));
await env.DATA.put('config/paypal-webhook-live.json', JSON.stringify({ id: 'WH1' }));
await env.DATA.put('config/impressum.json', JSON.stringify({ operator: 'Rubiy Test', street: 'Weg 2', zip: '10115', city: 'Berlin', country: 'Deutschland', email: 'shop@example.com' }));

const KEY = 'a'.repeat(64), KEY2 = 'b'.repeat(64);
const form = { pkg: 'maison', brand: 'Aurora Art', slug: 'aurora-art', street: 'Straße 1', zip: '20095', city: 'Hamburg', vat: '', name: 'Ana Partner', company: 'Ana GmbH', country: 'DE', web: '', about: 'Instagram', paypal: 'pay@ana.example', email: 'ana@example.com', key: KEY, agree: true, lang: 'en' };
const HOST = 'aurora-art.rubiy.de', cart = [{ work: 'moderne-90', line: 'tasse', variant: 62327, qty: 2 }];
const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0];
let pid, session;
const event = (event_type, resource) => req('/api/paypal/webhook', { method: 'POST', body: JSON.stringify({ id: `EV${Math.random()}`, event_type, resource }) });
const shop = () => doc(`partners/p/${pid}.json`).shop;

test('names, addresses, colours', () => {
  for (const s of ['ana', 'a1', 'mein-shop', 'x'.repeat(30)]) assert.equal(SLUG.test(s), s.length > 2, s);
  for (const s of ['-ana', 'ana-', 'Ana', 'a.b', 'ana_b', 'x'.repeat(31)]) assert.equal(SLUG.test(s), false, s);
  for (const s of ['www', 'cdn', 'demo', 'admin', 'mail', 'paypal']) assert.ok(TAKEN.includes(s), s);
  for (const s of ['Aurora Art', 'Café Süß', 'アトリエ', 'متجر الفن', 'A&B Co.']) assert.ok(NAME.test(s), s);
  for (const s of ['A', '<b>x', 'a"b', '  x', 'x'.repeat(41)]) assert.equal(NAME.test(s), false, s);
  assert.equal(slugOf(env, 'rubiy.de'), ''); assert.equal(slugOf(env, 'x.rubiy.de'), 'x'); assert.equal(slugOf(env, 'evilrubiy.de'), '');
  for (const c of ['#000000', '#ffffff', '#123456', 'kaputt', '']) { const l = Number(tones(c).gold.match(/(\d+)%\)$/)[1]); assert.ok(l >= 55 && l <= 72, `${c} stays readable: ${l}`); }
});

test('settings: packages keep their limits, and saving one card never changes the other', async () => {
  const s = partnerSettings({ shop: { markup: 99, packages: { studio: { fee: -4, share: 7 } } } });
  assert.deepEqual([s.shop.markup, s.shop.packages.studio, s.shop.packages.maison], [5, { fee: 1, share: 0.9 }, DEFAULTS.shop.packages.maison]);
  const base = { action: 'shop-settings', open: '1', demo: '1', top: '150', 'studio-fee': '3000', 'studio-share': '45', 'maison-fee': '5000', 'maison-share': '70' };
  assert.match((await admin('/admin/mitra', base)).headers.get('location'), /m=saved/);
  assert.match((await admin('/admin/mitra', { action: 'settings', open: '1', rate: '15', hold: '30', ref: '30', floor: '5' })).headers.get('location'), /m=saved/);
  assert.equal(doc('config/partner.json').shop.packages.studio.share, 0.45);
  assert.equal(doc('config/partner.json').shop.markup, 2.5);
  assert.match((await admin('/admin/mitra', { ...base, 'maison-share': '99' })).headers.get('location'), /m=bad/);
  const page = await (await admin('/admin/mitra')).text();
  assert.ok(page.includes('Paket toko merek sendiri') && page.includes('value="45"'));
});

test('the offer page: every language, both packages, no cost figures', async () => {
  for (const l of LANGS) {
    const r = await req(`${l === 'de' ? '' : `/${l}`}/partner/white-label`, { headers: { 'user-agent': 'bot', 'cf-ipcountry': 'DE' } }), h = await r.text(), t = bt(l);
    assert.equal(r.status, 200, l);
    assert.ok(h.includes('data-shop-apply') && h.includes(t.pkTitle.replace(/&/g, '&amp;')), l);
    assert.ok(!/undefined|\[object|NaN|\{[a-z]\}/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), `${l}: a placeholder is left`);
    assert.match(h, /3[.,  \u202f]?000/, l);
  }
});

test('application: checked, address given once, nothing public before approval and payment', async () => {
  for (const [x, code] of [[{ brand: '<x>' }, 'BRAND'], [{ brand: 'Rubiy Outlet' }, 'BRAND'], [{ slug: 'admin' }, 'SLUG'], [{ slug: 'demo' }, 'SLUG'], [{ slug: 'a--b' }, 'SLUG'], [{ street: '' }, 'INPUT'], [{ pkg: 'gratis' }, 'INPUT'], [{ agree: false }, 'TERMS']]) assert.equal((await (await post('/api/partner/toko/daftar', { ...form, ...x })).json()).error, code, JSON.stringify(x));
  assert.equal(keys('partners/').length, 0, 'a refused application leaves nothing behind');
  const r = await post('/api/partner/toko/daftar', form);
  assert.equal(r.status, 200); session = cookieOf(r);
  pid = doc('partners/shop/aurora-art.json').id;
  assert.equal(shop().state, 'requested');
  assert.equal((await (await post('/api/partner/toko/daftar', { ...form, email: 'other@example.com', key: KEY2 }, '', 'rubiy.de', '10.1.0.2')).json()).error, 'SLUG', 'the address is taken');
  assert.equal(keys('partners/p/').length, 1); assert.equal(keys('partners/code/').length, 1);
  assert.equal((await at(HOST, '/')).status, 302, 'an unpaid shop does not exist');
  assert.equal((await post('/api/partner/toko/bayar', { lang: 'en' }, session)).status, 409, 'no payment before the approval');
  assert.match(await (await admin('/admin/mitra')).text(), /Aurora Art/);
  assert.equal(env.DATA.m.has(`partners/new/${pid}`), true);
});

test('approval, profit table before paying, fee booked exactly once, invoice', async () => {
  assert.match((await admin(`/admin/mitra/${pid}`, { action: 'shop-approve' })).headers.get('location'), /m=saved/);
  assert.deepEqual([shop().state, doc(`partners/p/${pid}.json`).status, env.DATA.m.has(`partners/new/${pid}`)], ['approved', 'active', false]);
  let area = await (await req('/en/partner/konto', { headers: { cookie: session } })).text();
  assert.ok(area.includes('data-shop-pay') && area.includes('$5,000') && area.includes(bt('en').a.table), 'fee and profits are shown first');
  assert.equal((await at(HOST, '/')).status, 302);
  const r = await (await post('/api/partner/toko/bayar', { lang: 'en' }, session)).json(), token = new URL(r.url).searchParams.get('token'), o = pp.orders.get(token);
  assert.deepEqual(o.unit.amount, { currency_code: 'USD', value: '5000.00' });
  assert.equal(o.unit.custom_id, `WL-${pid}`); assert.equal(o.ctx.shipping_preference, 'NO_SHIPPING');
  assert.match(await (await req('/en/partner/konto?bayar=1&token=WRONG', { headers: { cookie: session } })).text(), /not completed/);
  assert.equal(shop().state, 'approved');
  area = await (await req(`/en/partner/konto?bayar=1&token=${token}`, { headers: { cookie: session } })).text();
  assert.ok(area.includes('https://aurora-art.rubiy.de'), 'the shop is open');
  await req(`/en/partner/konto?bayar=1&token=${token}`, { headers: { cookie: session } });
  await event('CHECKOUT.ORDER.APPROVED', { id: token, purchase_units: [{ custom_id: `WL-${pid}` }] });
  await event('PAYMENT.CAPTURE.COMPLETED', { id: `CAP${token}`, custom_id: `WL-${pid}`, amount: { currency_code: 'USD', value: '5000.00' } });
  assert.equal(pp.captures, 1); assert.deepEqual([shop().state, shop().paid.usd], ['active', 5000]);
  assert.equal(shop().history, undefined);
  assert.equal(keys('invoices/').filter((k) => k.includes('WL-')).length, 1);
  const inv = await (await req('/en/partner/toko/rechnung', { headers: { cookie: session } })).text();
  assert.ok(/White label · Maison/.test(inv) && /5,000/.test(inv) && /Ana GmbH/.test(inv) && /Straße 1/.test(inv));
  assert.equal((await req('/en/partner/toko/rechnung')).status, 404, 'only for the partner');
});

test('the open shop: its own name everywhere, the seller named, no NFTs, no way into the main shop\'s private areas', async () => {
  for (const l of LANGS) {
    const p = l === 'de' ? '' : `/${l}`;
    for (const path of ['/', '/werke', '/galerie/moderne', '/werk/moderne-90', '/warenkorb', '/bestellstatus']) {
      const r = await at(HOST, `${p}${path === '/' && p ? '' : path}`, { headers: { 'user-agent': 'bot', 'cf-ipcountry': 'DE' } }), h = await r.text();
      assert.equal(r.status, 200, `${l} ${path}`);
      const seen = h.replace(/<span class="seller">[\s\S]*?<\/span>/, '').replace(/<p class="small muted">[^<]*Rubiy[^<]*<\/p>/, '').replace(/\/rubiy\.(css|js)/g, '').replace(/aurora-art\.rubiy\.de|cdn\.rubiy\.de/g, '');
      assert.ok(h.includes('Aurora Art'), `${l} ${path}: the brand`);
      assert.ok(!/rubiy/i.test(seen), `${l} ${path}: ${seen.match(/.{60}rubiy.{40}/i)?.[0]}`);
      assert.ok(!/\bNFT/.test(h), `${l} ${path}: ${h.match(/.{60}\bNFT.{40}/)?.[0]}`);
      assert.ok(!/\/(konto|partner|admin|nft|pruefen|zertifikat)["/?]/.test(h), `${l} ${path}: ${h.match(/.{40}\/(konto|partner|admin|nft|pruefen|zertifikat)["/?].{20}/)?.[0]}`);
      assert.ok(h.includes('class="seller"') && /class="seller">[^\n]*Rubiy/.test(h), `${l} ${path}: who sells`);
    }
    const legal = await (await at(HOST, `${p}/impressum`, { headers: { 'user-agent': 'bot' } })).text();
    assert.ok(legal.includes('Rubiy Test') && legal.includes('Aurora Art'), l);
    const kb = await (await at(HOST, `/kb/${l}.json`)).json();
    assert.ok(!/NFT|Rubiy|rubiy\.de(?!\/)/.test(JSON.stringify(kb.topics).replace(/aurora-art\.rubiy\.de/g, '')), `${l}: ${JSON.stringify(kb.topics).match(/.{40}(NFT|Rubiy).{30}/)?.[0]}`);
  }
  for (const path of ['/admin', '/konto/rechnung/moderne-90', '/nft', '/nft/moderne-90', '/partner', '/partner/konto', '/partner/white-label', '/pruefen', '/zertifikat', '/ueber', '/api/status', '/api/master/x.jpg']) assert.equal((await at(HOST, path, { headers: { 'user-agent': 'bot', cookie: adminCookie } })).status, 404, path);
  assert.equal((await post('/api/partner/masuk', { email: form.email, key: KEY }, '', HOST)).status, 404);
  assert.equal((await post('/api/konto/login', {}, '', HOST)).status, 404);
  assert.equal((await at(HOST, '/werk/moderne-91', { headers: { 'user-agent': 'bot' } })).status, 404, 'a work without neutral pictures waits');
  const home = await (await at(HOST, '/', { headers: { 'user-agent': 'bot' } })).text();
  assert.ok(home.includes('https://cdn.rubiy.de/n/w/moderne-90.webp') && !home.includes('moderne-91'));
  assert.match(await (await at(HOST, '/sitemap.xml')).text(), /https:\/\/aurora-art\.rubiy\.de\/werk\/moderne-90</);
  assert.equal((await at('unknown.rubiy.de', '/')).headers.get('location'), 'https://rubiy.de/');
  assert.equal((await at('a.b.rubiy.de', '/')).status, 302);
  const main = await (await req('/', { headers: { 'user-agent': 'bot' } })).text();
  assert.ok(main.includes('RUBIY') && main.includes('/nft') && main.includes('moderne-91') && !main.includes('Aurora'), 'the main shop stays as it is');
});

test('own prices, a sale, the share, and never less than the floor for the shop', async () => {
  assert.equal((await post('/api/partner/toko', { markup: 500, on: true }, session)).status, 422, 'above the limit');
  assert.equal((await post('/api/partner/toko', { markup: 20, on: true }, session)).status, 200);
  const price = async (host) => (await (await post('/api/quote', { cart, country: 'DE', lang: 'de' }, '', host)).json());
  const mine = await price(HOST), main = await price('rubiy.de');
  assert.ok(mine.products > main.products * 1.15 && mine.products < main.products * 1.25, `${main.products} → ${mine.products}`);
  assert.equal(mine.shipping, main.shipping, 'shipping is never raised');
  const o = await (await post('/api/checkout', { cart, country: 'DE', lang: 'de', ref: 'whoever' }, '', HOST)).json();
  assert.equal(pp.orders.get(o.paypal).ctx?.brand_name, 'Aurora Art');
  assert.equal((await post('/api/checkout/shipping', { paypal: o.paypal, id: o.id, country: 'FR' })).status, 409, 'priced only by the shop it was placed in');
  assert.equal((await post('/api/checkout/capture', { paypal: o.paypal }, '', HOST)).status, 200);
  const d = doc(`orders/${o.id}.json`);
  assert.deepEqual(d.brand, { id: pid, slug: 'aurora-art', name: 'Aurora Art' });
  assert.equal(d.partner.kind, 'shop'); assert.equal(d.partner.base, mine.products);
  const q0 = quoteOf(env, catalog, rates, 'DE', 'tasse', 441, 62327), q = quoteOf({ ...env, BRAND: { k: 1.2 } }, catalog, rates, 'DE', 'tasse', 441, 62327);
  const share = Math.floor(Math.min(0.7, leftOver(q0, false) / q0.item - 0.05) * 20 + 1e-9) / 20;
  assert.ok(Math.abs(d.partner.amount - 2 * (share * q0.item + leftOver(q, false) - leftOver(q0, false))) < 0.02, `${d.partner.amount}`);
  assert.ok(2 * leftOver(q, false) - d.partner.amount >= 2 * 0.05 * q0.item - 0.01, 'the floor stays with the shop');
  const led = doc(`ledger/${pid}.json`).entries[o.id];
  assert.equal(led.amount, d.partner.amount);
  const page = await (await at(HOST, `/bestellung/${o.id}?k=${await sign(env, 'order', o.id)}`)).text();
  assert.ok(page.includes('Aurora Art'));
  const bill = await (await at(HOST, `/bestellung/${o.id}/rechnung?k=${await sign(env, 'order', o.id)}`)).text();
  assert.ok(bill.includes('Rubiy Test') && bill.includes(bt('de').b.via.replace('{b}', 'Aurora Art')), 'the invoice names the real seller and the shop');
});

test('the maths at every price factor, country and tax mode: never below the floor', () => {
  for (const factor of [1.2, 2, 5, 12]) for (const country of ['DE', 'FR']) for (const vatDue of [false, true]) for (const k of [1, 1.5, 3]) for (const share of [0.5, 0.7, 0.9]) {
    const r = { ...rates, pricing: { factor } }, e = { ...env, BRAND: { k } };
    const q0 = quoteOf({ ...e, BRAND: null }, catalog, r, country, 'tasse', 441, 62327), q = quoteOf(e, catalog, r, country, 'tasse', 441, 62327);
    if (!q0) continue;
    const p = shopProfit(e, [{ line: 'tasse', bp: 441, variant: 62327, qty: 3 }], { catalog, rates: r, country, share, floor: 0.05, vatDue });
    assert.ok(p.amount >= 0 && p.share <= share);
    const left = 3 * leftOver(q, vatDue) - p.amount, least = Math.min(3 * leftOver(q0, vatDue), 3 * 0.05 * q0.item);
    assert.ok(left >= least - 0.02, `factor ${factor} ${country} vat ${vatDue} k ${k} share ${share}: ${left} < ${least}`);
  }
});

test('look: shown only after the owner has seen it; foreign logos and wrong files refused', async () => {
  const png = new Uint8Array(100); png.set([0x89, 0x50, 0x4e, 0x47]);
  const up = (body, cookie = session) => at('rubiy.de', '/api/partner/toko/logo', { method: 'POST', body, headers: { origin: 'https://rubiy.de', cookie, 'content-type': 'image/png' } });
  assert.equal((await up(new TextEncoder().encode(`<svg onload=alert(1)>${'x'.repeat(100)}`))).status, 422);
  assert.equal((await up(png, '')).status, 401);
  const { logo } = await (await up(png)).json();
  assert.match(logo, /^brand\/aurora-art-[0-9a-f]{12}\.png$/);
  assert.equal((await post('/api/partner/toko', { tagline: 'x', about: '', color: '#ff0000', logo: 'brand/other-123.png' }, session)).status, 422);
  const r = await (await post('/api/partner/toko', { tagline: 'Kunst <b>mit</b> Herz', about: 'Absatz eins\n\nAbsatz zwei', color: '#3366CC', logo }, session)).json();
  assert.equal(r.wait, true);
  let home = await (await at(HOST, '/', { headers: { 'user-agent': 'bot' } })).text();
  assert.ok(!home.includes('Herz') && !home.includes(logo), 'not before the approval');
  assert.match(await (await admin(`/admin/mitra/${pid}`)).text(), /Tampilan baru menunggu persetujuan/);
  await admin(`/admin/mitra/${pid}`, { action: 'shop-look' });
  home = await (await at(HOST, '/', { headers: { 'user-agent': 'bot' } })).text();
  assert.ok(home.includes('Kunst &lt;b&gt;mit&lt;/b&gt; Herz') && home.includes(`https://cdn.rubiy.de/${logo}`) && !home.includes('/n/brand/'));
  const about = await (await at(HOST, '/ueber', { headers: { 'user-agent': 'bot' } })).text();
  assert.ok(about.includes('<p>Absatz eins</p><p>Absatz zwei</p>'));
});

test('closing: by the partner, by the owner, with the partner; buyers keep their orders', async () => {
  const id = keys('orders/RB-')[0].slice(7, -5), order = `/bestellung/${id}?k=${await sign(env, 'order', id)}`;
  const shut = async (why) => { assert.equal((await at(HOST, '/', { headers: { 'user-agent': 'bot' } })).status, 404, why); assert.equal((await post('/api/checkout', { cart, country: 'DE', lang: 'de' }, '', HOST)).status, 404, why); assert.equal((await at(HOST, order)).status, 200, why); assert.equal((await at(HOST, '/widerruf', { headers: { 'user-agent': 'bot' } })).status, 200, why); };
  const open = async () => assert.equal((await at(HOST, '/', { headers: { 'user-agent': 'bot' } })).status, 200);
  await post('/api/partner/toko', { markup: 20, on: false }, session); await shut('partner'); await post('/api/partner/toko', { markup: 20, on: true }, session); await open();
  await admin(`/admin/mitra/${pid}`, { action: 'shop-close' }); await shut('owner'); await admin(`/admin/mitra/${pid}`, { action: 'shop-open' }); await open();
  await admin(`/admin/mitra/${pid}`, { action: 'blocked' }); await shut('blocked'); await admin(`/admin/mitra/${pid}`, { action: 'active' }); await open();
  assert.match((await admin(`/admin/mitra/${pid}`, { action: 'delete' })).headers.get('location'), /m=bad/, 'a paid shop is not deleted');
});

test('a second partner: existing account applies, is rejected, applies again; the fee entered by hand', async () => {
  const r = await post('/api/partner/daftar', { name: 'Budi', company: '', country: 'FR', web: '', about: 'Blog', paypal: 'budi@example.com', email: 'budi@example.com', key: KEY2, code: '', agree: true, lang: 'id' }, '', 'rubiy.de', '10.1.0.9');
  const c = cookieOf(r), id = keys('partners/new/')[0].slice(13), want = { ...form, brand: 'Budi Store', slug: 'budi', pkg: 'studio' };
  assert.equal((await post('/api/partner/toko/daftar', want, c)).status, 200);
  await admin(`/admin/mitra/${id}`, { action: 'shop-reject' });
  assert.equal(doc(`partners/p/${id}.json`).shop.state, 'rejected');
  assert.equal((await post('/api/partner/toko/daftar', want, c)).status, 200, 'the same address again');
  assert.equal((await post('/api/partner/toko/daftar', want, c)).status, 409, 'not twice');
  await admin(`/admin/mitra/${id}`, { action: 'shop-approve' });
  await admin(`/admin/mitra/${id}`, { action: 'shop-paid', usd: '3000', tx: 'BANK-1' });
  assert.equal((await at('budi.rubiy.de', '/', { headers: { 'user-agent': 'bot' } })).status, 200);
  assert.equal(doc('brand/budi.json').share, 0.45, 'the package as the owner set it');
  await admin(`/admin/mitra/${id}`, { action: 'shop-edit', name: 'Budi Art', share: '60', fee: '' });
  assert.deepEqual([doc('brand/budi.json').share, doc('brand/budi.json').name], [0.6, 'Budi Art']);
  assert.ok(!JSON.stringify(doc('brand/budi.json')).includes('example.com'), 'nothing private in the public document');
});

test('the fee sent back: shop closed, cancellation written, once', async () => {
  await event('PAYMENT.CAPTURE.REFUNDED', { id: 'RF1', custom_id: `WL-${pid}`, amount: { currency_code: 'USD', value: '5000.00' } });
  await event('PAYMENT.CAPTURE.REFUNDED', { id: 'RF1', custom_id: `WL-${pid}`, amount: { currency_code: 'USD', value: '5000.00' } });
  assert.equal(shop().state, 'closed'); assert.equal(keys('invoices/').filter((k) => k.includes('WL-')).length >= 2, true);
  const h = await (await req('/de/partner/toko/storno', { headers: { cookie: session } })).status;
  assert.equal(h, 404); // German has no prefix
  assert.match(await (await req('/partner/toko/storno', { headers: { cookie: session, 'user-agent': 'bot' } })).text(), /5\.000/);
});

test('the example shop: no orders, not in search engines, can be switched off', async () => {
  const r = await at('demo.rubiy.de', '/id', { headers: { 'user-agent': 'bot' } }), h = await r.text();
  assert.equal(r.status, 200); assert.equal(r.headers.get('x-robots-tag'), 'noindex');
  assert.ok(h.includes('https://rubiy.de/id/partner/white-label') && h.includes(bt('id').b.demoName));
  assert.equal((await post('/api/checkout', { cart, country: 'DE', lang: 'de' }, '', 'demo.rubiy.de')).status, 503);
  assert.match(await (await at('demo.rubiy.de', '/robots.txt')).text(), /Disallow: \/\n/);
  await admin('/admin/mitra', { action: 'shop-settings', open: '1', top: '200', 'studio-fee': '3000', 'studio-share': '50', 'maison-fee': '5000', 'maison-share': '70' });
  assert.equal((await at('demo.rubiy.de', '/')).status, 302);
});

test('dress: only words change, never addresses, scripts or what is marked to stay', () => {
  const b = { name: 'A & "B"' }, d = (s) => dress(s, b, 'ab.rubiy.de');
  assert.equal(d('<p>Rubiy und RUBIY auf rubiy.de</p>'), '<p>A &amp; &quot;B&quot; und A &amp; &quot;B&quot; auf ab.rubiy.de</p>');
  assert.equal(d('<link href="/rubiy.css?v=1"><img src="https://cdn.rubiy.de/w/x.webp">'), '<link href="/rubiy.css?v=1"><img src="https://cdn.rubiy.de/w/x.webp">');
  assert.equal(d(`<p>Rubiy</p>${keep('<b>Rubiy</b>')}`), '<p>A &amp; &quot;B&quot;</p><b>Rubiy</b>');
  assert.deepEqual(JSON.parse(d('<script type="application/json" id="i18n">{"a":"Rubiy ruft"}</script>').replace(/<[^>]+>/g, '')), { a: 'A & "B" ruft' });
  assert.equal(renamed('Originale des Rubiy-Studios', b, 'x'), 'Originale des Studios');
});

test('neutral pictures: another watermark, no name of the main shop; the shops only show what is ready', async () => {
  const { markSvg, neutralImages, derivedImages } = await import('../studio/derive.mjs'), { reach } = await import('../studio/netral.mjs');
  assert.ok(/PREVIEW/.test(String(markSvg(1600, 1200, 'PREVIEW'))) && !/RUBIY/i.test(String(markSvg(1600, 1200, 'PREVIEW'))));
  assert.equal(String(markSvg(1600, 1200)).match(/RUBIY\.DE/g).length, 5, 'the main shop keeps its watermark');
  const { default: sharp } = await import('sharp'), src = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#446688' } }).png().toBuffer();
  const n = await neutralImages(src), d = await derivedImages(src);
  for (const x of [n, d]) assert.deepEqual(await Promise.all([x.web, x.thumb, x.og].map(async (b) => (await sharp(b).metadata()).width)), [1600, 640, 1200]);
  const works = [{ id: 'a', created: '2026-12-01' }, { id: 'b', created: '2026-12-02' }, { id: 'c', created: '2026-12-03' }];
  assert.deepEqual(reach(works, ['a', 'c']), { until: '2026-12-03', skip: ['b'] });
  assert.deepEqual(reach(works, ['a', 'b']), { until: '2026-12-02', skip: [] });
  assert.deepEqual(reach(works, []), { until: '', skip: [] });
});
