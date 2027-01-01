// Offers for one work in one country: the product lines that suit it, their variants with a readable label, the real
// print size and one all-inclusive price. Display and checkout use this same function, so the price never changes.
import { LINES, GROUPS, inches, suits } from './lines.js';
import { T } from './i18n.js';
import { LOC } from './locales/index.js';
import { quote, settings, longIn, EU } from './pricing.js';
import { cached } from './store.js';
import { printSize } from './print.js';
import { refreshRates } from './rates.js';
import { pfOffers, pfStaticOffers, pfPriceRows, pfQuote, isPf, LINE_KIND } from './printful-shop.js';

// The Printify catalog with the Printful catalog beside it (catalog.printful), so every price path sees both print shops.
export async function loadCatalog(env) {
  const [c, printful] = await Promise.all([cached(env.DATA, 'catalog/current.json', 10 * 60_000), cached(env.DATA, 'catalog/printful.json', 10 * 60_000).catch(() => null)]);
  return c ? { ...c, printful: printful || null } : null;
}
// Rates normally come from the cron; on a fresh deploy (no rates yet) the first visitor fetches them, at most once a minute,
// so the shop can sell straight away instead of waiting for the next cron tick.
let lastTry = 0;
// The rates carry the owner's price factor (/admin → R2 config/pricing.json), so every price – pages, cart, checkout –
// uses the same, current factor (a change reaches every Worker within 30 s).
export async function loadRates(env) {
  let r = await cached(env.DATA, 'rates/current.json', 10 * 60_000);
  if (!r && Date.now() - lastTry >= 60_000) {
    lastTry = Date.now();
    r = (await refreshRates(env).catch(() => null)) || null;
  }
  if (!r) return null;
  const pricing = await cached(env.DATA, 'config/pricing.json', 30_000).catch(() => null);
  return { ...r, pricing: pricing || null };
}
export const loadIndex = (env) => cached(env.DATA, 'index.json', 2 * 60_000);
export const loadWork = (env, id) => (/^[a-z-]+-\d{2,4}$/.test(id) ? cached(env.DATA, `works/${id}.json`, 10 * 60_000) : null);

const WORDS = {
  black: { de: 'Schwarz', fr: 'Noir' }, white: { de: 'Weiß', fr: 'Blanc' }, natural: { de: 'Natur', fr: 'Naturel' },
  walnut: { de: 'Nussbaum', fr: 'Noyer' }, espresso: { de: 'Espresso', fr: 'Espresso' }, gold: { de: 'Gold', fr: 'Or' },
  silver: { de: 'Silber', fr: 'Argent' }, navy: { de: 'Marineblau', fr: 'Marine' }, ash: { de: 'Asche', fr: 'Cendre' },
  'sport grey': { de: 'Sportgrau', fr: 'Gris sport' }, sand: { de: 'Sand', fr: 'Sable' }, 'dark heather': { de: 'Dunkelgrau meliert', fr: 'Gris chiné foncé' },
  matte: { de: 'Matt', fr: 'Mat' }, glossy: { de: 'Glänzend', fr: 'Brillant' }, 'black base': { de: 'Sockel schwarz', fr: 'Socle noir' },
  'white base': { de: 'Sockel weiß', fr: 'Socle blanc' },
};
const word = (w, lang) => (lang === 'en' ? w : WORDS[w.toLowerCase()]?.[lang] || LOC[lang]?.words?.[w.toLowerCase()] || w);
const COMMA = new Set(['de', 'fr', 'id', 'es', 'pt']); // languages that write 3,2 cm
const fmt = (n, lang) => (COMMA.has(lang) ? String(n).replace('.', ',') : String(n));
const round = (x) => (x >= 20 ? Math.round(x) : Math.round(x * 10) / 10);

