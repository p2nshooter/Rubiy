import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publish, withdraw, merge, adsTab, BATCH } from '../src/ebay-tayang.js';
import { ebayPage, ebaySave, forbidden, PROMO } from '../src/ebay-shop.js';
import { feeOf, guard, usPrice, usTitle, usText, firstSize, FREE_ADS } from '../src/ebay-us.js';
import { quote, settings, ruled, factorOf, longIn, usdOf, RULE } from '../src/pricing.js';
import { ADMIN_LANGS } from '../src/admin-text.js';

const store = (docs) => {
  const mem = new Map(Object.entries(docs).map(([k, v]) => [k, JSON.stringify(v)]));
  return { mem, DATA: { get: async (k) => (mem.has(k) ? { json: async () => JSON.parse(mem.get(k)), text: async () => mem.get(k) } : null), put: async (k, v) => void mem.set(k, v) } };
};
const at = '2027-01-01T00:00:00Z', ad = (n, price, x = {}) => ({ sku: `RB-w-${n}`, title: `Ad ${n} <b>`, price, img: [`https://cdn.rubiy.de/${n}.jpg`], offer: `o${n}`, fee: 0, state: 'cek', why: '', at, ...x });
const world = (ads, limit, answer) => {
  const s = store({ 'private/ebay-production.json': { refresh_token: 'r', connected: at }, 'config/ebay-iklan.json': { at, ads }, 'catalog/ebay-akun.json': { limit } }), calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => { const p = String(u).replace('https://api.ebay.com', ''); if (p.includes('/token')) return Response.json({ access_token: 'a' }); calls.push([o.method || 'GET', p]); return Response.json(...answer(p, JSON.parse(o.body || '{}'))); };
  return { e: { DATA: s.DATA, EBAY_CLIENT_ID_PRODUCTION: 'i', EBAY_CLIENT_SECRET_PRODUCTION: 's', EBAY_RUNAME: 'r' }, calls, live: () => JSON.parse(s.mem.get('config/ebay-tayang.json') || '{}'), end: () => { globalThis.fetch = real; } };
};
const fees = (amount) => ({ feeSummaries: [{ marketplaceId: 'EBAY_US', fees: [{ feeType: 'ListingFee', amount: { value: String(amount), currency: 'USD' } }, { feeType: 'InsertionFee', amount: { value: String(amount), currency: 'USD' } }] }] });

test('only ads that eBay says cost $0 go online; the others are refused with a notice, nothing is published for them', async () => {
  const w = world({ 'k:moderne-01:pf3': ad(1, 60), 'k:moderne-02:pf3': ad(2, 70), 'w:a.example': ad(3, 300, { site: 1 }), 'k:moderne-04:pf3': ad(4, 50, { fee: 0.35 }) }, null, (p, b) => (p.endsWith('get_listing_fees') ? [fees(b.offers[0].offerId === 'o2' ? 0.35 : 0)] : [{ listingId: '110' }]));
  try {
    const r = await publish(w.e);
    assert.deepEqual(r, { done: 2, tried: 3, left: 0 });
    assert.deepEqual(w.calls.filter(([, p]) => p.endsWith('/publish')).map(([, p]) => p), ['/sell/inventory/v1/offer/o1/publish', '/sell/inventory/v1/offer/o3/publish']);
    const h = await adsTab(w.e, 'id', new URL('https://rubiy.de/admin/ebay?tab=iklan'));
    assert.match(h, /2 iklan ditolak otomatis karena tidak gratis/); assert.match(h, /eBay akan menagih \$0\.35/); assert.match(h, /ebay\.com\/itm\/110/); assert.doesNotMatch(h, /Ad 1 <b>/);
    await publish(w.e); assert.equal(w.calls.filter(([, p]) => p.endsWith('/publish')).length, 2, 'a second press publishes nothing twice');
    assert.equal(await withdraw(w.e, ['k:moderne-01:pf3']), 1); assert.ok(w.live().ads['k:moderne-01:pf3'].off);
  } finally { w.end(); }
});

test('eBay does not answer the fee, or refuses: the ad stays offline and says why', async () => {
  const w = world({ 'k:moderne-01:pf3': ad(1, 60), 'k:moderne-02:pf3': ad(2, 70) }, null, (p, b) => (p.endsWith('get_listing_fees') ? [b.offers[0].offerId === 'o1' ? {} : fees(0)] : [{ errors: [{ errorId: 25019 }] }, { status: 400 }]));
  try {
    assert.equal((await publish(w.e)).done, 0);
    assert.deepEqual(Object.keys(w.live().ads), []);
    assert.match(await adsTab(w.e, 'en', new URL('https://rubiy.de/admin/ebay?tab=iklan')), /eBay 25019/);
  } finally { w.end(); }
});

test('the button puts ads online in small steps and the page goes on by itself', async () => {
  const many = Object.fromEntries(Array.from({ length: BATCH + 2 }, (_, i) => [`k:moderne-${10 + i}:pf3`, ad(i, 20 + i)]));
  const w = world(many, null, (p) => (p.endsWith('get_listing_fees') ? [fees(0)] : [{ listingId: '5' }])), press = (pairs) => { const f = new FormData(); for (const [k, v] of pairs) f.append(k, v); return ebaySave(w.e, f); };
  try {
    const to = await press([['aksi', 'tayang']]); assert.equal(to, `/admin/ebay?tab=iklan&m=tayang&n=${BATCH}&lanjut=1`);
    assert.match(await ebayPage(w.e, 'id', new URL(`https://rubiy.de${to}`)), /data-eb-go/);
    assert.equal(await press([['aksi', 'tayang'], ['sudah', String(BATCH)]]), `/admin/ebay?tab=iklan&m=tayang&n=${BATCH + 2}`);
  } finally { w.end(); }
});

