// Reads what the owner's own stores at Printify and Printful hold (every store the two keys can see, the eBay ones
// included) into R2 rubiy-data/catalog/ebay.json for the eBay showcase in /admin/ebay. Read only: no product is created,
// changed or published anywhere. The log shows kinds of stores and counts only: no names, no keys, no amounts.
import { pathToFileURL } from 'node:url';
import { kindOf } from '../src/printful.js';
import { ready, r2GetJSON, r2PutJSON } from './cf.mjs';

const clean = (v) => String(v || '').replace(/\s+/g, '');
const PY = clean(process.env.PRINTIFY_API_KEY), PF = clean(process.env.PRINTFUL_API_KEY);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isEbay = (s) => /ebay/i.test(s || '');

async function ask(url, headers) {
  for (let i = 0; i < 6; i += 1) {
    const r = await fetch(url, { headers: { 'User-Agent': 'Rubiy-Studio', ...headers }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (r?.ok) return r.json();
    if (r && r.status < 500 && r.status !== 429) throw new Error(`${new URL(url).host}: ${r.status}`);
    await sleep(r?.status === 429 ? 30_000 : 2000 * (i + 1));
  }
  throw new Error(`${new URL(url).host}: no answer`);
}

const range = (list) => { const n = list.filter((x) => x > 0); return n.length ? [Math.min(...n), Math.max(...n)] : null; };
const kind = (title, type = '') => kindOf({ title, typeName: type })?.key || null;

// Printify product → the few facts the showcase needs (amounts in US cents).
export function fromPrintify(shop, p) {
  const on = (p.variants || []).filter((v) => v.is_enabled);
  const img = (p.images || []).find((x) => x.is_default) || p.images?.[0];
  return {
    id: `py-${shop.id}-${p.id}`, by: 'printify', store: String(shop.id), title: String(p.title || '').slice(0, 200), img: img?.src || null, n: on.length,
    price: range(on.map((v) => v.price)), cost: range(on.map((v) => v.cost)), cur: 'USD', kind: kind(p.title, (p.tags || []).join(' ')),
    live: Boolean(p.external?.id), link: /^https:\/\//.test(p.external?.handle || '') ? p.external.handle : null, at: p.updated_at || p.created_at || null,
  };
}
// Printful: a product from the list and, once read, its variants.
export function fromPrintful(store, p, variants = []) {
  const on = variants.filter((v) => !v.is_ignored);
  return {
    id: `pf-${store.id}-${p.id}`, by: 'printful', store: String(store.id), title: String(p.name || '').slice(0, 200), img: p.thumbnail_url || on[0]?.files?.find((f) => f.type === 'preview')?.preview_url || null,
    n: on.length || p.variants || 0, price: range(on.map((v) => Math.round(Number(v.retail_price) * 100))), cost: null, cur: on[0]?.currency || 'USD',
    kind: kind(`${p.name} ${on[0]?.product?.name || ''}`), live: isEbay(store.type) && Boolean(p.external_id), link: null, at: null,
  };
}

async function printify() {
  const h = { Authorization: `Bearer ${PY}` };
  const stores = [], products = [];
  for (const s of await ask('https://api.printify.com/v1/shops.json', h)) {
    let n = 0;
    for (let page = 1; page <= 20; page += 1) {
      const j = await ask(`https://api.printify.com/v1/shops/${s.id}/products.json?limit=50&page=${page}`, h);
      for (const p of j.data || []) { products.push(fromPrintify(s, p)); n += 1; }
      if (!j.next_page_url) break;
    }
    stores.push({ id: String(s.id), by: 'printify', name: s.title || '', type: s.sales_channel || '', ebay: isEbay(s.sales_channel), n });
  }
  return { stores, products };
}

async function printful(before) {
  const h = { Authorization: `Bearer ${PF}` };
  const known = new Map((before?.products || []).filter((p) => p.by === 'printful' && p.price).map((p) => [p.id, p]));
  const stores = [], products = [];
  let details = 0;
  for (const s of (await ask('https://api.printful.com/stores', h)).result || []) {
    // the API/manual store answers at /store/products, a connected shop (eBay, Shopify …) at /sync/products
    const base = /native|api|manual/i.test(s.type || '') ? 'store' : 'sync', hs = { ...h, 'X-PF-Store-Id': String(s.id) };
    let n = 0, error = '';
    try {
      for (let offset = 0; offset < 1000; offset += 100) {
        const j = await ask(`https://api.printful.com/${base}/products?limit=100&offset=${offset}`, hs);
        for (const p of j.result || []) {
          const old = known.get(`pf-${s.id}-${p.id}`);
          let v = [];
          if (!(old && old.n === p.variants && old.title === p.name) && details < 150) {
            details += 1;
            v = (await ask(`https://api.printful.com/${base}/products/${p.id}`, hs).catch(() => null))?.result?.sync_variants || [];
            await sleep(550);
          }
          const now = fromPrintful(s, p, v);
          products.push(v.length || !old ? now : { ...now, price: old.price, cur: old.cur, kind: old.kind, n: old.n });
          n += 1;
        }
        if (!(j.paging?.total > offset + 100)) break;
      }
    } catch (e) { error = e.message; }
    stores.push({ id: String(s.id), by: 'printful', name: s.name || '', type: s.type || '', ebay: isEbay(s.type), n, ...(error ? { error } : {}) });
  }
  return { stores, products };
}

async function main() {
  if (!ready()) throw new Error('Cloudflare secrets missing');
  const before = await r2GetJSON('rubiy-data', 'catalog/ebay.json').catch(() => null);
  const keep = (by, error) => ({ stores: (before?.stores || []).filter((s) => s.by === by), products: (before?.products || []).filter((p) => p.by === by), error });
  const [py, pf] = await Promise.all([
    PY ? printify().catch((e) => keep('printify', e.message)) : keep('printify', 'no key'),
    PF ? printful(before).catch((e) => keep('printful', e.message)) : keep('printful', 'no key'),
  ]);
  const doc = { at: new Date().toISOString(), stores: [...py.stores, ...pf.stores], products: [...py.products, ...pf.products], errors: Object.fromEntries([['printify', py.error], ['printful', pf.error]].filter(([, e]) => e)) };
  await r2PutJSON('rubiy-data', 'catalog/ebay.json', doc);
  for (const [name, x] of [['Printify', py], ['Printful', pf]]) console.log(`${name}: ${x.stores.length} store(s) · kinds ${x.stores.map((s) => s.type || '?').join(', ') || '–'} · eBay store ${x.stores.some((s) => s.ebay) ? 'yes' : 'no'} · ${x.products.length} products${x.error ? ` · ${x.error}` : ''}`);
  const token = await r2GetJSON('rubiy-data', 'private/ebay-production.json').catch(() => null);
  console.log(`eBay production account connected to rubiy.de: ${token?.refresh_token ? 'yes' : 'no'}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });
