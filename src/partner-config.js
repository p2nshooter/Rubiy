// The partner programme's settings (owner, 28 and 29 Dec 2026: „15% untuk affiliate tidak termasuk NFT“). Everything the owner
// may want to change is here with its default; what is saved on /admin/mitra (R2 config/partner.json) wins over it.
import { cached } from './store.js';

export const PARTNER_KEY = 'config/partner.json';

export const DEFAULTS = {
  affiliate: {
    open: true, // new applications are accepted
    rate: 0.15, // of the product price the buyer paid (shipping and NFTs never count)
  },
  holdDays: 30, // days after the buyer's payment until a commission can be paid out
  refDays: 30, // days a partner link is remembered in a browser that agreed to it
  floor: 0.05, // of the product price: what an order must leave the shop after every cost and the partner's share
};

const num = (v, d, min, max) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

/** Settings as saved, each value inside its limits; anything missing or unreadable falls back to the default. */
export function partnerSettings(doc) {
  const d = DEFAULTS, a = doc?.affiliate || {};
  return {
    affiliate: { open: typeof a.open === 'boolean' ? a.open : d.affiliate.open, rate: num(a.rate, d.affiliate.rate, 0, 0.5) },
    holdDays: Math.round(num(doc?.holdDays, d.holdDays, 0, 120)),
    refDays: Math.round(num(doc?.refDays, d.refDays, 1, 90)),
    floor: num(doc?.floor, d.floor, 0, 0.5),
  };
}
export const partnerConfig = async (env) => partnerSettings(await cached(env.DATA, PARTNER_KEY, 30_000).catch(() => null));
