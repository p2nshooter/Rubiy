// What the NFT sale of rubiy.de is set to (owner, 22 Dec 2026): every work is one NFT (1/1) on Base, sold separately
// from the print, at its own price from $50,000 to $100 million. The starting prices are measured from the pictures by
// studio/harga.mjs: the first table is src/nft-prices.js, every work painted since then is priced once by the studio in
// config/nft-table.json (until that run it stands at the median). The admin may set another price for any work
// (config/nft-sale.json). NFT owners from canvasMin upwards may claim one free unframed canvas print of the work.
import { cached } from './store.js';
import { PRICES } from './nft-prices.js';
import { gallery } from './galleries.js';
import { META } from './langs.js';

export const SALE_KEY = 'config/nft-sale.json';
const TABLE_KEY = 'config/nft-table.json';
export const CANVAS_MIN = 100_000;
// No NFT of rubiy.de sells below this (owner, 27 Dec 2026: „harga NFT di rubiy.de minimal harga $50k“).
export const NFT_MIN = 50_000;
const sorted = Object.values(PRICES).map((p) => p[0]).sort((a, b) => a - b);
export const MEDIAN = Math.max(NFT_MIN, sorted.length ? sorted[Math.floor(sorted.length / 2)] : NFT_MIN);

export async function saleConfig(env) {
  const [c, table] = await Promise.all([cached(env.DATA, SALE_KEY, 30_000).then((x) => x || {}), cached(env.DATA, TABLE_KEY, 300_000).then((x) => x || {})]);
  return { table, canvasMin: Number(c.canvasMin) > 0 ? Number(c.canvasMin) : CANVAS_MIN, prices: c.prices && typeof c.prices === 'object' ? c.prices : {} };
}

// The measured row of a work: [price, score 0–1, rank % (0 = lowest, 100 = highest) for uniqueness, colour, detail, contrast,
// tonality], or null while it is not measured yet.
export const traitsOf = (cfg, id) => PRICES[id] || cfg?.table?.[id] || null;
// The price of a work in US dollars: the admin's price, else the measured starting price, else the median.
export const defaultPrice = (cfg, id) => Math.max(NFT_MIN, traitsOf(cfg, id)?.[0] || MEDIAN);
export const listPrice = (cfg, id) => Math.max(NFT_MIN, Number(cfg?.prices?.[id]) || defaultPrice(cfg, id));

export const workOf = (slug, n) => `${slug}-${String(n).padStart(2, '0')}`;
export function tokenOf(id) {
  const m = /^([a-z-]+)-(\d{2,4})$/.exec(String(id || ''));
  return m && gallery(m[1]) ? { slug: m[1], n: Number(m[2]) } : null;
}

export const usd = (lang, v) => new Intl.NumberFormat(META[lang]?.intl || 'en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
export const num = (lang, v) => new Intl.NumberFormat(META[lang]?.intl || 'en-US').format(v);

// Owner, 30 Dec 2026: rubiy works are sold as prints only. Nothing new is offered as an NFT unless NFT_SALES is "on";
// NFTs already sold keep their metadata, pages, certificates and member benefits.
export const nftSales = (env) => !env.BRAND && env.NFT_SALES === 'on';
