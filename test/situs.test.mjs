// Websites for sale: tested first, sold from the owner's home country, and never the ones the owner keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { faults } from '../studio/uji-situs.mjs';
import { due, KEEP } from '../studio/websites.mjs';
import { sellable, siteText, siteTitle, advice } from '../src/websites.js';
import { guard, awayOf } from '../src/ebay-us.js';
import { forbidden } from '../src/ebay-shop.js';

const page = (x = '') => `<html lang="en"><head><title>A page</title><meta name="viewport" content="width=device-width"></head><body><h1>Title</h1><p>${'word '.repeat(80)}</p>${x}</body></html>`;

test('a finished page has no fault; unfinished, empty and insecure ones have', () => {
  assert.deepEqual(faults(page()), []);
  assert.deepEqual(faults(page('<p>todos los temas, coming soon to the theatre of Mexico</p><script>const a = {{x:1}}; // TODO: later</script>')), []);
  assert.deepEqual(faults(page('<h2>Coming soon</h2>')), ['announces something unfinished']);
  assert.deepEqual(faults(page('<p>TODO: write this</p>')), ['unfinished text']);
  assert.deepEqual(faults(page('<img src="http://x.de/a.jpg">')), ['insecure parts']);
  assert.deepEqual(faults('<html><body>Hi</body></html>'), ['no title', 'no main heading', 'not made for phones', 'hardly any text']);
});

test('only a website that passed its test may be sold, and the owner’s own businesses never', () => {
  assert.equal(sellable({ domain: 'a.de' }), false); assert.equal(sellable({ test: { ok: false } }), false);
  assert.equal(sellable({ off: true, test: { ok: true } }), false); assert.equal(sellable({ test: { ok: true } }), true);
  for (const d of ['axto.dev', 'xaa.es', 'yapida.sch.id', 'axto.io', 'axto.my.id']) assert.ok(KEEP.includes(d));
  const now = Date.parse('2027-01-10T00:00:00Z'), ago = (h) => new Date(now - h * 3_600_000).toISOString();
  assert.deepEqual([due(null, now), due({ ok: true, at: ago(24) }, now), due({ ok: true, at: ago(200) }, now), due({ ok: false, at: ago(5) }, now), due({ ok: false, at: ago(7) }, now)], [true, false, true, false, true]);
});

test('prints from abroad wait for eBay’s approval and leave the monthly limit to the websites', () => {
  const no = { errors: [{ errorId: 25019, parameters: [{ value: 'You are based in Indonesia, and the item location of this listing is outside of Indonesia.' }] }] };
  assert.equal(awayOf(no), true); assert.equal(awayOf({ errors: [{ errorId: 25019, message: 'improper words' }] }), false); assert.equal(awayOf({ feeSummaries: [] }), false);
  const ad = (price, x = {}) => ({ offer: 'o', price, fee: 0, ...x }), g = guard({ print: ad(20, { away: 1, fee: null }), a: ad(900, { site: 1 }), b: ad(300, { site: 1 }), c: ad(900, { site: 1 }) }, { quantity: 9, amount: { value: '1300', currency: 'USD' } });
  assert.deepEqual([g.print.state, g.print.why, g.b.state, g.a.state, g.c.why], ['tahan', 'izin', 'siap', 'siap', 'batas']);
});

test('the ad of a course site says what it is and keeps eBay’s rules', () => {
  const s = { domain: 'luaja.com', name: 'LUAJA', lang: 'id', app: 4900, pages: 558, n: 0, nEn: 0, tools: [], own: { expansion: 'Language course site', tagline: 'Courses', description: 'Lessons', topics: [] }, en: { expansion: 'Language course site', tagline: 'Courses', description: 'Lessons', topics: [] } }, t = siteText(s, 'en');
  assert.equal(advice(s), 4900); assert.match(siteTitle(s, 'en'), /^Web app \+ Domain luaja\.com/); assert.ok(siteTitle(s, 'en').length <= 80);
  assert.match(t, /language schools/); assert.equal(forbidden(t.split(s.domain).join(' ')), false);
});
