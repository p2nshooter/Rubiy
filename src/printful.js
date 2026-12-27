// Printful next to Printify (owner, 26 Dec 2026): the live Printful catalog (studio/printful.mjs → R2 catalog/printful.json)
// and the owner's comparison in /admin/produk: for every kind of product and size, what Printify and Printful really charge
// (base price + shipping to Germany, both before VAT), who makes it, from what, and which one costs less.
import { cached } from './store.js';
import { LINES, inches } from './lines.js';
import { esc } from './util.js';

export const loadPrintful = (env) => cached(env.DATA, 'catalog/printful.json', 10 * 60_000);
export const printfulReady = (env) => Boolean(String(env.PRINTFUL_API_KEY || '').trim());

// Kinds that both services make, with the Rubiy line(s) of each kind and how a Printful product is recognised.
// Printful's `type` is broad (most garments are T-SHIRT, many home goods SUBLIMATION), so the product name decides; embroidery
// cannot reproduce a painting and never counts.
const said = (p) => `${p.typeName || ''} ${p.title || ''}`;
const has = (p, re) => re.test(said(p));
export const KINDS = [
  // 'Canvas' is also a garment brand (Bella + Canvas) and a fabric: only Printful's CANVAS type is a canvas print
  { key: 'canvas', lines: ['leinwand-baumwolle', 'leinwand-galerie', 'leinwand-klassik'], pf: (p) => /^CANVAS$/.test(p.type) && !has(p, /frame/i), size: 'wall' },
  { key: 'framed-canvas', lines: ['leinwand-rahmen'], pf: (p) => has(p, /framed canvas|canvas[^|]*framed/i) && !has(p, /bella|shirt|tee\b|hoodie|bag/i), size: 'wall' },
  { key: 'poster', lines: ['poster'], pf: (p) => (/^POSTER$/.test(p.type) || has(p, /poster/i)) && !has(p, /frame|hanger/i), size: 'wall' },
  { key: 'framed-poster', lines: ['poster-rahmen'], pf: (p) => /FRAMED-POSTER/.test(p.type) || (has(p, /poster/i) && has(p, /framed/i)), size: 'wall' },
  { key: 'acrylic', lines: ['acryl'], pf: (p) => has(p, /acrylic/i) && !has(p, /keychain|magnet|ornament/i), size: 'wall' },
  { key: 'tapestry', lines: ['wandteppich'], pf: (p) => has(p, /tapestry/i), size: 'wall' },
  { key: 'clock', lines: ['wanduhr'], pf: (p) => has(p, /wall clock/i), size: 'any' },
  { key: 'pillow', lines: ['kissen'], pf: (p) => has(p, /pillow|cushion/i) && !has(p, /case only|sham/i), size: 'any' },
  { key: 'blanket', lines: ['decke'], pf: (p) => has(p, /blanket|throw/i), size: 'any' },
  { key: 'tshirt', lines: ['tshirt'], pf: (p) => has(p, /t-shirt|\btee\b/i) && !has(p, /long sleeve|tank|crop|dress|kids|youth|baby|toddler|all-over|polo/i), size: 'apparel' },
  { key: 'hoodie', lines: ['hoodie'], pf: (p) => has(p, /hoodie/i) && !has(p, /kids|youth|baby|toddler|all-over|zip/i), size: 'apparel' },
  { key: 'sweatshirt', lines: ['sweatshirt'], pf: (p) => has(p, /sweatshirt|crewneck/i) && !has(p, /hoodie|kids|youth|baby|toddler|all-over/i), size: 'apparel' },
  { key: 'tote', lines: ['tasche'], pf: (p) => has(p, /tote/i), size: 'any' },
  { key: 'phone-case', lines: ['huelle'], pf: (p) => (/PHONE-CASE/.test(p.type) || has(p, /(iphone|samsung|phone) case/i)) && !has(p, /airpods|wallet|watch|tablet|ipad/i), size: 'phone' },
  { key: 'mug', lines: ['tasse'], pf: (p) => /^MUG$/.test(p.type) || has(p, /\bmug\b/i), size: 'mug' },
  { key: 'bottle', lines: ['flasche'], pf: (p) => has(p, /bottle|tumbler/i), size: 'mug' },
];
export const kindOf = (p) => (/EMBROIDERY/.test(p.type || '') || has(p, /embroider/i) ? null : KINDS.find((k) => k.pf(p)) || null);
export const KIND_NAMES = {
  canvas: { id: 'Kanvas', en: 'Canvas', de: 'Leinwand' }, 'framed-canvas': { id: 'Kanvas berbingkai', en: 'Framed canvas', de: 'Gerahmte Leinwand' },
  poster: { id: 'Poster', en: 'Poster', de: 'Poster' }, 'framed-poster': { id: 'Poster berbingkai', en: 'Framed poster', de: 'Gerahmtes Poster' },
  acrylic: { id: 'Cetak akrilik', en: 'Acrylic print', de: 'Acryldruck' }, tapestry: { id: 'Permadani dinding', en: 'Tapestry', de: 'Wandteppich' },
  clock: { id: 'Jam dinding', en: 'Wall clock', de: 'Wanduhr' }, pillow: { id: 'Bantal', en: 'Pillow', de: 'Kissen' }, blanket: { id: 'Selimut', en: 'Blanket', de: 'Decke' },
  tshirt: { id: 'Kaos', en: 'T-shirt', de: 'T-Shirt' }, hoodie: { id: 'Hoodie', en: 'Hoodie', de: 'Hoodie' }, sweatshirt: { id: 'Sweater', en: 'Sweatshirt', de: 'Sweatshirt' },
  tote: { id: 'Tas tote', en: 'Tote bag', de: 'Tasche' }, 'phone-case': { id: 'Casing HP', en: 'Phone case', de: 'Handyhülle' }, mug: { id: 'Mug', en: 'Mug', de: 'Tasse' },
  bottle: { id: 'Botol', en: 'Bottle', de: 'Flasche' },
};

