// /admin/harga: the one place for prices (owner, 1 Jan 2027: „misal klo sh rubah dari rubiy.de semua ikut berubah termasuk di harga
// d rubiy sendiri, printful dan EBAY... Bikin semuanya satu tombol“). Four factors, a preview with real products, one button:
// rubiy.de follows at once (config/pricing.json), the eBay ads in the same request (src/ebay-tayang.js), the products in the
// owner's Printful account with the next hourly job (studio/ebay-printful.mjs).
import { esc } from './util.js';
import { getJSON, putJSON } from './store.js';
import { loadCatalog, loadRates } from './catalog.js';
import { quote, factorOf, tierOf, longIn, ruled, MULT_MIN, TOP_MAX, RULE } from './pricing.js';
import { pfProducts, pfLine, pfName, pfSettings, shipOf, ORIGIN } from './printful-shop.js';
import { usPrice, shipKey, frameMax, usd } from './ebay-us.js';
import { loadChoice } from './ebay-shop.js';
import { loadAds, reprice } from './ebay-tayang.js';

const KEY = 'config/pricing.json';
const TIERS = ['x', 'c', 'm1', 'm15'];
const TX = {
  id: {
    title: 'Pusat Harga', lead: 'Ubah di sini, lalu tekan satu tombol. Harga di rubiy.de, iklan eBay, dan produk di Printful ikut berubah semua.',
    set: 'Pengali harga', x: 'Semua produk selain kanvas', c: 'Kanvas di bawah 1 meter', m1: 'Kanvas 1 meter ke atas', m15: 'Kanvas 1,5 meter ke atas', range: 'dari {a}× sampai {b}×',
    save: 'Simpan dan terapkan ke semua', ask: 'Harga baru langsung berlaku di rubiy.de dan di iklan eBay yang sedang tayang. Lanjutkan?', bad: 'Pengali harus antara {a} dan {b}.',
    prev: 'Contoh harga sebelum disimpan', product: 'Produk', cost: 'Harga asli', sell: 'Harga jual',
    note: 'Harga jual = harga asli pencetak × pengali, dibulatkan ke atas, ongkir dan komisi sudah termasuk. Nilainya sama di rubiy.de (euro) dan eBay (dolar), dan tidak pernah di bawah biaya pesanan. Harga asli hanya terlihat di halaman ini.',
    done: 'Tersimpan. Harga rubiy.de sudah berubah, {n} iklan eBay memakai harga baru, dan {l} di antaranya sedang tayang dan sudah diubah di eBay.', miss: '{n} iklan yang sedang tayang belum bisa diubah di eBay. Tekan tombolnya sekali lagi, atau tunggu pembaruan otomatis setiap jam.', noEbay: 'Tersimpan di rubiy.de. eBay belum bisa dihubungi, jadi iklannya menyusul lewat pembaruan otomatis setiap jam.',
    shop: 'Harga berubah dalam sekitar satu menit setelah disimpan.', ebay: '{n} iklan disiapkan, {l} sedang tayang. Ikut berubah saat tombol ditekan.', pf: '{n} produk dengan desain sudah dibuat. Harganya menyusul otomatis dalam sekitar satu jam.', last: 'Terakhir diubah', open: 'Buka', wait: '{n} menunggu harga baru',
    frame: 'Bingkai kayu', frameText: 'Kanvas berbingkai kayu paling besar {f}. Tidak ada bingkai di atas 1 meter, jadi kanvas yang lebih besar, sampai {b}, dijual tanpa bingkai luar dan sudah terpasang di rangka kayu. Penjelasan ini tampil otomatis di iklan eBay dan di halaman produk rubiy.de.',
  },
  en: {
    title: 'Price centre', lead: 'Change it here and press one button. Prices on rubiy.de, the eBay ads and the products in Printful all follow.',
    set: 'Price factors', x: 'Everything except canvases', c: 'Canvas under 1 metre', m1: 'Canvas of 1 metre or more', m15: 'Canvas of 1.5 metres or more', range: 'from {a}× to {b}×',
    save: 'Save and apply everywhere', ask: 'The new prices apply at once on rubiy.de and in the eBay ads that are live. Go on?', bad: 'A factor must be between {a} and {b}.',
    prev: 'Example prices before you save', product: 'Product', cost: 'Own price', sell: 'Sale price',
    note: 'Sale price = the print shop’s own price × the factor, rounded up, with shipping and commission included. It is the same value on rubiy.de (euros) and eBay (dollars), and never below the cost of the order. The own price is only visible on this page.',
    done: 'Saved. rubiy.de has the new prices, {n} eBay ads use them, and {l} of those are live and already changed on eBay.', miss: '{n} live ads could not be changed on eBay yet. Press the button once more, or wait for the automatic hourly update.', noEbay: 'Saved on rubiy.de. eBay could not be reached, so its ads follow with the automatic hourly update.',
    shop: 'Prices change about a minute after saving.', ebay: '{n} ads prepared, {l} live. They change when the button is pressed.', pf: '{n} products with designs are made. Their prices follow automatically within about an hour.', last: 'Last changed', open: 'Open', wait: '{n} waiting for the new price',
    frame: 'Wood frames', frameText: 'The largest wood-framed canvas is {f}. There is no frame above 1 metre, so larger canvases, up to {b}, are sold without an outer frame and come stretched over wooden bars. This is explained automatically in the eBay ads and on the product pages of rubiy.de.',
  },
  de: {
    title: 'Preiszentrale', lead: 'Hier ändern und einen Knopf drücken. Die Preise bei rubiy.de, die eBay-Anzeigen und die Produkte bei Printful ziehen alle mit.',
    set: 'Preisfaktoren', x: 'Alles außer Leinwänden', c: 'Leinwand unter 1 Meter', m1: 'Leinwand ab 1 Meter', m15: 'Leinwand ab 1,5 Meter', range: 'von {a}× bis {b}×',
    save: 'Speichern und überall anwenden', ask: 'Die neuen Preise gelten sofort bei rubiy.de und in den laufenden eBay-Anzeigen. Fortfahren?', bad: 'Ein Faktor muss zwischen {a} und {b} liegen.',
    prev: 'Beispielpreise vor dem Speichern', product: 'Produkt', cost: 'Einkaufspreis', sell: 'Verkaufspreis',
    note: 'Verkaufspreis = eigener Preis der Druckerei × Faktor, aufgerundet, Versand und Provision enthalten. Er hat bei rubiy.de (Euro) und eBay (Dollar) denselben Wert und liegt nie unter den Kosten der Bestellung. Der Einkaufspreis steht nur auf dieser Seite.',
    done: 'Gespeichert. rubiy.de hat die neuen Preise, {n} eBay-Anzeigen nutzen sie, davon sind {l} online und bei eBay schon geändert.', miss: '{n} laufende Anzeigen ließen sich bei eBay noch nicht ändern. Bitte noch einmal drücken oder auf die stündliche Aktualisierung warten.', noEbay: 'Bei rubiy.de gespeichert. eBay war nicht erreichbar, die Anzeigen folgen mit der stündlichen Aktualisierung.',
    shop: 'Die Preise ändern sich etwa eine Minute nach dem Speichern.', ebay: '{n} Anzeigen vorbereitet, {l} online. Sie ändern sich mit dem Knopfdruck.', pf: '{n} Produkte mit Design sind angelegt. Ihre Preise folgen automatisch in etwa einer Stunde.', last: 'Zuletzt geändert', open: 'Öffnen', wait: '{n} warten auf den neuen Preis',
    frame: 'Holzrahmen', frameText: 'Die größte Leinwand mit Holzrahmen misst {f}. Über 1 Meter gibt es keinen Rahmen, darum werden größere Leinwände bis {b} ohne Außenrahmen verkauft und kommen fertig auf einem Keilrahmen aus Holz. Das steht automatisch in den eBay-Anzeigen und auf den Produktseiten von rubiy.de.',
  },
};
export const hargaText = (lang) => TX[lang] || TX.en;
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const INTL = { id: 'id-ID', en: 'en-GB', de: 'de-DE' };

