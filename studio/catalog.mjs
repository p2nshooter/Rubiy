// Builds the Rubiy product catalog from LIVE Printify data and stores it in R2 (rubiy-data/catalog/current.json).
// Nothing is guessed: product texts (materials), variants, print areas, production costs and shipping per EU country all
// come from api.printify.com. Production costs are read from a temporary product that is deleted right away.
//
// Env: PRINTIFY_API_KEY (repo secret) + the Cloudflare secrets used by studio/cf.mjs. `--local out.json` writes a file
// instead of R2.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { LINES } from '../src/lines.js';
import { EU } from '../src/pricing.js';
import { r2PutJSON, ready, ensureBucket } from './cf.mjs';

const KEY = String(process.env.PRINTIFY_API_KEY || process.env.PF || '').replace(/\s+/g, '');
if (KEY && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${KEY}`);
const API = 'https://api.printify.com/v1';
const UA = { 'User-Agent': 'Rubiy-Studio' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const local = process.argv.indexOf('--local');

async function pf(path, init = {}) {
  const base = path.startsWith('/v2/') ? 'https://api.printify.com' : API;
  for (let i = 0; i < 6; i += 1) {
    const r = await fetch(base + path, { ...init, headers: { Authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...UA, ...(init.headers || {}) } }).catch(() => null);
    if (r?.ok) return r.status === 204 ? {} : r.json().catch(() => ({}));
    if (r && r.status !== 429 && r.status < 500) {
      const t = await r.text().catch(() => '');
      throw new Error(`printify ${init.method || 'GET'} ${path.split('?')[0]}: ${r.status} ${t.slice(0, 300)}`);
    }
    await sleep(2000 * (i + 1));
  }
  throw new Error(`printify ${path}: no answer`);
}

// Printify descriptions are HTML; keep the maker's own sentences line by line.
const text = (h = '') => h.replace(/<br *\/?>|<\/(div|p|li|h\d)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"')
  .split('\n').map((s) => s.replace(/^\s*\.:\s*/, '').trim()).filter(Boolean);

// A tiny solid PNG for the cost probe (the probe product is deleted immediately).
function png(w = 600, h = 600) {
  const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x9a)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Static filters of a line (colours, sizes, phone models); artwork-dependent checks happen in the Worker.
function keep(l, v) {
  const t = v.title;
  if (l.colors && !t.split('/').some((x) => l.colors.test(x.trim()))) return false;
  if (l.sizes && !l.sizes.test(t)) return false;
  if (l.models && !l.models.test(t)) return false;
  return true;
}

function shipping(profiles, variantId) {
  const out = {};
  for (const c of EU) {
    const mine = profiles.filter((p) => p.variant_ids?.includes(variantId));
    let f = mine.filter((p) => p.countries?.includes(c));
    if (!f.length) f = mine.filter((p) => p.countries?.includes('REST_OF_THE_WORLD'));
    if (!f.length) continue;
    const best = f.sort((a, b) => a.first_item.cost - b.first_item.cost)[0];
    if (best.first_item?.currency && best.first_item.currency !== 'USD') throw new Error(`unexpected currency ${best.first_item.currency}`);
    out[c] = [best.first_item.cost, best.additional_items?.cost ?? best.first_item.cost];
  }
  return out;
}

// Printify's own delivery estimate for standard shipping (catalog v2): per EU country the range [from, to] in days
// over the variants we sell. Missing estimates stay missing – nothing is filled in by hand.
async function delivery(bp, pp, ids) {
  const out = {};
  let path = `/v2/catalog/blueprints/${bp}/print_providers/${pp}/shipping/standard.json`;
  for (let page = 0; path && page < 60; page += 1) {
    const j = await pf(path);
    for (const d of j.data || []) {
      const a = d.attributes || {};
      const cc = a.country?.code;
      const t = a.handlingTime;
      if (!ids.has(a.variantId) || !t || !(t.to > 0)) continue;
      for (const c of cc === 'REST_OF_THE_WORLD' ? EU : [cc]) {
        if (!EU.includes(c) || (cc === 'REST_OF_THE_WORLD' && out[c]?.exact)) continue;
        const o = out[c] && out[c].exact === (cc !== 'REST_OF_THE_WORLD') ? out[c] : { from: t.from, to: t.to, exact: cc !== 'REST_OF_THE_WORLD' };
        o.from = Math.min(o.from, t.from);
        o.to = Math.max(o.to, t.to);
        out[c] = o;
      }
    }
    const next = j.links?.next;
    path = next ? next.replace(/^https:\/\/api\.printify\.com/, '') : null;
  }
  return Object.fromEntries(Object.entries(out).map(([c, o]) => [c, [o.from, o.to]]));
}

async function costs(shop, image, bp, pp, variants) {
  const out = {};
  for (let i = 0; i < variants.length; i += 100) {
    const part = variants.slice(i, i + 100);
    const ids = part.map((v) => v.id);
    const body = {
      title: `Rubiy cost probe ${bp}/${pp} (deleted automatically)`, description: 'temporary', blueprint_id: bp, print_provider_id: pp,
      variants: ids.map((id) => ({ id, price: 99999, is_enabled: true })),
      print_areas: [{ variant_ids: ids, placeholders: [{ position: 'front', images: [{ id: image, x: 0.5, y: 0.5, scale: 1, angle: 0 }] }] }],
    };
    const p = await pf(`/shops/${shop}/products.json`, { method: 'POST', body: JSON.stringify(body) });
    try {
      for (const v of p.variants || []) if (ids.includes(v.id)) out[v.id] = { cost: v.cost, available: v.is_available !== false, grams: v.grams };
    } finally {
      await pf(`/shops/${shop}/products/${p.id}.json`, { method: 'DELETE' }).catch((e) => console.log(`! probe ${p.id} not deleted: ${e.message}`));
    }
    await sleep(800);
  }
  return out;
}

async function main() {
  if (!KEY) { console.log('PRINTIFY_API_KEY missing — catalog not built'); process.exit(1); }
  const shops = await pf('/shops.json');
  const shop = (shops.find((s) => /api|custom/i.test(s.sales_channel || '')) || shops[0])?.id;
  if (!shop) throw new Error('no Printify shop');
  console.log(`shops: ${shops.length}, using the ${shops.find((s) => s.id === shop)?.sales_channel || '?'} shop`);
  const up = await pf('/uploads/images.json', { method: 'POST', body: JSON.stringify({ file_name: 'rubiy-probe.png', contents: png().toString('base64') }) });

  const cat = { built: new Date().toISOString(), shop, source: 'api.printify.com', lines: {} };
  const bps = [];
  for (const l of LINES) { bps.push([l, l.bp]); if (l.bpLandscape) bps.push([l, l.bpLandscape]); }
  for (const [l, bp] of bps) {
    const [b, prov, vs, sh] = await Promise.all([
      pf(`/catalog/blueprints/${bp}.json`),
      pf(`/catalog/print_providers/${l.pp}.json`),
      pf(`/catalog/blueprints/${bp}/print_providers/${l.pp}/variants.json`),
      pf(`/catalog/blueprints/${bp}/print_providers/${l.pp}/shipping.json`),
    ]);
    const variants = (vs.variants || []).filter((v) => keep(l, v));
    const c = await costs(shop, up.id, bp, l.pp, variants);
    const rows = [];
    for (const v of variants) {
      const ph = (v.placeholders || []).find((p) => p.position === 'front') || v.placeholders?.[0];
      const k = c[v.id];
      if (!k || !(k.cost > 0) || !k.available) continue;
      const ship = shipping(sh.profiles || [], v.id);
      if (!Object.keys(ship).length) continue;
      rows.push({ id: v.id, title: v.title, options: v.options, pw: ph?.width, ph: ph?.height, cost: k.cost, ship });
    }
    const days = await delivery(bp, l.pp, new Set(rows.map((r) => r.id))).catch((e) => { console.log(`  (no delivery estimate: ${e.message.slice(0, 120)})`); return {}; });
    cat.lines[`${l.key}:${bp}`] = {
      key: l.key, bp, pp: l.pp, title: b.title, brand: b.brand, model: b.model, text: text(b.description),
      provider: { title: prov.title, city: prov.location?.city, country: prov.location?.country },
      handling: sh.handling_time || null, delivery: days, variants: rows,
    };
    const de = rows.map((r) => r.ship.DE?.[0]).filter((n) => n >= 0);
    console.log(`${l.key.padEnd(20)} bp ${String(bp).padEnd(5)} ${prov.title} (${prov.location?.country}) · ${rows.length}/${variants.length} variants · cost ${Math.min(...rows.map((r) => r.cost))}–${Math.max(...rows.map((r) => r.cost))} · ship DE ${Math.min(...de)}–${Math.max(...de)} (US cents) · DE ${days.DE ? `${days.DE[0]}–${days.DE[1]} days` : 'no estimate'}`);
    await sleep(600);
  }
  if (local > 0) { writeFileSync(process.argv[local + 1], JSON.stringify(cat, null, 1)); console.log('written locally'); return; }
  if (!ready()) throw new Error('Cloudflare secrets missing');
  console.log(`bucket rubiy-data: ${await ensureBucket('rubiy-data')}`);
  await r2PutJSON('rubiy-data', 'catalog/current.json', cat);
  await r2PutJSON('rubiy-data', `catalog/history/${cat.built.slice(0, 10)}.json`, cat);
  console.log(`catalog stored: ${Object.keys(cat.lines).length} lines, ${Object.values(cat.lines).reduce((n, x) => n + x.variants.length, 0)} variants`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
