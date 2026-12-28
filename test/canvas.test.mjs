// The free canvas for an NFT from the minimum price, end to end (owner, 22 Dec 2026: „Itu claim di portal member, alamat
// yg d input buat kirim canvas, tracking jasa kirim“; 28 Dec: „tetep di cetak dr printify atau printfull“, „klo manual berarti
// nunggu admin menerima pesanan, ini berlaku di semua prosesnya“): sign in with a wallet (personal_sign), the NFT shows in the
// member portal with our recommended canvas, the claim becomes an order at Printify or Printful – at once on the automatic
// path, after the owner accepts it on the manual path – and the parcel's tracking shows in the portal by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { totp } from '../src/auth.js';
import { addressOf, personalHash, signDigest } from '../src/eth.js';
import { CODE } from '../src/nft-code.js';

class R2 {
  constructor() { this.m = new Map(); this.n = 0; }
  async get(k) { const v = this.m.get(k); return v ? { etag: v.etag, uploaded: v.at, body: new Response(v.body).body, json: async () => JSON.parse(v.body), text: async () => v.body, arrayBuffer: async () => new TextEncoder().encode(v.body).buffer } : null; }
  async head(k) { return this.m.has(k) ? { etag: this.m.get(k).etag } : null; }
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
const env = { DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'test-signing-key', PRINTIFY_API_KEY: 'k', PRINTIFY_SHOP_ID: '777', PRINTFUL_API_KEY: 'k', ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: 'correct horse', SITE_URL: 'https://rubiy.de', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, init), env);
const post = (path, data, cookie = '') => req(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de', cookie } });
const form = (path, data, cookie = '') => req(path, { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://rubiy.de', cookie } });

const KEY = '0x' + '42'.repeat(32);
const WALLET = addressOf(KEY);
const OTHER = '0x' + '99'.repeat(32);
const CONTRACT = `0x${'22'.repeat(20)}`;
// the print shops: what was ordered, what was paid for, and a payment method that can be empty
const shop = { printify: [], produced: [], printful: [], confirmed: 0, empty: false };
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
// the chain: the buyer's wallet holds tokens 7 and 9 to 12 of the Moderne contract; every account is a plain wallet
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const b = JSON.parse(init.body || '{}');
  if (url.host === 'api.printify.com') {
    if (url.pathname === '/v1/shops/777/orders.json' && init.method === 'POST') { shop.printify.push(b); return json({ id: `PFO${shop.printify.length}` }); }
    if (url.pathname.endsWith('/send_to_production.json')) { if (shop.empty) return json({ errors: { reason: 'Payment failed' } }, 400); shop.produced.push(url.pathname.split('/')[5]); return json({}); }
    return json({ total_price: 2600, total_shipping: 900, total_tax: 0, status: 'in-production' });
  }
  if (url.host === 'api.printful.com') {
    if (url.pathname === '/stores') return json({ code: 200, result: [{ id: 4242 }] });
    if (url.pathname === '/orders' && init.method === 'POST') { shop.printful.push(b); return json({ code: 200, result: { id: 9000 + shop.printful.length, external_id: b.external_id, status: shop.empty ? 'failed' : 'pending', costs: { currency: 'USD', subtotal: '61.00', shipping: '9.00', total: '70.00' } } }); }
    if (url.pathname.endsWith('/confirm')) { shop.confirmed += 1; return json({ code: 200, result: { id: 9000, status: shop.empty ? 'failed' : 'pending', costs: { currency: 'USD', total: '70.00' } } }); }
    return json({ code: 200, result: { id: 9000, status: 'pending', shipments: [] } });
  }
  const ok = (result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: b.id, result }), { headers: { 'content-type': 'application/json' } });
  if (b.method === 'eth_getCode') return ok('0x');
  if (b.method === 'eth_call' && b.params[0].to === CONTRACT && b.params[0].data.startsWith('0x00fdd58e')) { // balanceOf(address,uint256)
    const who = `0x${b.params[0].data.slice(34, 74)}`.toLowerCase();
    const id = BigInt(`0x${b.params[0].data.slice(74)}`);
    return ok(`0x${(who === WALLET.toLowerCase() && id !== 8n ? 1n : 0n).toString(16).padStart(64, '0')}`);
  }
  throw new Error(`unexpected network call: ${b.method || input}`);
};
const WORKS = [[7, 768, 1024], [8, 768, 1024], [9, 1024, 768], [10, 1024, 768], [11, 1024, 768], [12, 768, 1024]].map(([token, w, h]) => ({
  id: `moderne-${String(token).padStart(2, '0')}`, gallery: 'moderne', token, w, h, mw: w, mh: h, orient: w > h ? 'L' : 'P', title: { en: token === 7 ? 'Blue Hour' : `Work ${token}`, de: token === 7 ? 'Blaue Stunde' : `Werk ${token}` } }));