// The factors as the page shows them: { x, c, m1, m15 }.
export function factors(env, pricing) {
  const s = pfSettings(env, { pricing: ruled(pricing) });
  return { x: s.mult, ...s.premium };
}
// The same four numbers as settings for src/pricing.js.
export const pricingOf = (f, old = null) => ({ ...(old || {}), v: RULE.v, mult: f.x, printful: f.x, groups: {}, premium: { c: f.c, m1: f.m1, m15: f.m15 }, updated: new Date().toISOString() });

// A few real products of every tier, the middle size of each: what the preview shows.
function samples(env, catalog, us, rates, f) {
  const s = pfSettings(env, { pricing: pricingOf(f) }), floor = { ...s, mult: 0, premium: { c: 0, m1: 0, m15: 0 } }, rows = [], want = { m15: 1, m1: 2, c: 3, x: 6 };
  for (const tier of ['m15', 'm1', 'c', 'x']) for (const p of pfProducts(catalog)) {
    if (!want[tier]) break;
    const l = pfLine(p), fit = p.variants.filter((v) => v.price > 0 && (tierOf({ ...l, long: longIn(v.size) }) || 'x') === tier).sort((a, b) => a.price - b.price), v = fit[fit.length >> 1];
    if (!v || (tier === 'x' && rows.some((r) => r.kind === p.kind))) continue;
    const ship = us?.ship?.[shipKey(p.id, v.size)] ?? 0, de = shipOf(p, v, 'DE'), of = (set) => (rates?.usd && de >= 0 ? quote({ cost: v.price, ship: de, country: 'DE', origin: ORIGIN, group: 'x', canvas: l.canvas, long: longIn(v.size) }, rates, set)?.total : null) || null;
    rows.push({ kind: p.kind, tier, p, size: v.size || v.color || '', cost: v.price, ship, factor: factorOf(s, { ...l, long: longIn(v.size) }), usd: usPrice(v.price, ship, factorOf(s, { ...l, long: longIn(v.size) })), eur: of(s), least: of(floor) });
    want[tier] -= 1;
  }
  return rows;
}