test('the monthly limit of the account and the 250 free ads hold; websites and prints take turns', () => {
  const g = guard({ a: ad(1, 30), b: ad(2, 40), c: ad(3, 300, { site: 1 }), d: ad(4, 50) }, { quantity: 3, amount: { value: '380', currency: 'USD' } });
  assert.deepEqual(Object.values(g).map((x) => x.state), ['siap', 'siap', 'siap', 'tahan']);
  const full = Object.fromEntries(Array.from({ length: FREE_ADS }, (_, i) => [`x${i}`, ad(i, 1, { state: 'tayang', listing: '1', online: at })]));
  assert.equal(guard({ ...full, z: ad(999, 1) }, null).z.why, 'kuota');
  const m = merge({ ads: { a: ad(1, 30) } }, { ads: { a: { offer: 'o1', price: 30, listing: '7', online: at }, gone: { ...ad(8, 9), listing: '8', online: at } }, no: {} }, null);
  assert.deepEqual([m.a.state, m.gone.state], ['tayang', 'tayang']);
  assert.equal(feeOf(fees(0)), 0); assert.equal(feeOf({}), null); assert.equal(feeOf({ feeSummaries: [{ fees: [{ feeType: 'InsertionFee', amount: { value: '0.35' }, promotionalDiscount: { value: '0.35' } }] }] }), 0);
});

test('one price for rubiy.de and eBay.com: 10x, large canvases 50x and 100x, never below the cost', () => {
  const s = settings({}, RULE), rates = { usd: 1.1, vat: { DE: 0.19 } }, q = (cost, x = {}) => quote({ cost, ship: 600, country: 'DE', origin: 'DE', group: 'wall', ...x }, rates, s);
  assert.deepEqual([usdOf(607, 10), usdOf(6936, 50), usdOf(13770, 100)], [60.99, 3468.99, 13770.99]);
  assert.deepEqual([usPrice(607, 499, 10), usPrice(6936, 1500, factorOf(s, { canvas: true, long: longIn('24″×48″') }))], [60.99, 3468.99]);
  assert.ok(Math.abs(q(607).total * 1.1 - 60.99) < 1.2, String(q(607).total)); assert.equal(Math.round((q(607).item + q(607).shipping) * 100) / 100, q(607).total);
  assert.ok(Math.abs(q(6936, { canvas: true, long: 48 }).total * 1.1 - 3468.99) < 1.2);
  const f = (size, x) => factorOf(s, { ...x, long: longIn(size) });
  assert.deepEqual([f('40″×60″', { canvas: true }), f('30″×40″', { canvas: true }), f('24″×36″', { canvas: true, framed: true }), f('24″×36″', { canvas: true }), f('20″×30″', { canvas: true, framed: true }), f('24″×60″', {}), f('70×100 cm', { canvas: true })], [100, 50, 50, 10, 10, 10, 50]);
  assert.ok(quote({ cost: 1000, ship: 9000, country: 'DE', origin: 'DE', group: 'x' }, rates, settings({}, { ...RULE, mult: 1.5 })).margin >= 0, 'never below the cost');
  assert.deepEqual(ruled({ mult: 4 }).before, { mult: 4 }); assert.equal(ruled({ v: 2, mult: 7 }).mult, 7);
  assert.equal(factorOf(settings({}, { mult: 4 }), { canvas: true, long: 60 }), 4, 'older settings stay as they are');
});

test('the ad explains its material, names no print shop, no cost and no address', () => {
  const p = { id: 3, kind: 'canvas', title: 'Canvas (in)', text: ['Printful canvas', 'Cotton-polyester blend', 'Fabric weight: 10.15 oz/yd²', 'see www.maker.com'] }, v = { size: '24″×48″', color: '' };
  const h = usText({ title: 'Stille', story: 'A story.', p, v, promo: PROMO.en });
  assert.match(h, /Material and finish/); assert.match(h, /Cotton-polyester blend/); assert.match(h, /24 x 48 inches \(61 x 122 cm\)/); assert.doesNotMatch(h, /printful|maker\.com/i); assert.ok(!forbidden(h.replace(/<[^>]+>/g, ' ')));
  assert.ok(usTitle('A very long title of a work about the sea in winter with many words in it', 'canvas', v).length <= 80);
  const z = [{ id: 1, size: '8″×10″' }, { id: 2, size: '16″×24″' }, { id: 3, size: '24″×48″' }, { id: 4, size: '40″×60″' }];
  assert.deepEqual([firstSize('canvas', z, 'moderne-01').id, firstSize('canvas', z, 'moderne-02').id, firstSize('framed-canvas', z, 'x-01').id, firstSize('mug', z, 'x-01').id], [2, 3, 4, 1]);
});

test('the ads tab renders in every admin language with every state', async () => {
  const w = world({ a: ad(1, 20), b: ad(2, 20, { fee: 0.35 }), c: ad(3, 9000), d: ad(4, 20, { state: 'gagal', why: 'no picture yet' }), e: ad(5, 20, { fee: null }) }, { quantity: 10, amount: { value: '500', currency: 'USD' } }, () => [{}]);
  try { for (const lang of ADMIN_LANGS) for (const q of ['', '&keadaan=siap', '&keadaan=ditolak', '&m=tayang&n=3', '&m=tayang&n=0', '&m=turun', '&lanjut=1']) assert.doesNotMatch(await adsTab(w.e, lang, new URL(`https://rubiy.de/admin/ebay?tab=iklan${q}`)), /undefined|NaN|\[object|\{n\}|\{f\}/, `${lang} ${q}`); } finally { w.end(); }
});
