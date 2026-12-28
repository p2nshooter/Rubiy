// /admin/rechnungen – the owner's two invoice books, month by month (owner, 28 Dec 2026: „Minta invoice untuk rubiy dari ke
// dua situs cetak, untuk member / buyer invoice terpisah, otomatis di bikin dari harga yg di bayar ke rubiy.de“):
//   out: what buyers paid to rubiy.de (invoices, cancellations, corrections, NFT sales)
//   in:  what Printify and Printful billed for the same orders – never shown to anyone but the owner
// Both can be downloaded as CSV for the tax adviser. The documents themselves come from src/invoices.js.
import { getJSON } from './store.js';
import { esc } from './util.js';
import { eurOf, intlOf, fill } from './admin-text.js';
import { byNumber, fileSupplier, invoicesIn, sellerGaps, supplierPdf, suppliersIn } from './invoices.js';
import { invoicePage, kindWord } from './invoice.js';
import { docPage, docDay, docMoney, mark, rowsHtml } from './dokumen.js';
import { workTitle } from './worktext.js';
import { loadWork } from './catalog.js';

const START = '2026-12'; // the shop's first month
const T = {
  id: { title: 'Buku invoice', intro: 'Invoice pembeli terbit otomatis saat pembayaran masuk, dari harga yang dibayar ke rubiy.de. Tagihan Printify dan Printful dicatat terpisah dan hanya terlihat di sini.', month: 'Bulan', show: 'Tampilkan',
    out: 'Invoice ke pembeli', in: 'Tagihan dari Printify dan Printful', csvOut: 'CSV invoice pembeli', csvIn: 'CSV tagihan percetakan', no: 'Nomor', date: 'Tanggal', kind: 'Jenis', order: 'Pesanan', buyer: 'Pembeli', land: 'Negara', total: 'Total', vat: 'PPN', shop: 'Percetakan', shopNo: 'Nomor di percetakan', items: 'Produk', ship: 'Ongkir', tax: 'Pajak', eur: '≈ Euro', file: 'Berkas',
    none: 'Belum ada pada bulan ini.', kOut: 'Diterima dari pembeli', kBack: 'Dikembalikan', kVat: 'PPN di dalamnya', kIn: 'Tagihan percetakan', kNft: 'Penjualan NFT', gaps: 'Data penjual untuk invoice belum lengkap: {l}. Lengkapi di menu Impressum; invoice yang sudah terbit tidak berubah.', toImp: 'Buka Impressum',
    g: { name: 'nama usaha atau nama Anda', street: 'jalan', city: 'kode pos dan kota', taxNo: 'nomor pajak atau nomor PPN', taxMode: 'pilihan PPN' }, record: 'Catatan pembelian', recordNote: 'Catatan ini dibuat dari angka tagihan yang diterima lewat API Printify. File invoice asli Printify ada di halaman pesanan Printify, atau Wallet → Invoices.', status: 'Status', print: 'Cetak / simpan sebagai PDF', back: 'Kembali', wait: 'File invoice Printful belum tersedia. Mesin mencoba lagi otomatis; Anda juga bisa membukanya di Printful.' },
  en: { title: 'Invoice book', intro: 'The buyer’s invoice is issued automatically when the payment arrives, from the price paid to rubiy.de. The bills of Printify and Printful are kept apart and are visible here only.', month: 'Month', show: 'Show',
    out: 'Invoices to buyers', in: 'Bills from Printify and Printful', csvOut: 'CSV buyers’ invoices', csvIn: 'CSV print shops’ bills', no: 'Number', date: 'Date', kind: 'Type', order: 'Order', buyer: 'Buyer', land: 'Country', total: 'Total', vat: 'VAT', shop: 'Print shop', shopNo: 'Number at the shop', items: 'Products', ship: 'Shipping', tax: 'Tax', eur: '≈ Euro', file: 'File',
    none: 'Nothing in this month yet.', kOut: 'Received from buyers', kBack: 'Refunded', kVat: 'VAT included', kIn: 'Print shops’ bills', kNft: 'NFT sales', gaps: 'The seller’s details for invoices are incomplete: {l}. Complete them under Legal notice; invoices already issued do not change.', toImp: 'Open legal notice',
    g: { name: 'business name or your name', street: 'street', city: 'postcode and city', taxNo: 'tax number or VAT ID', taxMode: 'VAT choice' }, record: 'Purchase record', recordNote: 'This record is made from the bill received through Printify’s API. Printify’s own invoice file is on the order page in Printify, or under Wallet → Invoices.', status: 'Status', print: 'Print / save as PDF', back: 'Back', wait: 'Printful’s invoice file is not available yet. It is asked for again automatically; you can also open it at Printful.' },
  de: { title: 'Rechnungsbuch', intro: 'Die Rechnung des Käufers entsteht automatisch mit dem Zahlungseingang, aus dem an rubiy.de bezahlten Preis. Die Rechnungen von Printify und Printful werden getrennt geführt und sind nur hier sichtbar.', month: 'Monat', show: 'Anzeigen',
    out: 'Rechnungen an Käufer', in: 'Rechnungen von Printify und Printful', csvOut: 'CSV Ausgangsrechnungen', csvIn: 'CSV Druckereirechnungen', no: 'Nummer', date: 'Datum', kind: 'Art', order: 'Bestellung', buyer: 'Käufer', land: 'Land', total: 'Summe', vat: 'MwSt.', shop: 'Druckerei', shopNo: 'Nummer der Druckerei', items: 'Produkte', ship: 'Versand', tax: 'Steuer', eur: '≈ Euro', file: 'Datei',
    none: 'In diesem Monat noch nichts.', kOut: 'Von Käufern erhalten', kBack: 'Erstattet', kVat: 'enthaltene MwSt.', kIn: 'Druckereirechnungen', kNft: 'NFT-Verkäufe', gaps: 'Die Verkäuferangaben für Rechnungen sind unvollständig: {l}. Bitte unter Impressum ergänzen; bereits ausgestellte Rechnungen ändern sich nicht.', toImp: 'Impressum öffnen',
    g: { name: 'Firma oder Ihr Name', street: 'Straße', city: 'PLZ und Ort', taxNo: 'Steuernummer oder USt-IdNr.', taxMode: 'Angabe zur Umsatzsteuer' }, record: 'Einkaufsbeleg', recordNote: 'Dieser Beleg entsteht aus den Rechnungsbeträgen der Printify-API. Printifys eigene Rechnungsdatei steht auf der Auftragsseite bei Printify oder unter Wallet → Invoices.', status: 'Status', print: 'Drucken / als PDF speichern', back: 'Zurück', wait: 'Die Rechnungsdatei von Printful liegt noch nicht vor. Sie wird automatisch erneut abgefragt; Sie können sie auch bei Printful öffnen.' },
};
const tx = (lang) => T[lang] || T.en;
export const booksWord = (lang) => tx(lang).title;
const day = (iso, lang) => new Date(iso).toLocaleDateString(intlOf(lang), { dateStyle: 'medium', timeZone: 'Europe/Berlin' });
const minus = (d) => (d.kind === 'cancel' || d.kind === 'credit' ? -1 : 1);

