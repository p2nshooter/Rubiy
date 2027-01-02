import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arah, halamanTutup } from '../src/arah.js';

const minta = (jalur, host = 'rubiy.de', method = 'GET') => { const r = new Request(`https://${host}${jalur}`, { method }); Object.defineProperty(r, 'cf', { value: {} }); return arah(r, jalur, jalur); };

test('the owner\'s switch: normal, sent to a target, or the maintenance text; orders, legal pages and the portals stay open', async () => {
  const asli = globalThis.fetch, jam = Date.now; let isi = { a: {}, m: [] }, kini = 1_800_000_000_000, putus = false; const dibaca = [];
  Date.now = () => kini; globalThis.fetch = async (u) => { dibaca.push(String(u)); if (putus) throw new Error('putus'); return Response.json(isi); };
  try {
    assert.equal(await minta('/'), null); assert.equal(await minta('/katalog'), null); assert.equal(dibaca.length, 1);
    isi = { a: { 'rubiy.de': 'https://mediabahari.id/' }, m: [] }; kini += 5001;
    const r = await minta('/'); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://mediabahari.id/'); assert.notEqual(dibaca[0], dibaca[1]);
    for (const j of ['/konto', '/bestellstatus', '/impressum', '/agb', '/admin', '/api/health', '/partner']) assert.equal(await minta(j), null, j);
    isi = { a: {}, m: ['rubiy.de'], mt: { j: 'Libur <b>dulu</b>', t: 'Buka lagi Senin.' } }; kini += 5001;
    const t = await minta('/'), h = await t.text(); assert.equal(t.status, 503); assert.ok(h.includes('Libur &#60;b&#62;dulu') && h.includes('Buka lagi Senin.') && !h.includes('<b>dulu'));
    putus = true; kini += 5001; assert.equal((await minta('/')).status, 503, 'a short outage keeps the last state');
    isi = { a: {}, m: [] }; putus = false; kini += 5001; assert.equal(await minta('/'), null);
    assert.ok(halamanTutup().includes('<h1') && halamanTutup().includes('Maintenance'));
  } finally { globalThis.fetch = asli; Date.now = jam; }
});
