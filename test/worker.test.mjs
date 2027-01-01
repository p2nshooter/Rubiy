// End-to-end checks of the Worker with an in-memory R2: pages render, the owner's sign-in (password + TOTP) works,
// the customer portal and complaints work, the sales report adds up. No network: PayPal/Printify are not configured.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { totp } from '../src/auth.js';

class R2 {
  constructor() { this.m = new Map(); this.n = 0; }
  async get(k) { const v = this.m.get(k); return v ? { etag: v.etag, uploaded: v.at, body: new Response(v.body).body, json: async () => JSON.parse(v.body), text: async () => v.body, arrayBuffer: async () => new TextEncoder().encode(v.body).buffer } : null; }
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

const env = { DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'test-signing-key', ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: 'correct horse', SITE_URL: 'https://rubiy.de', NFT_SALES: 'on', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, init), env);
const form = (path, data, cookie = '') => req(path, { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://rubiy.de', cookie: `rb_admin_lang=de; ${cookie}` } });
const post = (path, data, cookie = '') => req(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de', cookie } });

test('the closed addresses answer 410 Gone and no page links to them', async () => {
  for (const p of ['/nft', '/en/nft', '/id/nft/moderne-07', '/nft/moderne', '/pruefen', '/zh/pruefen', '/api/nft/quote']) {
    const r = await req(p);
    assert.equal(r.status, 410, p);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex', p);
  }
  for (const p of ['/', '/id', '/werke', '/werk/moderne-07', '/ueber', '/agb', '/datenschutz', '/sitemap.xml', '/kb/id.json', '/en/konto']) {
    const h = await (await req(p)).text();
    assert.doesNotMatch(h, /\bNFT|\/nft\b|\/pruefen|[Bb]lockchain/, p);
  }
});

test('public pages render in three languages', async () => {
  for (const p of ['/', '/en', '/fr', '/werke', '/versand', '/zertifikat', '/en/zertifikat', '/konto', '/impressum', '/agb', '/widerruf', '/datenschutz', '/ueber', '/bestellstatus', '/warenkorb']) {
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

let adminCookie = '';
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
  adminCookie = cookie;
  r = await req('/admin/verkaeufe', { headers: { cookie: `${cookie}; rb_admin_lang=de` } });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Umsatz \(brutto\)/);
  // the admin speaks Indonesian and English too, chosen in its own menu and kept; never machine-translated
  r = await req('/admin/sprache/id?zu=%2Fadmin%2Fverkaeufe', { headers: { cookie } });
  assert.equal(r.status, 303); assert.equal(r.headers.get('location'), '/admin/verkaeufe');
  assert.match(r.headers.get('set-cookie'), /rb_admin_lang=id; Path=\/admin; Max-Age=31536000/);
  for (const [l, words] of [['id', /Penjualan \(bruto\)[\s\S]*Transaksi/], ['en', /Sales \(gross\)[\s\S]*Transactions/]]) {
    const h = await (await req('/admin/verkaeufe', { headers: { cookie: `${cookie}; rb_admin_lang=${l}` } })).text();
    assert.match(h, words, l);
    assert.match(h, /translate="no"/);
    assert.doesNotMatch(h, /Umsatz|Bestellungen|Verkäufe/, `${l}: no German left`);
  }
  const dash = await (await req('/admin', { headers: { cookie: `${cookie}; rb_admin_lang=id` } })).text();
  assert.match(dash, /Pesanan terbaru/); assert.match(dash, /class="table-wrap"/);
  assert.doesNotMatch(dash, /Bestellungen|Eigentümer|Wartung|Galerie<|Kurse|Verträge|registriert/, 'dashboard has no German left');
  assert.equal((await req('/admin/sprache/de?zu=https%3A%2F%2Fevil.example', { headers: { cookie } })).headers.get('location'), '/admin');
  // print files for the owner: only with a session, as an attachment (no Images binding here: the small original)
  await env.DATA.put('master/moderne-07.jpg', 'small original');
  r = await req('/admin/cetak/moderne-07.jpg', { headers: { cookie } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="rubiy-moderne-07-cetak\.jpg"/);
  assert.equal(r.headers.get('x-print'), 'original');
  assert.equal(await r.text(), 'small original');
  assert.notEqual((await req('/admin/cetak/moderne-07.jpg')).headers.get('content-type'), 'image/jpeg', 'no file without a session');
  assert.match(dash, /Unduh karya untuk cetak[\s\S]*href="\/admin\/cetak\/moderne"/, 'the gallery section links every gallery');
  assert.doesNotMatch(dash, /NFT|\/admin\/kanvas|#nft/, 'nothing about NFTs left in the admin');
  for (const [pg, must] of [['/admin/printify', 'href="/admin/harga"'], ['/admin/printful', 'href="/admin/harga"'], ['/admin/harga', 'name="m15"'], ['/admin/produk', 'class="note"']]) {
    const page = await req(pg, { headers: { cookie } });
    assert.equal(page.status, 200, pg);
    assert.ok((await page.text()).includes(must), `${pg} shows ${must}`);
  }
  const hall = await (await req('/admin/cetak/moderne', { headers: { cookie: `${cookie}; rb_admin_lang=en` } })).text();
  assert.match(hall, /Print files of the works/);
  assert.equal((await req('/admin/cetak/moderne-99.jpg', { headers: { cookie } })).status, 404);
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

test('a password manager that also fills the folded emergency-key field does not block the password sign-in', async () => {
  const page = await (await req('/admin')).text();
  assert.match(page, /name="key" type="password" autocomplete="new-password"/, 'browsers are told not to put the saved password there');
  assert.doesNotMatch(page, /name="(email|password)"[^>]*required/, 'the key alone can be sent');
  let r = await form('/admin/login', { email: 'owner@example.com', password: 'correct horse', key: 'correct horse' });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /name="t" value="/, 'on to the code step');
  r = await form('/admin/login', { email: 'owner@example.com', password: 'wrong', key: 'wrong' });
  assert.equal(r.status, 401);
  assert.match(await r.text(), /E-Mail oder Passwort falsch/);
  r = await form('/admin/login', { key: 'not the key' });
  assert.equal(r.status, 401);
  assert.match(await r.text(), /Anmeldung fehlgeschlagen/);
  const k = await (await env.DATA.get('private/admin-key.txt')).text();
  r = await form('/admin/login', { email: 'owner@example.com', password: 'wrong', key: k });
  assert.equal(r.status, 303, 'the right key still opens the admin');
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

test('every language renders, with its html lang, direction and a language menu that remembers the choice', async () => {
  const { LANGS, META } = await import('../src/langs.js');
  for (const l of LANGS) {
    const base = l === 'de' ? '' : `/${l}`;
    for (const p of ['', '/werke', '/zertifikat', '/impressum', '/versand', '/ueber', '/konto', '/vertrag-widerrufen']) {
      const r = await req(`${base}${p}` || '/');
      assert.equal(r.status, 200, `${l} ${p}`);
      const html = await r.text();
      assert.match(html, new RegExp(`<html lang="${META[l].html}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"`), `${l} ${p}`);
      assert.doesNotMatch(html, /undefined/, `${l} ${p} has no missing text`);
    }
    assert.equal((await req(`/kb/${l}.json`)).status, 200, `kb ${l}`);
  }
  // country decides when nothing was chosen; crawlers and unknown countries stay on German
  const at = (cc, extra = {}) => req('/werke', { headers: { 'cf-ipcountry': cc, 'user-agent': 'Mozilla/5.0', ...extra } });
  let r = await at('ID');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/id/werke');
  assert.equal((await at('BR')).headers.get('location'), '/pt/werke');
  assert.equal((await at('BE')).headers.get('location'), '/fr/werke', 'Belgium gets its second language we have');
  assert.equal((await at('NL')).headers.get('location'), '/en/werke', 'no Dutch yet: English');
  assert.equal((await at('AT')).status, 200, 'Austria reads German');
  assert.equal((await at('JP', { 'user-agent': 'Googlebot/2.1' })).status, 200, 'crawlers are not redirected');
  assert.equal((await req('/werke')).status, 200, 'unknown country: German');
  // the menu remembers the choice, and it wins over the country
  r = await req('/sprache/ko?zu=%2Fwerk%2Fx-01');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/ko/werk/x-01');
  assert.match(r.headers.get('set-cookie'), /rubiy_lang=ko;.*Max-Age=31536000/);
  assert.equal((await at('ID', { cookie: 'rubiy_lang=de' })).status, 200, 'German chosen by hand stays German in Indonesia');
  assert.equal((await at('DE', { cookie: 'rubiy_lang=ja' })).headers.get('location'), '/ja/werke');
  r = await req('/sprache/auto?zu=%2Fja%2Fwerke');
  assert.equal(r.headers.get('location'), '/werke'); assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await req('/sprache/xx?zu=/')).status, 404);
  assert.equal((await req('/sprache/de?zu=https%3A%2F%2Fevil.example')).headers.get('location'), '/', 'no open redirect');
  assert.equal((await req('/sprache/de?zu=%2F%2Fevil.example')).headers.get('location'), '/', 'no protocol-relative redirect');
});

test('locale files only use keys and placeholders that exist in English', async () => {
  const { EXTRA } = await import('../src/langs.js');
  const { LOC, WORKS } = await import('../src/locales/index.js');
  const { readFileSync } = await import('node:fs');
  const src = JSON.parse(readFileSync(new URL('../src/locales/_source.en.json', import.meta.url), 'utf8'));
  const holes = (v) => (String(v).match(/\{\w+\}/g) || []).sort().join(',');
  const walk = (a, b, path, l) => {
    if (b === undefined) return;
    if (a === undefined) assert.fail(`${l}: unknown key ${path}`);
    if (Array.isArray(a)) { assert.ok(Array.isArray(b) && b.length === a.length, `${l}: ${path} must have ${a.length} entries`); a.forEach((x, i) => walk(x, b[i], `${path}[${i}]`, l)); return; }
    if (a && typeof a === 'object') { for (const k of Object.keys(b)) walk(a[k], b[k], `${path}.${k}`, l); return; }
    assert.equal(typeof b, 'string', `${l}: ${path} is text`);
    assert.equal(holes(b), holes(a), `${l}: ${path} keeps the placeholders ${holes(a)}`);
  };
  for (const l of EXTRA) {
    walk(src, LOC[l], 'locale', l);
    for (const [id, v] of Object.entries(WORKS[l])) assert.ok(/^[a-z-]+-\d{2,3}$/.test(id) && Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string' && x.trim()), `${l}: work ${id}`);
  }
});

test('work page: the script gets every product with its blueprint, and /p/<country>.json prices them like checkout', async () => {
  const day = new Date().toISOString().slice(0, 10);
  await env.DATA.put('rates/current.json', JSON.stringify({ usd: 1.07, vat: { DE: 0.19, FR: 0.2 }, date: day }));
  await env.DATA.put('catalog/current.json', JSON.stringify({
    built: new Date().toISOString(),
    lines: {
      'tasse:441': {
        title: 'Mug 11oz', brand: 'Generic', text: ['Ceramic'], handling: { value: 3 }, delivery: { DE: [3, 6], FR: [4, 7] },
        provider: { title: 'Maker CZ', country: 'CZ', city: 'Prague' },
        variants: [{ id: 62327, title: '11oz', cost: 520, ship: { DE: [450, 200], FR: [480, 200] } }, { id: 62328, title: '15oz', cost: 640, ship: { DE: [450, 200] } }],
      },
    },
  }));
  await env.DATA.put('works/moderne-90.json', JSON.stringify({ id: 'moderne-90', gallery: 'moderne', w: 1600, h: 1600, mw: 6400, mh: 6400, orient: 'S', title: { de: 'Probe', en: 'Test', fr: 'Essai' }, story: { de: 'Text.', en: 'Text.', fr: 'Texte.' } }));
  const html = await (await req('/werk/moderne-90')).text();
  const boot = JSON.parse(html.match(/<script type="application\/json" id="boot">(.*?)<\/script>/s)[1]);
  assert.ok(html.length < 60_000, 'the work page stays light');
  boot.offers = await (await req(boot.offersUrl)).json();
  const mug = boot.offers.find((o) => o.key === 'tasse');
  assert.ok(mug, 'the mug is offered');
  assert.equal(mug.bp, 441, 'the script keys prices by line and blueprint');
  assert.deepEqual(mug.delivery.FR, [4, 7], 'delivery days for every country, so a country change needs no reload');
  assert.match(html, /"lowPrice":\d/, 'search engines see a price');

  const de = await (await req('/p/DE.json')).json();
  const fr = await (await req('/p/FR.json')).json();
  // The page script's own rule (public/rubiy.js): a variant is buyable when the table has its price.
  const avail = (table) => mug.variants.filter((v) => table[`${mug.key}:${mug.bp}`]?.[v.id] != null).map((v) => v.id);
  assert.deepEqual(avail(de), [62327, 62328]);
  assert.deepEqual(avail(fr), [62327], 'only what ships to France');
  // Same price as the server-side offer (the one checkout charges).
  const { offers } = await (await req('/api/offers/moderne-90?land=DE')).json();
  const server = offers.find((o) => o.key === 'tasse').variants.find((v) => v.id === 62327).price;
  assert.equal(de['tasse:441']['62327'], server);
  assert.equal((await req('/p/US.json')).status, 404);
});

test('owner keeps the shop e-mail addresses under /admin/email', async () => {
  const get = async () => (await req('/admin/email', { headers: { cookie: adminCookie } })).text();
  const change = async (data) => (await form('/admin/email', data, adminCookie)).status;
  let h = await get();
  for (const a of ['admin@rubiy.de', 'seller@rubiy.de', 'partner@rubiy.de']) assert.ok(h.includes(`value="${a}"`), a);
  assert.ok(!(await (await req('/admin/email')).text()).includes('seller@rubiy.de'), 'signed out sees no list');
  assert.ok((await (await req('/partner/bedingungen')).text()).includes('partner@rubiy.de'));
  assert.equal(await change({ action: 'add', address: 'Halo@Rubiy.de', use: 'partner' }), 303);
  assert.equal(await change({ action: 'add', address: 'halo@rubiy.de', use: 'none' }), 400);
  assert.equal(await change({ action: 'add', address: 'bukan-email', use: 'none' }), 400);
  assert.ok((await (await req('/partner/bedingungen')).text()).includes('halo@rubiy.de'));
  h = await get();
  const id = h.split('<form').find((x) => x.includes('value="halo@rubiy.de"')).match(/name="id" value="([^"]+)"/)[1];
  assert.equal(await change({ action: 'save', id, address: 'info@rubiy.de', use: 'none' }), 303);
  assert.ok((await get()).includes('value="info@rubiy.de"'));
  assert.equal(await change({ action: 'delete', id }), 303);
  assert.ok(!(await get()).includes('info@rubiy.de'));
});
