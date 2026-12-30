// Invoices and parcels (owner, 27 Dec 2026: „Minta invoice dan resi dari jasa cetak untuk rubiy.de dan buatkan terpisah
// untuk customer invoice dan resi sesuai yg customer bayar ke rubiy... Jgn pernah memberikan harga asli ke customer.“).
// Two separate documents, never mixed:
// - invoicePage: a document of the invoice book (src/invoices.js) as the buyer sees it: what was paid to rubiy.de, and the
//   parcels' tracking. The print shops' costs are not read here at all.
// - printBill: for the owner in /admin only – what Printify and Printful bill for the order (from their APIs), their
//   order numbers and their parcels.
import { esc } from './util.js';
import { META } from './langs.js';
import { INVOICE } from './invoice-text.js';
import { bt } from './brand-text.js';
import { docPage, docDay, docMoney, docPercent, docIntl, mark, rowsHtml } from './dokumen.js';

const tx = (lang) => INVOICE[lang] || INVOICE.en;
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const intl = (lang) => META[lang]?.intl || 'en-GB';
export const invoiceWord = (lang) => tx(lang).invoice;
export const kindWord = (doc, lang) => tx(lang)[doc.kind] || tx(lang).invoice;

// Parcels the buyer may see: carrier, number, link and date – nothing else from the print shops.
export const parcelsOf = (o) => [...(o.printify?.shipments || []), ...(o.printful?.shipments || [])].map((s) => ({ carrier: s.carrier || '', number: s.number || '', url: s.url || '', at: s.at || null }));

