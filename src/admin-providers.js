// Printify and Printful are managed apart (owner, 27 Dec 2026: „Pisahkan management printful dan printify … tentu beda
// referensi harga, beda referensi ongkos dari setiap wilayah, beda layanan dll“). Each print shop has its own admin page:
// its connection and webhook, its own price factor, its own service (who prints, where, how it ships), and for every
// product and size its own base price, its own shipping to the chosen EU country and the price the buyer pays there.
// Every figure is read from that print shop's catalog (built from its API); nothing is mixed or estimated.
import { esc } from './util.js';
import { getJSON } from './store.js';
import { LINES, GROUPS } from './lines.js';
import { quote, settings, multOf, longIn, EU, MULT_MIN, MULT_MAX, TOP_MAX } from './pricing.js';
import { KIND_NAMES } from './printful.js';
import { pfProducts, shipOf, shipExact, pfSettings, ORIGIN, pfName } from './printful-shop.js';

const TX = {
  id: {
    status: 'Status', connected: 'terhubung', noKey: 'kunci API belum ada', webhook: 'Webhook', registered: 'terdaftar', notRegistered: 'belum terdaftar',
    catalog: 'Katalog dari API', built: 'dibaca', products: 'produk', variants: 'varian', none: 'Belum ada data dari API.',
    service: 'Layanan', pyService: 'Printify meneruskan setiap pesanan ke mitra cetak yang dipilih per produk. Setiap mitra punya pabrik, bahan, waktu produksi, dan tarif kirim sendiri.',
    pfService: 'Printful mencetak sendiri di fasilitas produksinya di Uni Eropa (Latvia, Spanyol) dan mengirim dengan layanan Standard. Tidak ada bea masuk untuk pembeli di UE.',
    top: 'Kanvas besar (premium)', m1: 'Panjang 1 meter ke atas', m15: 'Panjang 1,5 meter ke atas', frame: 'Bingkai kayu ukuran terbesar', topNote: 'Berlaku untuk kanvas di Printify dan Printful, di rubiy.de maupun eBay. Bingkai kayu saat ini paling besar 24×36 inci (91 cm).', one: 'Harga jual = harga asli pencetak × pengali, ongkir sudah termasuk, sama nilainya di rubiy.de dan eBay. Tidak pernah di bawah biaya pesanan.', factor: 'Pengali harga', factorPy: 'Pengali umum Printify', factorGroup: 'Pengali per kelompok (kosong = pengali umum)', factorPf: 'Pengali Printful',
    range: 'dari {a}× sampai {b}×', save: 'Simpan', country: 'Negara tujuan', show: 'Tampilkan',
    priceNote: 'Harga dasar dan ongkir di bawah persis dari API, dalam euro, sebelum PPN. Harga jual = yang dibayar pembeli di negara itu (termasuk PPN, pengali Anda, dan biaya PayPal).',
    maker: 'Mitra cetak', made: 'Dibuat di', material: 'Bahan', handling: 'Waktu produksi', delivery: 'Lama kirim', days: 'hari kerja',
    size: 'Ukuran / varian', base: 'Harga dasar', ship: 'Ongkir', sale: 'Harga jual', margin: 'Laba bersih', notShipped: 'tidak dikirim ke negara ini',
    shipDE: 'Ongkir ke Jerman: tarif Printful per ukuran.', shipBig: 'Ongkir ke {land}: tarif Printful per ukuran. Ukuran bertanda * belum terbaca tarifnya dan sementara memakai tarif ukuran terbesar, supaya harga tidak pernah di bawah tagihan Printful.', inShop: 'dijual di toko', notInShop: 'tidak dijual (data saja)', compare: 'Bandingkan dengan pencetak lain →', shopOnly: 'Hanya produk yang dijual di toko', all: 'Semua produk',
  },
  en: {
    status: 'Status', connected: 'connected', noKey: 'no API key yet', webhook: 'Webhook', registered: 'registered', notRegistered: 'not registered',
    catalog: 'Catalog from the API', built: 'read', products: 'products', variants: 'variants', none: 'No data from the API yet.',
    service: 'Service', pyService: 'Printify passes every order to the print partner chosen per product. Each partner has its own factory, materials, production time and shipping rates.',
    pfService: 'Printful prints in its own production facilities in the EU (Latvia, Spain) and ships with its Standard service. No import duty for buyers in the EU.',
    top: 'Large canvases (premium)', m1: '1 metre or longer', m15: '1.5 metres or longer', frame: 'Largest wood frame', topNote: 'Applies to canvases from Printify and Printful, on rubiy.de and eBay alike. Wood frames currently end at 24×36 inches (91 cm).', one: 'Sale price = the print shop’s own price × the factor, shipping included, the same value on rubiy.de and eBay. Never below the cost of the order.', factor: 'Price factor', factorPy: 'General Printify factor', factorGroup: 'Factor per group (empty = general factor)', factorPf: 'Printful factor',
    range: 'from {a}× to {b}×', save: 'Save', country: 'Destination country', show: 'Show',
    priceNote: 'Base price and shipping below exactly as the API gives them, in euros, before VAT. Sale price = what the buyer pays in that country (VAT, your factor and the PayPal fee included).',
    maker: 'Print partner', made: 'Made in', material: 'Material', handling: 'Production time', delivery: 'Delivery time', days: 'working days',
    size: 'Size / variant', base: 'Base price', ship: 'Shipping', sale: 'Sale price', margin: 'Net profit', notShipped: 'not shipped to this country',
    shipDE: 'Shipping to Germany: Printful’s rate per size.', shipBig: 'Shipping to {land}: Printful’s rate per size. Sizes marked * have no rate read yet and use the largest size’s rate for now, so a price is never below what Printful bills.', inShop: 'sold in the shop', notInShop: 'not sold (data only)', compare: 'Compare with the other print shop →', shopOnly: 'Only products sold in the shop', all: 'All products',
  },
  de: {
    status: 'Status', connected: 'verbunden', noKey: 'noch kein API-Schlüssel', webhook: 'Webhook', registered: 'registriert', notRegistered: 'nicht registriert',
    catalog: 'Katalog aus der API', built: 'gelesen', products: 'Produkte', variants: 'Varianten', none: 'Noch keine Daten aus der API.',
    service: 'Leistung', pyService: 'Printify gibt jeden Auftrag an den je Produkt gewählten Druckpartner weiter. Jeder Partner hat eigene Fabrik, Materialien, Produktionszeit und Versandtarife.',
    pfService: 'Printful druckt in eigenen Produktionsstätten in der EU (Lettland, Spanien) und versendet mit seinem Standard-Versand. Keine Einfuhrabgabe für Käufer in der EU.',
    top: 'Große Leinwände (Premium)', m1: 'Ab 1 Meter Länge', m15: 'Ab 1,5 Meter Länge', frame: 'Größter Holzrahmen', topNote: 'Gilt für Leinwände von Printify und Printful, bei rubiy.de und eBay gleich. Holzrahmen enden derzeit bei 24×36 Zoll (91 cm).', one: 'Verkaufspreis = eigener Preis der Druckerei × Faktor, Versand enthalten, bei rubiy.de und eBay derselbe Wert. Nie unter den Kosten der Bestellung.', factor: 'Preisfaktor', factorPy: 'Allgemeiner Printify-Faktor', factorGroup: 'Faktor je Gruppe (leer = allgemeiner Faktor)', factorPf: 'Printful-Faktor',
    range: 'von {a}× bis {b}×', save: 'Speichern', country: 'Lieferland', show: 'Anzeigen',
    priceNote: 'Grundpreis und Versand unten genau wie von der API, in Euro, ohne MwSt. Verkaufspreis = was der Käufer in diesem Land zahlt (MwSt., Ihr Faktor und PayPal-Gebühr enthalten).',
    maker: 'Druckpartner', made: 'Hergestellt in', material: 'Material', handling: 'Produktionszeit', delivery: 'Lieferzeit', days: 'Werktage',
    size: 'Größe / Variante', base: 'Grundpreis', ship: 'Versand', sale: 'Verkaufspreis', margin: 'Reingewinn', notShipped: 'kein Versand in dieses Land',
    shipDE: 'Versand nach Deutschland: Printful-Tarif je Größe.', shipBig: 'Versand nach {land}: Printful-Tarif je Größe. Größen mit * haben noch keinen eigenen Tarif und nutzen vorerst den der größten Größe, damit ein Preis nie unter der Printful-Rechnung liegt.', inShop: 'im Shop', notInShop: 'nicht im Shop (nur Daten)', compare: 'Mit der anderen Druckerei vergleichen →', shopOnly: 'Nur Produkte im Shop', all: 'Alle Produkte',
  },
};
const tx = (lang) => TX[lang] || TX.en;
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const INTL = { id: 'id-ID', en: 'en-GB', de: 'de-DE' };

