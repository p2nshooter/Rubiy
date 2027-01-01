import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publish, withdraw, merge, adsTab, BATCH } from '../src/ebay-tayang.js';
import { ebayPage, ebaySave, forbidden, PROMO } from '../src/ebay-shop.js';
import { feeOf, guard, usPrice, usTitle, usText, firstSize, overLimit, leftOf, FREE_ADS } from '../src/ebay-us.js';
import { quote, settings, ruled, factorOf, longIn, usdOf, RULE } from '../src/pricing.js';
import { hargaPage, hargaSave } from '../src/admin-harga.js';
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

test('above the monthly selling limit an ad waits, it is not called an error', async () => {
  const no = { errors: [{ errorId: 25002, message: 'A user error has occurred. This listing would cause you to exceed the amount you can list. You can list up to USD 1,250.00 more in total sales this month.' }] };
  assert.ok(overLimit(no)); assert.equal(leftOf(no), 1250); assert.ok(!overLimit({ errors: [{ errorId: 25002, message: 'Item specific Brand is missing' }] })); assert.equal(leftOf({}), null);
  const w = world({ 'k:moderne-01:pf3': ad(1, 1555.99), 'k:moderne-02:pf3': ad(2, 5202.99, { fee: null, over: 1 }) }, null, (p) => (p.endsWith('get_listing_fees') ? [no, { status: 400 }] : [{ listingId: '5' }]));
  try {
    assert.equal((await publish(w.e)).done, 0); assert.ok(!w.calls.some(([, p]) => p.endsWith('/publish')));
    const h = await adsTab(w.e, 'id', new URL('https://rubiy.de/admin/ebay?tab=iklan')); assert.match(h, /2 iklan menunggu batas jual/); assert.doesNotMatch(h, /Perlu diperbaiki/);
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

test('one price for rubiy.de and eBay.com: 10x, every canvas 50x to 100x, never below the cost', () => {
  const s = settings({}, RULE), rates = { usd: 1.1, vat: { DE: 0.19 } }, q = (cost, x = {}) => quote({ cost, ship: 600, country: 'DE', origin: 'DE', group: 'wall', ...x }, rates, s);
  assert.deepEqual([usdOf(607, 10), usdOf(3111, 50), usdOf(6936, 75), usdOf(13770, 100)], [60.99, 1555.99, 5202.99, 13770.99]);
  assert.deepEqual([usPrice(607, 499, 10), usPrice(6936, 1500, factorOf(s, { canvas: true, long: longIn('24″×48″') }))], [60.99, 5202.99]);
  assert.ok(Math.abs(q(607).total * 1.1 - 60.99) < 1.2, String(q(607).total)); assert.equal(Math.round((q(607).item + q(607).shipping) * 100) / 100, q(607).total);
  assert.ok(Math.abs(q(6936, { canvas: true, long: 48 }).total * 1.1 - 5202.99) < 1.2);
  const f = (size, x) => factorOf(s, { ...x, long: longIn(size) });
  assert.deepEqual([f('40″×60″', { canvas: true }), f('30″×40″', { canvas: true }), f('24″×36″', { canvas: true, framed: true }), f('24″×36″', { canvas: true }), f('20″×30″', { canvas: true, framed: true }), f('24″×60″', {}), f('70×100 cm', { canvas: true })], [100, 75, 50, 50, 50, 10, 75]);
  assert.ok(quote({ cost: 1000, ship: 9000, country: 'DE', origin: 'DE', group: 'x' }, rates, settings({}, { ...RULE, mult: 1.5 })).margin >= 0, 'never below the cost');
  assert.deepEqual(ruled({ mult: 4 }).before, { mult: 4 }); assert.equal(ruled({ v: 2, mult: 7 }).mult, 7);
  assert.equal(factorOf(settings({}, { mult: 4 }), { canvas: true, long: 60 }), 4, 'older settings stay as they are');
});

// two Printful products as the catalog job writes them
const size = (id, text, price) => ({ id, size: text, color: '', price }), shape = { templates: { 1: { cdn: 'pf/t/1.png', w: 300, h: 400, area: [0, 0, 300, 400], front: false, orient: 'any' } } };
const product = (id, kind, title, type, variants) => ({ id, kind, title, type, text: [], variants, template: { ...shape, variants: Object.fromEntries(variants.map((v) => [v.id, ['default', 1, null]])) }, ship: { DE: [900, [3, 6]] } });
const GOODS = { lines: {}, printful: { products: [product(3, 'canvas', 'Canvas (in)', 'CANVAS', [size(7, '16″×24″', 3111), size(9, '24″×48″', 6936), size(11, '40″×60″', 13770)]), product(19, 'mug', 'White Glossy Mug', 'MUG', [size(1320, '11 oz', 607)])] } };
const US = { ship: { '3|16″×24″': 1200, '3|24″×48″': 1900, '3|40″×60″': 4900, '19|11 oz': 650 }, out: [] };

test('the price centre: one button changes rubiy.de, the live ads at eBay and the drafts; a wrong number saves nothing', async () => {
  const sent = [], w = world({ 'k:moderne-01:pf3': ad(1, 1555.99, { sku: 'RB-moderne-01-3-7' }), 'k:moderne-02:pf3': ad(2, 5202.99, { sku: 'RB-moderne-02-3-9' }), 'k:moderne-03:pf19': ad(3, 60.99, { sku: 'RB-moderne-03-19-1320' }), 'w:a.example': ad(4, 400, { site: 1, sku: 'RB-WEB-a-example' }) }, null, (p, b) => {
    sent.push([p, b]);
    if (p.endsWith('bulk_update_price_quantity')) return [{ responses: b.requests.map((r) => ({ offerId: r.offers[0].offerId, statusCode: 200 })) }];
    if (p.endsWith('get_listing_fees')) return [fees(0)];
    if (p.endsWith('/publish')) return [{ listingId: '77' }];
    return [{ offerId: 'o3', status: 'UNPUBLISHED', sku: 'RB-moderne-03-19-1320', marketplaceId: 'EBAY_US', categoryId: '20695', pricingSummary: { price: { value: '60.99', currency: 'USD' } } }];
  });
  const put = (k, v) => w.e.DATA.put(k, JSON.stringify(v)), read = async (k) => (await w.e.DATA.get(k))?.json(), form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
  try {
    await put('catalog/current.json', { lines: {} }); await put('catalog/printful.json', GOODS.printful); await put('catalog/printful-us.json', US); await put('rates/current.json', { usd: 1.1, date: '2027-01-01', vat: { DE: 0.19 } });
    await put('config/ebay-tayang.json', { ads: { 'k:moderne-01:pf3': { offer: 'o1', sku: 'RB-moderne-01-3-7', price: 1555.99, listing: '5', online: at } }, no: {} });
    assert.equal(await hargaSave(w.e, form({ x: '12', c: '200', m1: '80', m15: '100' })), ''); assert.equal(await read('config/pricing.json'), undefined);
    assert.equal(await hargaSave(w.e, form({ x: '12', c: '60', m1: '80', m15: '100' })), '/admin/harga?m=ok&n=3&l=1');
    const cfg = await read('config/pricing.json'); assert.deepEqual([cfg.v, cfg.mult, cfg.printful, cfg.premium], [2, 12, 12, { c: 60, m1: 80, m15: 100 }]);
    assert.deepEqual(sent.find(([p]) => p.endsWith('bulk_update_price_quantity'))[1].requests, [{ sku: 'RB-moderne-01-3-7', offers: [{ offerId: 'o1', price: { value: '1866.99', currency: 'USD' } }] }]);
    assert.equal(w.live().ads['k:moderne-01:pf3'].price, 1866.99);
    assert.deepEqual((await read('config/ebay-harga.json')).p, { 'k:moderne-01:pf3': 1866.99, 'k:moderne-02:pf3': 5548.99, 'k:moderne-03:pf19': 72.99 });
    await publish(w.e, ['k:moderne-03:pf19']);
    const order = w.calls.filter(([, p]) => p.includes('/offer/o3')).map(([m, p]) => `${m} ${p.split('/offer/')[1]}`);
    assert.deepEqual(order, ['GET o3', 'PUT o3', 'POST o3/publish'], 'a draft gets its new price before it goes online');
    const body = sent.filter(([p]) => p.endsWith('/offer/o3'))[1][1]; assert.equal(body.pricingSummary.price.value, '72.99'); assert.equal(body.offerId, undefined); assert.equal(body.categoryId, '20695');
    assert.equal(w.live().ads['k:moderne-03:pf19'].price, 72.99);
    for (const lang of ADMIN_LANGS) for (const q of ['', '?m=ok&n=3&l=1', '?m=ok&n=3&l=1&x=2', '?m=ok&e=1']) {
      const h = await hargaPage(w.e, lang, new URL(`https://rubiy.de/admin/harga${q}`));
      assert.doesNotMatch(h, /undefined|NaN|\[object|\{[a-z]\}/, `${lang} ${q}`); assert.match(h, /data-tier="m15"/); assert.match(h, /name="x"[^>]*value="12"/); assert.match(h, /\$72\.99/);
    }
  } finally { w.end(); }
});

test('the ad explains its material, names no print shop, no cost and no address', () => {
  const p = { id: 3, kind: 'canvas', title: 'Canvas (in)', text: ['Printful canvas', 'Cotton-polyester blend', 'Fabric weight: 10.15 oz/yd²', 'see www.maker.com'] }, v = { size: '24″×48″', color: '' };
  const h = usText({ title: 'Stille', story: 'A story.', p, v, promo: PROMO.en });
  assert.match(h, /Material and finish/); assert.match(h, /Cotton-polyester blend/); assert.match(h, /24 x 48 inches \(61 x 122 cm\)/); assert.doesNotMatch(h, /printful|maker\.com/i); assert.ok(!forbidden(h.replace(/<[^>]+>/g, ' ')));
  const max = { long: 36, text: '24 x 36 inches (61 x 91 cm)' }, big = usText({ title: 'Stille', p, v, promo: PROMO.en, max });
  assert.match(big, /Sold without an outer frame/); assert.match(big, /our wood frames go up to 24 x 36 inches/); assert.match(big, /Why this canvas has its price/); assert.doesNotMatch(big, /hand-?painted by|limited edition|museum/i);
  assert.match(usText({ title: 'S', p: { ...p, kind: 'framed-canvas' }, v: { size: '24″×36″' }, promo: PROMO.en, max }), /largest size we make with a frame/);
  assert.ok(usTitle('A very long title of a work about the sea in winter with many words in it', 'canvas', v).length <= 80);
  const z = [{ id: 1, size: '8″×10″' }, { id: 2, size: '16″×24″' }, { id: 3, size: '24″×48″' }, { id: 4, size: '40″×60″' }];
  assert.deepEqual([firstSize('canvas', z, 'moderne-01').id, firstSize('canvas', z, 'moderne-02').id, firstSize('framed-canvas', z, 'x-01').id, firstSize('mug', z, 'x-01').id], [2, 3, 4, 1]);
});

test('the ads tab renders in every admin language with every state', async () => {
  const w = world({ a: ad(1, 20), b: ad(2, 20, { fee: 0.35 }), c: ad(3, 9000), d: ad(4, 20, { state: 'gagal', why: 'no picture yet' }), e: ad(5, 20, { fee: null }) }, { quantity: 10, amount: { value: '500', currency: 'USD' } }, () => [{}]);
  try { for (const lang of ADMIN_LANGS) for (const q of ['', '&keadaan=siap', '&keadaan=ditolak', '&m=tayang&n=3', '&m=tayang&n=0', '&m=turun', '&lanjut=1']) assert.doesNotMatch(await adsTab(w.e, lang, new URL(`https://rubiy.de/admin/ebay?tab=iklan${q}`)), /undefined|NaN|\[object|\{n\}|\{f\}/, `${lang} ${q}`); } finally { w.end(); }
});
