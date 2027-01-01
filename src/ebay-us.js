// eBay.com in US dollars: Printful products printed and sent inside the United States. One ad = one work on one product in one
// size, so that an ad stays free and counts as one item of the account's monthly limit. Used by the admin page and by the
// studio job (studio/ebay-iklan.mjs), so both always show the same price and the same words.
import { esc } from './util.js';
import { pfProducts, pfPosition, pfSettings } from './printful-shop.js';

// ebay.com, 1 Jan 2027: 13.6 % of the sale + $0.40 per order, + 1.65 % international fee; the first 250 ads a month are free.
export const US_FEE = { pct: 15.25, fix: 0.4 };
export const FREE_ADS = 250;
// What can be sold as one size. Clothing and phone cases need a choice of sizes or models, so they are not listed by the job.
export const US_KINDS = ['canvas', 'framed-canvas', 'poster', 'framed-poster', 'acrylic', 'tapestry', 'pillow', 'blanket', 'tote', 'mug', 'bottle'];

export const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
// production cost × the owner's factor + shipping inside the US, with eBay's commission on top, rounded up to x.99
export function usPrice(cost, ship, mult, fee = US_FEE, plus = 0) {
  const g = ((cost * mult + ship) / 100 + plus + fee.fix) / (1 - fee.pct / 100);
  return Math.max(1.99, Math.round((Math.ceil(g + 0.01) - 0.01) * 100) / 100);
}
export const shipKey = (pid, size) => `${pid}|${size || ''}`;

// Every size that may be sold for this work: in stock in the US and with a known shipping rate.
export function usSizes(env, catalog, rates, us, work, pid, variants, fee = US_FEE, plus = 0) {
  const p = pfProducts(catalog).find((x) => x.id === Number(pid)), mult = pfSettings(env, rates).mult;
  if (!p || !us) return [];
  return variants.map((x) => {
    const v = p.variants.find((y) => y.id === x.id), ship = us.ship?.[shipKey(p.id, v?.size)];
    return !v || !(ship >= 0) || us.out?.includes(v.id) ? null : { id: v.id, label: x.label, size: v.size || '', color: v.color || '', cost: v.price, ship, price: usPrice(v.price, ship, mult, fee, plus) };
  }).filter(Boolean).sort((a, b) => a.price - b.price);
}
const longest = (s) => Math.max(0, ...(String(s).match(/\d+(?:\.\d+)?/g) || []).map(Number));
// The size an ad starts with: a wall piece of at least 16 inches, otherwise the smallest; the owner can choose another.
export const firstSize = (kind, sizes) => (/canvas|poster|acrylic|tapestry/.test(kind) ? sizes.find((x) => longest(x.size) >= 16) : null) || sizes[0] || null;