function common(lang, rates) {
  const usd = rates?.usd || null;
  const fmt = new Intl.NumberFormat(INTL[lang] || 'en-GB', { style: 'currency', currency: 'EUR' });
  const names = new Intl.DisplayNames([INTL[lang] || 'en-GB'], { type: 'region' });
  // API figures are US cents; shown in euros at the day's rate (no buffer: the buffer belongs to the sale price)
  const money = (c) => (c >= 0 && usd ? fmt.format(c / 100 / usd) : '–');
  const eur = (n) => fmt.format(Number(n) || 0);
  return { money, eur, land: (cc) => names.of(cc) || cc };
}
const landOf = (url) => { const c = String(url.searchParams.get('land') || 'DE').toUpperCase(); return EU.includes(c) ? c : 'DE'; };
const picker = (t, path, land, landName, shopOnly) => `<form class="admin-filter" method="get" action="${path}"><label class="sr">${esc(t.country)}</label>
<select name="land" aria-label="${esc(t.country)}">${EU.map((c) => [c, landName(c)]).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => `<option value="${c}" ${c === land ? 'selected' : ''}>${esc(n)} (${c})</option>`).join('')}</select>
${shopOnly === undefined ? '' : `<select name="semua" aria-label="${esc(t.all)}"><option value="">${esc(t.shopOnly)}</option><option value="1" ${shopOnly ? '' : 'selected'}>${esc(t.all)}</option></select>`}
<button class="btn ghost">${esc(t.show)}</button></form>`;
const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
const ok = (x) => `<span class="ok">${esc(x)}</span>`;
const warn = (x) => `<span class="warn">${esc(x)}</span>`;
const tableHead = (t, land) => `<thead><tr><th>${esc(t.size)}</th><th class="num">${esc(t.base)}</th><th class="num">${esc(t.ship)} ${land}</th><th class="num">${esc(t.sale)} ${land}</th><th class="num">${esc(t.margin)}</th></tr></thead>`;
const cells = (t, label, money, eur, cost, ship, q) => `<tr><td data-label="${esc(t.size)}">${esc(label)}</td><td class="num" data-label="${esc(t.base)}">${money(cost)}</td><td class="num" data-label="${esc(t.ship)}">${ship >= 0 ? money(ship) : `<span class="muted small">${esc(t.notShipped)}</span>`}</td><td class="num" data-label="${esc(t.sale)}">${q ? `<b>${eur(q.total)}</b><br><small class="muted">${eur(q.item)} + ${eur(q.shipping)}</small>` : '–'}</td><td class="num" data-label="${esc(t.margin)}">${q ? eur(q.margin) : '–'}</td></tr>`;

