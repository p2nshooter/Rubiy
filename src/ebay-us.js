// eBay.com in US dollars: Printful products printed and sent inside the United States. One ad = one work on one product in one
// size, so that an ad stays free and counts as one item of the account's monthly limit. Used by the admin page and by the
// studio job (studio/ebay-iklan.mjs), so both always show the same price and the same words.
import { esc } from './util.js';
import { pfProducts, pfPosition, pfLine } from './printful-shop.js';
import { factorOf, longIn, upTo99 } from './pricing.js';
import { T } from './i18n.js';

// ebay.com, 1 Jan 2027: 13.6 % of the sale + $0.40 per order, + 1.65 % international fee; the first 250 ads a month are free.
export const US_FEE = { pct: 15.25, fix: 0.4 };
export const FREE_ADS = 250;
// What can be sold as one size. Clothing and phone cases need a choice of sizes or models, so they are not listed by the job.
export const US_KINDS = ['canvas', 'framed-canvas', 'poster', 'framed-poster', 'acrylic', 'tapestry', 'pillow', 'blanket', 'tote', 'mug', 'bottle'];

export const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
// The same price as on rubiy.de (src/pricing.js: the print shop's own price × the owner's factor, shipping included), in dollars.
// eBay's commission comes out of it; it is never below what the order itself costs.
export function usPrice(cost, ship, factor, fee = US_FEE, plus = 0) {
  const least = ((cost + ship) / 100 + fee.fix) / (1 - fee.pct / 100);
  return upTo99(Math.max((cost * factor) / 100 + plus, least, 1));
}
export const shipKey = (pid, size) => `${pid}|${size || ''}`;

