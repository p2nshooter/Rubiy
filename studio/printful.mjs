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
import { r2Put, r2PutJSON, r2GetJSON, ready, ensureBucket } from './cf.mjs';
import { EU } from '../src/pricing.js';
import { kindOf } from '../src/printful.js';

const KEY = String(process.env.PRINTFUL_API_KEY || '').replace(/\s+/g, '');
if (KEY && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${KEY}`);
const API = 'https://api.printful.com';
const SHOP_PER_KIND = 4;
const WALL = new Set(['canvas', 'framed-canvas', 'poster', 'framed-poster', 'acrylic', 'tapestry']);
const CDN = (process.env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
// Copy one picture to the public bucket once (a template picture never changes under its id); returns its CDN path.
async function mirror(url, base) {
  const ext = (String(url).match(/\.(png|jpe?g|webp)(?:\?|$)/i)?.[1] || 'png').toLowerCase().replace('jpeg', 'jpg');
  const key = `${base}.${ext}`;
  const head = await fetch(`${CDN}/${key}`, { method: 'HEAD' }).catch(() => null);
  if (head?.ok) return key;
  const r = await fetch(url).catch(() => null);
  if (!r?.ok) return null;
  const type = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  await r2Put('rubiy-art', key, Buffer.from(await r.arrayBuffer()), type, { 'cache-control': 'public, max-age=31536000, immutable' }).catch((e) => console.log(`mirror ${key}: ${e.message.slice(0, 80)}`));
  return key;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const START = Date.now();
// Per-size shipping to every EU country for the shop's products (owner, 27 Dec 2026: "Boleh"): Printful's own rate for each
// size, kept in R2 (catalog/printful-ship.json) and filled step by step. Each run asks only for rates that are missing or older
// than SHIP_MAX_AGE_DAYS, and stops asking after SHIP_STOP_MIN minutes so the job always finishes and stores the catalog.
const SHIP_CACHE = 'catalog/printful-ship.json';
const SHIP_MAX_AGE_DAYS = 30;
const SHIP_STOP_MIN = Number(process.env.SHIP_STOP_MIN || 120);
const DAY = 86_400_000;
// Which per-size rates to ask for: missing ones first, then the oldest, none younger than maxAge days.
export function shipQueue(products, cache, now = Date.now(), maxAge = SHIP_MAX_AGE_DAYS, countries = EU) {
  const todo = [];
  for (const p of products) {
    const bySize = new Map();
    for (const v of p.variants) if (!bySize.has(v.size || '')) bySize.set(v.size || '', v.id);
    for (const [size, id] of bySize) for (const cc of countries) {
      if (cc === 'DE') continue;
      const key = `${p.id}|${size}|${cc}`;
      const at = cache[key]?.[2] ? Date.parse(cache[key][2]) : 0;
      if (at && now - at < maxAge * DAY) continue;
      todo.push({ key, id, cc, at });
    }
  }
  return todo.sort((a, b) => a.at - b.at);
}
// The per-size table the shop reads: shipBy[country][size] = USD cents (Germany from shipDE).
export function shipTable(p, cache) {
  const by = {};
  for (const [size, r] of Object.entries(p.shipDE || {})) if (r?.rate >= 0) (by.DE ||= {})[size] = r.rate;
  for (const [key, r] of Object.entries(cache)) {
    const [id, size, cc] = key.split('|');
    if (String(p.id) === id && r?.[0] >= 0) (by[cc] ||= {})[size] = r[0];
  }
  return by;
}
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

// The layout template of each variant (for the preview: the product drawn with the work in its print area). For wall art the
// API answers one orientation only; `tall` is its answer to ?orientation=vertical, so that portrait works get their formats too.
export function templates(t, tall = null) {
  const all = [t, tall].filter((x) => x?.templates?.length);
  if (!all.length) return null;
  const byId = Object.fromEntries(all.flatMap((a) => a.templates.map((x) => [x.template_id, {
    image: x.image_url, bg: x.background_url, bgColor: x.background_color, w: x.template_width, h: x.template_height,
    area: [x.print_area_left, x.print_area_top, x.print_area_width, x.print_area_height], front: Boolean(x.is_template_on_front),
    orient: x.orientation || (tall ? (x.print_area_height > x.print_area_width ? 'vertical' : x.print_area_height < x.print_area_width ? 'horizontal' : 'any') : 'any'),
  }])));
  // per variant: [placement, template (portrait or any orientation), template for landscape works or null]
  const map = {}, lists = new Map();
  for (const m of all.flatMap((a) => a.variant_mapping || [])) lists.set(m.variant_id, [...(lists.get(m.variant_id) || []), ...(m.templates || [])]);
  for (const [variant, list] of lists) {
    const place = (list.find((x) => x.placement === 'front') || list.find((x) => x.placement === 'default') || list[0])?.placement;
    const same = list.filter((x) => x.placement === place && byId[x.template_id]);
    const vert = same.find((x) => byId[x.template_id].orient !== 'horizontal') || same[0];
    const hor = same.find((x) => byId[x.template_id].orient === 'horizontal' && x.template_id !== vert.template_id);
    if (vert) map[variant] = [place, vert.template_id, hor ? hor.template_id : null];
  }
  return { minDpi: all[0].min_dpi || null, templates: byId, variants: map };
}

async function shipTo(variantId, cc = 'DE') {
  const r = await pfl('/shipping/rates', { method: 'POST', body: JSON.stringify({ recipient: { country_code: cc }, items: [{ variant_id: String(variantId), quantity: 1 }], currency: 'USD' }) });
  const ok = (r || []).filter((x) => Number(x.rate) >= 0);
  const std = ok.find((x) => x.id === 'STANDARD') || ok.sort((a, b) => Number(a.rate) - Number(b.rate))[0];
  return std ? { rate: cents(std.rate), currency: std.currency, name: std.name, days: [std.minDeliveryDays, std.maxDeliveryDays] } : null;
}

async function main() {
  if (!KEY) { console.log('PRINTFUL_API_KEY missing — Printful catalog not built'); return; }
  const stores = await pfl('/stores').catch((e) => { console.log(`stores: ${e.message.slice(0, 120)}`); return null; });
  if (Array.isArray(stores) && stores.length) { STORE = stores[0].id; console.log(`stores: ${stores.length}, using store type ${stores[0].type || '?'}`); }
  // the shop places Printful orders after payment: say whether this key may read orders (nothing is created here)
  console.log(`orders access: ${await pfl('/orders?limit=1').then(() => 'yes').catch((e) => `no (${String(e.message).replace(/Bearer\s+\S+/g, '').slice(0, 80)})`)}`);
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
    const tall = tpl && WALL.has(kindOf(d.product || p)?.key) ? await pfl(`/mockup-generator/templates/${p.id}?orientation=vertical`).catch(() => null) : null;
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
      template: templates(tpl, tall), shipDE: ship,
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
    // the template pictures of the variants the shop uses, copied to the public CDN (cdn.rubiy.de/pf/…) for the preview
    for (const id of new Set(Object.values(p.template.variants).flatMap((m) => [m[1], m[2]]).filter(Boolean))) {
      const t = p.template.templates[id];
      if (t?.image) t.cdn = await mirror(t.image, `pf/t/${id}`);
      if (t?.bg) t.cdnBg = await mirror(t.bg, `pf/b/${id}`);
    }
    const ors = Object.values(p.template.templates).map((t) => t.orient);
    console.log(`shop ${String(p.id).padEnd(5)} ${kind.key.padEnd(14)} templates ${Object.keys(p.template.templates).length} (${[...new Set(ors)].join('/')}) · sizes ${[...new Set(p.variants.map((v) => v.size))].slice(0, 8).join(', ')}`);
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
  // per-size shipping for every EU country, filled step by step (see shipQueue)
  const shopProducts = cat.products.filter((p) => p.kind);
  const cache = (local > 0 || !ready() ? null : await r2GetJSON('rubiy-data', SHIP_CACHE).catch(() => null)) || {};
  const todo = shipQueue(shopProducts, cache);
  let asked = 0, got = 0;
  const saveCache = async () => { if (local < 0 && ready()) await r2PutJSON('rubiy-data', SHIP_CACHE, cache).catch((e) => console.log(`ship cache: ${e.message.slice(0, 80)}`)); };
  for (const t of todo) {
    if (Date.now() - START > SHIP_STOP_MIN * 60_000) break;
    const r = await shipTo(t.id, t.cc).catch(() => null);
    asked += 1;
    if (r) { cache[t.key] = [r.rate, r.days, new Date().toISOString().slice(0, 10)]; got += 1; }
    if (asked % 300 === 0) await saveCache();
    await sleep(520);
  }
  await saveCache();
  let left = 0, cells = 0;
  for (const p of shopProducts) {
    p.shipBy = shipTable(p, cache);
    const sizes = new Set(p.variants.map((v) => v.size || '')).size;
    const have = EU.reduce((n, cc) => n + Object.keys(p.shipBy[cc] || {}).length, 0);
    cells += sizes * EU.length; left += Math.max(0, sizes * EU.length - have);
  }
  console.log(`per-size shipping: asked ${asked}, got ${got} this run · ${cells - left}/${cells} size×country rates known, ${left} still missing`);
  console.log(`Printful: ${cat.products.length} products kept, ${skipped} skipped (discontinued, embroidery only or not sent to the EU), currency ${cat.currency}`);
  if (local > 0) { writeFileSync(process.argv[local + 1], JSON.stringify(cat, null, 1)); console.log('written locally'); return; }
  if (!ready()) throw new Error('Cloudflare secrets missing');
  await ensureBucket('rubiy-data');
  await r2PutJSON('rubiy-data', 'catalog/printful.json', cat);
  await r2PutJSON('rubiy-data', `catalog/history/printful-${cat.built.slice(0, 10)}.json`, cat);
  console.log('Printful catalog stored');
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