await env.DATA.put('index.json', JSON.stringify({ works: WORKS }));
for (const w of WORKS) { await env.DATA.put(`works/${w.id}.json`, JSON.stringify(w)); await env.DATA.put(`master/${w.id}.jpg`, 'small original'); }
await env.DATA.put('config/nft-8453.json', JSON.stringify({ contracts: { moderne: { address: CONTRACT, code: CODE } } }));
await env.DATA.put('nft/owners-8453.json', JSON.stringify({ works: Object.fromEntries(WORKS.filter((w) => w.token !== 8).map((w) => [w.id, { owner: WALLET }])) }));
for (const w of WORKS) await env.DATA.put(`nft/sales/${w.id}.json`, JSON.stringify({ id: w.id, usd: 150000 }));
// the shop's canvases: Printify's cotton canvas, and Printful's canvas up to 91 × 122 cm (portrait and landscape layouts)
await env.DATA.put('rates/current.json', JSON.stringify({ usd: 1.07, vat: { DE: 0.19 }, date: new Date().toISOString().slice(0, 10) }));
await env.DATA.put('catalog/current.json', JSON.stringify({ built: new Date().toISOString(), lines: { 'leinwand-baumwolle:555': {
  title: 'Artist canvas', brand: 'Generic', text: ['100% cotton'], handling: { value: 3 }, delivery: { DE: [3, 6] }, provider: { title: 'Maker DE', country: 'DE', city: 'Berlin' },
  variants: [['12″ x 16″', 1200], ['18″ x 24″', 1800], ['24″ x 32″', 2600], ['32″ x 24″', 2600]].map(([title, cost], i) => ({ id: 100 + i, title, cost, ship: { DE: [900, 300] } })),
} } }));
await env.DATA.put('catalog/printful.json', JSON.stringify({ built: new Date().toISOString(), currency: 'USD', products: [{
  id: 3, type: 'CANVAS', typeName: 'Canvas', title: 'Canvas (in)', brand: null, model: null, kind: 'canvas', text: ['Cotton-polyester blend'],
  variants: [{ id: 501, name: 'Canvas 12×16', size: '12″×16″', price: 2500 }, { id: 502, name: 'Canvas 36×48', size: '36″×48″', price: 6100 }],
  template: { minDpi: 100, templates: { 1: { cdn: 'pf/t/1.png', w: 1000, h: 1000, area: [0, 0, 750, 1000], front: false, orient: 'vertical' }, 2: { cdn: 'pf/t/2.png', w: 1000, h: 1000, area: [0, 0, 1000, 750], front: false, orient: 'horizontal' } }, variants: { 501: ['default', 1, 2], 502: ['default', 1, 2] } },
  shipDE: { '12″×16″': { rate: 900, days: [3, 6] }, '36″×48″': { rate: 1900, days: [3, 6] } }, ship: { DE: [1900, [3, 6]] },
}] }));

async function walletSession(key, cookie = '') {
  const c = await (await post('/api/konto/dompet/pesan', { address: addressOf(key), lang: 'en', link: Boolean(cookie) }, cookie)).json();
  assert.match(c.message, /Sign in to rubiy\.de|Link this wallet/);
  const signature = signDigest(personalHash(c.message), key);
  return { c, signature, r: await post('/api/konto/dompet', { message: c.message, exp: c.exp, token: c.token, signature }, cookie) };
}

