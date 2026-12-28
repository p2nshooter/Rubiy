// The free canvas for an NFT from the minimum price, end to end (owner, 22 Dec 2026: „Itu claim di portal member, alamat
// yg d input buat kirim canvas, tracking jasa kirim“): sign in with a wallet (personal_sign), the NFT shows in the member
// portal, the address is entered there, the owner sees the claim in /admin with the print file, enters courier and
// tracking number, and the buyer sees the tracking in the portal.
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
const env = { DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'test-signing-key', ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: 'correct horse', SITE_URL: 'https://rubiy.de', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, init), env);
const post = (path, data, cookie = '') => req(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de', cookie } });
const form = (path, data, cookie = '') => req(path, { method: 'POST', body: new URLSearchParams(data), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://rubiy.de', cookie } });

const KEY = '0x' + '42'.repeat(32);
const WALLET = addressOf(KEY);
const OTHER = '0x' + '99'.repeat(32);
const CONTRACT = `0x${'22'.repeat(20)}`;
// the chain: the buyer's wallet holds token 7 of the Moderne contract; every account is a plain wallet (no contract code)
globalThis.fetch = async (input, init = {}) => {
  const b = JSON.parse(init.body || '{}');
  const ok = (result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: b.id, result }), { headers: { 'content-type': 'application/json' } });
  if (b.method === 'eth_getCode') return ok('0x');
  if (b.method === 'eth_call' && b.params[0].to === CONTRACT && b.params[0].data.startsWith('0x00fdd58e')) { // balanceOf(address,uint256)
    const who = `0x${b.params[0].data.slice(34, 74)}`.toLowerCase();
    const id = BigInt(`0x${b.params[0].data.slice(74)}`);
    return ok(`0x${(who === WALLET.toLowerCase() && id === 7n ? 1n : 0n).toString(16).padStart(64, '0')}`);
  }
  throw new Error(`unexpected network call: ${b.method || input}`);
};
await env.DATA.put('index.json', JSON.stringify({ works: [{ id: 'moderne-07', gallery: 'moderne', token: 7, w: 768, h: 1024, mw: 768, mh: 1024, orient: 'P', title: { en: 'Blue Hour', de: 'Blaue Stunde' } }, { id: 'moderne-08', gallery: 'moderne', token: 8, w: 768, h: 1024 }] }));
await env.DATA.put('works/moderne-07.json', JSON.stringify({ id: 'moderne-07', gallery: 'moderne', token: 7, w: 768, h: 1024, mw: 768, mh: 1024, orient: 'P' }));
await env.DATA.put('config/nft-8453.json', JSON.stringify({ contracts: { moderne: { address: CONTRACT, code: CODE } } }));
await env.DATA.put('nft/owners-8453.json', JSON.stringify({ works: { 'moderne-07': { owner: WALLET } } }));
await env.DATA.put('nft/sales/moderne-07.json', JSON.stringify({ id: 'moderne-07', usd: 150000 }));
await env.DATA.put('master/moderne-07.jpg', 'small original');
// the shop's cotton artist canvas: the sizes recommended for the free canvas come from it
await env.DATA.put('rates/current.json', JSON.stringify({ usd: 1.07, vat: { DE: 0.19 }, date: new Date().toISOString().slice(0, 10) }));
await env.DATA.put('catalog/current.json', JSON.stringify({ built: new Date().toISOString(), lines: { 'leinwand-baumwolle:555': {
  title: 'Artist canvas', brand: 'Generic', text: ['100% cotton'], handling: { value: 3 }, delivery: { DE: [3, 6] }, provider: { title: 'Maker DE', country: 'DE', city: 'Berlin' },
  variants: [['12″ x 16″', 1200], ['18″ x 24″', 1800], ['24″ x 32″', 2600]].map(([title, cost], i) => ({ id: 100 + i, title, cost, ship: { DE: [900, 300] } })),
} } }));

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

test('the member portal shows the NFT with the canvas claim; the address entered is where the canvas goes', async () => {
  let html = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.match(html, /My NFTs/);
  assert.match(html, /Blue Hour/);
  assert.match(html, /data-canvas-claim data-work="moderne-07"/);
  assert.match(html, /Shipping is free worldwide, with tracking; VAT and import duties of your country are paid by the buyer\./);
  assert.doesNotMatch(html, /data-work="moderne-08"/, 'only NFTs in the member’s own wallets');
  // Our recommendation (canvas and size, on a wall to scale), the other sizes, and room for a wish.
  assert.match(html, /<h3>Our recommendation for this work<\/h3><svg class="canvas-scene"/);
  assert.match(html, /Cotton artist canvas, matte, stretched on a wooden frame/);
  const sizes = [...html.matchAll(/<option value="([^"]+)" data-cm="(\d+),(\d+)">([^<]*)</g)];
  assert.ok(sizes.length >= 2, 'more than one size to choose from');
  assert.match(sizes[0][4], /our recommendation/);
  assert.ok(sizes.every((x, i) => !i || +x[2] * +x[3] <= +sizes[i - 1][2] * +sizes[i - 1][3]), 'largest first');
  assert.match(html, /<textarea name="wish"/);
  let r = await post('/api/konto/kanvas', { work: 'moderne-07', name: 'A', lang: 'en' }, cookie);
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'INPUT');
  const address = { name: 'Erika Mustermann', street: 'Hauptstr. 1', zip: '10115', city: 'Berlin', country: 'Germany', phone: '+49 30 1234567', email: 'erika@example.com' };
  assert.equal((await post('/api/konto/kanvas', { work: 'moderne-07', ...address })).status, 401, 'only signed in');
  r = await post('/api/konto/kanvas', { work: 'moderne-07', ...address, size: sizes[1][1], wish: 'Satin surface <b>please</b>', lang: 'en' }, cookie);
  assert.equal(r.status, 200);
  r = await post('/api/konto/kanvas', { work: 'moderne-07', ...address, lang: 'en' }, cookie);
  assert.equal(r.status, 409, 'one canvas per work');
  html = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.match(html, /class="badge">Requested</);
  assert.doesNotMatch(html, /data-canvas-claim data-work="moderne-07"/);
  assert.ok(html.includes(`Size: \u2066${sizes[1][1]}\u2069`), 'the size the member picked');
  assert.match(html, /Your wish \(optional\): Satin surface &lt;b&gt;please&lt;\/b&gt;/);
});

