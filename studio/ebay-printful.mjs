// The designs of the eBay ads, made as real products in the owner's Printful account (1 Jan 2027: „Anda yg design d printful“).
// Printful's API creates products only in a store of the kind "native"; its eBay store takes its products from eBay. So every
// chosen work becomes a product with its print file in the native store, and once its ad is live and Printful's eBay store has
// read it, the same print file is put on that listing there, so that an eBay order is printed and sent by Printful.
// Making a design costs nothing and orders nothing. The log shows counts and Printful's error texts only.
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { ready, r2Get, r2GetJSON, r2Put, r2PutJSON, r2Delete } from './cf.mjs';
import { pfl } from './printful.mjs';
import { pfProducts } from '../src/printful-shop.js';
import { usPosition } from '../src/ebay-us.js';

const START = Date.now(), MINUTES = Number(process.env.MENIT || 25), MOST = Number(process.env.COBA || 1000), DAY = 86_400_000;
const BUCKET = 'rubiy-data', KEY = 'catalog/ebay-desain.json', CDN = 'https://cdn.rubiy.de';
const late = () => Date.now() - START > MINUTES * 60_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (k) => r2GetJSON(BUCKET, k).catch(() => null), clean = (e) => String(e.message).replace(/https?:\S+/g, '…').replace(/[^\w ,.:()/'-]/g, '').slice(0, 160);

// The picture exactly as it lies on the print area: cut where it fills the area, on a clear ground where it does not.
export async function printFile(master, pos) {
  const { width: mw } = await sharp(master).metadata(), { area_width: aw, area_height: ah, width: w, height: h, left, top } = pos.position;
  const k = Math.min(mw / w, 9000 / Math.max(aw, ah)), px = (x) => Math.round(x * k), W = px(aw), H = px(ah), iw = Math.max(1, px(w)), ih = Math.max(1, px(h));
  const x = px(left), y = px(top), full = x <= 0 && y <= 0 && x + iw >= W - 1 && y + ih >= H - 1;
  const art = sharp(master).resize(iw, ih, { fit: 'fill' });
  const cut = await art.extract({ left: Math.max(0, -x), top: Math.max(0, -y), width: Math.min(iw - Math.max(0, -x), W), height: Math.min(ih - Math.max(0, -y), H) }).toBuffer();
  if (full) return { body: await sharp(cut).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer(), type: 'image/jpeg', ext: 'jpg' };
  const body = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: cut, left: Math.max(0, x), top: Math.max(0, y) }]).png().toBuffer();
  return { body, type: 'image/png', ext: 'png' };
}