let cookie = '';
test('sign in with a wallet: a free signature, each signature only once', async () => {
  const { c, signature, r } = await walletSession(KEY);
  assert.equal(r.status, 200);
  cookie = r.headers.get('set-cookie').split(';')[0];
  const again = await post('/api/konto/dompet', { message: c.message, exp: c.exp, token: c.token, signature });
  assert.equal(again.status, 401, 'a signature cannot be used twice');
  const forged = await post('/api/konto/dompet', { message: c.message.replace(WALLET, addressOf(OTHER)), exp: c.exp, token: c.token, signature });
  assert.equal(forged.status, 401, 'the text cannot be changed');
});

const doc = (key) => env.DATA.get(key).then((o) => o?.json());
const address = { name: 'Erika Mustermann', street: 'Hauptstr. 1', zip: '10115', city: 'Berlin', region: 'Berlin', country: 'DE', phone: '+49 30 1234567', email: 'erika@example.com' };
const claim = async (work, extra = {}) => { const r = await post('/api/konto/kanvas', { work, ...address, lang: 'en', ...extra }, cookie); assert.equal(r.status, 200, await r.clone().text()); return doc(`canvas/${work}.json`); };
let admin = '';
async function adminCookie() {
  if (admin) return admin;
  let r = await form('/admin/login', { email: 'owner@example.com', password: 'correct horse' });
  const t = (await r.text()).match(/name="t" value="([^"]+)"/)[1];
  const { secret } = await doc('private/admin-totp.json');
  r = await form('/admin/2fa', { t, code: await totp(secret, Math.floor(Date.now() / 30_000)) });
  admin = `${r.headers.get('set-cookie').split(';')[0]}; rb_admin_lang=id`;
  return admin;
}
const mode = (m) => env.DATA.put('config/fulfil.json', JSON.stringify({ mode: m }));

test('the member portal recommends the largest canvas that shows the work uncut; every canvas and size can be chosen', async () => {
  const html = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.match(html, /My NFTs/);
  assert.match(html, /data-canvas-claim data-work="moderne-07"/);
  assert.doesNotMatch(html, /data-work="moderne-08"/, 'only NFTs in the member’s own wallets');
  assert.match(html, /made by Printify or Printful\. Shipping is free worldwide, with tracking/);
  assert.doesNotMatch(html, /Indonesia,|from Indonesia/, 'nothing is sent from Indonesia');
  const card = html.slice(html.indexOf('data-canvas-claim data-work="moderne-07"') - 6000, html.indexOf('data-canvas-claim data-work="moderne-07"') + 40_000);
  assert.match(card, /<h3>Our recommendation for this work<\/h3><svg class="canvas-scene"/);
  assert.match(card, /<dd>Canvas · Printful<\/dd>/);
  const list = [...card.split('</form>')[0].matchAll(/<option value="((?:printful|printify):[^"]+)" data-cm="(\d+),(\d+)"( selected)?>([^<]*)</g)].filter((x, i, l) => l.findIndex((y) => y[1] === x[1]) === i);
  assert.equal(list[0][1], 'printful:pf3:3:502');
  assert.deepEqual([list[0][2], list[0][3]], ['91', '122'], 'portrait: 91 × 122 cm');
  assert.match(list[0][5], /our recommendation/);
  assert.ok(list.some((x) => x[1].startsWith('printify:leinwand-baumwolle:555:')), 'the cotton canvas is offered too');
  assert.ok(list.every((x) => Math.max(+x[2], +x[3]) >= 50), 'large sizes only');
  assert.match(card, /<select name="country" required autocomplete="country" data-states="US CA AU"><option value=""><\/option>/);
  assert.match(card, /<option value="DE">Germany<\/option>/);
  assert.match(card, /<textarea name="wish"/);
});

