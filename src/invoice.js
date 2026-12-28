// Invoices and parcels (owner, 27 Dec 2026: „Minta invoice dan resi dari jasa cetak untuk rubiy.de dan buatkan terpisah
// untuk customer invoice dan resi sesuai yg customer bayar ke rubiy... Jgn pernah memberikan harga asli ke customer.“).
// Two separate documents, never mixed:
// - customerInvoice: what the buyer paid to rubiy.de (item prices, shipping, VAT included, total) and the parcels' tracking.
//   It is built only from the order's sale figures; the print shops' costs are not read here at all.
// - printBill: for the owner in /admin only – what Printify and Printful bill for the order (from their APIs), their
//   order numbers and their parcels.
import { esc } from './util.js';
import { META } from './langs.js';

const TX = {
  de: { invoice: 'Rechnung', no: 'Rechnungsnummer', order: 'Bestellnummer', date: 'Rechnungsdatum', paidOn: 'Bezahlt am', seller: 'Verkäufer', buyer: 'Rechnungs- und Lieferadresse',
    item: 'Artikel', qty: 'Menge', price: 'Preis', ship: 'Versand', sum: 'Summe', goods: 'Waren', shipping: 'Versand', total: 'Gesamtbetrag', vatIncl: 'darin enthaltene MwSt. ({r} %)', vatId: 'USt-IdNr.',
    paidWith: 'Bezahlt mit PayPal', parcels: 'Sendungsverfolgung', noParcel: 'Noch kein Paket versandt – die Sendungsnummer erscheint hier, sobald das Paket unterwegs ist.', track: 'Sendung verfolgen',
    print: 'Drucken / als PDF speichern', thanks: 'Vielen Dank für Ihren Kauf bei Rubiy.', unpaid: 'Diese Bestellung ist noch nicht bezahlt; eine Rechnung gibt es nach der Zahlung.', back: 'Zur Bestellung' },
  en: { invoice: 'Invoice', no: 'Invoice number', order: 'Order number', date: 'Invoice date', paidOn: 'Paid on', seller: 'Seller', buyer: 'Billing and delivery address',
    item: 'Item', qty: 'Qty', price: 'Price', ship: 'Shipping', sum: 'Amount', goods: 'Goods', shipping: 'Shipping', total: 'Total', vatIncl: 'of which VAT ({r} %)', vatId: 'VAT ID',
    paidWith: 'Paid with PayPal', parcels: 'Parcel tracking', noParcel: 'No parcel shipped yet – the tracking number appears here as soon as the parcel is on its way.', track: 'Track parcel',
    print: 'Print / save as PDF', thanks: 'Thank you for your purchase at Rubiy.', unpaid: 'This order is not paid yet; the invoice is issued after payment.', back: 'Back to the order' },
  fr: { invoice: 'Facture', no: 'Numéro de facture', order: 'Numéro de commande', date: 'Date de facture', paidOn: 'Payé le', seller: 'Vendeur', buyer: 'Adresse de facturation et de livraison',
    item: 'Article', qty: 'Qté', price: 'Prix', ship: 'Livraison', sum: 'Montant', goods: 'Marchandises', shipping: 'Livraison', total: 'Total', vatIncl: 'dont TVA ({r} %)', vatId: 'N° TVA',
    paidWith: 'Payé avec PayPal', parcels: 'Suivi du colis', noParcel: 'Aucun colis expédié pour le moment – le numéro de suivi apparaîtra ici dès l’expédition.', track: 'Suivre le colis',
    print: 'Imprimer / enregistrer en PDF', thanks: 'Merci pour votre achat chez Rubiy.', unpaid: 'Cette commande n’est pas encore payée ; la facture est émise après le paiement.', back: 'Retour à la commande' },
  id: { invoice: 'Invoice', no: 'Nomor invoice', order: 'Nomor pesanan', date: 'Tanggal invoice', paidOn: 'Dibayar pada', seller: 'Penjual', buyer: 'Alamat tagihan dan pengiriman',
    item: 'Barang', qty: 'Jml', price: 'Harga', ship: 'Ongkir', sum: 'Jumlah', goods: 'Barang', shipping: 'Ongkos kirim', total: 'Total', vatIncl: 'termasuk PPN ({r} %)', vatId: 'Nomor PPN',
    paidWith: 'Dibayar dengan PayPal', parcels: 'Lacak paket', noParcel: 'Paket belum dikirim – nomor resi muncul di sini begitu paket berangkat.', track: 'Lacak paket',
    print: 'Cetak / simpan sebagai PDF', thanks: 'Terima kasih telah berbelanja di Rubiy.', unpaid: 'Pesanan ini belum dibayar; invoice dibuat setelah pembayaran.', back: 'Kembali ke pesanan' },
};
const tx = (lang) => TX[lang] || TX.en;
export const invoiceWord = (lang) => tx(lang).invoice;
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const PAID = ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered', 'refunded'];
const intl = (lang) => META[lang]?.intl || 'en-GB';
const round2 = (n) => Math.round(n * 100) / 100;