const topFields = (t, s) => `<h3>${esc(t.top)}</h3><div class="fields">${['m1', 'm15', 'frame'].map((k) => `<label class="field"><span>${esc(t[k])}</span><input type="number" name="top_${k}" min="${MULT_MIN}" max="${TOP_MAX}" step="0.5" value="${s.premium[k]}" required></label>`).join('')}</div><p class="small muted">${esc(t.topNote)}</p>`;

// /admin/printify
export async function printifyPage(env, lang, url, { catalog, rates, ready, hooks }) {
  const t = tx(lang);
  const { money, eur, land: landName } = common(lang, rates);
  const land = landOf(url);
  const s = settings(env, rates?.pricing);
  const cfg = rates?.pricing || {};
  const lines = catalog?.lines ? Object.values(catalog.lines) : [];
  const variants = lines.reduce((n, c) => n + c.variants.length, 0);
  const partners = [...new Set(lines.map((c) => `${c.provider.title} (${c.provider.country || '?'})`))];
  const status = `<div class="admin-grid"><div class="admin-card"><h2>${esc(t.status)}</h2><dl class="kv">
${row('API', ready ? ok(t.connected) : warn(t.noKey))}${row(t.webhook, Object.keys(hooks?.topics || {}).length ? ok(`${Object.keys(hooks.topics).length} ${t.registered}`) : warn(t.notRegistered))}
${row(t.catalog, catalog ? `${lines.length} ${esc(t.products)} · ${variants} ${esc(t.variants)} · ${esc(t.built)} ${esc(String(catalog.built || '').slice(0, 16).replace('T', ' '))}` : warn(t.none))}</dl>
<h3>${esc(t.service)}</h3><p class="small">${esc(t.pyService)}</p><p class="small"><b>${esc(t.maker)}:</b> ${partners.map(esc).join(' · ') || '–'}</p></div>
<form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="pricing-printify"><h2>${esc(t.factor)} · Printify</h2>
<label class="field"><span>${esc(t.factorPy)} · ${esc(fill(t.range, { a: MULT_MIN, b: MULT_MAX }))}</span><span class="range-row"><input type="range" min="${MULT_MIN}" max="${MULT_MAX}" step="0.1" value="${s.mult}" data-sync="mult" aria-label="${esc(t.factorPy)}"><input type="number" name="mult" min="${MULT_MIN}" max="${MULT_MAX}" step="0.1" value="${s.mult}" required data-sync="mult"></span></label>
<p class="small muted">${esc(t.factorGroup)}</p><div class="fields">${Object.keys(GROUPS).map((g) => `<label class="field"><span>${esc(GROUPS[g][lang] || GROUPS[g].en)}</span><input type="number" name="g_${g}" min="${MULT_MIN}" max="${MULT_MAX}" step="0.1" value="${esc(cfg.groups?.[g] ?? '')}" placeholder="${s.mult}"></label>`).join('')}</div>
${s.one ? topFields(t, s) : ''}
<button class="btn gold">${esc(t.save)}</button></form></div>`;
  const list = lines.map((c) => {
    const l = LINES.find((x) => x.key === c.key);
    const days = c.delivery?.[land];
    const rows = c.variants.map((v) => {
      const ship = v.ship?.[land]?.[0];
      const q = ship >= 0 ? quote({ cost: v.cost, ship, country: land, origin: c.provider.country, group: l?.group, canvas: l?.canvas, framed: l?.framed, long: longIn(v.title) }, rates, s) : null;
      return cells(t, v.title, money, eur, v.cost, ship ?? -1, q);
    }).join('');
    return `<details class="admin-card"><summary><b>${esc((l?.name?.[lang] || l?.name?.en) || c.title)}</b> <small class="muted">${esc(c.title)} · ${esc(c.provider.title)} · ${esc(c.provider.country || '')} · × ${multOf(s, l?.group)}</small></summary>
<dl class="kv">${row(t.maker, `${esc(c.provider.title)}${c.provider.city ? `, ${esc(c.provider.city)}` : ''}`)}${row(t.made, esc(landName(c.provider.country || '') || '–'))}
${c.handling ? row(t.handling, `${esc(String(c.handling.value ?? c.handling))} ${esc(t.days)}`) : ''}${days ? row(`${t.delivery} ${land}`, `${days[0]}–${days[1]} ${esc(t.days)}`) : ''}</dl>
${c.text?.length ? `<p class="small"><b>${esc(t.material)}:</b> ${c.text.slice(0, 6).map(esc).join(' · ')}</p>` : ''}
<div class="table-wrap"><table class="admin-table stack">${tableHead(t, land)}<tbody>${rows}</tbody></table></div></details>`;
  }).join('');
  return `<p class="note">${esc(s.one ? t.one : t.priceNote)}</p>${status}${picker(t, '/admin/printify', land, landName)}
<h2>Printify · ${esc(landName(land))}</h2>${list || `<p class="warn">${esc(t.none)}</p>`}<p><a class="btn ghost" href="/admin/produk">${esc(t.compare)}</a></p>`;
}