export async function hargaPage(env, lang, url, bad = false) {
  const t = hargaText(lang), g = (k) => url.searchParams.get(k) || '';
  const [pricing, catalog, rates, us, ads, made] = await Promise.all([getJSON(env.DATA, KEY).catch(() => null), loadCatalog(env).catch(() => null), loadRates(env).catch(() => null), getJSON(env.DATA, 'catalog/printful-us.json').catch(() => null), loadAds(env).catch(() => null), getJSON(env.DATA, 'catalog/ebay-desain.json').catch(() => null)]);
  const f = factors(env, pricing), eur = new Intl.NumberFormat(INTL[lang] || 'en-GB', { style: 'currency', currency: 'EUR' });
  const rows = catalog ? samples(env, catalog, us, rates, f) : [], list = Object.values(ads?.ads || {}), live = list.filter((a) => a.state === 'tayang').length, prints = list.filter((a) => !a.site && a.offer).length;
  const designs = Object.entries(made?.made || {}), late = designs.filter(([id, m]) => ads?.ads?.[id]?.price && ads.ads[id].price !== m.price).length;
  const max = catalog && frameMax(catalog), big = catalog && pfProducts(catalog).filter((p) => p.kind === 'canvas').flatMap((p) => p.variants.map((v) => v.size)).filter(Boolean).reduce((a, s) => (longIn(s) > longIn(a) ? s : a), '');
  const size = (text) => { const n = (String(text).match(/\d+(?:\.\d+)?/g) || []).slice(0, 2).map(Number); return `${n.join(' × ')} in (${n.map((x) => Math.round(x * 2.54)).join(' × ')} cm)`; };
  const num = (n) => String(n).replace('.', lang === 'en' ? '.' : ',');
  const msg = bad ? `<p class="warn admin-msg" role="alert">${esc(fill(t.bad, { a: num(MULT_MIN), b: TOP_MAX }))}</p>` : g('m') === 'ok' ? `<p class="okay admin-msg" role="status">${esc(g('e') ? t.noEbay : fill(t.done, { n: Number(g('n')) || 0, l: Number(g('l')) || 0 }))}</p>${Number(g('x')) ? `<p class="warn admin-msg">${esc(fill(t.miss, { n: Number(g('x')) }))}</p>` : ''}` : '';
  const field = (k) => `<label class="field"><span>${esc(t[k])}</span><span class="range-row"><input type="range" min="${MULT_MIN}" max="${TOP_MAX}" step="0.5" value="${f[k]}" data-sync="h-${k}" aria-label="${esc(t[k])}"><input type="number" name="${k}" min="${MULT_MIN}" max="${TOP_MAX}" step="0.1" value="${f[k]}" required data-sync="h-${k}" data-harga="${k}"></span></label>`;
  const card = (name, big, text, href) => `<div class="admin-card provider-card"><h2>${esc(name)}</h2><p class="big">${esc(big)}</p><p class="small muted">${esc(text)}</p><a class="btn ghost" href="${href}">${esc(t.open)} →</a></div>`;
  return `${msg}<p class="note">${esc(t.lead)}</p>
<div class="harga-two"><form class="admin-card" method="post" action="/admin/harga"><h2>${esc(t.set)}</h2><p class="small muted">${esc(fill(t.range, { a: num(MULT_MIN), b: TOP_MAX }))}</p>
${TIERS.map(field).join('')}<button class="btn gold wide" data-confirm="${esc(t.ask)}">${esc(t.save)}</button>${pricing?.updated ? `<p class="small muted">${esc(t.last)} ${esc(String(pricing.updated).slice(0, 16).replace('T', ' '))} UTC</p>` : ''}</form>
<div class="admin-card"><h2>${esc(t.prev)}</h2><div class="table-wrap"><table class="admin-table harga-table"${rates?.usd ? ` data-rate="${rates.usd}"` : ''}><thead><tr><th>${esc(t.product)}</th><th class="num">${esc(t.cost)}</th><th class="num">×</th><th class="num">eBay</th><th class="num">rubiy.de</th></tr></thead><tbody>
${rows.map((r) => `<tr data-tier="${r.tier}" data-cost="${r.cost}" data-least="${usPrice(r.cost, r.ship, 0)}" data-least-eur="${r.least || 0}"><td>${esc(pfName(r.p, lang).split(' · ')[0])}<br><small class="muted">${esc(r.size)}</small></td><td class="num">${esc(usd(r.cost / 100))}</td><td class="num" data-f>${num(r.factor)}</td><td class="num"><b data-usd>${esc(usd(r.usd))}</b></td><td class="num" data-eur>${r.eur ? esc(eur.format(r.eur)) : '–'}</td></tr>`).join('')}
</tbody></table></div><p class="small muted">${esc(t.note)}</p></div></div>
<div class="admin-grid">${card('rubiy.de', `× ${num(f.x)} · × ${num(f.c)}–${num(f.m15)}`, t.shop, '/')}${card('eBay', String(prints), fill(t.ebay, { n: prints, l: live }), '/admin/ebay?tab=iklan')}${card('Printful', String(designs.length), `${fill(t.pf, { n: designs.length })}${late ? ` ${fill(t.wait, { n: late })}.` : ''}`, '/admin/printful')}</div>
${max && big ? `<div class="admin-card"><h2>${esc(t.frame)}</h2><p>${esc(fill(t.frameText, { f: size(max.text), b: size(big) }))}</p></div>` : ''}`;
}

// The one button. Returns where to go next, or '' when a number is out of range (nothing is saved then).
export async function hargaSave(env, form) {
  const f = {};
  for (const k of TIERS) {
    const n = Math.round(Number(String(form.get(k) || '').trim().replace(',', '.')) * 10) / 10;
    if (!(n >= MULT_MIN && n <= TOP_MAX)) return '';
    f[k] = n;
  }
  const next = pricingOf(f, await getJSON(env.DATA, KEY).catch(() => null));
  await putJSON(env.DATA, KEY, next);
  try {
    const [catalog, us, choice] = await Promise.all([loadCatalog(env), getJSON(env.DATA, 'catalog/printful-us.json').catch(() => null), loadChoice(env)]);
    const r = await reprice(env, { catalog, pricing: next, us, choice });
    return `/admin/harga?m=ok&n=${r.all}&l=${r.live}${r.bad ? `&x=${r.bad}` : ''}`;
  } catch { return '/admin/harga?m=ok&e=1'; }
}
