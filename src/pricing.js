// One all-inclusive price per product, country and size: print + shipping + Printify VAT + EU import duty + artwork
// + the PayPal fee, so the customer never sees an extra charge.
//
// Sources (checked 21 Dec 2026):
// - Printify bills in USD cents; the ECB reference rate converts to EUR (the Worker's cron, src/rates.js, writes
//   rates/current.json every day).
// - Printify adds VAT of the destination on production + shipping (help.printify.com "How is VAT calculated and
//   charged?"); for non-EU makers it uses its IOSS only up to a production price of €150 – above that the buyer would
//   pay import VAT, so such variants are not offered.
// - EU import duty on parcels under €150 from outside the EU: €3 per product type (from 1 Jul 2026) + €2 handling
//   (from 1 Nov 2026), collected by Printify via IOSS (printify.com/blog/eu-customs-duty).
// - PayPal (account outside the EU receiving international payments): 4.40 % + €0.35 fixed fee.
// - VAT fallback table: standard rates published by the EU Commission (via api.vatcomply.com), refreshed daily.

export const EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
export const VAT_FALLBACK = {
  AT: 0.2, BE: 0.21, BG: 0.2, CY: 0.19, CZ: 0.21, DE: 0.19, DK: 0.25, EE: 0.24, ES: 0.21, FI: 0.255, FR: 0.2, GR: 0.24,
  HR: 0.25, HU: 0.27, IE: 0.23, IT: 0.22, LT: 0.21, LU: 0.17, LV: 0.21, MT: 0.18, NL: 0.21, PL: 0.23, PT: 0.23,
  RO: 0.21, SE: 0.25, SI: 0.22, SK: 0.23,
};
export const DUTY_EUR = 5; // €3 duty + €2 handling per parcel with one product type, makers outside the EU
export const IOSS_LIMIT_EUR = 150;

export function settings(env = {}) {
  return {
    multWall: Number(env.PRICE_MULTIPLIER || 4),
    multGoods: Number(env.PRICE_MULTIPLIER_GOODS || 2.5),
    fxBuffer: Number(env.FX_BUFFER ?? 0.04), // PayPal/Printify currency conversion spread
    ppRate: Number(env.PAYPAL_FEE_PERCENT || 0.044),
    ppFixed: Number(env.PAYPAL_FEE_FIXED_EUR || 0.35),
  };
}

// Round up to x.90 and never below the cost-covering amount.
export const pretty = (gross) => Math.round((Math.ceil(gross + 0.1) - 0.1) * 100) / 100;

/**
 * @param {object} p
 * @param {number} p.cost     Printify production cost, USD cents
 * @param {number} p.ship     Printify first-item shipping to the country, USD cents
 * @param {string} p.country  ISO code of the destination (EU only)
 * @param {string} p.origin   ISO code of the maker
 * @param {boolean} p.wall    wall art uses the wall multiplier
 * @param {object} rates      { usd: USD per 1 EUR (ECB), vat: { CC: rate } }
 */
export function quote(p, rates, s = settings()) {
  if (!EU.includes(p.country)) return null;
  if (!(p.cost > 0) || !(p.ship >= 0) || !(rates?.usd > 0)) return null;
  const eur = 1 / rates.usd;
  const vat = rates.vat?.[p.country] ?? VAT_FALLBACK[p.country];
  const nonEU = !EU.includes(p.origin);
  const prod = (p.cost / 100) * eur;
  if (nonEU && prod * (1 + s.fxBuffer) >= IOSS_LIMIT_EUR) return null;
  const printify = ((p.cost + p.ship) / 100) * eur * (1 + vat) * (1 + s.fxBuffer) + (nonEU ? DUTY_EUR : 0);
  const art = prod * ((p.wall ? s.multWall : s.multGoods) - 1);
  const gross = (printify + art + s.ppFixed) / (1 - s.ppRate);
  const total = pretty(gross);
  const fee = total * s.ppRate + s.ppFixed;
  return { total, printify: +printify.toFixed(2), art: +art.toFixed(2), paypal: +fee.toFixed(2), margin: +(total - fee - printify).toFixed(2) };
}
