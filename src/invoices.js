// The invoice book of rubiy.de (owner, 28 Dec 2026: „Minta invoice untuk rubiy dari ke dua situs cetak, untuk member / buyer
// invoice terpisah, otomatis di bikin dari harga yg di bayar ke rubiy.de, seluruhnya jalan otomatis“). Two books, never mixed:
//
//   invoices/<yyyy-mm>/<number>.json   what a buyer paid to rubiy.de. Written once at payment and never changed: the running
//                                      number, the seller's data of that day, the lines and the total. A refund adds its own
//                                      numbered document (cancellation, or a correction when only a part was refunded).
//   invoices/of/<ref>.json             which number belongs to an order (RB-…), a refund (RB-…~<refund>) or an NFT (nft-<work>);
//                                      created once, so an order can never get two invoices
//   supplier/<yyyy-mm>/<shop>-<order>  what Printify or Printful billed for the order, admin only: the figures from their API,
//                                      and Printful's own invoice as PDF. Printify has no invoice in its API.
//
// An order paid before this existed, or whose invoice could not be written at payment, gets it at the first look or at the next
// cron run. The free canvas of an NFT has no invoice for the buyer: nothing was charged.
import { createJSON, getJSON, putJSON } from './store.js';
import { nextNumber } from './dokumen.js';
import { pfApi } from './printful-shop.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const month = (iso) => String(iso).slice(0, 7);
export const TAX_MODES = ['', 'vat', 'small'];

/** The sale figures of an order, as the buyer paid them (gross, EUR): per line item price, shipping and amount. */
export function saleLines(o) {
  const lines = (o.items || []).map((i) => {
    const ship = Number(i.ship) || 0, unit = Number(i.unit) || 0;
    return { name: i.name, detail: i.detail || '', qty: i.qty, item: round2(unit - ship), ship, amount: round2(unit * i.qty) };
  });
  const goods = round2(lines.reduce((n, l) => n + l.item * l.qty, 0)), shipping = round2(lines.reduce((n, l) => n + l.ship * l.qty, 0));
  return { lines, goods, shipping, total: Number(o.total) || round2(goods + shipping) };
}

const SELLER = ['operator', 'person', 'street', 'zip', 'city', 'country', 'email', 'vatId', 'taxNo', 'register'];
const sellerOf = (imp) => Object.fromEntries(SELLER.map((k) => [k, imp?.[k]]).filter(([, v]) => v));
/** What § 14 of the German VAT Act asks of the seller; the admin page says what is still missing. */
export const sellerGaps = (imp) => [['name', imp?.operator || imp?.person], ['street', imp?.street], ['city', imp?.zip && imp?.city], ['taxNo', imp?.taxNo || imp?.vatId], ['taxMode', imp?.taxMode]].filter(([, v]) => !v).map(([k]) => k);
// VAT is stated only when the owner has said that the shop charges it (a stated VAT amount is owed, § 14c).
const taxOf = (imp, rate, total) => {
  if (imp?.taxMode === 'small') return { mode: 'small' };
  if (imp?.taxMode !== 'vat' || !(rate > 0)) return { mode: '' };
  const net = round2(total / (1 + rate));
  return { mode: 'vat', rate, net, vat: round2(total - net) };
};
const buyerOf = (o) => {
  const a = o.address || {};
  const name = `${a.first_name || ''} ${a.last_name && a.last_name !== '-' ? a.last_name : ''}`.trim() || o.payer?.name || '';
  return [name, a.address1, a.address2, [a.zip, a.city].filter(Boolean).join(' '), a.region, a.country || o.country].filter(Boolean);
};
const paidAt = (o) => (o?.history || []).find((h) => h.status === 'paid')?.at || null;

// One document per ref: the pointer is created first and only once, the document follows with the pointer's number and date.
async function open(env, ref, build) {
  const pk = `invoices/of/${ref}.json`;
  let p = await getJSON(env.DATA, pk);
  if (!p) {
    const now = new Date();
    p = { no: await nextNumber(env, 'RE', now, ref), at: now.toISOString() };
    if (!(await createJSON(env.DATA, pk, p))) p = await getJSON(env.DATA, pk);
  }
  const key = `invoices/${month(p.at)}/${p.no}.json`;
  const have = await getJSON(env.DATA, key);
  if (have?.ref === ref) return have;
  const doc = { v: 1, ref, no: p.no, at: p.at, ...(await build()) };
  if (await createJSON(env.DATA, key, doc)) return doc;
  const other = await getJSON(env.DATA, key);
  if (other?.ref !== ref) throw new Error(`invoice number taken: ${p.no}`); // never hand out someone else's document
  return other;
}

