// Printful in the shop, next to Printify (owner, 26 Dec 2026: "gunakan printful seperti printify … dan harus interaktif";
// "di sisi homepage berikan pilihan pencetaknya, mau dari printify atau printful"). The buyer chooses the print shop; every
// Printful product is priced with the same formula as Printify (src/pricing.js), with the owner's Printful factor, and is
// made in Printful's EU facilities (no import duty). The catalog comes from studio/printful.mjs (R2 catalog/printful.json):
// only products of a kind Rubiy sells, with a layout template (for the preview and the exact print position) and shipping
// to every EU country, asked for the product's largest variant so a price never charges less than Printful bills.
import { line, GROUPS, suits } from './lines.js';
import { quote, settings, longIn } from './pricing.js';
import { KINDS, kindOf, printfulReady, pfSize } from './printful.js';

export { pfSize };
import { hmac, same } from './util.js';
import { putJSON, getJSON } from './store.js';

export { printfulReady };

// The shop shows Printful products once this is on (and the Worker has the Printful key to place the order). Until then
// the product page shows them only with ?printful=1 (for checking), and checkout refuses them.
export const PRINTFUL_SHOP = true;
export const PF_PREFIX = 'pf';
export const isPf = (key) => typeof key === 'string' && /^pf\d+$/.test(key);
export const pfId = (key) => Number(String(key).slice(PF_PREFIX.length));
export const shopOn = (env) => (PRINTFUL_SHOP || env?.PRINTFUL_SHOP === 'on') && printfulReady(env);
export const ORIGIN = 'LV'; // Printful's EU facilities (Latvia, Spain): an EU maker, so no import duty is added

// The kind of product in the shop's languages.
export const KIND_WORDS = {
  canvas: { de: 'Leinwand', en: 'Canvas', fr: 'Toile', id: 'Kanvas', es: 'Lienzo', pt: 'Tela', ar: 'لوحة قماشية', hi: 'कैनवास', ja: 'キャンバス', zh: '画布', ko: '캔버스' },
  'framed-canvas': { de: 'Gerahmte Leinwand', en: 'Framed canvas', fr: 'Toile encadrée', id: 'Kanvas berbingkai', es: 'Lienzo enmarcado', pt: 'Tela emoldurada', ar: 'لوحة قماشية بإطار', hi: 'फ़्रेम वाला कैनवास', ja: '額装キャンバス', zh: '带框画布', ko: '액자 캔버스' },
  poster: { de: 'Poster', en: 'Poster', fr: 'Affiche', id: 'Poster', es: 'Póster', pt: 'Póster', ar: 'ملصق فني', hi: 'पोस्टर', ja: 'ポスター', zh: '海报', ko: '포스터' },
  'framed-poster': { de: 'Gerahmtes Poster', en: 'Framed poster', fr: 'Affiche encadrée', id: 'Poster berbingkai', es: 'Póster enmarcado', pt: 'Póster emoldurado', ar: 'ملصق بإطار', hi: 'फ़्रेम वाला पोस्टर', ja: '額装ポスター', zh: '带框海报', ko: '액자 포스터' },
  acrylic: { de: 'Acryldruck', en: 'Acrylic print', fr: 'Tirage sur acrylique', id: 'Cetak akrilik', es: 'Impresión en acrílico', pt: 'Impressão em acrílico', ar: 'طباعة على الأكريليك', hi: 'ऐक्रेलिक प्रिंट', ja: 'アクリルプリント', zh: '亚克力画', ko: '아크릴 프린트' },
  tapestry: { de: 'Wandteppich', en: 'Tapestry', fr: 'Tenture murale', id: 'Permadani dinding', es: 'Tapiz', pt: 'Tapeçaria', ar: 'نسيج جداري', hi: 'दीवार का टेपेस्ट्री', ja: 'タペストリー', zh: '挂毯', ko: '태피스트리' },
  clock: { de: 'Wanduhr', en: 'Wall clock', fr: 'Horloge murale', id: 'Jam dinding', es: 'Reloj de pared', pt: 'Relógio de parede', ar: 'ساعة حائط', hi: 'दीवार घड़ी', ja: '掛け時計', zh: '挂钟', ko: '벽시계' },
  pillow: { de: 'Kissen', en: 'Pillow', fr: 'Coussin', id: 'Bantal', es: 'Cojín', pt: 'Almofada', ar: 'وسادة', hi: 'तकिया', ja: 'クッション', zh: '抱枕', ko: '쿠션' },
  blanket: { de: 'Decke', en: 'Blanket', fr: 'Plaid', id: 'Selimut', es: 'Manta', pt: 'Manta', ar: 'بطانية', hi: 'कंबल', ja: 'ブランケット', zh: '毯子', ko: '담요' },
  tshirt: { de: 'T-Shirt', en: 'T-shirt', fr: 'T-shirt', id: 'Kaos', es: 'Camiseta', pt: 'T-shirt', ar: 'تي شيرت', hi: 'टी-शर्ट', ja: 'Tシャツ', zh: 'T恤', ko: '티셔츠' },
  hoodie: { de: 'Hoodie', en: 'Hoodie', fr: 'Sweat à capuche', id: 'Hoodie', es: 'Sudadera con capucha', pt: 'Camisola com capuz', ar: 'هودي', hi: 'हुडी', ja: 'パーカー', zh: '连帽衫', ko: '후디' },
  sweatshirt: { de: 'Sweatshirt', en: 'Sweatshirt', fr: 'Sweat-shirt', id: 'Sweater', es: 'Sudadera', pt: 'Sweatshirt', ar: 'سويت شيرت', hi: 'स्वेटशर्ट', ja: 'スウェット', zh: '卫衣', ko: '맨투맨' },
  tote: { de: 'Tragetasche', en: 'Tote bag', fr: 'Tote bag', id: 'Tas tote', es: 'Bolsa tote', pt: 'Saco tote', ar: 'حقيبة قماشية', hi: 'टोट बैग', ja: 'トートバッグ', zh: '托特包', ko: '토트백' },
  'phone-case': { de: 'Handyhülle', en: 'Phone case', fr: 'Coque de téléphone', id: 'Casing HP', es: 'Funda de móvil', pt: 'Capa de telemóvel', ar: 'غطاء هاتف', hi: 'फ़ोन कवर', ja: 'スマホケース', zh: '手机壳', ko: '휴대폰 케이스' },
  mug: { de: 'Tasse', en: 'Mug', fr: 'Mug', id: 'Mug', es: 'Taza', pt: 'Caneca', ar: 'كوب', hi: 'मग', ja: 'マグカップ', zh: '马克杯', ko: '머그컵' },
  bottle: { de: 'Trinkflasche', en: 'Bottle', fr: 'Gourde', id: 'Botol minum', es: 'Botella', pt: 'Garrafa', ar: 'زجاجة', hi: 'बोतल', ja: 'ボトル', zh: '水瓶', ko: '물병' },
};
// Rubiy line → kind (for the preview of a Printify product on the template of the same kind).
export const LINE_KIND = Object.fromEntries(KINDS.flatMap((k) => k.lines.map((l) => [l, k.key])));
export const kindWord = (k, lang) => KIND_WORDS[k]?.[lang] || KIND_WORDS[k]?.en || k;

// The Printful products the shop may sell (the catalog's own pick: a kind, a template, EU shipping).
// The kind is read again from the product's own name and type, so a product the catalog filed under the wrong kind is left out.
export const pfProducts = (catalog) => (catalog?.printful?.products || []).filter((p) => p.kind && p.template && p.ship && kindOf(p)?.key === p.kind);

