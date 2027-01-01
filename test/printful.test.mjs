// Printful next to Printify (owner, 26 Dec 2026): the Printful catalog rows, the size keys both services are compared on,
// and the owner's comparison page with real base prices and shipping to Germany.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { rows, templates, inEU, shipQueue, shipTable } from '../studio/printful.mjs';
import { shipOf, shipExact } from '../src/printful-shop.js';
import { KINDS, sizeKey, compareKind, comparison, productsPage } from '../src/printful.js';
import { settings } from '../src/pricing.js';

const kind = (k) => KINDS.find((x) => x.key === k);
const PY = { built: '2026-12-26T03:00:00Z', lines: {
  'poster:443': { key: 'poster', bp: 443, provider: { title: 'Print Pigeons', country: 'CZ' }, title: 'Matte Poster', text: ['Matte paper'], variants: [
    { id: 1, title: '12″ x 16″ / Matte', cost: 900, ship: { DE: [500, 200] } }, { id: 2, title: '18″ x 24″ / Matte', cost: 1500, ship: { DE: [700, 200] } }] },
  'tshirt:6': { key: 'tshirt', bp: 6, provider: { title: 'Textildruck Europa', country: 'DE' }, title: 'Unisex Heavy Cotton Tee', text: [], variants: [
    { id: 3, title: 'Black / M', cost: 1100, ship: { DE: [450, 150] } }] },
} };
const PF = { built: '2026-12-26T03:37:00Z', currency: 'USD', products: [
  { id: 1, type: 'POSTER', typeName: 'Poster', title: 'Enhanced Matte Paper Poster (in)', brand: null, model: null, text: ['Paper weight 189 g/m²'], variants: [
    { id: 10, name: 'Poster 12″×16″', size: '12″×16″', price: 800 }, { id: 11, name: 'Poster 18″×24″', size: '18″×24″', price: 1700 }], shipDE: { '12″×16″': { rate: 499 }, '18″×24″': { rate: 499 } } },
  { id: 71, type: 'T-SHIRT', typeName: 'T-Shirt', title: 'Unisex Staple T-Shirt', brand: 'Bella + Canvas', model: '3001', text: [], variants: [{ id: 20, name: 'Black / M', size: 'M', price: 1295 }], shipDE: { M: { rate: 469 } } },
] };

test('only variants that can be sent to the EU, prices in cents; templates per variant', () => {
  const v = rows([
    { id: 1, name: 'A', size: 'M', price: '12.95', availability_status: [{ region: 'EU', status: 'in_stock' }] },
    { id: 2, name: 'B', size: 'L', price: '12.95', availability_status: [{ region: 'US', status: 'in_stock' }, { region: 'EU', status: 'discontinued' }] },
    { id: 3, name: 'C', size: 'XL', price: '13.50', availability_status: [{ region: 'EU_LV', status: 'in_stock' }] },
  ]);
  assert.deepEqual(v.map((x) => [x.id, x.price]), [[1, 1295], [3, 1350]]);
  assert.equal(inEU({ availability_status: [{ region: 'EU_ES', status: 'in_stock' }] }), true);
  const t = templates({ min_dpi: 150, templates: [{ template_id: 9, image_url: 'https://x/t.png', template_width: 560, template_height: 295, print_area_left: 20, print_area_top: 18, print_area_width: 520, print_area_height: 202, is_template_on_front: true }],
    variant_mapping: [{ variant_id: 10, templates: [{ placement: 'front', template_id: 9 }] }] });
  assert.deepEqual(t.variants[10], ['front', 9, null]);
  assert.deepEqual(t.templates[9].area, [20, 18, 520, 202]);
});

test('sizes are compared on the same key: wall formats either way round, apparel letters, mugs in ounces', () => {
  assert.equal(sizeKey(kind('poster'), '12″ x 16″ / Matte'), '12×16″');
  assert.equal(sizeKey(kind('poster'), '16″×12″'), '12×16″');
  assert.equal(sizeKey(kind('tshirt'), 'Black / M'), 'M');
  assert.equal(sizeKey(kind('mug'), '11oz'), '11 oz');
});