// Every size that may be sold for this work: in stock in the US and with a known shipping rate.
export function usSizes(catalog, us, pid, variants, { s, fee = US_FEE, plus = 0 }) {
  const p = pfProducts(catalog).find((x) => x.id === Number(pid)), l = p && pfLine(p);
  if (!p || !us) return [];
  return variants.map((x) => {
    const v = p.variants.find((y) => y.id === x.id), ship = us.ship?.[shipKey(p.id, v?.size)];
    return !v || !(ship >= 0) || us.out?.includes(v.id) ? null : { id: v.id, label: x.label, size: v.size || '', color: v.color || '', cost: v.price, ship, factor: factorOf(s, { ...l, long: longIn(v.size) }), price: usPrice(v.price, ship, factorOf(s, { ...l, long: longIn(v.size) }), fee, plus) };
  }).filter(Boolean).sort((a, b) => a.price - b.price);
}
const sides = (s) => { const n = (String(s).match(/\d+(?:\.\d+)?/g) || []).map(Number).slice(0, 2); return n.length ? n : [0]; }, longest = (s) => Math.max(...sides(s));
// The size an ad starts with; the owner can choose another. Wood-framed canvases start with the largest, every second canvas with
// one of a metre or more (the premium ones), other wall pieces with at least 18 inches, everything else with the smallest.
export function firstSize(kind, sizes, work = '') {
  const big = sizes.filter((x) => longest(x.size) >= 39.3), even = Number(String(work).split('-').pop()) % 2 === 0;
  if (kind === 'framed-canvas') return sizes.reduce((a, x) => (!a || longest(x.size) > longest(a.size) ? x : a), null);
  if (kind === 'canvas' && even && big.length) return big[0];
  return (/canvas|poster|acrylic|tapestry/.test(kind) ? sizes.find((x) => Math.max(...sides(x.size)) < 39.3 && Math.min(...sides(x.size)) >= 12 && longest(x.size) >= 18) : null) || sizes[0] || null;
}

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
const WHY = T.en.ui.pf.art.map((x) => x.replace(/colour/g, 'color')); // why a canvas is priced as a work of art: src/i18n.js, also on rubiy.de
// The largest canvas with a wood frame, as { text: '24 x 36 inches (61 x 91 cm)', long }.
export function frameMax(catalog) {
  const z = pfProducts(catalog).filter((p) => p.kind === 'framed-canvas').flatMap((p) => p.variants.map((v) => v.size)).filter(Boolean).reduce((a, s) => (longest(s) > longest(a) ? s : a), '');
  return z ? { long: longest(z), text: `${sides(z).join(' x ')} inches (${sides(z).map((x) => Math.round(x * 2.54)).join(' x ')} cm)` } : null;
}
// What a buyer of a canvas must know about the frame (owner: „Kasih penjelasanya misal frame nya ga ada yg di atas 1 meter, maximal brp“).
function frameNote(p, v, max) {
  const all = material(p).join(' ');
  if (p.kind === 'framed-canvas') return [max && longest(v.size) >= max.long ? `Comes with its wood frame. ${max.text} is the largest size we make with a frame.` : 'Comes with its wood frame.'];
  if (p.kind !== 'canvas') return [];
  const bars = /stretcher|stretched/i.test(all) ? 'The canvas is stretched over wood bars' : '', hook = /mounting bracket|hanging hardware/i.test(all) ? 'mounting brackets are included' : '';
  return [`Sold without an outer frame.${bars ? ` ${bars}${hook ? ` and ${hook}` : ''}.` : ''}`, max && longest(v.size) > max.long ? `Why no frame: our wood frames go up to ${max.text}. Every canvas above that size is sold without one.` : ''].filter(Boolean);
}
export function usText({ title, story, p, v, promo, extra, max = null }) {
  const li = (x) => `<li>${esc(x)}</li>`, mat = material(p), cm = (inch(v.size).match(/\d+(?:\.\d+)?/g) || []).map((x) => Math.round(x * 2.54));
  const size = /oz/i.test(v.size) ? `${inch(v.size)} (${Math.round(parseFloat(v.size) * 29.57)} ml)` : cm.length > 1 ? `${inch(v.size)} inches (${cm.join(' x ')} cm)` : v.size;
  return `<h3>${esc(title)}</h3>${story ? `<p>${esc(story)}</p>` : ''}${extra ? `<p>${esc(extra)}</p>` : ''}
<h4>Material and finish</h4><ul>${mat.map(li).join('')}</ul>
<h4>This item</h4><ul>${[size && `Size: ${size}`, v.color && `Color: ${v.color}`, `Product: ${String(p.title || '').replace(/\s*\|.*$/, '')}`, ...frameNote(p, v, max)].filter(Boolean).map(li).join('')}</ul>${/canvas/.test(p.kind) ? `
<h4>${esc(WHY[0])}</h4><ul>${WHY.slice(1).map(li).join('')}</ul>` : ''}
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
// eBay refuses to name a fee for an ad above the account's monthly selling limit, and says how much may still be listed.
const limitText = (answer) => (answer?.errors || []).map((x) => `${x.message || ''} ${x.longMessage || ''}`).find((x) => /exceed the (?:amount|number|quantity)/i.test(x)) || '';
// eBay's answer when the goods lie outside the seller's own country and no warehouse there has been approved (error 25019).
export const awayOf = (answer) => (answer?.errors || []).some((e) => e.errorId === 25019 && /outside of|item location/i.test(JSON.stringify(e)));
export const overLimit = (answer) => Boolean(limitText(answer));
export const leftOf = (answer) => { const m = /up to (?:USD|US ?\$|\$) ?([\d.,]+)/i.exec(limitText(answer)); return m ? Number(m[1].replace(/,/g, '').replace(/\.$/, '')) : null; };
// Which of the finished ads may go online: only free ones, and only as many as the account's monthly limit still takes.
export function guard(ads, limit, now = Date.now()) {
  // an ad that runs on is renewed by eBay every month and uses a free one again, so every live ad counts; so does one taken down this month
  let n = 0, sum = 0, free = 0;
  const since = now - 31 * 86_400_000, list = Object.values(ads);
  for (const a of list) if (a.state === 'tayang') { n += 1; sum += a.price || 0; free += 1; } else if (Date.parse(a.online || 0) > since) free += 1;
  // websites and prints take turns, the cheaper first, so the monthly limit is shared between them
  const wait = list.filter((x) => x.offer && x.state !== 'tayang' && x.state !== 'gagal').sort((x, y) => x.price - y.price), sites = wait.filter((x) => x.site), prints = wait.filter((x) => !x.site);
  for (const a of Array.from({ length: Math.max(sites.length, prints.length) }, (_, i) => [sites[i], prints[i]]).flat().filter(Boolean)) {
    if (a.away) { a.state = 'tahan'; a.why = 'izin'; continue; }
    if (a.over) { a.state = 'tahan'; a.why = 'batas'; continue; }
    if (a.fee === null || a.fee === undefined) { a.state = 'cek'; a.why = ''; continue; }
    if (a.fee > 0) { a.state = 'ditolak'; a.why = 'biaya'; continue; }
    if (free + 1 > FREE_ADS) { a.state = 'ditolak'; a.why = 'kuota'; continue; }
    if (limit && ((limit.quantity >= 0 && n + 1 > limit.quantity) || (Number(limit.amount?.value) >= 0 && sum + a.price > Number(limit.amount.value)))) { a.state = 'tahan'; a.why = 'batas'; continue; }
    a.state = 'siap'; a.why = ''; n += 1; sum += a.price; free += 1;
  }
  return ads;
}