test('manual path (the default): the claim is an order that waits until the owner accepts it', async () => {
  let r = await post('/api/konto/kanvas', { work: 'moderne-07', name: 'A', lang: 'en' }, cookie);
  assert.equal((await r.json()).error, 'INPUT');
  assert.equal((await post('/api/konto/kanvas', { work: 'moderne-07', ...address, country: 'US', region: 'Atlantis' }, cookie)).status, 400, 'an unknown US state');
  assert.equal((await post('/api/konto/kanvas', { work: 'moderne-07', ...address })).status, 401, 'only signed in');
  const c = await claim('moderne-07');
  assert.deepEqual(c.canvas, { provider: 'printful', line: 'pf3', bp: 3, variant: 502, name: 'Canvas · Printful' });
  assert.equal(shop.printful.length, 0, 'nothing is ordered before the owner accepts it');
  assert.ok(env.DATA.m.has(`await/${c.order}`));
  assert.equal((await post('/api/konto/kanvas', { work: 'moderne-07', ...address, lang: 'en' }, cookie)).status, 409, 'one canvas per work');
  const html = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.match(html, /class="badge">Requested</);
  assert.doesNotMatch(html, /data-canvas-claim data-work="moderne-07"/);
  const ck = await adminCookie();
  const page = await (await req('/admin/kanvas', { headers: { cookie: ck } })).text();
  assert.match(page, /Klaim kanvas dari pemilik NFT/);
  assert.match(page, /Erika Mustermann<br>Hauptstr\. 1<br>10115 Berlin<br>Berlin<br>DE/);
  assert.match(page, new RegExp(`action="/admin/bestellung/${c.order}"`), 'one button to accept it');
  assert.match(page, /Terima dan pesan sekarang/);
  assert.match(page, /href="\/admin\/cetak\/moderne-07\.jpg"/, 'the print file, enlarged while downloading');
  const dash = await (await req('/admin', { headers: { cookie: ck } })).text();
  for (const x of ['id="menunggu"', 'id="pencetak"', 'href="/admin/produk"', 'class="cp-chip manual"', 'Printful · Webhook', 'data-filter-table="orders"', 'class="quick"', 'Gratis · NFT']) assert.ok(dash.includes(x), `dashboard shows ${x}`);
  r = await form(`/admin/bestellung/${c.order}`, { action: 'fulfil' }, ck);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(shop.printful.length, 1);
  const o = shop.printful[0];
  assert.equal(o.external_id, c.order);
  assert.equal(o.items[0].variant_id, 502);
  assert.deepEqual([o.recipient.name, o.recipient.address1, o.recipient.zip, o.recipient.city, o.recipient.country_code], ['Erika Mustermann', 'Hauptstr. 1', '10115', 'Berlin', 'DE'], 'the details the member entered');
  assert.equal((await doc(`orders/${c.order}.json`)).status, 'in_production');
  assert.ok(!env.DATA.m.has(`await/${c.order}`));
  assert.match(await (await req('/en/konto', { headers: { cookie } })).text(), /class="badge">Being printed</);
  // the cost is the owner's, never a sale
  const sales = await (await req('/admin/verkaeufe', { headers: { cookie: ck } })).text();
  assert.match(sales, /Gratis · NFT<\/td>/);
  assert.match(sales, /− €65,42/, '70 US dollars at 1.07');
});

test('automatic path: ordered and paid at the print shop at once; a wish still waits for the owner', async () => {
  await mode('auto');
  const c = await claim('moderne-09', { choice: 'printify:leinwand-baumwolle:555:103' });
  assert.equal(c.size.label, '81 × 61 cm');
  assert.equal(shop.printify.length, 1);
  assert.deepEqual(shop.produced, ['PFO1'], 'sent to production, no click needed');
  assert.equal(shop.printify[0].address_to.address1, 'Hauptstr. 1');
  assert.equal((await doc(`orders/${c.order}.json`)).status, 'in_production');
  const w = await claim('moderne-10', { wish: 'Satin <b>please</b>' });
  assert.equal(shop.printful.length, 1, 'a wish is looked at first');
  assert.ok(env.DATA.m.has(`await/${w.order}`));
  assert.match(await (await req('/admin/kanvas', { headers: { cookie: await adminCookie() } })).text(), /<b>Satin &lt;b&gt;please&lt;\/b&gt;<\/b>/);
});