const inch = (s) => String(s || '').replace(/[″"”]|\bin\b/g, '').replace(/\s*[x×]\s*/g, ' x ').trim();
const NOUN = { canvas: ['Canvas Print', 'Wall Art'], 'framed-canvas': ['Framed Canvas', 'Wall Art'], poster: ['Art Print Poster', 'Wall Art'], 'framed-poster': ['Framed Art Print', 'Wall Art'], acrylic: ['Acrylic Print', 'Wall Art'], tapestry: ['Wall Tapestry', 'Home Decor'], pillow: ['Throw Pillow', 'Home Decor'], blanket: ['Throw Blanket', 'Home Decor'], tote: ['Art Tote Bag', 'Gift'], mug: ['Ceramic Mug', 'Coffee Gift'], bottle: ['Water Bottle', 'Gift'] };
export function usTitle(title, kind, v) {
  const s = /^\d/.test(v.size) ? `${inch(v.size)}${/oz/i.test(v.size) ? '' : ' in'}` : '', must = ` ${(NOUN[kind] || ['Art Print'])[0]}${s ? ` ${s}` : ''}`;
  let t = String(title).replace(/\s+/g, ' ').trim();
  const room = 80 - must.length - 6;
  if (t.length > room) t = t.slice(0, room + 1).replace(/\s+\S*$/, '').replace(/[\s–·,-]+$/, '');
  t += must;
  for (const x of [(NOUN[kind] || [])[1], 'Gift', 'Rubiy'].filter(Boolean)) if (x === 'Rubiy' ? t.length + 6 <= 80 : t.length + x.length + 7 <= 80 && !t.includes(x)) t += ` ${x}`;
  return t;
}

// The maker's own lines about material, weight and finish, without the maker's name or its advice to shops.
export const material = (p) => (p.text || []).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter((x, i, a) => x.length > 3 && x.length < 400 && a.indexOf(x) === i && !/printful|minimum|wholesale|disclaimer|your (?:store|brand|customers)|important:|http|www\./i.test(x));
export function usText({ title, story, p, v, promo, extra }) {
  const li = (x) => `<li>${esc(x)}</li>`, mat = material(p), cm = (inch(v.size).match(/\d+(?:\.\d+)?/g) || []).map((x) => Math.round(x * 2.54));
  const size = /oz/i.test(v.size) ? `${inch(v.size)} (${Math.round(parseFloat(v.size) * 29.57)} ml)` : cm.length > 1 ? `${inch(v.size)} inches (${cm.join(' x ')} cm)` : v.size;
  return `<h3>${esc(title)}</h3>${story ? `<p>${esc(story)}</p>` : ''}${extra ? `<p>${esc(extra)}</p>` : ''}
<h4>Material and finish</h4><ul>${mat.map(li).join('')}</ul>
<h4>This item</h4><ul>${[size && `Size: ${size}`, v.color && `Color: ${v.color}`, `Product: ${String(p.title || '').replace(/\s*\|.*$/, '')}`].filter(Boolean).map(li).join('')}</ul>
<h4>Good to know</h4><ul>${['Digital original of the Rubiy studio, made with generative imaging software. You receive a print, not a hand-painted picture.', 'Printed for you after you order and sent from the United States with tracking. Shipping inside the United States is included.', 'Colors can look slightly different on a screen. If your item arrives damaged or wrong, send a message with a photo and it will be replaced.'].map(li).join('')}</ul>
<p><b>Rubiy</b></p><p>${esc(promo)}</p>`;
}
export const usPosition = (p, v, work) => pfPosition(p, v.id, work);

// eBay answers the expected fees of an unpublished ad by type; "ListingFee" is their sum. Only what is left after eBay's own discount counts.
export function feeOf(answer) {
  const list = (answer?.feeSummaries || []).flatMap((m) => m.fees || []);
  if (!list.length) return null;
  const left = (f) => Math.max(0, Number(f.amount?.value || 0) - Number(f.promotionalDiscount?.value || 0));
  const parts = list.filter((f) => f.feeType !== 'ListingFee').reduce((n, f) => n + left(f), 0), sum = list.filter((f) => f.feeType === 'ListingFee').reduce((n, f) => n + left(f), 0);
  return Math.round(Math.max(parts, sum) * 100) / 100;
}
// Which of the finished ads may go online: only free ones, and only as many as the account's monthly limit still takes.
export function guard(ads, limit, now = Date.now()) {
  let n = 0, sum = 0, free = 0;
  const since = now - 30 * 86_400_000, list = Object.values(ads);
  for (const a of list) if (a.state === 'tayang') { n += 1; sum += a.price || 0; if (Date.parse(a.online || 0) > since) free += 1; }
  // websites and prints take turns, the cheaper first, so the monthly limit is shared between them
  const wait = list.filter((x) => x.offer && x.state !== 'tayang' && x.state !== 'gagal').sort((x, y) => x.price - y.price), sites = wait.filter((x) => x.site), prints = wait.filter((x) => !x.site);
  for (const a of Array.from({ length: Math.max(sites.length, prints.length) }, (_, i) => [sites[i], prints[i]]).flat().filter(Boolean)) {
    if (a.fee === null || a.fee === undefined) { a.state = 'cek'; a.why = ''; continue; }
    if (a.fee > 0) { a.state = 'ditolak'; a.why = 'biaya'; continue; }
    if (free + 1 > FREE_ADS) { a.state = 'ditolak'; a.why = 'kuota'; continue; }
    if (limit && ((limit.quantity >= 0 && n + 1 > limit.quantity) || (Number(limit.amount?.value) >= 0 && sum + a.price > Number(limit.amount.value)))) { a.state = 'tahan'; a.why = 'batas'; continue; }
    a.state = 'siap'; a.why = ''; n += 1; sum += a.price; free += 1;
  }
  return ads;
}