// Printful writes metric paper sizes as "21×30 cm" or "A1 (59.4×84.1 cm)": the same sides in inches, so the size checks
// (format of the work, 100 dpi) and the label read them like every other size.
export function pfSize(size) {
  const t = String(size || '');
  const inch = t.match(/(\d+(?:\.\d+)?)\s*[″"”]\s*[x×]\s*(\d+(?:\.\d+)?)\s*[″"”]/);
  if (inch) return `${inch[1]}″×${inch[2]}″`;
  const cm = t.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*cm/i);
  if (cm) return `${+(cm[1] / 2.54).toFixed(2)}″×${+(cm[2] / 2.54).toFixed(2)}″`;
  return t;
}
const APPAREL = /\b(XS|S|M|L|XL|2XL|3XL|4XL|5XL)\b/;
// A size both services can be compared on: wall formats by their two sides in inches (portrait and landscape alike),
// apparel by the size letter, mugs by ounces, phone cases by the model.
export function sizeKey(kind, label) {
  const t = String(label || '');
  if (kind.size === 'wall' || kind.size === 'any') {
    const d = inches(t.replace(/(\d)\s*[″"”]?\s*[x×]\s*(\d+(?:\.\d+)?)\s*[″"”]/, '$1″×$2″'));
    if (d) { const [a, b] = d.sort((x, y) => x - y); return `${a}×${b}″`; }
    return kind.size === 'any' ? 'one size' : null;
  }
  if (kind.size === 'apparel') return t.match(APPAREL)?.[1] || null;
  if (kind.size === 'mug') { const m = t.match(/(\d+)\s*oz/i); return m ? `${m[1]} oz` : null; }
  if (kind.size === 'phone') { const m = t.match(/(iPhone \d+(?: Pro Max| Pro| Plus| mini)?|Galaxy S\d+(?: Ultra|\+)?)/i); return m ? m[1].replace(/\s+/g, ' ') : null; }
  return null;
}

// Rows of one kind: per size the cheapest Printify variant and the cheapest Printful variant, all in US cents before VAT.
export function compareKind(kind, catalog, pf) {
  const best = new Map();
  const put = (who, size, row) => {
    if (!size) return;
    const r = best.get(size) || {};
    if (!r[who] || row.total < r[who].total) r[who] = row;
    best.set(size, r);
  };
  for (const key of kind.lines) {
    const l = LINES.find((x) => x.key === key);
    for (const bp of [l?.bp, l?.bpLandscape].filter(Boolean)) {
      const c = catalog?.lines?.[`${key}:${bp}`];
      for (const v of c?.variants || []) {
        const ship = v.ship?.DE?.[0];
        if (!(ship >= 0) || !(v.cost > 0)) continue;
        put('printify', sizeKey(kind, v.title), { line: key, name: l.name, maker: c.provider.title, country: c.provider.country, variant: v.title, cost: v.cost, ship, total: v.cost + ship });
      }
    }
  }
  for (const p of (pf?.products || []).filter((x) => kindOf(x)?.key === kind.key)) {
    for (const v of p.variants) {
      const ship = p.shipDE?.[v.size || '']?.rate;
      if (!(ship >= 0)) continue;
      put('printful', sizeKey(kind, pfSize(v.size) || v.name), { product: p.id, name: p.title, maker: [p.brand, p.model].filter(Boolean).join(' ') || 'Printful', variant: v.name, cost: v.price, ship, total: v.price + ship });
    }
  }
  return [...best].map(([size, r]) => ({ size, ...r, cheaper: r.printify && r.printful ? (r.printify.total <= r.printful.total ? 'printify' : 'printful') : null }))
    .sort((a, b) => a.size.localeCompare(b.size, 'en', { numeric: true }));
}