// The Rubiy line a Printful product behaves like (group, wall preview, which colours/sizes/models suit), under its own key.
export function pfLine(p) {
  const kind = KINDS.find((k) => k.key === p.kind);
  const base = kind && line(kind.lines[0]);
  if (!base) return null;
  return { ...base, key: `${PF_PREFIX}${p.id}`, bp: p.id, bpLandscape: undefined, provider: 'printful', kind: kind.key };
}
// The variant as the shared helpers read it: "<size> / <colour>" (wall: '12″×16″', apparel: 'M / Black', mug: '11 oz / White').
export const pfTitle = (v) => [pfSize(v.size), v.color].filter(Boolean).join(' / ') || v.name || '';
const short = (p) => (p.brand && p.model ? `${p.brand} ${p.model}` : String(p.title || '').replace(/\s*\|.*$/, '').replace(/\s*\((in|cm)\)\s*$/i, '').trim());
export const pfName = (p, lang) => `${kindWord(p.kind, lang)} · ${short(p)}`;

// The template of one variant for the preview and the print position: { placement, id, image, cdn, bg, cdnBg, bgColor, w, h,
// area: [left, top, width, height], front }. A landscape work uses the variant's landscape template where Printful has one.
export function pfTemplate(p, variantId, orient) {
  const m = p.template?.variants?.[variantId];
  if (!m) return null;
  const T = (id) => (id && p.template.templates?.[id] ? { placement: m[0], id, ...p.template.templates[id] } : null);
  const a = T(m[1]), b = T(m[2]);
  const flat = (t) => t?.orient === 'horizontal';
  // a landscape work: the landscape template; a portrait or square work: a template that is not landscape-only
  const t = orient === 'L' ? (flat(b) ? b : flat(a) ? a : a) : (!flat(a) ? a : !flat(b) && b ? b : null);
  return t ? { ...t, turned: flat(t) } : null;
}
// "<w>″×<h>″" read the other way round (a landscape print of the same paper).
const turn = (size) => { const m = String(size || '').match(/^(\d+(?:\.\d+)?)(\s*[″"”]?\s*[x×]\s*)(\d+(?:\.\d+)?)(\s*[″"”].*)$/); return m ? `${m[3]}${m[2]}${m[1]}${m[4]}` : size; };

// Printful prices: the same quote as Printify (production cost × factor + VAT + currency buffer + PayPal fee; shipping at
// Printful's rate), with the owner's Printful factor for every Printful product.
// Shipping of one variant: to Germany the rate Printful quotes for that very size; to the other EU countries the rate
// for the product's largest variant (asked per country), so a smaller piece is never charged less than Printful bills.
// Printful's shipping for one variant to a country, USD cents: its own size's rate where it has been read (shipBy, or shipDE
// for Germany), otherwise the rate of the product's largest size (p.ship), so a price is never below what Printful bills.
export const shipExact = (p, v, country) => {
  const size = v.size || '';
  const r = p.shipBy?.[country]?.[size] ?? (country === 'DE' ? p.shipDE?.[size]?.rate : undefined);
  return r >= 0 ? r : null;
};
export const shipOf = (p, v, country) => shipExact(p, v, country) ?? p.ship?.[country]?.[0];
export const pfSettings = (env, rates) => { const s = settings(env, rates?.pricing); return { ...s, mult: s.printful, groups: {} }; };

const STRICT = ['canvas', 'framed-canvas', 'poster', 'framed-poster', 'acrylic', 'tapestry'];
function variantsOf(p, l, work, art, labelOf, lang) {
  const out = [];
  for (const v of p.variants || []) {
    const t = pfTemplate(p, v.id, art?.orient);
    if (!t) continue;
    const sz = pfSize(v.size);
    const d = sz.match(/^(\d+(?:\.\d+)?)″×(\d+(?:\.\d+)?)″$/);
    const title = pfTitle({ ...v, size: t.turned && d && Number(d[1]) < Number(d[2]) ? turn(sz) : sz });
    // wall art is printed on the whole area: the area must have the work's format (±12 %), so nothing is cut away
    if (art && STRICT.includes(p.kind) && art.w && art.h) {
      const aa = t.area[2] / t.area[3], wa = art.w / art.h;
      if (Math.abs(aa - wa) / wa > 0.12) continue;
    }
    if (art && !suits(l, { title }, art)) continue;
    const { size, label } = labelOf(l, { title }, lang);
    out.push({ id: v.id, label, size, title, tone: null, tpl: t.id, color: v.colorCode || null });
  }
  return out;
}

