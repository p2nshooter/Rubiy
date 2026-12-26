// Builds the Printful side of the Rubiy catalog from LIVE Printful data and stores it in R2 (rubiy-data/catalog/printful.json),
// next to the Printify catalog (studio/catalog.mjs). Owner, 26 Dec 2026: "gunakan printful seperti printify … kasih harga asli
// di portal admin di setiap produk dan ukurannya serta bahan dan pembuatnya … biaya kirim … compare mana yg lebih murah".
// Nothing is guessed: products, variants (size, colour), base prices, the maker's text, the layout templates used for the
// interactive preview and the shipping rates all come from api.printful.com. Read only: no product, file or order is made.
//
// Env: PRINTFUL_API_KEY (repo secret) + the Cloudflare secrets used by studio/cf.mjs. `--local out.json` writes a file instead
// of R2. Shipping is asked for Germany for every size of a product (the admin comparison); the shop asks Printful live for
// the buyer's own country.
import { writeFileSync } from 'node:fs';
import { r2PutJSON, ready, ensureBucket } from './cf.mjs';
import { EU } from '../src/pricing.js';
import { kindOf } from '../src/printful.js';

const KEY = String(process.env.PRINTFUL_API_KEY || '').replace(/\s+/g, '');
if (KEY && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${KEY}`);
const API = 'https://api.printful.com';
const SHOP_PER_KIND = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const local = process.argv.indexOf('--local');
let STORE = null;

// Techniques that print a picture (embroidery and knitting cannot reproduce a painting).
export const PRINTS = new Set(['DTG', 'SUBLIMATION', 'DIGITAL', 'DTFILM', 'UV', 'DTF']);
export const EU_REGIONS = /^EU(_|$)/;

export async function pfl(path, init = {}, key = KEY, fetcher = fetch) {
  for (let i = 0; i < 8; i += 1) {
    const headers = { Authorization: `Bearer ${key}`, 'content-type': 'application/json', 'User-Agent': 'Rubiy-Studio', ...(STORE ? { 'X-PF-Store-Id': String(STORE) } : {}), ...(init.headers || {}) };
    const r = await fetcher(API + path, { ...init, headers }).catch(() => null);
    if (r?.ok) return (await r.json().catch(() => ({}))).result;
    if (r && r.status === 429) { await sleep(1000 * (Number(r.headers.get('retry-after')) || 60)); continue; }
    if (r && r.status < 500) {
      const t = await r.text().catch(() => '');
      throw new Error(`printful ${init.method || 'GET'} ${path.split('?')[0]}: ${r.status} ${t.slice(0, 200)}`);
    }
    await sleep(2000 * (i + 1));
  }
  throw new Error(`printful ${path}: no answer`);
}

const cents = (s) => Math.round(Number(s) * 100);
const text = (s = '') => String(s).replace(/<br *\/?>|<\/(div|p|li|h\d)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .split('\n').map((x) => x.replace(/^\s*[•·.:-]\s*/, '').trim()).filter(Boolean);
export const inEU = (v) => (v.availability_status || []).some((a) => EU_REGIONS.test(a.region) && a.status === 'in_stock');

// One row per variant that can be sent to the EU.
export function rows(variants) {
  return variants.filter((v) => inEU(v) && Number(v.price) > 0).map((v) => ({
    id: v.id, name: v.name, size: v.size || null, color: v.color || null, colorCode: v.color_code || null, image: v.image || null, price: cents(v.price),
  }));
}

// The layout template of each variant (for the preview: the product drawn with the work in its print area).
export function templates(t) {
  if (!t?.templates?.length) return null;
  const byId = Object.fromEntries(t.templates.map((x) => [x.template_id, {
    image: x.image_url, bg: x.background_url, bgColor: x.background_color, w: x.template_width, h: x.template_height,
    area: [x.print_area_left, x.print_area_top, x.print_area_width, x.print_area_height], front: Boolean(x.is_template_on_front), orient: x.orientation || 'any',
  }]));
  const map = {};
  for (const m of t.variant_mapping || []) {
    const front = (m.templates || []).find((x) => x.placement === 'front' || x.placement === 'default') || m.templates?.[0];
    if (front && byId[front.template_id]) map[m.variant_id] = [front.placement, front.template_id];
  }
  return { minDpi: t.min_dpi || null, templates: byId, variants: map };
}

async function shipTo(variantId, cc = 'DE') {
  const r = await pfl('/shipping/rates', { method: 'POST', body: JSON.stringify({ recipient: { country_code: cc }, items: [{ variant_id: String(variantId), quantity: 1 }], currency: 'USD' }) });
  const std = (r || []).filter((x) => Number(x.rate) >= 0).sort((a, b) => Number(a.rate) - Number(b.rate))[0];
  return std ? { rate: cents(std.rate), currency: std.currency, name: std.name, days: [std.minDeliveryDays, std.maxDeliveryDays] } : null;
}

async function main() {
  if (!KEY) { console.log('PRINTFUL_API_KEY missing — Printful catalog not built'); return; }
  const stores = await pfl('/stores').catch((e) => { console.log(`stores: ${e.message.slice(0, 120)}`); return null; });
  if (Array.isArray(stores) && stores.length) { STORE = stores[0].id; console.log(`stores: ${stores.length}, using store type ${stores[0].type || '?'}`); }
  const cats = await pfl('/categories').catch(() => null);
  const catName = Object.fromEntries((cats?.categories || []).map((c) => [c.id, c.title]));
  const list = await pfl('/products');
  const cat = { built: new Date().toISOString(), source: 'api.printful.com', currency: 'USD', products: [] };
  let skipped = 0;
  for (const p of list || []) {
    const tech = (p.techniques || []).map((x) => x.key);
    if (p.is_discontinued || !tech.some((x) => PRINTS.has(x))) { skipped += 1; continue; }
    const d = await pfl(`/products/${p.id}`).catch((e) => { console.log(`! ${p.id}: ${e.message.slice(0, 120)}`); return null; });
    if (!d) continue;
    if (d.product?.currency && d.product.currency !== 'USD') cat.currency = d.product.currency;
    const vs = rows(d.variants || []);
    if (!vs.length) { skipped += 1; continue; }
    const tpl = await pfl(`/mockup-generator/templates/${p.id}`).catch(() => null);
    // shipping to Germany: one variant for every distinct size (larger sizes can cost more to send)
    const bySize = new Map();
    for (const v of vs) if (!bySize.has(v.size || '')) bySize.set(v.size || '', v.id);
    const ship = {};
    for (const [size, id] of [...bySize].slice(0, 24)) {
      const s = await shipTo(id).catch(() => null);
      if (s) ship[size] = s;
      await sleep(550);
    }
    const prod = d.product || p;
    cat.products.push({
      id: p.id, type: prod.type, typeName: prod.type_name, title: prod.title, brand: prod.brand || null, model: prod.model || null,
      category: catName[prod.main_category_id] || null, categoryId: prod.main_category_id || null, image: prod.image || null,
      techniques: tech, placements: (prod.files || []).map((f) => f.type).filter(Boolean), text: text(prod.description), variants: vs,
      template: templates(tpl), shipDE: ship,
    });
    const prices = vs.map((v) => v.price);
    const de = Object.values(ship).map((s) => s.rate);
    console.log(`${String(p.id).padEnd(5)} ${(prod.type || '').padEnd(14)} ${String(prod.title || '').slice(0, 48).padEnd(48)} ${vs.length} EU variants · ${Math.min(...prices)}–${Math.max(...prices)} · ship DE ${de.length ? `${Math.min(...de)}–${Math.max(...de)}` : '–'} (cents) · template ${tpl ? 'yes' : 'no'}`);
    await sleep(600);
  }
  // The products the shop offers (the kinds both services make, printed, not embroidered): shipping to every EU country, asked
  // for the product's priciest variant (the largest), so a price shown in the shop never charges less than Printful bills.
  // At most SHOP_PER_KIND products per kind (the cheapest base prices first), so the shop stays clear.
  const perKind = {};
  for (const p of [...cat.products].sort((a, b) => Math.min(...a.variants.map((v) => v.price)) - Math.min(...b.variants.map((v) => v.price)))) {
    const kind = kindOf(p);
    if (!kind || !p.template) continue;
    if ((perKind[kind.key] = (perKind[kind.key] || 0) + 1) > SHOP_PER_KIND) continue;
    p.kind = kind.key;
    const big = [...p.variants].sort((a, b) => b.price - a.price)[0];
    const ship = {};
    for (const cc of EU) {
      const r = cc === 'DE' && p.shipDE[big.size || ''] ? p.shipDE[big.size || ''] : await shipTo(big.id, cc).catch(() => null);
      if (r) ship[cc] = [r.rate, r.days];
      if (cc !== 'DE') await sleep(520);
    }
    p.ship = ship;
    console.log(`shop ${String(p.id).padEnd(5)} ${kind.key.padEnd(14)} shipping to ${Object.keys(ship).length}/${EU.length} EU countries`);
  }
  console.log(`Printful: ${cat.products.length} products kept, ${skipped} skipped (discontinued, embroidery only or not sent to the EU), currency ${cat.currency}`);
  if (local > 0) { writeFileSync(process.argv[local + 1], JSON.stringify(cat, null, 1)); console.log('written locally'); return; }
  if (!ready()) throw new Error('Cloudflare secrets missing');
  await ensureBucket('rubiy-data');
  await r2PutJSON('rubiy-data', 'catalog/printful.json', cat);
  await r2PutJSON('rubiy-data', `catalog/history/printful-${cat.built.slice(0, 10)}.json`, cat);
  console.log('Printful catalog stored');
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