// /admin/printful
export async function printfulPage(env, lang, url, { catalog, rates, ready, hook, store }) {
  const t = tx(lang);
  const { money, eur, land: landName } = common(lang, rates);
  const land = landOf(url);
  const allProducts = url.searchParams.get('semua') === '1';
  const s = pfSettings(env, rates);
  const pf = catalog?.printful;
  const shop = new Set(pfProducts(catalog).map((p) => p.id));
  const products = (pf?.products || []).filter((p) => allProducts || shop.has(p.id));
  const variants = (pf?.products || []).reduce((n, p) => n + p.variants.length, 0);
  const status = `<div class="admin-grid"><div class="admin-card"><h2>${esc(t.status)}</h2><dl class="kv">
${row('API', ready ? ok(t.connected) : warn(t.noKey))}${store?.id ? row('Store', `<code>${esc(store.id)}</code>`) : ''}${row(t.webhook, hook?.ok ? ok(t.registered) : warn(t.notRegistered))}
${row(t.catalog, pf ? `${pf.products?.length || 0} ${esc(t.products)} · ${variants} ${esc(t.variants)} · ${shop.size} ${esc(t.inShop)} · ${esc(t.built)} ${esc(String(pf.built || '').slice(0, 16).replace('T', ' '))}` : warn(t.none))}</dl>
<h3>${esc(t.service)}</h3><p class="small">${esc(t.pfService)}</p></div>
<form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="pricing-printful"><h2>${esc(t.factor)} · Printful</h2>
<label class="field"><span>${esc(t.factorPf)} · ${esc(fill(t.range, { a: MULT_MIN, b: MULT_MAX }))}</span><span class="range-row"><input type="range" min="${MULT_MIN}" max="${MULT_MAX}" step="0.1" value="${s.mult}" data-sync="pf" aria-label="${esc(t.factorPf)}"><input type="number" name="printful" min="${MULT_MIN}" max="${MULT_MAX}" step="0.1" value="${s.mult}" required data-sync="pf"></span></label>
${s.one ? topFields(t, s) : ''}
<button class="btn gold">${esc(t.save)}</button></form></div>`;
  const list = products.map((p) => {
    const kn = KIND_NAMES[p.kind]?.[lang] || KIND_NAMES[p.kind]?.en || p.category || p.type || '';
    const inShop = shop.has(p.id);
    const days = p.ship?.[land]?.[1];
    const rows = p.variants.map((v) => {
      const ship = shipOf(p, v, land);
      const q = inShop && ship >= 0 ? quote({ cost: v.price, ship, country: land, origin: ORIGIN, group: 'x', canvas: /canvas/.test(p.kind), framed: /framed/.test(p.kind), long: longIn(v.size) }, rates, s) : null;
      const label = ([v.size, v.color].filter(Boolean).join(' / ') || v.name) + (ship >= 0 && shipExact(p, v, land) == null ? ' *' : '');
      return cells(t, label, money, eur, v.price, ship ?? -1, q);
    }).join('');
    return `<details class="admin-card"><summary><b>${esc(inShop ? pfName(p, lang) : p.title)}</b> <small class="muted">${esc([p.brand, p.model].filter(Boolean).join(' ') || p.title)} · ${esc(kn)} · ${p.variants.length} ${esc(t.variants)} · ${esc(inShop ? t.inShop : t.notInShop)}</small></summary>
<dl class="kv">${row(t.maker, 'Printful')}${row(t.made, esc(t.pfService.match(/\(([^)]+)\)/)?.[1] || 'EU'))}${days ? row(`${t.delivery} ${land}`, esc(Array.isArray(days) ? `${days[0]}–${days[1]} ${t.days}` : String(days))) : ''}</dl>
<p class="small muted">${esc(fill(t.shipBig, { land }))}</p>
${p.text?.length ? `<p class="small"><b>${esc(t.material)}:</b> ${p.text.slice(0, 6).map(esc).join(' · ')}</p>` : ''}
<div class="table-wrap"><table class="admin-table stack">${tableHead(t, land)}<tbody>${rows}</tbody></table></div></details>`;
  }).join('');
  return `<p class="note">${esc(s.one ? t.one : t.priceNote)}</p>${status}${picker(t, '/admin/printful', land, landName, !allProducts)}
<h2>Printful · ${esc(landName(land))}</h2>${list || `<p class="warn">${esc(t.none)}</p>`}<p><a class="btn ghost" href="/admin/produk">${esc(t.compare)}</a></p>`;
}

export const providerData = async (env) => Promise.all([getJSON(env.DATA, 'config/printify-webhooks.json'), getJSON(env.DATA, 'config/printful-webhook.json'), getJSON(env.DATA, 'config/printful-store.json')]);