test('the cheaper service per size, all in: base price plus shipping to Germany', () => {
  const r = compareKind(kind('poster'), PY, PF);
  const s12 = r.find((x) => x.size === '12×16″');
  assert.equal(s12.printify.total, 1400);
  assert.equal(s12.printful.total, 1299);
  assert.equal(s12.cheaper, 'printful');
  assert.equal(r.find((x) => x.size === '18×24″').cheaper, 'printful', 'one cent cheaper all in');
  const t = comparison(PY, PF).find((x) => x.kind === 'tshirt');
  assert.equal(t.rows[0].cheaper, 'printify');
  assert.equal(t.pick, 'printify');
});

test('admin: comparison on its own page; each print shop managed on its own page with maker, material and shipping per country', async () => {
  const h = productsPage('id', PY, PF, { usd: 1.1 });
  assert.match(h, /Perbandingan Printify dan Printful/);
  assert.match(h, /Rekomendasi: Printify/);
  assert.match(productsPage('en', PY, null, null), /No Printful catalog yet/);
  const { printifyPage, printfulPage } = await import('../src/admin-providers.js');
  const cat = { ...PY, printful: PF };
  const rates = { usd: 1.1, vat: { DE: 0.19, FR: 0.2 } };
  const all = (h2) => h2.replace(/<[^>]+>/g, ' ');
  const pf = all(await printfulPage({}, 'id', new URL('https://rubiy.de/admin/printful?semua=1&land=FR'), { catalog: cat, rates, ready: true, hook: { ok: true }, store: { id: '42' } }));
  assert.match(pf, /Bella \+ Canvas 3001/);
  assert.match(pf, /Ubah di Pusat Harga/);
  assert.match(pf, /Printful · Prancis/);
  assert.doesNotMatch(pf, /Printify ·/);
  const py = all(await printifyPage({}, 'id', new URL('https://rubiy.de/admin/printify'), { catalog: cat, rates, ready: true, hooks: { topics: { a: 1 } } }));
  assert.match(py, /Print Pigeons/);
  assert.match(pf, /Paper weight 189 g\/m²/);
  assert.match(py, /Ubah di Pusat Harga/);
  assert.doesNotMatch(py, /Bella \+ Canvas 3001/);
});

test('the Printful factor stays within 1.5–10 and follows the general factor when not set', () => {
  assert.equal(settings({}, { mult: 4 }).printful, 4);
  assert.equal(settings({}, { mult: 4, printful: 2.5 }).printful, 2.5);
  assert.equal(settings({}, { mult: 4, printful: 20 }).printful, 10);
});

test('shop: kinds from the product itself; metric sizes; a work only on a template of its own format', async () => {
  const { kindOf } = await import('../src/printful.js');
  const { pfStaticOffers, pfSize } = await import('../src/printful-shop.js');
  const { variantLabel } = await import('../src/catalog.js');
  assert.equal(kindOf({ type: 'T-SHIRT', typeName: 'T-Shirt', title: 'Unisex Staple T-Shirt | Bella + Canvas 3001' })?.key, 'tshirt');
  assert.equal(kindOf({ type: 'PHONE-CASE', typeName: 'Case', title: 'Clear Case for AirPods' }), null);
  assert.equal(kindOf({ type: 'EMBROIDERY', typeName: 'Hat', title: 'Dad hat' }), null);
  assert.equal(pfSize('A1 (59.4×84.1 cm)'), '23.39″×33.11″');
  const tpl = (id, orient, w, h) => [id, { cdn: `pf/t/${id}.png`, w: 1000, h: 1000, area: [0, 0, w, h], front: false, orient }];
  const cat = { printful: { products: [{
    id: 1, type: 'POSTER', typeName: 'Poster', title: 'Enhanced Matte Paper Poster (cm)', kind: 'poster', ship: { DE: [499, [3, 6]] },
    variants: [{ id: 10, size: '30×40 cm', price: 900 }, { id: 11, size: '50×50 cm', price: 1200 }],
    template: { templates: Object.fromEntries([tpl(1, 'vertical', 300, 400), tpl(2, 'horizontal', 400, 300), tpl(3, 'any', 500, 500)]), variants: { 10: ['default', 1, 2], 11: ['default', 3, null] } },
  }] } };
  const offer = (w, h, orient) => pfStaticOffers(cat, null, { w, h, mw: 9000, mh: 9000 * h / w, orient }, variantLabel, 'de')[0];
  const portrait = offer(3000, 4000, 'P');
  assert.deepEqual(portrait.variants.map((v) => [v.id, v.tpl]), [[10, 1]], 'portrait: the portrait template only');
  const landscape = offer(4000, 3000, 'L');
  assert.deepEqual(landscape.variants.map((v) => [v.id, v.tpl]), [[10, 2]], 'landscape: the landscape template, sides turned');
  assert.match(landscape.variants[0].label, /^40 × 30 cm/);
  assert.deepEqual(offer(4000, 4000, 'S').variants.map((v) => v.id), [11], 'square: the square format');
});