// Parcels the buyer may see: carrier, number, link and date – nothing else from the print shops.
export const parcelsOf = (o) => [...(o.printify?.shipments || []), ...(o.printful?.shipments || [])].map((s) => ({ carrier: s.carrier || '', number: s.number || '', url: s.url || '', at: s.at || null }));

// The sale figures of an order, as the buyer paid them (gross, EUR): per line item price, shipping and amount.
export function saleLines(o) {
  const lines = (o.items || []).map((i) => {
    const ship = Number(i.ship) || 0;
    const unit = Number(i.unit) || 0;
    return { name: i.name, detail: i.detail, qty: i.qty, item: round2(unit - ship), ship, amount: round2(unit * i.qty) };
  });
  const goods = round2(lines.reduce((n, l) => n + l.item * l.qty, 0));
  const shipping = round2(lines.reduce((n, l) => n + l.ship * l.qty, 0));
  const total = Number(o.total) || round2(goods + shipping);
  const rate = Number(o.vatRate);
  const vat = rate > 0 ? round2(total - total / (1 + rate)) : null;
  return { lines, goods, shipping, total, rate: rate > 0 ? rate : null, vat };
}

// GET /bestellung/<id>/rechnung?k=… (buyer) and /admin/bestellung/<id>/rechnung (owner): one printable page.
export function customerInvoice(o, imp, lang, { orderUrl = '' } = {}) {
  const t = tx(lang);
  const money = (n) => new Intl.NumberFormat(intl(lang), { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString(intl(lang), { dateStyle: 'long', timeZone: 'Europe/Berlin' }) : '');
  const paidAt = (o.history || []).find((h) => h.status === 'paid')?.at || null;
  const paid = PAID.includes(o.status) && paidAt;
  const c = imp || {};
  const seller = [c.operator, c.person, c.street, [c.zip, c.city].filter(Boolean).join(' '), c.country, c.email].filter(Boolean).map(esc).join('<br>');
  const a = o.address || {};
  const buyer = [`${a.first_name || ''} ${a.last_name && a.last_name !== '-' ? a.last_name : ''}`.trim(), a.address1, a.address2, [a.zip, a.city].filter(Boolean).join(' '), a.country].filter(Boolean).map(esc).join('<br>');
  const s = saleLines(o);
  const parcels = parcelsOf(o);
  const head = `<!doctype html><html lang="${esc(lang)}" dir="${META[lang]?.dir || 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(t.invoice)} ${esc(o.id)} · Rubiy</title>
<style>body{font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1e2430;background:#f2f4f7;margin:0}.inv{max-width:820px;margin:24px auto;background:#fff;border:1px solid #e2e6ed;border-radius:12px;padding:clamp(18px,4vw,44px)}
.top{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:flex-start}.mark{font:600 1.5rem/1 Georgia,serif;letter-spacing:.4em;color:#9b1c31}h1{font-size:1.5rem;margin:0 0 4px}.muted{color:#687083}.small{font-size:.86rem}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:18px;margin:24px 0}.cols h2,.box h2{font-size:.72rem;text-transform:uppercase;letter-spacing:.1em;color:#687083;margin:0 0 6px}
table{width:100%;border-collapse:collapse;font-size:.92rem}th,td{text-align:start;padding:9px 6px;border-bottom:1px solid #e2e6ed;vertical-align:top}th{font-size:.7rem;text-transform:uppercase;letter-spacing:.06em;color:#687083}.num{text-align:end;white-space:nowrap}
.tot td{border:0;padding:4px 6px}.tot .grand td{font-weight:700;font-size:1.1rem;border-top:2px solid #1e2430;padding-top:10px}.box{margin-top:26px;padding:16px;border:1px solid #e2e6ed;border-radius:10px;background:#fafbfc}
.btns{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0 0}.btn{display:inline-block;padding:10px 16px;border-radius:8px;background:#9b1c31;color:#fff;text-decoration:none;border:0;font:600 .9rem system-ui;cursor:pointer}.btn.ghost{background:#fff;color:#1e2430;border:1px solid #cdd3de}
@media (max-width:560px){thead{display:none}tr,td{display:block;width:100%}td{border:0;padding:3px 0}tbody tr{border-bottom:1px solid #e2e6ed;padding:8px 0}td.num{text-align:start}}
@media print{body{background:#fff}.inv{border:0;margin:0;max-width:none}.btns{display:none}}</style></head><body><main class="inv">`;
  if (!paid) return `${head}<p class="mark">RUBIY</p><h1>${esc(t.invoice)}</h1><p>${esc(t.unpaid)}</p>${orderUrl ? `<p class="btns"><a class="btn ghost" href="${esc(orderUrl)}">${esc(t.back)}</a></p>` : ''}</main></body></html>`;
  return `${head}<div class="top"><div><p class="mark">RUBIY</p><p class="small muted">rubiy.de</p></div><div><h1>${esc(t.invoice)}</h1>
<p class="small">${esc(t.no)}: <b>RE-${esc(o.id.slice(3))}</b><br>${esc(t.order)}: ${esc(o.id)}<br>${esc(t.date)}: ${esc(day(paidAt))}</p></div></div>
<div class="cols"><div><h2>${esc(t.seller)}</h2><p>${seller || 'Rubiy · rubiy.de'}${c.vatId ? `<br>${esc(t.vatId)}: ${esc(c.vatId)}` : ''}</p></div><div><h2>${esc(t.buyer)}</h2><p>${buyer || esc(o.payer?.name || '')}</p></div></div>
<table><thead><tr><th>${esc(t.item)}</th><th class="num">${esc(t.qty)}</th><th class="num">${esc(t.price)}</th><th class="num">${esc(t.ship)}</th><th class="num">${esc(t.sum)}</th></tr></thead><tbody>
${s.lines.map((l) => `<tr><td><b>${esc(l.name)}</b><br><span class="small muted">${esc(l.detail || '')}</span></td><td class="num">× ${l.qty}</td><td class="num">${money(l.item)}</td><td class="num">${money(l.ship)}</td><td class="num">${money(l.amount)}</td></tr>`).join('')}
</tbody></table><table class="tot"><tbody><tr><td>${esc(t.goods)}</td><td class="num">${money(s.goods)}</td></tr><tr><td>${esc(t.shipping)}</td><td class="num">${money(s.shipping)}</td></tr>
<tr class="grand"><td>${esc(t.total)}</td><td class="num">${money(s.total)}</td></tr>${s.vat !== null ? `<tr><td class="small muted">${esc(fill(t.vatIncl, { r: String(Math.round(s.rate * 1000) / 10).replace('.', lang === 'en' ? '.' : ',') }))}</td><td class="num small muted">${money(s.vat)}</td></tr>` : ''}</tbody></table>
<p class="small muted">${esc(t.paidWith)} · ${esc(t.paidOn)} ${esc(day(paidAt))}${o.paypal?.capture ? ` · ${esc(o.paypal.capture)}` : ''}</p>
<div class="box"><h2>${esc(t.parcels)}</h2>${parcels.length ? parcels.map((p) => `<p>${esc((p.carrier || '').toUpperCase())} <b>${esc(p.number)}</b>${p.at ? ` · ${esc(day(p.at))}` : ''}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t.track)}</a>` : ''}</p>`).join('') : `<p class="small muted">${esc(t.noParcel)}</p>`}</div>
<p>${esc(t.thanks)}</p><p class="btns"><button class="btn" onclick="print()">${esc(t.print)}</button>${orderUrl ? `<a class="btn ghost" href="${esc(orderUrl)}">${esc(t.back)}</a>` : ''}</p></main></body></html>`;
}

// /admin only: the print shops' own bill for the order and their parcels. Printify gives US cents; Printful its store
// currency as decimal strings. Nothing here goes to the buyer.
const BILL = {
  id: { title: 'Tagihan & resi dari percetakan', note: 'Khusus admin. Angka ini dari API percetakan dan tidak pernah tampil ke pelanggan.', order: 'Nomor pesanan', items: 'Produk', ship: 'Ongkir', tax: 'Pajak', total: 'Total tagihan', open: 'Buka di', none: 'Belum dikirim ke percetakan ini.', parcels: 'Resi', noParcel: 'Belum ada resi.', customer: 'Dokumen untuk pelanggan', inv: 'Invoice pelanggan', trackPage: 'Halaman lacak pelanggan', paid: 'Dibayar pelanggan', pending: 'tagihan belum tersedia' },
  en: { title: 'Print shops’ bill & parcels', note: 'Admin only. These figures come from the print shops’ APIs and are never shown to the customer.', order: 'Order number', items: 'Products', ship: 'Shipping', tax: 'Tax', total: 'Total billed', open: 'Open in', none: 'Not sent to this print shop.', parcels: 'Parcels', noParcel: 'No parcel yet.', customer: 'Customer documents', inv: 'Customer invoice', trackPage: 'Customer tracking page', paid: 'Paid by the customer', pending: 'bill not available yet' },
  de: { title: 'Rechnung & Sendungen der Druckereien', note: 'Nur für den Admin. Diese Beträge kommen aus den APIs der Druckereien und werden dem Kunden nie gezeigt.', order: 'Auftragsnummer', items: 'Produkte', ship: 'Versand', tax: 'Steuer', total: 'Rechnungsbetrag', open: 'Öffnen bei', none: 'Nicht an diese Druckerei gesendet.', parcels: 'Sendungen', noParcel: 'Noch keine Sendung.', customer: 'Dokumente für den Kunden', inv: 'Kundenrechnung', trackPage: 'Sendungsseite des Kunden', paid: 'Vom Kunden bezahlt', pending: 'Rechnung noch nicht verfügbar' },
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
${py.shop ? `<p><a class="btn ghost" href="https://printify.com/app/store/${encodeURIComponent(py.shop)}/orders/${encodeURIComponent(py.id)}" target="_blank" rel="noopener">${esc(t.open)} Printify ↗</a></p>` : ''}<h3>${esc(t.parcels)}</h3>${parcels(py.shipments)}` : `<p class="muted">${esc(t.none)}</p>`}</div>` : '';
  const c = pf?.cost || {};
  const pfCard = hasPf ? `<div class="admin-card"><h2>Printful</h2>${pf?.id ? `<dl class="kv"><dt>${esc(t.order)}</dt><dd><code>${esc(pf.id)}</code> (${esc(pf.status || '')})</dd>
${c.total ? `<dt>${esc(t.items)}</dt><dd>${cur(c.subtotal, c.currency)}</dd><dt>${esc(t.ship)}</dt><dd>${cur(c.shipping, c.currency)}</dd><dt>${esc(t.tax)}</dt><dd>${cur((Number(c.tax) || 0) + (Number(c.vat) || 0), c.currency)}</dd><dt>${esc(t.total)}</dt><dd><b>${cur(c.total, c.currency)}</b></dd>` : `<dt>${esc(t.total)}</dt><dd class="muted">${esc(t.pending)}</dd>`}</dl>
<p><a class="btn ghost" href="https://www.printful.com/dashboard/default/orders?search=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">${esc(t.open)} Printful ↗</a></p><h3>${esc(t.parcels)}</h3>${parcels(pf.shipments)}` : `<p class="muted">${esc(t.none)}</p>`}</div>` : '';
  return `<section class="admin-card"><h2>${esc(t.title)}</h2><p class="note">${esc(t.note)}</p><div class="admin-grid">${pyCard}${pfCard}</div>
<h3>${esc(t.customer)}</h3><p>${esc(t.paid)}: <b>${eur(o.total)}</b></p><p class="btn-row">${invoiceUrl ? `<a class="btn gold" href="${esc(invoiceUrl)}" target="_blank" rel="noopener">${esc(t.inv)}</a>` : ''}${trackUrl ? ` <a class="btn ghost" href="${esc(trackUrl)}" target="_blank" rel="noopener">${esc(t.trackPage)}</a>` : ''}</p></section>`;
}
