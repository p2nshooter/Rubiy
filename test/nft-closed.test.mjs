// Print only (owner, 30 Dec 2026): without NFT_SALES="on" nothing new is offered as an NFT; sold ones stay reachable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { chainOf } from '../src/nft.js';

class R2 {
  constructor() { this.m = new Map(); }
  async get(k) { const v = this.m.get(k); return v ? { etag: 'e', uploaded: new Date(), json: async () => JSON.parse(v), text: async () => v } : null; }
  async put(k, body) { this.m.set(k, String(body)); return { etag: 'e' }; }
  async delete() {}
  async list({ prefix = '' } = {}) { return { objects: [...this.m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: new Date() })), truncated: false }; }
}
const env = { DATA: new R2(), BACKUP: new R2(), SIGNING_KEY: 'k', SITE_URL: 'https://rubiy.de', ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
const req = (path, init = {}) => worker.fetch(new Request(`https://rubiy.de${path}`, { ...init, headers: { 'user-agent': 'bot', 'cf-ipcountry': 'DE', ...init.headers } }), env, { waitUntil() {} });
const work = (id) => ({ id, gallery: 'moderne', token: Number(id.split('-')[1]), w: 1600, h: 1600, orient: 'S', title: { de: 'Probe', en: 'Test', fr: 'Essai' }, story: { de: 'Text.', en: 'Text.', fr: 'Texte.' } });

test('prints only: no new NFT is offered, a sold one keeps its page', async () => {
  const works = [work('moderne-90'), work('moderne-91')];
  await env.DATA.put('index.json', JSON.stringify({ works }));
  for (const w of works) await env.DATA.put(`works/${w.id}.json`, JSON.stringify(w));
  await env.DATA.put(`nft/owners-${chainOf(env)}.json`, JSON.stringify({ works: { 'moderne-91': `0x${'11'.repeat(20)}` } }));
  for (const path of ['/', '/werke', '/galerie/moderne', '/werk/moderne-90', '/ueber', '/en', '/en/werk/moderne-90']) {
    const r = await req(path), h = await r.text();
    assert.equal(r.status, 200, path);
    assert.ok(!/href="[^"]*\/nft(?:["/?#])/.test(h) && !/\bNFTs?\b/.test(h), `${path}: ${h.match(/.{40}(\/nft|\bNFT).{40}/)?.[0]}`);
  }
  for (const [path, gone] of [['/agb', 'Jedes Werk wird zusätzlich'], ['/en/agb', 'Every work is also sold'], ['/fr/agb', 'Chaque œuvre est en outre vendue']]) {
    const terms = await (await req(path)).text();
    assert.ok(!terms.includes(gone), path);
    assert.match(terms, /Neue NFTs werden nicht mehr|New NFTs are no longer|plus de nouveaux NFT/, path);
  }
  assert.equal((await req('/nft')).headers.get('location'), 'https://rubiy.de/werke');
  assert.equal((await req('/nft/moderne-90')).headers.get('location'), 'https://rubiy.de/werk/moderne-90');
  assert.equal((await req('/nft/moderne-91')).status, 200);
  const quote = await req('/api/nft/quote', { method: 'POST', body: JSON.stringify({ work: 'moderne-90', currency: 'eth' }), headers: { 'content-type': 'application/json', origin: 'https://rubiy.de' } });
  assert.equal(quote.status, 410);
  assert.doesNotMatch(await (await req('/sitemap.xml')).text(), /\/nft/);
});