export function comparison(catalog, pf) {
  return KINDS.map((k) => {
    const rows = compareKind(k, catalog, pf);
    const both = rows.filter((r) => r.cheaper);
    const wins = { printify: both.filter((r) => r.cheaper === 'printify').length, printful: both.filter((r) => r.cheaper === 'printful').length };
    return { kind: k.key, rows, wins, pick: both.length ? (wins.printful > wins.printify ? 'printful' : 'printify') : (rows.some((r) => r.printful) ? 'printful' : rows.some((r) => r.printify) ? 'printify' : null) };
  });
}

const TX = {
  id: {
    title: 'Produk & harga asli', intro: 'Harga dasar dari Printify dan Printful, ongkir ke Jerman (DE), sebelum PPN, dibaca langsung dari API keduanya. Pengali harga Anda belum termasuk.',
    cmp: 'Perbandingan Printify dan Printful', size: 'Ukuran', base: 'Harga dasar', ship: 'Ongkir DE', total: 'Total', cheaper: 'Lebih murah', diff: 'Selisih',
    rec: 'Rekomendasi', recText: (n, a, b) => `${n}: ${a} lebih murah di ${b} ukuran.`, none: 'Belum ada data.', only: 'hanya di',
    pfList: 'Semua produk Printful', pyList: 'Semua produk Printify', maker: 'Pembuat', material: 'Bahan', variants: 'varian', built: 'Data dibaca', noPf: 'Katalog Printful belum ada. Workflow "Printful catalog" di GitHub mengisinya.',
    vat: 'Semua angka sebelum PPN negara tujuan; Printify menambah bea masuk €5 untuk pembuat di luar UE.',
  },
  en: {
    title: 'Products & real prices', intro: 'Base prices from Printify and Printful, shipping to Germany (DE), before VAT, read live from both APIs. Your price factor is not included.',
    cmp: 'Printify and Printful compared', size: 'Size', base: 'Base price', ship: 'Shipping DE', total: 'Total', cheaper: 'Cheaper', diff: 'Difference',
    rec: 'Recommendation', recText: (n, a, b) => `${n}: ${a} is cheaper in ${b} sizes.`, none: 'No data yet.', only: 'only at',
    pfList: 'Every Printful product', pyList: 'Every Printify product', maker: 'Maker', material: 'Material', variants: 'variants', built: 'Data read', noPf: 'No Printful catalog yet. The GitHub workflow "Printful catalog" fills it.',
    vat: 'All figures before the destination’s VAT; Printify adds €5 import duty for makers outside the EU.',
  },
  de: {
    title: 'Produkte & echte Preise', intro: 'Grundpreise von Printify und Printful, Versand nach Deutschland (DE), ohne MwSt., live aus beiden APIs gelesen. Ihr Preisfaktor ist nicht enthalten.',
    cmp: 'Printify und Printful im Vergleich', size: 'Größe', base: 'Grundpreis', ship: 'Versand DE', total: 'Summe', cheaper: 'Günstiger', diff: 'Differenz',
    rec: 'Empfehlung', recText: (n, a, b) => `${n}: ${a} ist in ${b} Größen günstiger.`, none: 'Noch keine Daten.', only: 'nur bei',
    pfList: 'Alle Printful-Produkte', pyList: 'Alle Printify-Produkte', maker: 'Hersteller', material: 'Material', variants: 'Varianten', built: 'Daten gelesen', noPf: 'Noch kein Printful-Katalog. Der GitHub-Workflow „Printful catalog“ füllt ihn.',
    vat: 'Alle Beträge ohne MwSt. des Ziellands; Printify rechnet für Hersteller außerhalb der EU €5 Einfuhrabgabe hinzu.',
  },
};

