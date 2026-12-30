// The partner programme's settings (owner, 28 and 29 Dec 2026: „bikin whitelabel dengan keuntungan sampe 70% dari harga di
// rubiy.de tidak termasuk NFT dengan biaya white label $3000 & $5000 , dan 15% untuk affiliate tidak termasuk NFT“). Everything the owner
// may want to change is here with its default; what is saved on /admin/mitra (R2 config/partner.json) wins over it.
import { cached } from './store.js';

export const PARTNER_KEY = 'config/partner.json';

export const DEFAULTS = {
  affiliate: {
    open: true, // new applications are accepted
    rate: 0.15, // of the product price the buyer paid (shipping and NFTs never count)
  },
  shop: { // a partner's own brand shop (white label)
    open: true, // new applications are accepted
    demo: true, // the example shop at demo.<domain> is on (orders are not taken there)
    markup: 3, // the highest price factor a partner may set on the shop's own product prices
    packages: {
      studio: { fee: 3000, share: 0.5 }, // fee in US dollars, paid once; share = the partner's highest profit per product,
      maison: { fee: 5000, share: 0.7 }, // of the product price on the main shop. What a product cannot carry is cut to 5% steps.
    },
  },
  holdDays: 30, // days after the buyer's payment until a commission can be paid out
  refDays: 30, // days a partner link is remembered in a browser that agreed to it
  floor: 0.05, // of the product price: what an order must leave the shop after every cost and the partner's share
};

const num = (v, d, min, max) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

/** Settings as saved, each value inside its limits; anything missing or unreadable falls back to the default. */
export function partnerSettings(doc) {
  const d = DEFAULTS, a = doc?.affiliate || {}, w = doc?.shop || {};
  return {
    affiliate: { open: typeof a.open === 'boolean' ? a.open : d.affiliate.open, rate: num(a.rate, d.affiliate.rate, 0, 0.5) },
    shop: {
      open: typeof w.open === 'boolean' ? w.open : d.shop.open, demo: typeof w.demo === 'boolean' ? w.demo : d.shop.demo, markup: num(w.markup, d.shop.markup, 1, 5),
      packages: Object.fromEntries(Object.entries(d.shop.packages).map(([k, x]) => [k, { fee: Math.round(num(w.packages?.[k]?.fee, x.fee, 1, 100_000)), share: num(w.packages?.[k]?.share, x.share, 0, 0.9) }])),
    },
    holdDays: Math.round(num(doc?.holdDays, d.holdDays, 0, 120)),
    refDays: Math.round(num(doc?.refDays, d.refDays, 1, 90)),
    floor: num(doc?.floor, d.floor, 0, 0.5),
  };
}
export const partnerConfig = async (env) => partnerSettings(await cached(env.DATA, PARTNER_KEY, 30_000).catch(() => null));
