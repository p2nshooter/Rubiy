import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../src/index.js';
import { ebayConnect, ebayCallback, nftCount } from '../src/ebay.js';
import { ebayPage, ebaySave, ebayPrice, adTitle, adText, forbidden, PROMO } from '../src/ebay-shop.js';
import { siteText, siteTitle, advice, SITE_PROMO } from '../src/websites.js';
import { facts, listed } from '../studio/websites.mjs';
import { settings, quote } from '../src/pricing.js';
import { LINES } from '../src/lines.js';
import { ADMIN_LANGS } from '../src/admin-text.js';

const env = { SITE_URL: 'https://rubiy.de', EBAY_VERIFICATION_TOKEN: 'test-token_0123456789-abcdefghij' };
const at = 'https://rubiy.de/api/ebay/account-deletion';

test('eBay account deletion: challenge answered, notice acknowledged', async () => {
  const r = await worker.fetch(new Request(`${at}?challenge_code=abc123`), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/json/);
  assert.equal((await r.json()).challengeResponse, createHash('sha256').update(`abc123${env.EBAY_VERIFICATION_TOKEN}${at}`).digest('hex'));
  const p = await worker.fetch(new Request(at, { method: 'POST', body: JSON.stringify({ metadata: { topic: 'MARKETPLACE_ACCOUNT_DELETION' }, notification: { notificationId: 'n1' } }) }), env);
  assert.equal(p.status, 200);
  assert.equal((await worker.fetch(new Request(at), env)).status, 400);
  assert.equal((await worker.fetch(new Request(`${at}?challenge_code=x`), { SITE_URL: env.SITE_URL })).status, 503);
});

test('eBay RuName addresses: privacy, accepted, declined', async () => {
  const get = (p) => worker.fetch(new Request(`https://rubiy.de${p}`), env);
  assert.equal((await get('/privacy-policy')).headers.get('location'), 'https://rubiy.de/en/datenschutz');
  const cb = await get('/api/ebay/callback?code=SECRETCODE&expires_in=299');
  assert.equal(cb.status, 400);
  assert.ok(!(await cb.text()).includes('SECRETCODE'));
  assert.equal((await get('/ebay/declined')).status, 200);
});

test('eBay OAuth: only a state from the admin is exchanged, once; the refresh token is stored', async () => {
  const mem = new Map();
  const DATA = {
    get: async (k) => (mem.has(k) ? { json: async () => JSON.parse(mem.get(k)), text: async () => mem.get(k) } : null),
    put: async (k, v) => void mem.set(k, v),
    delete: async (k) => void mem.delete(k),
  };
  const e = { DATA, EBAY_CLIENT_ID_SANDBOX: 'id', EBAY_CLIENT_SECRET_SANDBOX: 'sec', EBAY_RUNAME_SANDBOX: 'ru' };
  const to = new URL((await ebayConnect('sandbox', e)).headers.get('location'));
  assert.equal(to.host, 'auth.sandbox.ebay.com');
  const back = new URL(`https://rubiy.de/api/ebay/callback?code=c1&state=${to.searchParams.get('state')}`);
  const real = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ refresh_token: 'r1', refresh_token_expires_in: 100 });
  try { assert.equal((await ebayCallback(back, e)).status, 200); } finally { globalThis.fetch = real; }
  assert.equal(JSON.parse(mem.get('private/ebay-sandbox.json')).refresh_token, 'r1');
  assert.equal((await ebayCallback(back, e)).status, 200); // a reload: nothing is exchanged again
  assert.equal((await ebayCallback(new URL('https://rubiy.de/api/ebay/callback?code=c1'), e)).status, 400);
});

const store = (docs) => {
  const mem = new Map(Object.entries(docs).map(([k, v]) => [k, JSON.stringify(v)]));
  return { mem, DATA: { get: async (k) => (mem.has(k) ? { json: async () => JSON.parse(mem.get(k)), text: async () => mem.get(k) } : null), put: async (k, v) => void mem.set(k, v) } };
};
const line = LINES.find((l) => l.key === 'leinwand-galerie');
const work = (id, gallery, de) => ({ id, gallery, orient: 'P', w: 3000, h: 4000, mw: 3000, mh: 4000, title: { de, en: `${de} EN` }, story: { de: 'Eine Geschichte.', en: 'A story.' } });
const site = facts({ domain: 'garten.example', name: 'GARTEN', lang: 'de', since: '2026-10-06', expansion: 'Garten mit Herz', tagline: 'Gärtnern ohne Gift', description: 'Ein Ratgeber für den Garten.', categories: [{ slug: 'beet', name: 'Beet', description: 'Alles über das Beet.' }], en: { expansion: 'Garden with heart', tagline: 'No poison', description: 'A garden guide.', categories: { beet: { name: 'beds', description: 'All about beds.' } } } },
  ['content/articles/a.md', 'content/articles/b.md', 'content/en/articles/a.md', 'content/pages/x.md'], [{ own: 'Beetplaner', en: 'Bed planner' }]);