// '16″ x 12″ (Horizontal) / Black / 1.25"' → { size: [40.6, 30.5], label: '41 × 30 cm · Schwarz · Tiefe 3,2 cm' }
export function variantLabel(l, v, lang = 'de') {
  const d = inches(v.title);
  const parts = v.title.split('/').map((x) => x.trim()).filter(Boolean);
  const out = [];
  let size = null;
  if (d) {
    size = [round(d[0] * 2.54), round(d[1] * 2.54)];
    out.push(`${fmt(size[0], lang)} × ${fmt(size[1], lang)} cm`);
  }
  for (const p of parts) {
    if (d && /\d\s*(?:"|″|''|”|in)?\s*[x×]\s*\d/.test(p)) continue;
    const depth = p.match(/^(\d+(?:\.\d+)?)\s*(?:"|″|''|”)$/);
    if (depth) {
      const c = Math.round(Number(depth[1]) * 2.54 * 10) / 10;
      out.push(`${T[lang]?.x?.depth || 'depth'} ${fmt(c, lang)} cm`);
      continue;
    }
    const oz = p.match(/^(\d+)\s*oz$/i);
    if (oz) { out.push(`${fmt(Math.round(Number(oz[1]) * 0.0296 * 100) / 100, lang)} l (${oz[1]} oz)`); continue; }
    out.push(word(p.replace(/\((horizontal|vertical)\)/i, '').trim(), lang));
  }
  return { size, label: out.filter(Boolean).join(' · ') };
}

// Frame/base colour of a variant (English word from Printify's title), for the wall preview.
const TONES = ['black', 'white', 'natural', 'walnut', 'espresso', 'gold', 'silver'];
export const toneOf = (title) => title.split('/').map((x) => x.trim().toLowerCase()).find((x) => TONES.includes(x)) || null;

export function bpFor(l, work) {
  return work.orient === 'L' && l.bpLandscape ? l.bpLandscape : l.bp;
}

// `only`: just this product line (or 'pf<id>'), for lists that show one product on many works.
export function offers(env, work, catalog, rates, country, lang = 'de', only = '') {
  if (!catalog || !rates || !EU.includes(country)) return [];
  const s = settings(env, rates?.pricing);
  const art = artOf(work);
  const out = [];
  for (const l of LINES) {
    if (only && l.key !== only) continue;
    const bp = bpFor(l, work);
    const c = catalog.lines[`${l.key}:${bp}`];
    if (!c) continue;
    const variants = [];
    for (const v of c.variants) {
      if (!v.ship?.[country] || !suits(l, v, art)) continue;
      const q = quote({ cost: v.cost, ship: v.ship[country][0], country, origin: c.provider.country, wall: l.wall, group: l.group, canvas: l.canvas, framed: l.framed, long: longIn(v.title) }, rates, s);
      if (!q) continue;
      const { size, label } = variantLabel(l, v, lang);
      variants.push({ id: v.id, label, size, tone: toneOf(v.title), price: q.total, item: q.item, ship: q.shipping });
    }
    if (!variants.length) continue;
    variants.sort((a, b) => a.price - b.price);
    out.push({
      key: l.key, group: l.group, groupName: GROUPS[l.group][lang], name: l.name[lang], facts: l.facts[lang],
      maker: { text: c.text, title: c.title, brand: c.brand, provider: c.provider.title, country: c.provider.country, city: c.provider.city },
      handling: c.handling, delivery: c.delivery?.[country] || null, wall: Boolean(l.wall), canvas: Boolean(l.canvas), framed: Boolean(l.framed), depthIn: l.depthIn || null,
      provider: 'printify', from: variants[0].price, variants,
    });
  }
  if (only && !isPf(only)) return out;
  const pf = only ? { printful: { products: (catalog.printful?.products || []).filter((p) => `pf${p.id}` === only) } } : catalog;
  return [...out, ...pfOffers(env, pf, rates, country, work, art, variantLabel, lang)];
}

// Static site: the products that suit a work, without prices (prices come per country from priceTable).
// The print file Printify receives is enlarged when it is fetched (src/print.js): the 100-dpi rule counts that size.
const artOf = (work) => { const [mw, mh] = printSize(work.mw || work.w, work.mh || work.h); return { w: work.w, h: work.h, mw, mh, orient: work.orient }; };

// The product list is the same for every work of one size, so it is one cached file per size (owner, 31 Dec 2026: static),
// not 170 KB rebuilt inside every work page (that broke the CPU limit: error 1102).
export const shapeKey = (work) => { const a = artOf(work); return `${a.w}x${a.h}-${a.mw}x${a.mh}-${a.orient || 'S'}`; };
export const shapeWork = (key) => { const [, w, h, mw, mh, orient] = key.match(/^(\d+)x(\d+)-(\d+)x(\d+)-([A-Z])$/); return { w: +w, h: +h, mw: +mw, mh: +mh, orient }; };

export function staticOffers(work, catalog, lang = 'de') {
  if (!catalog) return [];
  const art = artOf(work);
  const out = [];
  for (const l of LINES) {
    const bp = bpFor(l, work);
    const c = catalog.lines[`${l.key}:${bp}`];
    if (!c) continue;
    const variants = c.variants.filter((v) => suits(l, v, art)).map((v) => ({ id: v.id, ...variantLabel(l, v, lang), tone: toneOf(v.title) }));
    if (!variants.length) continue;
    out.push({
      key: l.key, bp, group: l.group, groupName: GROUPS[l.group][lang], name: l.name[lang], facts: l.facts[lang],
      maker: { text: c.text, title: c.title, brand: c.brand, provider: c.provider.title, country: c.provider.country, city: c.provider.city },
      handling: c.handling, delivery: c.delivery || {}, wall: Boolean(l.wall), canvas: Boolean(l.canvas), framed: Boolean(l.framed), depthIn: l.depthIn || null, provider: 'printify', kind: LINE_KIND[l.key] || null, variants,
    });
  }
  return [...out, ...pfStaticOffers(catalog, work, art, variantLabel, lang)];
}

// Static site: every price for one country – { "<line>:<bp>": { "<variant id>": total } }, or with `split`
// { "<variant id>": [product price, shipping] }. Same formula as checkout.
export function priceTable(env, catalog, rates, country, split = false) {
  const s = settings(env, rates?.pricing);
  const out = {};
  for (const l of LINES) {
    for (const bp of [l.bp, l.bpLandscape].filter(Boolean)) {
      const c = catalog?.lines?.[`${l.key}:${bp}`];
      if (!c) continue;
      const row = {};
      for (const v of c.variants) {
        if (!v.ship?.[country]) continue;
        const q = quote({ cost: v.cost, ship: v.ship[country][0], country, origin: c.provider.country, wall: l.wall, group: l.group, canvas: l.canvas, framed: l.framed, long: longIn(v.title) }, rates, s);
        if (q) row[v.id] = split ? [q.item, q.shipping] : q.total;
      }
      if (Object.keys(row).length) out[`${l.key}:${bp}`] = row;
    }
  }
  return { ...out, ...pfPriceRows(env, catalog, rates, country, split) };
}

// The exact price of one variant (checkout); null when it is not offered for this work/country.
export function priceOf(env, work, catalog, rates, country, lineKey, variantId, lang = 'de') {
  const o = offers(env, work, catalog, rates, country, lang).find((x) => x.key === lineKey);
  const v = o?.variants.find((x) => x.id === Number(variantId));
  return v ? { offer: o, variant: v } : null;
}

// The whole calculation of one variant (cost, fees, what is left), by the same formula as its price. Server only: it holds the
// print shop's cost, so it is never sent to a browser and never kept with the buyer's items.
export function quoteOf(env, catalog, rates, country, key, bp, variantId) {
  if (isPf(key)) return pfQuote(env, catalog, rates, country, key, variantId);
  const l = LINES.find((x) => x.key === key), c = catalog?.lines?.[`${key}:${bp}`];
  const v = c?.variants.find((x) => x.id === Number(variantId));
  if (!l || !v?.ship?.[country]) return null;
  return quote({ cost: v.cost, ship: v.ship[country][0], country, origin: c.provider.country, wall: l.wall, group: l.group, canvas: l.canvas, framed: l.framed, long: longIn(v.title) }, rates, settings(env, rates?.pricing));
}