async function main() {
  if (!ready()) throw new Error('Cloudflare secrets missing');
  const [stores, catalog, ads, live, old] = await Promise.all([pfl('/stores'), json('catalog/printful.json'), json('config/ebay-iklan.json'), json('config/ebay-tayang.json'), json(KEY)]);
  const own = stores.find((x) => x.type === 'native'), shop = stores.find((x) => /ebay/i.test(x.type || '')), doc = { made: {}, linked: {}, lent: [], ...(old || {}) };
  const H = (s) => ({ 'X-PF-Store-Id': String(s.id) }), products = pfProducts({ printful: catalog }), n = { made: 0, had: 0, linked: 0, failed: 0 };
  const save = async () => { doc.at = new Date().toISOString(); await r2PutJSON(BUCKET, KEY, doc); };
  // print files are lent to Printful under an address nobody can guess, and taken back after two days
  for (const [k, at] of doc.lent) if (Date.now() - Date.parse(at) > 2 * DAY) await r2Delete('rubiy-art', k).catch(() => {});
  doc.lent = doc.lent.filter(([, at]) => Date.now() - Date.parse(at) <= 2 * DAY);
  const parts = (id, sku) => { const m = /^k:([a-z-]+-\d{2,4}):pf(\d+)$/.exec(id), v = Number(String(sku).split('-').pop()), p = m && products.find((x) => x.id === Number(m[2])); return p?.variants.some((x) => x.id === v) ? { work: m[1], p, v } : null; };
  const lend = async ({ work, p, v }) => {
    const [master, w] = await Promise.all([r2Get(BUCKET, `master/${work}.jpg`), json(`works/${work}.json`)]), pos = master && w && usPosition(p, { id: v }, w);
    if (!pos) throw new Error('no print file');
    const f = await printFile(master, pos), key = `eb/pf/${randomBytes(16).toString('hex')}.${f.ext}`;
    await r2Put('rubiy-art', key, f.body, f.type, { 'cache-control': 'no-store' });
    doc.lent.push([key, new Date().toISOString()]);
    return { type: pos.placement, url: `${CDN}/${key}`, filename: `${work}.${f.ext}` };
  };
  if (!own) console.log('no Printful store of the kind "native"');
  for (const [id, a] of own ? Object.entries(ads?.ads || {}) : []) {
    if (late() || n.made >= MOST) break;
    const x = a.offer && parts(id, a.sku);
    if (!x) continue;
    const have = doc.made[id];
    if (have?.sku === a.sku && have.price === a.price && have.title === a.title) { n.had += 1; continue; }
    try {
      const price = a.price.toFixed(2);
      if (have?.sku === a.sku) await pfl(`/store/products/${have.pid}`, { method: 'PUT', headers: H(own), body: JSON.stringify({ sync_product: { name: a.title }, sync_variants: [{ id: have.vid, retail_price: price }] }) });
      else {
        const r = await pfl('/store/products', { method: 'POST', headers: H(own), body: JSON.stringify({ sync_product: { external_id: a.sku, name: a.title, thumbnail: a.img?.[0] }, sync_variants: [{ external_id: a.sku, sku: a.sku, variant_id: x.v, retail_price: price, files: [await lend(x)] }] }) });
        const full = await pfl(`/store/products/${r.id}`, { headers: H(own) });
        if (have?.pid) await pfl(`/store/products/${have.pid}`, { method: 'DELETE', headers: H(own) }).catch(() => {});
        doc.made[id] = { pid: r.id, vid: full?.sync_variants?.[0]?.id || null };
      }
      Object.assign(doc.made[id], { sku: a.sku, price: a.price, title: a.title, at: new Date().toISOString() });
      n.made += 1;
      await save();
      await sleep(7000); // ten of these a minute at most
    } catch (e) { n.failed += 1; if (n.failed < 4) console.log(`design: ${clean(e)}`); if (n.failed > 12) break; }
  }
  // designs whose work is no longer chosen are taken out of the Printful store again
  for (const [id, m] of Object.entries(doc.made)) if (own && !ads?.ads?.[id] && (!live?.ads?.[id] || live.ads[id].off)) { await pfl(`/store/products/${m.pid}`, { method: 'DELETE', headers: H(own) }).catch(() => {}); delete doc.made[id]; await sleep(7000); }

  // live ads that Printful's eBay store has read by now: give them the print file
  const open = new Map(Object.entries(live?.ads || {}).filter(([, a]) => !a.off && !a.site && !doc.linked[a.sku]).map(([id, a]) => [a.sku, id]));
  if (shop && open.size) for (let off = 0; off < 2000 && open.size && !late(); off += 100) {
    const list = await pfl(`/sync/products?limit=100&offset=${off}`, { headers: H(shop) }).catch((e) => { console.log(`eBay store: ${clean(e)}`); return []; });
    for (const s of list || []) {
      if (s.variants > 0 && s.synced >= s.variants) continue;
      const d = await pfl(`/sync/products/${s.id}`, { headers: H(shop) }).catch(() => null);
      for (const sv of d?.sync_variants || []) {
        const id = open.get(sv.sku), x = id && parts(id, sv.sku);
        if (!x) continue;
        try { await pfl(`/sync/variant/${sv.id}`, { method: 'PUT', headers: H(shop), body: JSON.stringify({ variant_id: x.v, files: [await lend(x)] }) }); doc.linked[sv.sku] = { v: sv.id, at: new Date().toISOString() }; open.delete(sv.sku); n.linked += 1; await save(); await sleep(7000); } catch (e) { n.failed += 1; console.log(`link: ${clean(e)}`); }
      }
    }
    if ((list || []).length < 100) break;
  }
  doc.waiting = open.size;
  await save();
  console.log(`designs in Printful: ${Object.keys(doc.made).length} (new ${n.made}, unchanged ${n.had}, failed ${n.failed}) · live ads joined to the eBay store: ${Object.keys(doc.linked).length} (waiting ${open.size})`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(clean(e)); process.exit(1); });
