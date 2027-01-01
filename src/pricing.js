// Since 1 Jan 2027 (config/pricing.json with v 2) the owner's rule is one price for rubiy.de and eBay.com („harganya 10x dari
// harga asli nya … kanvas besar kali 50-100, misal yg 1 meter up … harga ini harus di samain dengan di rubiy.de“):
//   price = the print shop's own price in USD × the factor, rounded up to x.99, shipping included; rubiy.de shows it in euro.
//   The factor is 10; every canvas is premium („Husus untuk canvas semua nya di kali 50-100“): 50, from 1 metre 75, from 1.5 metres 100.
//   It never falls below what the order costs. Before that rule (and in configs without v):
// Price of every product:
//   product price = the price factor set by the owner in Admin → Prices (1.5–10, per product group if wanted) ×
//                   Printify's production cost, + the VAT Printify bills on it, the currency buffer and the PayPal fee;
//   shipping      = exactly what Printify bills for shipping that piece to the buyer's country (+ VAT, + EU import duty
//                   for makers outside the EU, + the PayPal fee). The buyer pays it, shown as its own line.
// Printify has no carrier of its own: the print provider ships with its contracted carriers (e.g. DHL, DPD, GLS, UPS,
// national post) and Printify bills that shipping to the shop with each order; it is not part of the production cost.
//
// Sources (checked 21 Dec 2026):
// - Printify bills in USD cents; the ECB reference rate converts to EUR (the Worker's cron, src/rates.js, writes
//   rates/current.json every day).
// - Printify adds VAT of the destination on production + shipping (help.printify.com "How is VAT calculated and
//   charged?"); for non-EU makers it uses its IOSS only up to a production price of €150 – above that the buyer would
//   pay import VAT, so such variants are not offered.
// - Shipping is charged to the merchant per order at the listed rate, not included in the product price
//   (help.printify.com "What are Printify's shipping options?", printify.com/shipping-rates).
// - EU import duty on parcels under €150 from outside the EU: €3 per product type (from 1 Jul 2026) + €2 handling
//   (from 1 Nov 2026), collected by Printify via IOSS (printify.com/blog/eu-customs-duty).
// - PayPal fee: PAYPAL_FEE_PERCENT / PAYPAL_FEE_FIXED_EUR (defaults below: PayPal's published rate for the account).
// - VAT fallback table: standard rates published by the EU Commission (via api.vatcomply.com), refreshed daily.

export const EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
export const VAT_FALLBACK = {
  AT: 0.2, BE: 0.21, BG: 0.2, CY: 0.19, CZ: 0.21, DE: 0.19, DK: 0.25, EE: 0.24, ES: 0.21, FI: 0.255, FR: 0.2, GR: 0.24,
  HR: 0.25, HU: 0.27, IE: 0.23, IT: 0.22, LT: 0.21, LU: 0.17, LV: 0.21, MT: 0.18, NL: 0.21, PL: 0.23, PT: 0.23,
  RO: 0.21, SE: 0.25, SI: 0.22, SK: 0.23,
};
export const DUTY_EUR = 5; // €3 duty + €2 handling per parcel with one product type, makers outside the EU
export const IOSS_LIMIT_EUR = 150;