// /admin/produk
export function productsPage(lang, catalog, pf, rates) {
  const t = TX[lang] || TX.en;
  const usd = rates?.usd || null;
  const money = (c) => (c >= 0 ? (usd ? new Intl.NumberFormat(lang === 'en' ? 'en-GB' : lang, { style: 'currency', currency: 'EUR' }).format(c / 100 / usd) : `$${(c / 100).toFixed(2)}`) : '–');
  const name = (n) => (typeof n === 'object' ? n[lang] || n.en || n.de : n);
  const cmp = comparison(catalog, pf);
  const cell = (r, other) => (r ? `<td>${esc(name(r.name))}<br><small class="muted">${esc(r.maker)}${r.country ? ` · ${esc(r.country)}` : ''} · ${esc(r.variant)}</small></td><td class="num">${money(r.cost)}</td><td class="num">${money(r.ship)}</td><td class="num"><b>${money(r.total)}</b></td>` : `<td colspan="4" class="muted small">${other ? `${esc(t.only)} ${other}` : '–'}</td>`);
  const kinds = cmp.filter((k) => k.rows.length).map((k) => {
    const kn = KIND_NAMES[k.kind][lang] || KIND_NAMES[k.kind].en;
    const rec = k.wins.printify + k.wins.printful ? t.recText(kn, k.pick === 'printful' ? 'Printful' : 'Printify', Math.max(k.wins.printify, k.wins.printful)) : '';
    return `<details class="admin-card" open><summary><h3>${esc(kn)}</h3> ${k.pick ? `<span class="badge">${esc(t.rec)}: ${k.pick === 'printful' ? 'Printful' : 'Printify'}</span>` : ''}</summary>${rec ? `<p class="small">${esc(rec)}</p>` : ''}
<div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.size)}</th><th>Printify</th><th class="num">${esc(t.base)}</th><th class="num">${esc(t.ship)}</th><th class="num">${esc(t.total)}</th><th>Printful</th><th class="num">${esc(t.base)}</th><th class="num">${esc(t.ship)}</th><th class="num">${esc(t.total)}</th><th>${esc(t.cheaper)}</th></tr></thead><tbody>
${k.rows.map((r) => `<tr><td><b>${esc(r.size)}</b></td>${cell(r.printify, r.printful ? 'Printful' : '')}${cell(r.printful, r.printify ? 'Printify' : '')}<td>${r.cheaper ? `<b class="${r.cheaper}">${r.cheaper === 'printful' ? 'Printful' : 'Printify'}</b><br><small class="muted">${esc(t.diff)} ${money(Math.abs(r.printify.total - r.printful.total))}</small>` : '–'}</td></tr>`).join('')}
</tbody></table></div></details>`;
  }).join('');
  const pfList = pf?.products?.length ? pf.products.map((p) => `<details class="admin-card"><summary><b>${esc(p.title)}</b> <small class="muted">${esc([p.brand, p.model].filter(Boolean).join(' '))} · ${esc(p.category || p.type)} · ${p.variants.length} ${esc(t.variants)}</small></summary>
${p.text?.length ? `<p class="small"><b>${esc(t.material)}:</b> ${p.text.slice(0, 8).map(esc).join(' · ')}</p>` : ''}
<div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.size)}</th><th>${lang === 'de' ? 'Farbe' : lang === 'id' ? 'Warna' : 'Colour'}</th><th class="num">${esc(t.base)}</th><th class="num">${esc(t.ship)}</th></tr></thead><tbody>
${p.variants.map((v) => `<tr><td>${esc(v.size || '–')}</td><td>${esc(v.color || '–')}</td><td class="num">${money(v.price)}</td><td class="num">${money(p.shipDE?.[v.size || '']?.rate ?? -1)}</td></tr>`).join('')}</tbody></table></div></details>`).join('') : `<p class="warn">${esc(t.noPf)}</p>`;
  const pyList = catalog?.lines ? Object.values(catalog.lines).map((c) => {
    const l = LINES.find((x) => x.key === c.key);
    return `<details class="admin-card"><summary><b>${esc(name(l?.name) || c.title)}</b> <small class="muted">${esc(c.title)} · ${esc(c.provider.title)} (${esc(c.provider.country || '')}) · ${c.variants.length} ${esc(t.variants)}</small></summary>
${c.text?.length ? `<p class="small"><b>${esc(t.material)}:</b> ${c.text.slice(0, 8).map(esc).join(' · ')}</p>` : ''}
<div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.size)}</th><th class="num">${esc(t.base)}</th><th class="num">${esc(t.ship)}</th></tr></thead><tbody>
${c.variants.map((v) => `<tr><td>${esc(v.title)}</td><td class="num">${money(v.cost)}</td><td class="num">${money(v.ship?.DE?.[0] ?? -1)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }).join('') : '';
  return `<p class="note">${esc(t.intro)} ${esc(t.vat)}</p>${pf?.built ? `<p class="small muted">Printful · ${esc(t.built)}: ${esc(pf.built.slice(0, 16).replace('T', ' '))} · Printify · ${esc(t.built)}: ${esc(String(catalog?.built || '').slice(0, 16).replace('T', ' '))}</p>` : ''}
<h2>${esc(t.cmp)}</h2>${kinds || `<p class="muted">${esc(t.none)}</p>`}
<h2>${esc(t.pfList)}</h2>${pfList}<h2>${esc(t.pyList)}</h2>${pyList}`;
}