function months(now = new Date()) {
  const out = [];
  for (let d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); out.length < 120; d.setUTCMonth(d.getUTCMonth() - 1)) { const m = d.toISOString().slice(0, 7); out.push(m); if (m <= START) break; }
  return out;
}
const monthOf = (url) => { const m = url.searchParams.get('bulan') || ''; return /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : new Date().toISOString().slice(0, 7); };

export function gapsNote(imp, lang) {
  const t = tx(lang), l = sellerGaps(imp);
  return l.length ? `<p class="warn">${esc(fill(t.gaps, { l: l.map((k) => t.g[k]).join(', ') }))} <a href="/admin#impressum">${esc(t.toImp)} →</a></p>` : '';
}

export async function booksPage(env, url, lang) {
  const t = tx(lang), ym = monthOf(url), eur = eurOf(lang);
  const [out, bills, imp] = await Promise.all([invoicesIn(env, ym), suppliersIn(env, ym), getJSON(env.DATA, 'config/impressum.json')]);
  const goods = out.filter((d) => d.currency === 'EUR');
  const sum = (list, fn) => list.reduce((n, d) => n + (Number(fn(d)) || 0), 0);
  const got = sum(goods.filter((d) => minus(d) > 0), (d) => d.total), back = sum(goods.filter((d) => minus(d) < 0), (d) => d.total);
  const vat = sum(goods, (d) => minus(d) * (d.tax?.vat || 0)), nft = sum(out.filter((d) => d.kind === 'nft'), (d) => d.total), cost = sum(bills, (b) => b.eur);
  const td = (label, v, cls = '') => `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
  const order = (id) => (id ? `<a href="/admin/bestellung/${esc(id)}"><code>${esc(id)}</code></a>` : '–');
  const rows = out.map((d) => `<tr>${td(t.no, `<a href="/admin/rechnung/${esc(d.no)}" target="_blank" rel="noopener"><b>${esc(d.no)}</b></a>`)}${td(t.date, esc(day(d.at, lang)))}${td(t.kind, esc(kindWord(d, lang)))}${td(t.order, d.order ? order(d.order) : `<code>${esc(d.work || '')}</code>`)}${td(t.buyer, esc(d.kind === 'nft' ? `${String(d.wallet || '').slice(0, 6)}…${String(d.wallet || '').slice(-4)}` : d.buyer?.[0] || '–'))}${td(t.land, esc(d.country || '–'))}${td(t.total, esc(docMoney(minus(d) * d.total, d.currency, lang)), 'num')}${td(t.vat, d.tax?.vat ? esc(docMoney(minus(d) * d.tax.vat, d.currency, lang)) : '–', 'num')}</tr>`).join('');
  const inRows = bills.map((b) => `<tr>${td(t.shop, b.shop === 'printful' ? 'Printful' : 'Printify')}${td(t.shopNo, `<code>${esc(b.id)}</code>`)}${td(t.date, esc(day(b.at, lang)))}${td(t.order, order(b.order))}${td(t.items, esc(docMoney(b.items, b.currency, lang)), 'num')}${td(t.ship, esc(docMoney(b.shipping, b.currency, lang)), 'num')}${td(t.tax, esc(docMoney(b.tax, b.currency, lang)), 'num')}${td(t.total, `<b>${esc(docMoney(b.total, b.currency, lang))}</b>`, 'num')}${td(t.eur, b.eur == null ? '–' : eur(b.eur), 'num')}${td(t.file, b.shop === 'printful' ? `<a href="/admin/bestellung/${esc(b.order)}/rechnung-printful.pdf" target="_blank" rel="noopener">PDF</a>` : `<a href="/admin/bestellung/${esc(b.order)}/beleg-printify" target="_blank" rel="noopener">${esc(t.record)}</a>`)}</tr>`).join('');
  const nums = [t.total, t.vat, t.items, t.ship, t.tax, t.eur];
  const head = (list) => `<thead><tr>${list.map((x) => `<th${nums.includes(x) ? ' class="num"' : ''}>${esc(x)}</th>`).join('')}</tr></thead>`;
  const empty = (n) => `<tr><td colspan="${n}" class="muted">${esc(t.none)}</td></tr>`;
  return `${gapsNote(imp, lang)}<section class="admin-card"><h1>${esc(t.title)}</h1><p class="muted">${esc(t.intro)}</p>
<form method="get" class="admin-filter" data-autosubmit><label>${esc(t.month)} <select name="bulan">${[...new Set([...months(), ym])].map((m) => `<option value="${m}"${m === ym ? ' selected' : ''}>${esc(new Date(`${m}-15T00:00:00Z`).toLocaleDateString(intlOf(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' }))}</option>`).join('')}</select></label>
<div class="btn-row"><button class="btn ghost">${esc(t.show)}</button><a class="btn ghost" href="/admin/rechnungen.csv?bulan=${ym}">${esc(t.csvOut)}</a><a class="btn ghost" href="/admin/rechnungen.csv?bulan=${ym}&amp;buku=cetak">${esc(t.csvIn)}</a></div></form>
<div class="kpis"><div><span>${esc(t.kOut)}</span><b>${eur(got)}</b></div><div><span>${esc(t.kBack)}</span><b>${back ? `− ${eur(back)}` : eur(0)}</b></div><div><span>${esc(t.kVat)}</span><b>${eur(vat)}</b></div><div><span>${esc(t.kIn)}</span><b>${cost ? `− ${eur(cost)}` : eur(0)}</b></div><div class="hl"><span>${esc(t.kNft)}</span><b>${esc(docMoney(nft, 'USD', lang))}</b></div></div></section>
<section class="admin-card"><h2>${esc(t.out)} (${out.length})</h2><div class="table-wrap"><table class="admin-table stack">${head([t.no, t.date, t.kind, t.order, t.buyer, t.land, t.total, t.vat])}<tbody>${rows || empty(8)}</tbody></table></div></section>
<section class="admin-card"><h2>${esc(t.in)} (${bills.length})</h2><div class="table-wrap"><table class="admin-table stack">${head([t.shop, t.shopNo, t.date, t.order, t.items, t.ship, t.tax, t.total, t.eur, t.file])}<tbody>${inRows || empty(10)}</tbody></table></div></section>`;
}

const cell = (v) => { let s = String(v ?? ''); if (/^[=+@\t]/.test(s) || (/^-/.test(s) && !/^-?[\d.,]+$/.test(s))) s = `'${s}`; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export async function booksCsv(env, url, lang) {
  const t = tx(lang), ym = monthOf(url), shops = url.searchParams.get('buku') === 'cetak';
  const n2 = (n) => (n == null ? '' : Number(n).toFixed(2));
  const rows = shops
    ? [[t.shop, t.shopNo, t.date, t.order, t.items, t.ship, t.tax, t.total, 'ISO', 'EUR'], ...(await suppliersIn(env, ym)).map((b) => [b.shop, b.id, b.at.slice(0, 10), b.order, n2(b.items), n2(b.shipping), n2(b.tax), n2(b.total), b.currency, n2(b.eur)])]
    : [[t.no, t.date, t.kind, t.order, t.buyer, t.land, t.total, 'ISO', t.vat, '%', 'PayPal'], ...(await invoicesIn(env, ym)).reverse().map((d) => [d.no, d.at.slice(0, 10), kindWord(d, lang), d.order || d.work, d.kind === 'nft' ? d.wallet : d.buyer?.[0], d.country, n2(minus(d) * d.total), d.currency, d.tax?.vat ? n2(minus(d) * d.tax.vat) : '', d.tax?.rate ? n2(d.tax.rate * 100) : '', d.capture || d.tx])];
  return new Response(`\uFEFF${rows.map((r) => r.map(cell).join(';')).join('\n')}\n`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="rubiy-${shops ? 'percetakan' : 'invoice'}-${ym}.csv"`, 'cache-control': 'no-store' } });
}

/** /admin/rechnung/<number>: any document of the book, as the buyer sees it. */
export async function bookDoc(env, no, lang) {
  const d = await byNumber(env, no);
  if (!d) return null;
  const w = d.work ? await loadWork(env, d.work).catch(() => null) : null;
  return invoicePage(d, lang, { back: d.order ? `/admin/bestellung/${d.order}` : '/admin/rechnungen', title: w ? workTitle(w, lang) : '' });
}

/** Printful's own invoice as PDF: from the store, else asked for now; a plain page when it does not exist yet. */
export async function printfulFile(env, o, usd, lang) {
  let f = await supplierPdf(env, o);
  if (!f) { await fileSupplier(env, o, usd, { now: true }).catch(() => null); f = await supplierPdf(env, o); }
  if (f) return new Response(f.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="printful-${o.id}.pdf"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  return docPage({ lang, title: 'Printful', body: `${mark}<h1>Printful</h1><p class="d-note">${esc(tx(lang).wait)}</p><p class="d-note"><a href="https://www.printful.com/dashboard/default/orders?search=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">Printful ↗</a></p>`, back: { href: `/admin/bestellung/${o.id}`, label: tx(lang).back } });
}

/** Printify gives no invoice through its API: a purchase record from the figures it billed. */
export function printifyRecord(o, usd, lang) {
  const t = tx(lang), p = o.printify, c = p?.cost;
  if (!c) return null;
  const m = (cents) => docMoney(cents / 100, 'USD', lang), sum = c.items + c.shipping + c.tax;
  return docPage({ lang, title: `${t.record} ${o.id}`, print: t.print, back: { href: `/admin/bestellung/${o.id}`, label: t.back },
    body: `<div class="d-top"><div>${mark}<p class="small muted">rubiy.de</p></div><div><h1>${esc(t.record)}</h1>${rowsHtml([[t.shop, 'Printify'], [t.shopNo, p.id], [t.order, o.id], [t.date, docDay(c.at || o.created, lang)], [t.status, p.status || '']])}</div></div>
<table class="d-items" style="margin-top:26px"><tbody>${(o.items || []).filter((i) => i.provider !== 'printful').map((i) => `<tr><td><b>${esc(i.name)}</b><br><span class="small muted">${esc(i.detail || '')}</span></td><td class="num">× ${esc(i.qty)}</td></tr>`).join('')}</tbody></table>
<table class="d-tot"><tbody><tr><td>${esc(t.items)}</td><td class="num">${esc(m(c.items))}</td></tr><tr><td>${esc(t.ship)}</td><td class="num">${esc(m(c.shipping))}</td></tr><tr><td>${esc(t.tax)}</td><td class="num">${esc(m(c.tax))}</td></tr><tr class="grand"><td>${esc(t.total)}</td><td class="num">${esc(m(sum))}</td></tr>${usd ? `<tr class="tax"><td>${esc(t.eur)}</td><td class="num">${esc(docMoney(sum / 100 / usd, 'EUR', lang))}</td></tr>` : ''}</tbody></table>
<p class="d-note">${esc(t.recordNote)}</p>` });
}