test('the owner sees every claim in /admin with the address and the print file, and enters the tracking', async () => {
  let r = await form('/admin/login', { email: 'owner@example.com', password: 'correct horse' });
  const t = (await r.text()).match(/name="t" value="([^"]+)"/)[1];
  const { secret } = await env.DATA.get('private/admin-totp.json').then((o) => o.json());
  r = await form('/admin/2fa', { t, code: await totp(secret, Math.floor(Date.now() / 30_000)) });
  const admin = r.headers.get('set-cookie').split(';')[0];
  const dash = await req('/admin', { headers: { cookie: `${admin}; rb_admin_lang=id` } });
  assert.equal(dash.status, 200);
  const d = await dash.text();
  for (const x of ['id="menunggu"', 'id="pencetak"', 'href="/admin/produk"', 'class="cp-chip manual"', 'Printful · Webhook', 'data-filter-table="orders"', 'class="quick"']) assert.ok(d.includes(x), `dashboard shows ${x}`);
  for (const [pg, must] of [['/admin/printify', 'pricing-printify'], ['/admin/printful', 'pricing-printful'], ['/admin/printful?land=FR&semua=1', 'name="land"'], ['/admin/produk', 'class="note"']]) {
    const r2 = await req(pg, { headers: { cookie: `${admin}; rb_admin_lang=id` } });
    assert.equal(r2.status, 200, pg);
    assert.ok((await r2.text()).includes(must), `${pg} shows ${must}`);
  }
  let html = await (await req('/admin/kanvas', { headers: { cookie: `${admin}; rb_admin_lang=id` } })).text();
  assert.match(html, /Klaim kanvas dari pemilik NFT/);
  assert.match(html, /Erika Mustermann<br>Hauptstr\. 1<br>10115 Berlin<br>Germany/);
  assert.match(html, /href="\/admin\/cetak\/moderne-07\.jpg"/, 'the print file, enlarged while downloading');
  assert.match(html, /\+49 30 1234567/);
  assert.match(html, /<dt>Keinginan member<\/dt><dd><b>Satin surface &lt;b&gt;please&lt;\/b&gt;<\/b><\/dd>/);
  r = await form('/admin/save', { type: 'canvas', work: 'moderne-07', status: 'shipped', carrier: 'DHL Express', number: 'JD014600006281', url: '' }, admin);
  assert.equal(r.status, 303);
  html = await (await req('/en/konto', { headers: { cookie } })).text();
  assert.match(html, /class="badge">Shipped</);
  assert.match(html, /Tracking: DHL Express <code>JD014600006281<\/code> <a href="https:\/\/t\.17track\.net\/en#nums=JD014600006281"/);
  const doc = await env.DATA.get('canvas/moderne-07.json').then((o) => o.json());
  assert.deepEqual(doc.history.map((h) => h.status), ['requested', 'shipped']);
});

test('a wallet linked to one account cannot be linked to another', async () => {
  const other = await walletSession(OTHER);
  assert.equal(other.r.status, 200);
  const otherCookie = other.r.headers.get('set-cookie').split(';')[0];
  const { r } = await walletSession(KEY, otherCookie);
  assert.equal(r.status, 409);
});