test('wall art: the portrait layouts are read too, so portrait works get their formats', () => {
  const t = (id, w, h, orientation) => ({ template_id: id, image_url: `https://x/${id}.png`, template_width: 1000, template_height: 1000, print_area_left: 0, print_area_top: 0, print_area_width: w, print_area_height: h, ...(orientation ? { orientation } : {}) });
  const wide = { min_dpi: 100, templates: [t(1, 800, 600, 'horizontal')], variant_mapping: [{ variant_id: 7, templates: [{ placement: 'default', template_id: 1 }] }, { variant_id: 8, templates: [{ placement: 'default', template_id: 1 }] }] };
  const tall = { min_dpi: 100, templates: [t(2, 600, 800, 'vertical')], variant_mapping: [{ variant_id: 7, templates: [{ placement: 'default', template_id: 2 }] }] };
  assert.deepEqual(templates(wide).variants, { 7: ['default', 1, null], 8: ['default', 1, null] }, 'before: landscape only');
  const r = templates(wide, tall);
  assert.deepEqual(r.variants, { 7: ['default', 2, 1], 8: ['default', 1, null] });
  assert.deepEqual([r.templates[1].orient, r.templates[2].orient], ['horizontal', 'vertical']);
  assert.equal(templates(wide, { ...tall, templates: [t(2, 600, 800)] }).templates[2].orient, 'vertical', 'read from the area when the answer does not say it');
  assert.deepEqual(templates(wide, wide).variants[7], ['default', 1, null], 'the same answer twice changes nothing');
});

test('Printful per-size shipping: missing and old rates asked first, the shop uses each size\'s own rate', () => {
  const p = { id: 7, variants: [{ id: 1, size: 'S' }, { id: 2, size: 'S' }, { id: 3, size: 'L' }], shipDE: { S: { rate: 400 }, L: { rate: 600 } }, ship: { FR: [900, [3, 5]], DE: [600, [2, 4]] } };
  const now = Date.parse('2026-12-28T00:00:00Z');
  const cache = { '7|S|FR': [500, [3, 5], '2026-12-27'], '7|L|AT': [800, [3, 6], '2026-10-01'] };
  const q = shipQueue([p], cache, now, 30, ['DE', 'FR', 'AT']);
  assert.deepEqual(q.map((x) => x.key), ['7|S|AT', '7|L|FR', '7|L|AT'], 'missing first, then the old one; fresh and Germany skipped');
  assert.equal(q.find((x) => x.key === '7|S|AT').id, 1, 'one variant per size');
  p.shipBy = shipTable(p, cache);
  assert.deepEqual(p.shipBy, { DE: { S: 400, L: 600 }, FR: { S: 500 }, AT: { L: 800 } });
  assert.equal(shipOf(p, p.variants[0], 'FR'), 500, 'own size rate');
  assert.equal(shipOf(p, p.variants[2], 'FR'), 900, 'not read yet: largest size rate');
  assert.equal(shipExact(p, p.variants[2], 'FR'), null);
  assert.equal(shipOf(p, p.variants[0], 'DE'), 400);
  assert.equal(shipOf({ ...p, shipBy: undefined }, p.variants[2], 'DE'), 600, 'Germany still from shipDE without the table');
});