// Static data for the product page (no prices; those come per country from priceTable): offers + the templates they use.
export function pfStaticOffers(catalog, work, art, labelOf, lang) {
  const out = [];
  for (const p of pfProducts(catalog)) {
    const l = pfLine(p);
    if (!l) continue;
    const variants = variantsOf(p, l, work, art, labelOf, lang);
    if (!variants.length) continue;
    const templates = {};
    for (const v of variants) { const t = p.template.templates[v.tpl]; templates[v.tpl] = { cdn: t.cdn || null, cdnBg: t.cdnBg || null, bgColor: t.bgColor || null, w: t.w, h: t.h, area: t.area, front: t.front }; }
    out.push({
      key: l.key, bp: p.id, provider: 'printful', kind: p.kind, group: l.group, groupName: GROUPS[l.group][lang], name: pfName(p, lang), facts: (p.text || []).slice(0, 3).join(' '),
      maker: { text: p.text || [], title: p.title, brand: p.brand, provider: 'Printful', country: null, city: null },
      handling: null, delivery: Object.fromEntries(Object.entries(p.ship).map(([cc, r]) => [cc, r[1] || null])), wall: Boolean(l.wall), canvas: Boolean(l.canvas), framed: Boolean(l.framed), depthIn: l.depthIn || null,
      templates, variants,
    });
  }
  const rank = (o) => KINDS.findIndex((k) => k.key === o.kind);
  return out.sort((a, b) => rank(a) - rank(b));
}

// Priced offers for one country (display + checkout use this same function).
export function pfOffers(env, catalog, rates, country, work, art, labelOf, lang) {
  if (!shopOn(env)) return [];
  const s = pfSettings(env, rates);
  const out = [];
  for (const p of pfProducts(catalog)) {
    const l = pfLine(p);
    const ship = p.ship?.[country];
    if (!l || !ship) continue;
    const variants = [];
    for (const v of variantsOf(p, l, work, art, labelOf, lang)) {
      const pv = p.variants.find((x) => x.id === v.id);
      const q = quote({ cost: pv.price, ship: shipOf(p, pv, country), country, origin: ORIGIN, wall: l.wall, group: l.group, canvas: l.canvas, framed: l.framed, long: longIn(pv.size) }, rates, s);
      if (q) variants.push({ ...v, price: q.total, item: q.item, ship: q.shipping });
    }
    if (!variants.length) continue;
    variants.sort((a, b) => a.price - b.price);
    out.push({
      key: l.key, bp: p.id, provider: 'printful', kind: p.kind, group: l.group, groupName: GROUPS[l.group][lang], name: pfName(p, lang), facts: (p.text || []).slice(0, 3).join(' '),
      maker: { text: p.text || [], title: p.title, brand: p.brand, provider: 'Printful', country: null, city: null },
      handling: null, delivery: ship[1] || null, wall: Boolean(l.wall), canvas: Boolean(l.canvas), framed: Boolean(l.framed), depthIn: l.depthIn || null,
      from: variants[0].price, variants,
    });
  }
  return out;
}

// The whole calculation of one Printful variant for one country (see quoteOf in src/catalog.js; server only).
export function pfQuote(env, catalog, rates, country, key, variantId) {
  const p = pfProducts(catalog).find((x) => `${PF_PREFIX}${x.id}` === key);
  const v = p?.variants.find((x) => x.id === Number(variantId)), l = p && pfLine(p);
  if (!v || !l || !p.ship?.[country]) return null;
  return quote({ cost: v.price, ship: shipOf(p, v, country), country, origin: ORIGIN, wall: l.wall, group: l.group, canvas: l.canvas, framed: l.framed, long: longIn(v.size) }, rates, pfSettings(env, rates));
}