test('an empty balance at the print shop: the order stays, waits in /admin with the reason, and goes through later', async () => {
  const { sync } = await import('../src/orders.js');
  shop.empty = true;
  const a = await claim('moderne-11', { choice: 'printify:leinwand-baumwolle:555:103' });
  const b = await claim('moderne-12');
  for (const x of [a, b]) {
    const o = await doc(`orders/${x.order}.json`);
    assert.equal(o.status, 'submitted');
    assert.ok(o.sendError?.text, 'with the reason');
    assert.ok(env.DATA.m.has(`await/${x.order}`));
  }
  const page = await (await req('/admin/kanvas', { headers: { cookie: await adminCookie() } })).text();
  assert.match(page, /Percetakan belum bisa memproses/);
  assert.match(await (await req('/en/konto', { headers: { cookie } })).text(), /class="badge">Requested</, 'the member only sees that it is requested');
  // the owner tops up; the hourly try goes through without a second order
  shop.empty = false;
  const orders = [shop.printify.length, shop.printful.length];
  for (const x of [a, b]) { const o = await doc(`orders/${x.order}.json`); await env.DATA.put(`orders/${x.order}.json`, JSON.stringify({ ...o, updated: '2026-01-01T00:00:00Z', sendError: { ...o.sendError, at: '2026-01-01T00:00:00Z' } })); }
  await sync(env);
  for (const x of [a, b]) {
    assert.equal((await doc(`orders/${x.order}.json`)).status, 'in_production');
    assert.ok(!env.DATA.m.has(`await/${x.order}`));
  }
  assert.deepEqual([shop.printify.length, shop.printful.length], orders, 'nothing is ordered twice');
});

test('the owner can still send a canvas another way; the waiting order is closed so nothing is printed twice', async () => {
  const w = await doc('canvas/moderne-10.json');
  const r = await form('/admin/save', { type: 'canvas', work: 'moderne-10', status: 'shipped', carrier: 'DHL Express', number: 'JD014600006281', url: '' }, await adminCookie());
  assert.equal(r.status, 303);
  assert.equal((await doc(`orders/${w.order}.json`)).status, 'cancelled');
  assert.ok(!env.DATA.m.has(`await/${w.order}`));
  const html = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.match(html, /class="badge">Shipped</);
  assert.match(html, /Tracking: DHL Express <code>JD014600006281<\/code> <a href="https:\/\/t\.17track\.net\/en#nums=JD014600006281"/);
});

test('every admin page of the print shops opens', async () => {
  for (const [pg, must] of [['/admin/printify', 'pricing-printify'], ['/admin/printful', 'pricing-printful'], ['/admin/printful?land=FR&semua=1', 'name="land"'], ['/admin/produk', 'class="note"']]) {
    const r = await req(pg, { headers: { cookie: await adminCookie() } });
    assert.equal(r.status, 200, pg);
    assert.ok((await r.text()).includes(must), `${pg} shows ${must}`);
  }
});

test('a wallet linked to one account cannot be linked to another', async () => {
  const other = await walletSession(OTHER);
  assert.equal(other.r.status, 200);
  const otherCookie = other.r.headers.get('set-cookie').split(';')[0];
  const { r } = await walletSession(KEY, otherCookie);
  assert.equal(r.status, 409);
});