const docs = () => ({
  'index.json': { works: [work('moderne-01', 'moderne', 'Stille'), work('moderne-02', 'moderne', 'Licht')] },
  'works/moderne-01.json': work('moderne-01', 'moderne', 'Stille'),
  'rates/current.json': { usd: 1.1, vat: { DE: 0.19 }, date: '2027-01-01' },
  'catalog/current.json': { lines: { [`leinwand-galerie:${line.bp}`]: { text: ['Cotton canvas'], title: 'Canvas', brand: 'B', provider: { title: 'P', country: 'DE', city: 'X' }, variants: [{ id: 7, title: '12″ x 16″ / 1.25″', cost: 2000, ship: { DE: [900] } }] } } },
  'catalog/ebay.json': { at: '2027-01-01T00:00:00Z', stores: [{ id: '1', by: 'printify', name: 'Shop <b>', type: 'ebay', ebay: true, n: 1 }, { id: '2', by: 'printful', name: 'S2', type: 'ebay', ebay: true, n: 0 }], products: [{ id: 'py-1-abc', by: 'printify', store: '1', title: 'Mug <script>', img: null, n: 2, price: [1500, 1900], cost: [700, 800], cur: 'USD', kind: null, live: false, link: null, at: null }] },
  'catalog/websites.json': { at: '2027-01-01T00:00:00Z', sites: [{ ...site, img: 'https://garten.example/og.png', pages: 9 }, { ...site, domain: 'weg.example', name: 'WEG', off: true }], wait: ['warten.example'] },
});
const view = (e, q = '', lang = 'id') => ebayPage(e, lang, new URL(`https://rubiy.de/admin/ebay${q}`));
const press = (e, pairs) => { const f = new FormData(); for (const [k, v] of pairs) f.append(k, v); return ebaySave(e, f); };