// Price table rows ({ "pf<id>:<id>": { variant: total | [item, shipping] } }) for every variant shipped to the country.
export function pfPriceRows(env, catalog, rates, country, split) {
  if (!printfulReady(env)) return {};
  const s = pfSettings(env, rates);
  const out = {};
  for (const p of pfProducts(catalog)) {
    const l = pfLine(p);
    const ship = p.ship?.[country];
    if (!l || !ship) continue;
    const row = {};
    for (const v of p.variants) {
      const q = quote({ cost: v.price, ship: shipOf(p, v, country), country, origin: ORIGIN, wall: l.wall, group: l.group, canvas: l.canvas, framed: l.framed, long: longIn(v.size) }, rates, s);
      if (q) row[v.id] = split ? [q.item, q.shipping] : q.total;
    }
    if (Object.keys(row).length) out[`${l.key}:${p.id}`] = row;
  }
  return out;
}

// Where the work goes on the product: Printful's position, in the template's print-area units. Wall art, pillows,
// blankets, phone cases: the whole area (centre crop, the format is already matched); garments and bags: the motif
// fitted inside, a little below the collar; mugs and bottles: fitted and centred.
export function pfPosition(p, variantId, work) {
  const t = pfTemplate(p, variantId, work.orient);
  if (!t) return null;
  const [, , aw, ah] = t.area;
  const ia = (work.w || 1) / (work.h || 1);
  const fill = ['canvas', 'framed-canvas', 'poster', 'framed-poster', 'acrylic', 'tapestry', 'clock', 'pillow', 'blanket', 'phone-case'].includes(p.kind);
  let w, h;
  if (fill) {
    if (aw / ah > ia) { w = aw; h = aw / ia; } else { h = ah; w = ah * ia; }
  } else {
    const m = ['tshirt', 'hoodie', 'sweatshirt', 'tote'].includes(p.kind) ? 0.86 : 0.94;
    if (aw / ah > ia) { h = ah * m; w = h * ia; } else { w = aw * m; h = w / ia; }
  }
  w = Math.round(w); h = Math.round(h);
  const garment = ['tshirt', 'hoodie', 'sweatshirt'].includes(p.kind);
  const left = Math.round((aw - w) / 2);
  const top = garment ? Math.round(Math.max(0, (ah - h) * 0.12)) : Math.round((ah - h) / 2);
  return { placement: t.placement, position: { area_width: aw, area_height: ah, width: w, height: h, top, left, limit_to_print_area: true } };
}