const landName = (cc, lang) => { try { return new Intl.DisplayNames([docIntl(lang)], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
const coin = (paid, lang) => {
  const usdc = paid?.currency === 'usdc';
  const n = Number(BigInt(paid?.amount || 0) / (usdc ? 1n : 10n ** 9n)) / (usdc ? 1e6 : 1e9);
  return `${new Intl.NumberFormat(docIntl(lang), { maximumFractionDigits: usdc ? 2 : 6 }).format(n)} ${usdc ? 'USDC' : 'ETH'}`;
};

/**
 * One document of the invoice book as a printable page: GET /bestellung/<id>/rechnung?k=… (buyer), /konto/rechnung/<work>
 * (NFT buyer), /admin/rechnung/<number> (owner). `docs`: the order's other documents; `title`: the work's title in `lang`.
 */
export function invoicePage(doc, lang, { parcels = null, back = null, docs = [], title = '' } = {}) {
  const t = tx(lang);
  const minus = doc.kind === 'cancel' || doc.kind === 'credit';
  const money = (n) => docMoney(minus ? -n : n, doc.currency, lang);
  const s = doc.seller || {};
  const nft = doc.kind === 'nft', fee = doc.currency === 'USD' && !nft; // a brand shop's fee: no goods, no delivery
  // <bdi>: names, addresses and sizes keep their own direction inside the arabic page
  const bdi = (x) => `<bdi>${esc(x)}</bdi>`;
  const block = (rows) => rows.filter(Boolean).map((x) => bdi(/^[A-Z]{2}$/.test(x) ? landName(x, lang) : x)).join('<br>');
  const seller = block([s.operator, s.person, s.street, [s.zip, s.city].filter(Boolean).join(' '), s.country, s.email]) || 'Rubiy · rubiy.de';
  const lines = doc.lines.length ? doc.lines.map((l, i) => ({ ...l, name: (nft && i === 0 && title) || l.name, detail: nft ? t.nftItem : l.detail })) : [{ name: t.partial, detail: '', qty: 1, item: doc.total, ship: 0, amount: doc.total }];
  const withShip = lines.some((l) => l.ship);
  const num = (label, v) => `<td class="num" data-l="${esc(label)}">${esc(v)}</td>`;
  const rows = lines.map((l) => `<tr><td><b>${bdi(l.name)}</b>${l.detail ? `<br><span class="small muted">${bdi(l.detail)}</span>` : ''}</td>${num(t.qty, l.qty)}${num(t.price, money(l.item))}${withShip ? num(t.ship, money(l.ship)) : ''}${num(t.sum, money(l.amount))}</tr>`).join('');
  const total = (cls, label, v) => `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(label)}</td><td class="num">${esc(money(v))}</td></tr>`;
  const tax = doc.tax || {};
  const totals = `${withShip ? total('', t.goods, doc.goods) + total('', t.shipping, doc.shipping) : ''}${total('grand', t.total, doc.total)}${tax.mode === 'vat' ? total('tax', t.net, tax.net) + total('tax', fill(t.vat, { r: docPercent(tax.rate, lang) }), tax.vat) : ''}`;
  const others = docs.filter((d) => d.no !== doc.no);
  const paidLine = minus ? t.refunded : nft ? `${t.paidChain}: ${coin(doc.paid, lang)}` : `${t.paidWith} · ${t.paidOn} ${docDay(doc.paidAt, lang)}`;
  const body = `<div class="d-top"><div>${mark}<p class="small muted">rubiy.de</p></div><div><h1>${esc(kindWord(doc, lang))}</h1>${rowsHtml([
    [t.no, doc.no], [t.date, docDay(doc.at, lang)], [t.order, doc.order], [t.paidOn, minus ? '' : docDay(doc.paidAt, lang)],
  ])}${doc.of ? `<p class="small muted">${esc(fill(t.refOf, { no: doc.of.no, d: docDay(doc.of.at, lang) }))}</p>` : ''}${minus && doc.kind === 'credit' ? `<p class="d-stamp">${esc(t.partial)}</p>` : ''}</div></div>
<div class="d-cols"><div><p class="d-h">${esc(t.seller)}</p><p>${seller}</p>${rowsHtml([[t.vatId, s.vatId], [t.taxNo, s.taxNo]])}</div>
<div><p class="d-h">${esc(nft ? t.wallet : t.buyer)}</p><p class="d-wrap">${block(doc.buyer || [])}</p></div></div>
<table class="d-items"><thead><tr><th>${esc(t.item)}</th><th class="num">${esc(t.qty)}</th><th class="num">${esc(t.price)}</th>${withShip ? `<th class="num">${esc(t.ship)}</th>` : ''}<th class="num">${esc(t.sum)}</th></tr></thead><tbody>${rows}</tbody></table>
<table class="d-tot"><tbody>${totals}</tbody></table>
<p class="d-note">${esc(paidLine)}${doc.capture ? ` · ${esc(doc.capture)}` : ''}</p>${nft ? `<p class="d-note">${esc(t.usd)} · ${esc(t.tx)}: <a class="d-wrap" href="https://basescan.org/tx/${esc(doc.tx)}" rel="noopener" target="_blank">${esc(doc.tx)}</a></p>` : ''}
<p class="d-note">${esc(tax.mode === 'small' ? t.small : tax.mode === 'vat' ? '' : t.incl)}${minus || nft || fee ? '' : ` ${esc(t.delivery)}`}</p>${doc.shop ? `
<p class="d-note">${esc(fill(bt(lang).b.via, { b: doc.shop }))}</p>` : ''}
${parcels ? `<div class="d-box"><p class="d-h">${esc(t.parcels)}</p>${parcels.length ? parcels.map((p) => `<p>${esc((p.carrier || '').toUpperCase())} <b>${esc(p.number)}</b>${p.at ? ` · ${esc(docDay(p.at, lang))}` : ''}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t.track)}</a>` : ''}</p>`).join('') : `<p class="small muted">${esc(t.noParcel)}</p>`}</div>` : ''}
${others.length ? `<div class="d-box d-screen"><p class="d-h">${esc(t.docs)}</p>${others.map((d) => `<p><a href="${esc(d.href)}">${esc(kindWord(d, lang))} ${esc(d.no)}</a> · ${esc(docDay(d.at, lang))}</p>`).join('')}</div>` : ''}
<p class="d-foot">${minus || doc.shop ? '' : `${esc(t.thanks)}<br>`}${esc([s.operator || s.person || 'Rubiy', s.street, [s.zip, s.city].filter(Boolean).join(' '), s.register, 'rubiy.de'].filter(Boolean).join(' · '))}</p>`;
  return docPage({ lang, title: `${kindWord(doc, lang)} ${doc.no}`, body, print: t.print, back: back && { href: back, label: t.back } });
}

/** Shown when there is no payment yet, so no invoice either. */
export const noInvoicePage = (lang, back) => docPage({ lang, title: tx(lang).invoice, body: `${mark}<h1>${esc(tx(lang).invoice)}</h1><p class="d-note">${esc(tx(lang).unpaid)}</p>`, back: back && { href: back, label: tx(lang).back } });

// /admin only: the print shops' own bill for the order and their parcels. Printify gives US cents; Printful its store
// currency as decimal strings. Nothing here goes to the buyer.
const BILL = {
  id: { title: 'Tagihan & resi dari percetakan', note: 'Khusus admin. Angka ini dari API percetakan dan tidak pernah tampil ke pelanggan.', order: 'Nomor pesanan', items: 'Produk', ship: 'Ongkir', tax: 'Pajak', total: 'Total tagihan', open: 'Buka di', none: 'Belum dikirim ke percetakan ini.', parcels: 'Resi', noParcel: 'Belum ada resi.', file: 'Invoice PDF', record: 'Catatan pembelian', pyNote: 'File invoice asli Printify: di halaman pesanan Printify, atau Wallet → Invoices.', customer: 'Dokumen untuk pelanggan', inv: 'Invoice pelanggan', trackPage: 'Halaman lacak pelanggan', paid: 'Dibayar pelanggan', pending: 'tagihan belum tersedia' },
  en: { title: 'Print shops’ bill & parcels', note: 'Admin only. These figures come from the print shops’ APIs and are never shown to the customer.', order: 'Order number', items: 'Products', ship: 'Shipping', tax: 'Tax', total: 'Total billed', open: 'Open in', none: 'Not sent to this print shop.', parcels: 'Parcels', noParcel: 'No parcel yet.', file: 'Invoice PDF', record: 'Purchase record', pyNote: 'Printify’s own invoice file: on the order page in Printify, or Wallet → Invoices.', customer: 'Customer documents', inv: 'Customer invoice', trackPage: 'Customer tracking page', paid: 'Paid by the customer', pending: 'bill not available yet' },
  de: { title: 'Rechnung & Sendungen der Druckereien', note: 'Nur für den Admin. Diese Beträge kommen aus den APIs der Druckereien und werden dem Kunden nie gezeigt.', order: 'Auftragsnummer', items: 'Produkte', ship: 'Versand', tax: 'Steuer', total: 'Rechnungsbetrag', open: 'Öffnen bei', none: 'Nicht an diese Druckerei gesendet.', parcels: 'Sendungen', noParcel: 'Noch keine Sendung.', file: 'Rechnung (PDF)', record: 'Einkaufsbeleg', pyNote: 'Printifys eigene Rechnungsdatei: auf der Auftragsseite bei Printify oder unter Wallet → Invoices.', customer: 'Dokumente für den Kunden', inv: 'Kundenrechnung', trackPage: 'Sendungsseite des Kunden', paid: 'Vom Kunden bezahlt', pending: 'Rechnung noch nicht verfügbar' },
};
export function printBill(o, lang, { usd, invoiceUrl, trackUrl }) {
  const t = BILL[lang] || BILL.en;
  const eur = (n) => new Intl.NumberFormat(intl(lang), { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
  const cur = (n, c) => { try { return new Intl.NumberFormat(intl(lang), { style: 'currency', currency: c || 'USD' }).format(Number(n) || 0); } catch { return `${n} ${c || ''}`; } };
  const usdCents = (c) => `${cur(c / 100, 'USD')}${usd ? ` <span class="muted small">≈ ${eur(c / 100 / usd)}</span>` : ''}`;
  const parcels = (list) => (list?.length ? list.map((s) => `<p>${esc((s.carrier || '').toUpperCase())} <code>${esc(s.number || '')}</code>${s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener">↗</a>` : ''}</p>`).join('') : `<p class="muted small">${esc(t.noParcel)}</p>`);
  const py = o.printify, pf = o.printful;
  const hasPy = (o.items || []).some((i) => i.provider !== 'printful');
  const hasPf = (o.items || []).some((i) => i.provider === 'printful');
  const pyCard = hasPy ? `<div class="admin-card"><h2>Printify</h2>${py?.id ? `<dl class="kv"><dt>${esc(t.order)}</dt><dd><code>${esc(py.id)}</code> (${esc(py.status || '')})</dd>
${py.cost ? `<dt>${esc(t.items)}</dt><dd>${usdCents(py.cost.items)}</dd><dt>${esc(t.ship)}</dt><dd>${usdCents(py.cost.shipping)}</dd><dt>${esc(t.tax)}</dt><dd>${usdCents(py.cost.tax)}</dd><dt>${esc(t.total)}</dt><dd><b>${usdCents(py.cost.items + py.cost.shipping + py.cost.tax)}</b></dd>` : `<dt>${esc(t.total)}</dt><dd class="muted">${esc(t.pending)}</dd>`}</dl>
${py.shop ? `<p class="btn-row"><a class="btn ghost" href="https://printify.com/app/store/${encodeURIComponent(py.shop)}/orders/${encodeURIComponent(py.id)}" target="_blank" rel="noopener">${esc(t.open)} Printify ↗</a>${py.cost ? ` <a class="btn ghost" href="/admin/bestellung/${esc(o.id)}/beleg-printify" target="_blank" rel="noopener">${esc(t.record)}</a>` : ''}</p><p class="small muted">${esc(t.pyNote)}</p>` : ''}<h3>${esc(t.parcels)}</h3>${parcels(py.shipments)}` : `<p class="muted">${esc(t.none)}</p>`}</div>` : '';
  const c = pf?.cost || {};
  const pfCard = hasPf ? `<div class="admin-card"><h2>Printful</h2>${pf?.id ? `<dl class="kv"><dt>${esc(t.order)}</dt><dd><code>${esc(pf.id)}</code> (${esc(pf.status || '')})</dd>
${c.total ? `<dt>${esc(t.items)}</dt><dd>${cur(c.subtotal, c.currency)}</dd><dt>${esc(t.ship)}</dt><dd>${cur(c.shipping, c.currency)}</dd><dt>${esc(t.tax)}</dt><dd>${cur((Number(c.tax) || 0) + (Number(c.vat) || 0), c.currency)}</dd><dt>${esc(t.total)}</dt><dd><b>${cur(c.total, c.currency)}</b></dd>` : `<dt>${esc(t.total)}</dt><dd class="muted">${esc(t.pending)}</dd>`}</dl>
<p class="btn-row"><a class="btn ghost" href="https://www.printful.com/dashboard/default/orders?search=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">${esc(t.open)} Printful ↗</a>${c.total ? ` <a class="btn ghost" href="/admin/bestellung/${esc(o.id)}/rechnung-printful.pdf" target="_blank" rel="noopener">${esc(t.file)}</a>` : ''}</p><h3>${esc(t.parcels)}</h3>${parcels(pf.shipments)}` : `<p class="muted">${esc(t.none)}</p>`}</div>` : '';
  return `<section class="admin-card"><h2>${esc(t.title)}</h2><p class="note">${esc(t.note)}</p><div class="admin-grid">${pyCard}${pfCard}</div>
<h3>${esc(t.customer)}</h3><p>${esc(t.paid)}: <b>${eur(o.total)}</b></p><p class="btn-row">${invoiceUrl ? `<a class="btn gold" href="${esc(invoiceUrl)}" target="_blank" rel="noopener">${esc(t.inv)}</a>` : ''}${trackUrl ? ` <a class="btn ghost" href="${esc(trackUrl)}" target="_blank" rel="noopener">${esc(t.trackPage)}</a>` : ''}</p></section>`;
}