/** The buyer's invoice of a paid order; null when there is nothing to invoice (not paid, or a free canvas). */
export async function invoiceOf(env, o) {
  const at = paidAt(o);
  if (!o?.id || o.gift || !at) return null;
  return open(env, o.id, async () => {
    const imp = (await getJSON(env.DATA, 'config/impressum.json')) || {};
    const s = saleLines(o);
    return { kind: 'invoice', order: o.id, paidAt: at, lang: o.lang || 'de', country: o.country, currency: 'EUR', seller: sellerOf(imp), buyer: buyerOf(o), ...s, tax: taxOf(imp, Number(o.vatRate), s.total), capture: o.paypal?.capture || '', ...(o.brand ? { shop: o.brand.name } : {}) };
  });
}

/** A refund: the whole rest cancels the invoice, a part of it corrects the invoice. `refund` = { id, amount, at }. */
export async function refundOf(env, o, refund) {
  const inv = await invoiceOf(env, o);
  if (!inv || !(refund?.amount > 0)) return null;
  const before = (o.refunds || []).filter((r) => r.id !== refund.id).reduce((n, r) => n + r.amount, 0);
  const amount = Math.min(round2(refund.amount), round2(inv.total - before));
  if (!(amount > 0)) return null;
  const whole = before === 0 && amount >= inv.total - 0.005;
  return open(env, `${o.id}~${String(refund.id).replace(/[^\w-]/g, '').slice(0, 40)}`, async () => ({
    kind: whole ? 'cancel' : 'credit', order: o.id, of: { no: inv.no, at: inv.at }, paidAt: refund.at, lang: inv.lang, country: inv.country, currency: inv.currency, seller: inv.seller, buyer: inv.buyer,
    ...(whole ? { lines: inv.lines, goods: inv.goods, shipping: inv.shipping } : { lines: [], goods: 0, shipping: 0 }), total: amount,
    tax: inv.tax.mode === 'vat' ? taxOf({ taxMode: 'vat' }, inv.tax.rate, amount) : inv.tax, capture: String(refund.id),
  }));
}

/** The invoice of an NFT sold on the chain: the buyer is known by the wallet, the price is the US dollar price of the sale. */
export const nftInvoice = (env, sale, title = '') => (sale?.usd > 0 ? open(env, `nft-${sale.id}`, async () => {
  const imp = (await getJSON(env.DATA, 'config/impressum.json')) || {};
  return { kind: 'nft', work: sale.id, paidAt: sale.at, lang: 'en', currency: 'USD', seller: sellerOf(imp), buyer: [sale.to], lines: [{ name: title || sale.id, detail: '', qty: 1, item: sale.usd, ship: 0, amount: sale.usd }], goods: sale.usd, shipping: 0, total: sale.usd,
    tax: imp.taxMode === 'small' ? { mode: 'small' } : { mode: '' }, wallet: sale.to, tx: sale.tx, paid: { currency: sale.currency, amount: sale.amount } };
}) : null);

/** The invoice of a brand shop's one-time fee (US dollars), and its cancellation when the fee was sent back. */
export const feeInvoice = (env, p, back = null) => (p?.shop?.paid?.usd > 0 ? open(env, `WL-${p.id}${back ? '~back' : ''}`, async () => {
  const imp = (await getJSON(env.DATA, 'config/impressum.json')) || {}, s = p.shop, usd = s.paid.usd, first = back && (await feeInvoice(env, p));
  if (first) { const { v, ref, no, at, ...same } = first; return { ...same, kind: 'cancel', of: { no, at }, paidAt: back.at, capture: back.id || '' }; }
  return { kind: 'fee', order: `WL-${p.id}`, paidAt: s.paid.at, lang: p.lang || 'en', country: p.country, currency: 'USD', seller: sellerOf(imp), buyer: [p.company, p.name, s.street, [s.zip, s.city].filter(Boolean).join(' '), p.country, s.vat].filter(Boolean),
    lines: [{ name: `White label · ${s.pkg === 'maison' ? 'Maison' : 'Studio'}`, detail: s.name, qty: 1, item: usd, ship: 0, amount: usd }], goods: usd, shipping: 0, total: usd,
    tax: taxOf({ taxMode: imp.taxMode === 'vat' && p.country !== 'DE' ? '' : imp.taxMode }, 0.19, usd), capture: s.paid.capture || '' };
}) : null);

