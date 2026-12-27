// What the NFT sale of rubiy.de is set to (owner, 22 Dec 2026): every work is one NFT (1/1) on Base, sold separately
// from the print, at its own price from $10 to $10M. The starting prices come from the table scripts/nft-prices.mjs
// measured from the pictures; the admin may set another price for any work (config/nft-sale.json), and a work painted
// after the table was made starts at the table's median until it is priced. NFT owners from canvasMin upwards may claim
// one free unframed canvas print of the work.
import { cached } from './store.js';
import { PRICES } from './nft-prices.js';
import { gallery } from './galleries.js';
import { META } from './langs.js';

export const SALE_KEY = 'config/nft-sale.json';
export const CANVAS_MIN = 100_000;
// No NFT of rubiy.de sells below this (owner, 27 Dec 2026: „harga NFT di rubiy.de minimal harga $50k“).
export const NFT_MIN = 50_000;
const sorted = Object.values(PRICES).map((p) => p[0]).sort((a, b) => a - b);
export const MEDIAN = Math.max(NFT_MIN, sorted.length ? sorted[Math.floor(sorted.length / 2)] : NFT_MIN);

export async function saleConfig(env) {
  const c = (await cached(env.DATA, SALE_KEY, 30_000)) || {};
  return { canvasMin: Number(c.canvasMin) > 0 ? Number(c.canvasMin) : CANVAS_MIN, prices: c.prices && typeof c.prices === 'object' ? c.prices : {} };
}

// The price of a work in US dollars: the admin's price, else the starting price of the table, else the median.
export const listPrice = (cfg, id) => Math.max(NFT_MIN, Number(cfg.prices?.[id]) || PRICES[id]?.[0] || MEDIAN);
export const defaultPrice = (id) => Math.max(NFT_MIN, PRICES[id]?.[0] || MEDIAN);
// [price, score 0–1, rank % (0 = lowest, 100 = highest) for uniqueness, colour, detail, contrast, tonality] or null.
export const traitsOf = (id) => PRICES[id] || null;

export const workOf = (slug, n) => `${slug}-${String(n).padStart(2, '0')}`;
export function tokenOf(id) {
  const m = /^([a-z-]+)-(\d{2,3})$/.exec(String(id || ''));
  return m && gallery(m[1]) ? { slug: m[1], n: Number(m[2]) } : null;
}

export const usd = (lang, v) => new Intl.NumberFormat(META[lang]?.intl || 'en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
export const num = (lang, v) => new Intl.NumberFormat(META[lang]?.intl || 'en-US').format(v);