// The owner sets the price factor on /admin (R2 config/pricing.json, owner 21 Dec 2026: "mulai dari ngambil profit 1,5x
// sampe 10x"): one factor for every product, optionally one per group (wall, home, fashion, goods). PRICE_MULTIPLIER is
// only the default before anything is saved.
export const MULT_MIN = 1.5;
export const MULT_MAX = 10;
export const clampMult = (x, d = 4) => {
  const n = Math.round(Number(x) * 10) / 10;
  return Number.isFinite(n) && n > 0 ? Math.min(MULT_MAX, Math.max(MULT_MIN, n)) : d;
};
export const TOP_MAX = 100;
const top = (x, d) => { const n = Math.round(Number(x) * 10) / 10; return x !== '' && x != null && Number.isFinite(n) && n > 0 ? Math.min(TOP_MAX, Math.max(MULT_MIN, n)) : d; };
export const RULE = { v: 2, mult: 10, groups: {}, printful: 10, premium: { c: 50, m1: 75, m15: 100 } };
// The settings as they are, or the owner's rule of 1 Jan 2027 where they are still from before it (kept under `before`).
export const ruled = (cfg) => (cfg?.v >= 2 ? cfg : { ...RULE, ...(cfg ? { before: cfg } : {}) });
// The longest side of a size text in inches: '24″×48″', '12″ x 16″ / 1.25″', '60×90 cm'.
export function longIn(text) {
  const m = /(\d+(?:\.\d+)?)\s*[″"”]?\s*[x×]\s*(\d+(?:\.\d+)?)/i.exec(String(text || ''));
  return m ? Math.max(Number(m[1]), Number(m[2])) / (/\bcm\b/i.test(text) ? 2.54 : 1) : 0;
}
export function settings(env = {}, cfg = null) {
  const one = cfg?.v >= 2, mult = one ? top(cfg.mult, RULE.mult) : clampMult(cfg?.mult ?? env.PRICE_MULTIPLIER ?? 4);
  const groups = {};
  for (const [g, v] of Object.entries(cfg?.groups || {})) if (v !== null && v !== '' && v !== undefined) groups[g] = clampMult(v, mult);
  // the factor for Printful products (owner, 26 Dec 2026: "harga printful juga di up dari 1,5x sampe 10x"); default: the general factor
  const printful = one ? top(cfg.printful, mult) : cfg?.printful != null && cfg.printful !== '' ? clampMult(cfg.printful, mult) : mult;
  return {
    mult, groups, printful,
    one, premium: Object.fromEntries(Object.entries(RULE.premium).map(([k, d]) => [k, top(cfg?.premium?.[k], d)])),
    fxBuffer: Number(env.FX_BUFFER ?? 0.04), // PayPal/Printify currency conversion spread
    ppRate: Number(env.PAYPAL_FEE_PERCENT || 0.044),
    ppFixed: Number(env.PAYPAL_FEE_FIXED_EUR || 0.35),
    brand: Math.min(5, Math.max(1, Number(env.BRAND?.k) || 1)), // a partner's own shop: its factor on the shop's product price
  };
}
export const multOf = (s, group) => s.groups?.[group] || s.mult;
// The factor of one size: canvases, framed or not, have their own (1 m = 39.4 in, 1.5 m = 59.1 in). `tier` names the setting it comes from.
export const tierOf = ({ canvas, long = 0 } = {}) => (!canvas ? '' : long >= 59 ? 'm15' : long >= 39.3 ? 'm1' : 'c');
export function factorOf(s, p = {}) {
  const k = s.one ? tierOf(p) : '';
  return k ? s.premium[k] : multOf(s, p.group);
}
// The one price in USD: the print shop's price (cents) × the factor, rounded up to x.99.
export const upTo99 = (x) => Math.round((Math.ceil(Math.round(x * 100) / 100 + 0.01) - 0.01) * 100) / 100;
export const usdOf = (cost, factor) => upTo99((cost * factor) / 100);

// Round up to x.90 and never below the cost-covering amount.
export const pretty = (gross) => Math.round((Math.ceil(gross + 0.1) - 0.1) * 100) / 100;
const cents = (x) => Math.ceil(Math.round(x * 1e6) / 1e4) / 100; // round up to the cent

/**
 * @param {object} p
 * @param {number} p.cost     Printify production cost, USD cents
 * @param {number} p.ship     Printify first-item shipping to the country, USD cents
 * @param {string} p.country  ISO code of the destination (EU only)
 * @param {string} p.origin   ISO code of the maker
 * @param {number} [p.long]   longest side in inches; with p.canvas it decides the factor of a canvas
 * @param {string} [p.group] product group (wall, home, fashion, goods) for a per-group factor
 * @param {object} rates      { usd: USD per 1 EUR (ECB), vat: { CC: rate } }
 * @returns {{ total: number, item: number, base: number, shipping: number, printify: number, paypal: number, margin: number, vatIn: number, vat: number } | null}
 *          base = the product price on the main shop; item = the same, or a brand shop's own price on top of it;
 *          total = item + shipping (what the buyer pays per piece); vatIn = the VAT inside the print shop's bill
 */
export function quote(p, rates, s = settings()) {
  if (!EU.includes(p.country)) return null;
  if (!(p.cost > 0) || !(p.ship >= 0) || !(rates?.usd > 0)) return null;
  const eur = (1 / rates.usd) * (1 + s.fxBuffer);
  const vat = rates.vat?.[p.country] ?? VAT_FALLBACK[p.country];
  const nonEU = !EU.includes(p.origin);
  const prod = (p.cost / 100) * eur;
  if (nonEU && prod >= IOSS_LIMIT_EUR) return null;
  const shipNet = (p.ship / 100) * eur * (1 + vat) + (nonEU ? DUTY_EUR : 0);
  const shipping = cents(shipNet / (1 - s.ppRate));
  const least = (prod * (1 + vat) + shipNet + s.ppFixed) / (1 - s.ppRate); // what the order itself costs
  const base = s.one ? Math.round((pretty(Math.max(usdOf(p.cost, factorOf(s, p)) / rates.usd - 0.1, least)) - shipping) * 100) / 100
    : pretty((prod * multOf(s, p.group) + prod * vat + s.ppFixed) / (1 - s.ppRate));
  const item = s.brand > 1 ? pretty(base * s.brand) : base;
  const total = Math.round((item + shipping) * 100) / 100;
  const printify = prod * (1 + vat) + shipNet;
  const fee = total * s.ppRate + s.ppFixed;
  return { total, item, base, shipping, printify: +printify.toFixed(2), paypal: +fee.toFixed(2), margin: +(total - fee - printify).toFixed(2), vatIn: +((prod + (p.ship / 100) * eur) * vat).toFixed(2), vat };
}

/**
 * What one piece leaves the shop once the print shop (production, shipping, VAT, import charge) and PayPal are paid. A shop
 * that charges VAT (`vatDue`) also owes the VAT inside its price, less the VAT the print shop already billed. Only used on
 * the server, to make sure a partner's share never takes an order below its cost.
 */
export const leftOver = (q, vatDue = false) => Math.round((q.margin - (vatDue ? Math.max(0, (q.total * q.vat) / (1 + q.vat) - q.vatIn) : 0)) * 100) / 100;