test('eBay showcase: every tab renders in every admin language, filters work, outside text is escaped', async () => {
  const { DATA } = store(docs()), e = { DATA };
  for (const lang of ADMIN_LANGS) for (const q of ['', '?sumber=toko', '?sumber=printful', '?sumber=printify&lihat=desain', '?sumber=situs', '?tab=dijual', '?tab=toko', '?tab=pesanan', '?tab=atur', '?item=k:moderne-01:leinwand-galerie', '?item=w:garten.example', '?item=w:nope.example', '?item=k:moderne-99:tasse']) {
    const h = await view(e, q, lang);
    assert.doesNotMatch(h, /undefined|NaN|\[object|<script>/, `${lang} ${q}`);
  }
  const all = await view(e);
  assert.match(all, /moderne-01/); assert.match(all, /moderne-02/); assert.match(all, /2<\/b> produk ditemukan/);
  const one = await view(e, '?cari=moderne-02', 'de');
  assert.match(one, /moderne-02/); assert.doesNotMatch(one, /k:moderne-01/);
  assert.match(await view(e, '?sumber=toko'), /Mug &lt;script&gt;/);
  const sites = await view(e, '?sumber=situs');
  assert.match(sites, /w:garten\.example/); assert.doesNotMatch(sites, /value="w:weg\.example"/); assert.match(sites, /warten\.example/);
});

test('eBay showcase: Printful and Printify are managed apart, Printful first; old addresses still work', async () => {
  const mug = { id: 19, type: 'MUG', typeName: 'Mug', title: 'White Glossy Mug', kind: 'mug', text: ['Ceramic'], variants: [{ id: 1320, name: 'White Glossy Mug (11 oz)', size: '11 oz', color: 'White', colorCode: '#ffffff', price: 595 }],
    template: { minDpi: 150, templates: { 919: { cdn: 'pf/t/919.png', w: 1000, h: 600, area: [100, 50, 800, 500], front: false, orient: 'any' } }, variants: { 1320: ['default', 919, null] } }, ship: { DE: [499, [3, 6]] } };
  const { DATA, mem } = store({ ...docs(), 'catalog/printful.json': { built: '2027-01-01T00:00:00Z', currency: 'USD', products: [mug] } }), e = { DATA, PRINTFUL_TOKEN: 'x' };
  const home = await view(e), fy = await view(e, '?sumber=printify'), ids = (h) => [...new Set([...h.matchAll(/name="id" value="([^"]+)"/g)].map((m) => m[1]))];
  assert.ok(home.indexOf('sumber=printful') < home.indexOf('sumber=printify')); assert.match(home, /Disarankan untuk eBay/); assert.doesNotMatch(fy, /Disarankan untuk eBay/);
  assert.ok(ids(home).every((x) => x.endsWith(':pf19')), String(ids(home))); assert.ok(ids(fy).length && ids(fy).every((x) => x.endsWith(':leinwand-galerie')));
  assert.doesNotMatch(home, /value="leinwand-galerie"/); assert.doesNotMatch(fy, /value="pf19"/);
  assert.match(await view(e, '?sumber=printify&lihat=desain'), /py-1-abc/); assert.match(await view(e, '?sumber=toko&cetak=printify'), /py-1-abc/);
  const none = await view(e, '?sumber=printful&lihat=desain'); assert.doesNotMatch(none, /py-1-abc/); assert.match(none, /Toko Printful Anda sudah terbaca/);
  await press(e, [['aksi', 'jual'], ['id', 'k:moderne-01:leinwand-galerie'], ['id', 'k:moderne-02:pf19'], ['id', 'w:garten.example']]);
  assert.equal(Object.keys(JSON.parse(mem.get('config/ebay-jual.json')).items).length, 3);
  const mine = await view(e, '?tab=dijual&sumber=printful'); assert.match(mine, /moderne-02/); assert.doesNotMatch(mine, /moderne-01|garten/);
  assert.match(await view(e, '?tab=dijual&sumber=situs'), /garten\.example/);
});

test('eBay showcase: Sell and Don’t only change the kept choice; nothing is sent anywhere', async () => {
  const { DATA, mem } = store(docs()), e = { DATA }, real = globalThis.fetch, choice = () => JSON.parse(mem.get('config/ebay-jual.json'));
  globalThis.fetch = async () => { throw new Error('the showcase must not call anyone'); };
  try {
    const id = 'k:moderne-01:leinwand-galerie';
    assert.match(await press(e, [['aksi', 'jual'], ['id', id], ['id', 'w:garten.example'], ['id', 'evil"><'], ['ke', '/admin/ebay?hal=2']]), /^\/admin\/ebay\?hal=2$/);
    assert.deepEqual(Object.keys(choice().items), [id, 'w:garten.example']);
    assert.match(await view(e, '?tab=dijual'), /moderne-01/);
    assert.equal(await press(e, [['aksi', 'jual'], ['id', 'py-1-abc'], ['ke', 'https://evil.example/']]), '/admin/ebay#p-py-1-abc');
    await press(e, [['aksi', 'tidak'], ['id', id]]);
    assert.deepEqual(Object.keys(choice().items), ['w:garten.example', 'py-1-abc']);
    // editing an ad does not put it on sale
    assert.match(await press(e, [['aksi', 'iklan'], ['id', id], ['judul', 'Stille auf Leinwand'], ['teks', ''], ['tambah', '5']]), /m=ok$/);
    assert.deepEqual(choice().edit[id], { t: 'Stille auf Leinwand', p: 5 }); assert.ok(!choice().items[id]);
    assert.match(await press(e, [['aksi', 'iklan'], ['id', id], ['judul', 'Mehr auf rubiy.de'], ['teks', ''], ['tambah', '']]), /m=larang$/);
    // a website: price empty at first, the advice on one press, its own way of selling
    assert.match(await view(e, '?item=w:garten.example'), /Harga belum diisi/);
    await press(e, [['aksi', 'iklan'], ['id', 'w:garten.example'], ['saran', '1'], ['harga', ''], ['cara', 'tetap'], ['batas', '80'], ['judul', ''], ['teks', '']]);
    assert.deepEqual(choice().edit['w:garten.example'], { h: advice(site), c: 'tetap', m: 80 });
    await press(e, [['aksi', 'iklan'], ['id', 'w:garten.example'], ['otomatis', '1']]);
    assert.ok(!choice().edit['w:garten.example']);
    assert.equal(await press(e, [['aksi', 'atur'], ['promo_de', 'Besuchen Sie www.rubiy.de'], ['promo_en', ''], ['market', 'EBAY_DE'], ['bahasa', 'de'], ['pct', '14'], ['fix', '0,45']]), '/admin/ebay?tab=atur&m=larang');
    assert.equal(await press(e, [['aksi', 'atur'], ['promo_de', 'Rubiy!'], ['promo_en', ''], ['market', 'EBAY_US'], ['bahasa', 'en'], ['pct', '12,5'], ['fix', '0,45']]), '/admin/ebay?tab=atur&m=ok');
    assert.deepEqual([choice().market, choice().lang, choice().fee, choice().promo.en], ['EBAY_US', 'en', { pct: 12.5, fix: 0.45 }, PROMO.en]);
  } finally { globalThis.fetch = real; }
});

test('eBay ad: no address of another site, the commission is inside the price, the title fits', () => {
  for (const x of ['rubiy.de', 'www.rubiy.de', 'https://x.y', 'a@b.de', '+49 30 1234567', 'Rubiy . de']) assert.ok(forbidden(x), x);
  for (const x of [PROMO.de, PROMO.en, SITE_PROMO.de, SITE_PROMO.en, 'Größe 30 × 40 cm, 3,2 cm tief.', '20 x 30 cm']) assert.ok(!forbidden(x), x);
  const s = settings({}), q = quote({ cost: 2000, ship: 900, country: 'DE', origin: 'DE', group: 'wall' }, { usd: 1.1, vat: { DE: 0.19 } }, s), fee = { pct: 14, fix: 0.45 };
  const p = ebayPrice(q.total, s, fee);
  assert.ok(p - (p * 0.14 + 0.45) - q.printify >= q.margin - 0.01, 'as much is left as on rubiy.de');
  assert.ok(adTitle('Ein sehr langer Titel eines Werkes über das Meer im Winter', 'Leinwand auf Galerierahmen · groß', 'de').length <= 80);
  const html = adText('de', { title: 'Stille', story: 'x', offer: { facts: 'y', maker: { text: ['see www.maker.com', 'Cotton'] } }, sizes: ['30 × 40 cm'], promo: PROMO.de });
  assert.ok(html.endsWith(`<p>${PROMO.de}</p>`)); assert.ok(!html.includes('maker.com')); assert.match(html, /kein handgemaltes Bild/);
});

test('website ad: counted facts only, the domain as the goods, honest notes, German only for German sites', () => {
  assert.deepEqual([site.n, site.nEn, site.own.topics.length, site.en.topics[0].name], [2, 1, 1, 'Beds']);
  const de = siteText(site, 'de'), en = siteText(site, 'en'), es = siteText({ ...site, lang: 'es' }, 'de');
  assert.match(de, /2 fertige Artikel auf Deutsch und 1 auf Englisch/); assert.match(de, /Beetplaner/); assert.match(de, /garten\.example/); assert.match(de, /Einnahmen werden nicht zugesagt/); assert.match(de, /KI/);
  assert.match(en, /2 finished articles in German and 1 in English/); assert.match(es, /in Spanish/);
  assert.ok(siteTitle(site, 'de').length <= 80 && siteTitle(site, 'de').includes('garten.example'));
  assert.equal(advice(site), 239); assert.equal(advice({ app: 1490 }), 1490);
});

test('articles of a site without article files are counted from its sitemap', () => {
  const xml = ['', '/category/x', '/articles/a', '/articles/b', '/articles/b', '/about'].map((p) => `<url><loc>https://oldco.in${p}</loc></url>`).join('');
  assert.equal(listed(xml), 2);
  assert.equal(listed(undefined), 0);
});

test('NFT conditions of eBay are counted from the orders', () => {
  const now = Date.parse('2027-06-01'), o = (d, v, x = {}) => ({ creationDate: d, pricingSummary: { total: { value: String(v), currency: 'USD' } }, ...x });
  assert.deepEqual(nftCount([], 0, now), { days: 0, orders: 0, sales: 0, ok: false });
  const many = Array.from({ length: 100 }, () => o('2027-01-15T00:00:00Z', 12));
  assert.equal(nftCount(many, 100, now).ok, true);
  assert.equal(nftCount(many.slice(1), 99, now).ok, false);
  assert.equal(nftCount([...many.slice(1), o('2027-01-15', 12, { cancelStatus: { cancelState: 'CANCELED' } })], 100, now).ok, false);
});

test('eBay orders: read with a fresh token, escaped, nothing stored', async () => {
  const { mem, DATA } = store({ ...docs(), 'private/ebay-production.json': { refresh_token: 'r1', connected: '2027-01-01T00:00:00Z' } }), before = mem.size;
  const e = { DATA, EBAY_CLIENT_ID_PRODUCTION: 'id', EBAY_CLIENT_SECRET_PRODUCTION: 'sec', EBAY_RUNAME: 'ru' };
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => Response.json(String(u).includes('/token') ? { access_token: 'a' } : { orders: [{ orderId: 'O-1', creationDate: '2027-01-01T00:00:00Z', lineItems: [{ title: '<x>', quantity: 1 }] }], sellerRegistrationCompleted: true });
  try {
    const t = await view(e, '?tab=pesanan');
    assert.ok(t.includes('O-1') && t.includes('&lt;x&gt;'));
    assert.match(await view(e, '?tab=toko'), /Pendaftaran penjual/);
    assert.equal(mem.size, before);
  } finally { globalThis.fetch = real; }
});