// ---------- Orders at Printful ----------
const API = 'https://api.printful.com';
// Which Printful store the token acts for: an account-level token must name it (X-PF-Store-Id), otherwise orders and
// webhooks answer „This endpoint requires `store_id`!“ (seen live 27 Dec 2026). Taken from PRINTFUL_STORE_ID, else read
// once from GET /stores and kept in R2 (config/printful-store.json).
const STORE_KEY = 'config/printful-store.json';
let storeMemo = null;
async function storeId(env, fetcher) {
  if (env.PRINTFUL_STORE_ID) return String(env.PRINTFUL_STORE_ID);
  if (storeMemo) return storeMemo;
  const kept = env.DATA ? await getJSON(env.DATA, STORE_KEY).catch(() => null) : null;
  if (kept?.id) return (storeMemo = String(kept.id));
  const stores = await pfApi(env, '/stores', { fetcher, noStore: true }).catch(() => null);
  const id = Array.isArray(stores) && stores.length ? String(stores[0].id) : null;
  if (id) { storeMemo = id; if (env.DATA) await putJSON(env.DATA, STORE_KEY, { id, at: new Date().toISOString() }).catch(() => {}); }
  return id;
}
export async function pfApi(env, path, { method = 'GET', body, fetcher = fetch, noStore = false } = {}) {
  const headers = { Authorization: `Bearer ${String(env.PRINTFUL_API_KEY || '').trim()}`, 'content-type': 'application/json', 'User-Agent': 'Rubiy-Worker' };
  const sid = noStore ? null : await storeId(env, fetcher);
  if (sid) headers['X-PF-Store-Id'] = sid;
  const r = await fetcher(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch { j = { text }; }
  if (!r.ok) throw Object.assign(new Error(`printful ${method} ${path.split('?')[0]}: ${r.status} ${String(j.error?.message || j.result || text).slice(0, 200)}`), { status: r.status, body: j });
  return j.result ?? j;
}

// Printify-shaped address (orders keep one shape) → Printful recipient.
export function recipientOf(a) {
  return {
    name: `${a.first_name || ''} ${a.last_name && a.last_name !== '-' ? a.last_name : ''}`.trim() || 'Kunde',
    address1: a.address1 || '', address2: a.address2 || '', city: a.city || '', ...(/^[A-Z]{2,3}$/.test(a.region || '') ? { state_code: a.region } : a.region ? { state_name: a.region } : {}), country_code: a.country, zip: a.zip || '',
    email: a.email || '', phone: a.phone || '',
  };
}

// The order for the Printful items of one Rubiy order, sent straight to production (confirm=1) – it is placed only after
// PayPal has captured the buyer's payment. Retrying is safe: Printful keeps one order per external_id.
export async function createPfOrder(env, doc, items, fetcher) {
  // from a partner's own shop: the parcel's packing slip names that shop, where the buyer ordered
  const slip = doc.brand && env.CONTACT_EMAIL ? { packing_slip: { email: env.CONTACT_EMAIL, store_name: doc.brand.name } } : {};
  const body = { external_id: doc.id, shipping: 'STANDARD', recipient: recipientOf(doc.address), items, ...slip };
  try {
    return await pfApi(env, '/orders?confirm=1', { method: 'POST', body, fetcher });
  } catch (e) {
    if (/external[_ ]id/i.test(e.message) || e.status === 409) return pfApi(env, `/orders/@${encodeURIComponent(doc.id)}`, { fetcher });
    throw e;
  }
}
// An order Printful has kept but not accepted for production yet: a draft, or refused (most often because the owner's payment
// method there could not be charged). It is confirmed again once the balance is there.
export const PF_STUCK = ['draft', 'failed'];
export const confirmPfOrder = (env, id, fetcher) => pfApi(env, `/orders/@${encodeURIComponent(id)}/confirm`, { method: 'POST', fetcher });
export const getPfOrder = (env, id, fetcher) => pfApi(env, `/orders/@${encodeURIComponent(id)}`, { fetcher });
export const cancelPfOrder = (env, id, fetcher) => pfApi(env, `/orders/@${encodeURIComponent(id)}`, { method: 'DELETE', fetcher });
// Printful order status → Rubiy order status.
export const PFUL_STATUS = { draft: 'submitted', pending: 'in_production', failed: 'submitted', inprocess: 'in_production', onhold: 'in_production', partial: 'shipped', fulfilled: 'shipped', canceled: 'cancelled', archived: null };
export const pfShipments = (o) => (o?.shipments || []).map((s) => ({ carrier: s.carrier || s.service || '', number: s.tracking_number || '', url: s.tracking_url || '', at: s.ship_date || s.shipped_at || null }));

// ---------- Printful webhooks: order status and parcels (package_shipped …) ----------
// Printful's v1 webhooks are not signed, so the URL carries a key derived from SIGNING_KEY; an event only tells the Worker
// which order to look at, the facts are always read back from Printful's API.
export const PF_TYPES = ['package_shipped', 'package_returned', 'order_failed', 'order_canceled', 'order_put_hold', 'order_remove_hold'];
export const pfHookKey = (env) => hmac(env.SIGNING_KEY, 'printful-webhook-v1').then((h) => h.slice(0, 40));
export const pfHookOk = async (env, k) => Boolean(k) && same(String(k), await pfHookKey(env));
export async function ensurePfWebhook(env, url, fetcher) {
  const full = `${url}?k=${await pfHookKey(env)}`;
  const r = await pfApi(env, '/webhooks', { method: 'POST', body: { url: full, types: PF_TYPES }, fetcher });
  await putJSON(env.DATA, 'config/printful-webhook.json', { ok: true, types: r?.types || PF_TYPES, at: new Date().toISOString() });
  return r;
}