/** Every document of an order, the invoice first, then its cancellation or corrections. */
export async function documentsOf(env, o) {
  const first = await invoiceOf(env, o);
  if (!first) return [];
  const l = await env.DATA.list({ prefix: `invoices/of/${o.id}~`, limit: 50 });
  const more = await Promise.all(l.objects.map(async (x) => { const p = await getJSON(env.DATA, x.key); return p && getJSON(env.DATA, `invoices/${month(p.at)}/${p.no}.json`); }));
  return [first, ...more.filter(Boolean).sort((a, b) => (a.no < b.no ? -1 : 1))];
}
export async function byNumber(env, no) {
  if (!/^RE-\d{4}-\d{5,}$/.test(no)) return null;
  for (let m = 1; m <= 12; m += 1) { const d = await getJSON(env.DATA, `invoices/${no.slice(3, 7)}-${String(m).padStart(2, '0')}/${no}.json`); if (d) return d; }
  return null;
}

async function readAll(env, prefix, max = 3000) {
  const keys = [];
  let cursor;
  do { const l = await env.DATA.list({ prefix, limit: 1000, cursor }); keys.push(...l.objects.map((o) => o.key).filter((k) => k.endsWith('.json'))); cursor = l.truncated ? l.cursor : undefined; } while (cursor && keys.length < max);
  const out = [];
  for (let i = 0; i < keys.length; i += 50) out.push(...(await Promise.all(keys.slice(i, i + 50).map((k) => getJSON(env.DATA, k)))));
  return out.filter(Boolean);
}
export const invoicesIn = async (env, ym) => (await readAll(env, `invoices/${ym}/`)).sort((a, b) => (a.no < b.no ? 1 : -1));
export const suppliersIn = async (env, ym) => (await readAll(env, `supplier/${ym}/`)).sort((a, b) => (a.at < b.at ? 1 : -1));

// ---------- What the print shops billed (admin only) ----------
const supplierKey = (o, shop) => `supplier/${month(o.created)}/${shop}-${o.id}`;
export const supplierPdf = (env, o) => env.DATA.get(`${supplierKey(o, 'printful')}.pdf`);
const SENT = ['submitted', 'in_production', 'shipped', 'delivered', 'refunded', 'cancelled'];

/**
 * Files what each print shop billed for one order; called for every open order by the cron. Returns true when nothing is
 * missing any more: both shops' figures are stored and Printful's PDF is there.
 */
export async function fileSupplier(env, o, usd, { fetcher = fetch, now = false } = {}) {
  let done = true;
  const pf = o.printful, py = o.printify;
  const put = async (shop, doc) => {
    const key = `${supplierKey(o, shop)}.json`;
    const have = await getJSON(env.DATA, key);
    const next = { ...have, ...doc, shop, order: o.id, at: have?.at || new Date().toISOString() };
    if (!have || have.total !== next.total || have.status !== next.status || have.pdf !== next.pdf || have.tried !== next.tried) await putJSON(env.DATA, key, next);
    return next;
  };
  const eur = (v, cur) => (cur === 'EUR' ? round2(v) : usd ? round2(v / usd) : null);
  if (py?.id) {
    const c = py.cost;
    if (c && SENT.includes(o.status)) { const total = round2((c.items + c.shipping + c.tax) / 100); await put('printify', { id: py.id, status: py.status || '', items: c.items / 100, shipping: c.shipping / 100, tax: c.tax / 100, total, currency: 'USD', eur: eur(total, 'USD') }); } else done = false;
  }
  if (pf?.id) {
    const c = pf.cost;
    if (!c?.total || !SENT.includes(o.status)) return false;
    const cur = c.currency || 'USD', total = round2(c.total);
    const rec = { id: pf.id, status: pf.status || '', items: round2(c.subtotal || 0), shipping: round2(c.shipping || 0), tax: round2((Number(c.tax) || 0) + (Number(c.vat) || 0)), total, currency: cur, eur: eur(total, cur) };
    const have = await getJSON(env.DATA, `${supplierKey(o, 'printful')}.json`);
    // Printful writes its invoice after the order was charged; asked at most every six hours until it is there
    if (!have?.pdf && (now || !have?.tried || Date.now() - Date.parse(have.tried) > 6 * 3600_000)) {
      rec.tried = new Date().toISOString();
      try {
        const r = await pfApi(env, `/v2/orders/${encodeURIComponent(pf.id)}/invoices`, { fetcher });
        const bytes = Uint8Array.from(atob(String(r?.data?.content || '').replace(/^data:[^,]*,/, '')), (x) => x.charCodeAt(0));
        if (bytes.length > 100 && bytes[0] === 37 && bytes[1] === 80) { await env.DATA.put(`${supplierKey(o, 'printful')}.pdf`, bytes, { httpMetadata: { contentType: 'application/pdf' } }); rec.pdf = true; }
      } catch { /* not ready yet: asked again later */ }
    }
    const saved = await put('printful', rec);
    if (!saved.pdf) done = false;
  }
  return done;
}