// ---------- certificates of ownership (owner, 28 Dec 2026) ----------
test('certificates: only the wallet that holds the NFT opens them, in every language', async () => {
  const own = await req('/en/konto/zertifikat/moderne-07', { headers: { cookie } });
  assert.equal(own.status, 200);
  assert.match(own.headers.get('cache-control'), /private|no-store/);
  const h = await own.text();
  assert.ok(h.includes('Certificate of ownership') && h.includes(WALLET) && h.includes('Blue Hour') && h.includes('NFT 1/1'));
  assert.match(h, /RZ-\d{2}-0007-[0-9A-F]{8}/);
  assert.match(h, /<div class="c-qr"><svg/, 'the QR code to the public check page');
  const nft = await (await req('/en/konto/zertifikat/moderne-07?art=nft', { headers: { cookie } })).text();
  assert.ok(nft.includes(CONTRACT) && nft.includes('ERC-1155') && /<dd><bdi>7<\/bdi><\/dd>/.test(nft));
  assert.equal((await req('/en/konto/zertifikat/moderne-08', { headers: { cookie } })).status, 404, 'an NFT in another wallet');
  assert.equal((await req('/en/konto/zertifikat/moderne-07')).status, 404, 'not signed in');
  for (const l of ['de', 'en', 'fr', 'id', 'ar', 'hi', 'ja', 'zh', 'ko', 'es', 'pt']) {
    const p = l === 'de' ? '' : `/${l}`;
    for (const art of ['', '?art=nft']) {
      const page = await (await req(`${p}/konto/zertifikat/moderne-07${art}`, { headers: { cookie } })).text();
      assert.ok(page.includes(WALLET) && !/undefined|\[object|\{[a-z]+\}/.test(page.replace(/<style[\s\S]*?<\/style>/g, '')), `${l}${art}`);
      assert.equal(/<html[^>]*dir="rtl"/.test(page), l === 'ar', l);
    }
  }
});

test('anyone can check a certificate: genuine, moved on, invented', async () => {
  const h = await (await req('/en/konto/zertifikat/moderne-07', { headers: { cookie } })).text();
  const nr = h.match(/RZ-\d{2}-0007-[0-9A-F]{8}/)[0];
  const check = async (n, w, p = '/en') => (await req(`${p}/pruefen?nr=${n}&w=${w}`)).text();
  const ok = await check(nr, WALLET);
  assert.ok(ok.includes('Genuine and current') && ok.includes('Blue Hour') && ok.includes('noindex'));
  assert.ok((await check(nr.toLowerCase(), WALLET.toLowerCase())).includes('Genuine and current'), 'typed by hand, any case');
  assert.ok((await check(nr, addressOf(OTHER))).includes('Not valid'), 'the number belongs to one wallet');
  assert.ok((await check(`${nr.slice(0, -1)}${nr.endsWith('0') ? '1' : '0'}`, WALLET)).includes('Not valid'), 'a number cannot be invented');
  assert.ok((await check('<script>', '"><b>')).includes('Not valid'));
  assert.ok(!(await check('<script>alert(1)</script>', 'x')).includes('<script>alert'), 'the input is escaped');
  const { certNumber } = await import('../src/nft-cert.js');
  assert.ok((await check(await certNumber(env, 'moderne-08', WALLET), WALLET)).includes('no longer current'), 'the NFT is in another wallet now');
  assert.match(await (await req('/pruefen')).text(), /<form class="lookup" method="get" action="\/pruefen">/);
});

test('the clean master is only for the holder, as a download', async () => {
  const r = await req('/api/konto/master/moderne-07.jpg', { headers: { cookie } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /^attachment; filename="rubiy-moderne-07\.jpg"$/);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.equal((await req('/api/konto/master/moderne-08.jpg', { headers: { cookie } })).status, 403);
  assert.equal((await req('/api/konto/master/moderne-07.jpg')).status, 403);
  const portal = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.ok(portal.includes('href="/en/konto/zertifikat/moderne-07"') && portal.includes('href="/api/konto/master/moderne-07.jpg"'));
});

test('NFT page: what comes with the work and its traits, with the canvas only from the minimum price', async () => {
  const x = await (await req('/en/nft/moderne-07')).text();
  assert.ok(x.includes('What comes with this work') && x.includes('Certificate of ownership') && x.includes('<div class="sifat-grid">'));
  await env.DATA.put('config/nft-sale.json', JSON.stringify({ prices: { 'moderne-07': 60_000 } }));
  (await import('../src/store.js')).remember('config/nft-sale.json', { prices: { 'moderne-07': 60_000 } });
  const low = await (await req('/en/nft/moderne-07')).text();
  assert.ok(low.includes('$60,000') && !low.includes('Canvas as a gift'), 'below US$100,000 no canvas is promised');
  (await import('../src/store.js')).remember('config/nft-sale.json', {});
});
