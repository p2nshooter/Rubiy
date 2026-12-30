// /admin/verkaeufe – the owner's sales ledger: every order with filters (period, status, country, search), totals
// (gross sales, PayPal fees, what Printify and Printful bill for production + shipping, result), a day-by-day chart, best-selling works and
// product lines, CSV export, and a detail page per order with its full history, payments, shipments and notes.
import { getJSON } from './store.js';
import { esc, sign } from './util.js';
import { printBill } from './invoice.js';
import { textOf, statusOf, eurOf, fill, intlOf } from './admin-text.js';
import { partnerWord } from './partner-admin.js';

const PAID = ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'];
const day = (d) => d.toISOString().slice(0, 10);
const ymd = (d) => d.toISOString().slice(2, 10).replace(/-/g, '');

function period(url) {
  const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('bis') || '') ? new Date(`${url.searchParams.get('bis')}T00:00:00Z`) : new Date();
  const fromQ = url.searchParams.get('von') || '';
  const from = /^\d{4}-\d{2}-\d{2}$/.test(fromQ) ? new Date(`${fromQ}T00:00:00Z`) : new Date(to.getTime() - 29 * 86400_000);
  const days = Math.max(1, Math.min(366, Math.round((to - from) / 86400_000) + 1));
  return { from, to, days };
}

// Orders are keyed orders/RB-<yymmdd>-xxxxxx.json, so one list call per day finds a day's orders.
export async function ordersIn(env, from, days, max = 2000) {
  const keys = [];
  for (let i = 0; i < days && keys.length < max; i += 1) {
    const d = new Date(from.getTime() + i * 86400_000);
    let cursor;
    do {
      const l = await env.DATA.list({ prefix: `orders/RB-${ymd(d)}-`, limit: 1000, cursor });
      keys.push(...l.objects.map((o) => o.key));
      cursor = l.truncated ? l.cursor : undefined;
    } while (cursor && keys.length < max);
  }
  const out = [];
  for (let i = 0; i < keys.length; i += 50) out.push(...(await Promise.all(keys.slice(i, i + 50).map((k) => getJSON(env.DATA, k)))));
  return out.filter(Boolean).sort((a, b) => (a.created < b.created ? 1 : -1));
}

// What the print shops bill for an order, in euros: Printify in US cents, Printful in its store currency; US dollars are
// converted with the stored ECB rate. The free canvas of an NFT (o.gift) has no sale price, only this cost.
// A partner's share (src/partner.js) belongs to the partner, less what was refunded: it is taken off the result.
export const partnerShare = (o) => (o.partner?.amount ? Math.floor(o.partner.amount * (1 - Math.min(1, (o.refunds || []).reduce((n, r) => n + r.amount, 0) / (o.total || 1))) * 100) / 100 : 0);
export function money(o, usdPerEur) {
  const fee = Number(o.paypal?.fee) || 0;
  const eur = (v, cur) => (cur === 'EUR' ? v : usdPerEur ? v / usdPerEur : 0);
  const c = o.printify?.cost, f = o.printful?.cost;
  const pf = (c ? eur((c.items + c.shipping + c.tax) / 100, 'USD') : 0) + (f ? eur(Number(f.total) || 0, f.currency || 'USD') : 0);
  const paid = PAID.includes(o.status);
  const gross = paid ? o.total : 0;
  const share = paid ? partnerShare(o) : 0;
  const costKnown = (o.items || []).every((i) => (i.provider === 'printful' ? f : c));
  return { gross, fee, pf, share, paid, result: paid && (gross || costKnown) ? gross - fee - pf - share : 0, costKnown };
}

function filter(orders, url) {
  const st = url.searchParams.get('status') || 'bezahlt';
  const cc = (url.searchParams.get('land') || '').toUpperCase();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  return orders.filter((o) => {
    if (st === 'bezahlt' && !PAID.includes(o.status)) return false;
    if (st !== 'bezahlt' && st !== 'alle' && o.status !== st) return false;
    if (cc && o.country !== cc) return false;
    if (q && ![o.id, o.payer?.email, o.payer?.name, o.address?.email, o.paypal?.capture, ...o.items.map((i) => i.name)].some((x) => String(x || '').toLowerCase().includes(q))) return false;
    return true;
  });
}

export async function salesPage(env, url, lang = 'de') {
  const t = textOf(lang); const ST = statusOf(lang); const eur = eurOf(lang);
  const { from, to, days } = period(url);
  const rates = await getJSON(env.DATA, 'rates/current.json');
  const usd = Number(rates?.usd) || 0;
  const all = await ordersIn(env, from, days);
  const list = filter(all, url);
  const sum = list.reduce((m, o) => { const x = money(o, usd); return { gross: m.gross + x.gross, fee: m.fee + x.fee, pf: m.pf + x.pf, share: m.share + x.share, result: m.result + x.result, unknown: m.unknown + (x.paid && !x.costKnown ? 1 : 0) }; }, { gross: 0, fee: 0, pf: 0, share: 0, result: 0, unknown: 0 });
  const paid = list.filter((o) => PAID.includes(o.status) && !o.gift);
  const pieces = paid.reduce((n, o) => n + o.items.reduce((k, i) => k + i.qty, 0), 0);
  const perDay = new Map();
  for (const o of paid) perDay.set(o.created.slice(0, 10), (perDay.get(o.created.slice(0, 10)) || 0) + o.total);
  const max = Math.max(1, ...perDay.values());
  const bars = Array.from({ length: days }, (_, i) => { const d = day(new Date(from.getTime() + i * 86400_000)); const v = perDay.get(d) || 0; return `<i title="${esc(d)}: ${eur(v)}" style="--h:${Math.round((v / max) * 100)}%"></i>`; }).join('');
  const tally = (fn) => [...paid.flatMap((o) => o.items.map((i) => [fn(i), i.qty, i.unit * i.qty])).reduce((m, [k, q, v]) => m.set(k, [((m.get(k) || [0, 0])[0]) + q, ((m.get(k) || [0, 0])[1]) + v]), new Map())].sort((a, b) => b[1][1] - a[1][1]).slice(0, 8);
  const top = (rows) => rows.map(([k, [q, v]]) => `<tr><td>${esc(k)}</td><td>${q}</td><td>${eur(v)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">–</td></tr>';
  const countries = [...new Set(all.map((o) => o.country))].sort();
  const qs = url.searchParams.toString();
  const sel = (v, cur) => (v === cur ? 'selected' : '');
  const st = url.searchParams.get('status') || 'bezahlt';
  return `<section class="admin-card"><h1>${esc(t.salesT)}</h1>
<form method="get" class="admin-filter" data-autosubmit>
<label>${esc(t.from)} <input type="date" name="von" value="${day(from)}"></label><label>${esc(t.to)} <input type="date" name="bis" value="${day(to)}"></label>
<label>${esc(t.thStatus)} <select name="status"><option value="bezahlt" ${sel('bezahlt', st)}>${esc(t.allPaid)}</option><option value="alle" ${sel('alle', st)}>${esc(t.all)}</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${sel(k, st)}>${esc(v)}</option>`).join('')}</select></label>
<label>${esc(t.thCountry)} <select name="land"><option value="">${esc(t.all)}</option>${countries.map((c) => `<option ${sel(c, (url.searchParams.get('land') || '').toUpperCase())}>${esc(c)}</option>`).join('')}</select></label>
<label>${esc(t.search)} <input name="q" value="${esc(url.searchParams.get('q') || '')}" placeholder="${esc(t.searchPh)}"></label>
<div class="btn-row"><button class="btn ghost">${esc(t.filter)}</button><a class="btn ghost" href="/admin/verkaeufe.csv?${esc(qs)}">${esc(t.csv)}</a></div></form>
<div class="kpis"><div><span>${esc(t.kGross)}</span><b>${eur(sum.gross)}</b></div><div><span>${esc(t.kOrders)}</span><b>${paid.length}</b><small>${esc(fill(t.pieces, { n: pieces }))}</small></div>
<div><span>${esc(t.kAvg)}</span><b>${eur(paid.length ? sum.gross / paid.length : 0)}</b></div><div><span>${esc(t.kFees)}</span><b>− ${eur(sum.fee)}</b></div>
<div><span>${esc(t.kPf)}</span><b>− ${eur(sum.pf)}</b>${sum.unknown ? `<small>${esc(fill(t.costOpen, { n: sum.unknown }))}</small>` : ''}</div>${sum.share ? `<div><span>${esc(partnerWord(lang))}</span><b>− ${eur(sum.share)}</b></div>` : ''}<div class="hl"><span>${esc(t.kResult)}</span><b>${eur(sum.result)}</b></div></div>
<div class="bars" aria-label="${esc(t.perDay)}">${bars}</div><p class="small muted">${esc(fill(t.periodNote, { from: day(from), to: day(to), rate: usd ? `1 € = ${usd} USD` : t.rateMissing }))}</p></section>
<section class="admin-grid"><div class="admin-card"><h2>${esc(t.topWorks)}</h2><div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.work)}</th><th>${esc(t.pcs)}</th><th>${esc(t.revenue)}</th></tr></thead><tbody>${top(tally((i) => i.title || i.work))}</tbody></table></div></div>
<div class="admin-card"><h2>${esc(t.products)}</h2><div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.line)}</th><th>${esc(t.pcs)}</th><th>${esc(t.revenue)}</th></tr></thead><tbody>${top(tally((i) => i.line))}</tbody></table></div></div></section>
<section class="admin-card"><h2>${esc(t.tx)} (${list.length})</h2><div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.thNo)}</th><th>${esc(t.thDate)}</th><th>${esc(t.customer)}</th><th>${esc(t.thCountry)}</th><th>${esc(t.thStatus)}</th><th>${esc(t.thTotal)}</th><th>PayPal</th><th>Printify / Printful</th><th>${esc(t.result)}</th></tr></thead><tbody>
${list.slice(0, 500).map((o) => { const x = money(o, usd); return `<tr><td><a href="/admin/bestellung/${esc(o.id)}"><code>${esc(o.id)}</code></a></td><td>${esc((o.created || '').slice(0, 16).replace('T', ' '))}</td><td>${esc(o.payer?.name || '–')}<br><small>${esc(o.payer?.email || '')}</small></td><td>${esc(o.country)}</td><td>${esc(ST[o.status] || o.status)}${o.withdrawal ? ` · <b>${esc(t.withdrawal)}</b>` : ''}${o.complaint ? ` · <b>${esc(t.complaint)}</b>` : ''}</td><td>${o.gift ? esc(t.gift) : eur(o.total)}</td><td>${x.fee ? `− ${eur(x.fee)}` : '–'}</td><td>${x.costKnown ? `− ${eur(x.pf)}` : '–'}</td><td>${x.gross || (x.paid && x.costKnown) ? eur(x.result) : '–'}</td></tr>`; }).join('') || `<tr><td colspan="9" class="muted">${esc(t.noneInPeriod)}</td></tr>`}
</tbody></table></div>${list.length > 500 ? `<p class="small muted">${esc(t.first500)}</p>` : ''}</section>`;
}

const csvCell = (v) => { const s = String(v ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function salesCsv(env, url, lang = 'de') {
  const { from, days } = period(url);
  const rates = await getJSON(env.DATA, 'rates/current.json');
  const usd = Number(rates?.usd) || 0;
  const list = filter(await ordersIn(env, from, days), url);
  const head = [...textOf(lang).csvHead, partnerWord(lang), `${partnerWord(lang)} €`];
  const rows = list.map((o) => {
    const x = money(o, usd);
    const c = o.printify?.cost, f = o.printful?.cost;
    const parcels = [...(o.printify?.shipments || []), ...(o.printful?.shipments || [])];
    return [o.id, o.created, o.status, o.country, o.payer?.name, o.payer?.email, o.items.map((i) => `${i.name} (${i.detail}) x${i.qty}`).join(' | '), o.items.reduce((n, i) => n + i.qty, 0),
      o.total.toFixed(2), x.fee.toFixed(2), c ? ((c.items + c.shipping + c.tax) / 100).toFixed(2) : '', f ? `${Number(f.total) || 0} ${f.currency || 'USD'}` : '', c || f ? x.pf.toFixed(2) : '', x.gross || (x.paid && x.costKnown) ? x.result.toFixed(2) : '',
      o.paypal?.capture, o.printify?.id, o.printful?.id, parcels.map((s) => `${s.carrier} ${s.number}`).join(' | '), o.partner?.code || '', x.share ? x.share.toFixed(2) : ''];
  });
  const body = `\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(';')).join('\n')}\n`;
  return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="rubiy-verkaeufe-${day(new Date())}.csv"`, 'cache-control': 'no-store' } });
}

export async function orderDetail(env, id, lang = 'de') {
  const base = await orderDetailBase(env, id, lang);
  if (!base) return null;
  const o = await getJSON(env.DATA, `orders/${id}.json`);
  const rates = await getJSON(env.DATA, 'rates/current.json');
  const k = await sign(env, 'order', id);
  const pre = o.lang && o.lang !== 'de' ? `/${o.lang}` : '';
  return base + printBill(o, lang, { usd: Number(rates?.usd) || 0, invoiceUrl: o.gift ? '' : `/admin/bestellung/${id}/rechnung`, trackUrl: `${pre}/bestellung/${id}?k=${k}` });
}

async function orderDetailBase(env, id, lang = 'de') {
  const t = textOf(lang); const ST = statusOf(lang); const eur = eurOf(lang);
  const o = await getJSON(env.DATA, `orders/${id}.json`);
  if (!o) return null;
  const rates = await getJSON(env.DATA, 'rates/current.json');
  const x = money(o, Number(rates?.usd) || 0);
  const a = o.address || {};
  const pfLink = o.printify?.id && o.printify?.shop ? `https://printify.com/app/store/${encodeURIComponent(o.printify.shop)}/orders/${encodeURIComponent(o.printify.id)}` : '';
  const at = (iso) => esc(new Date(iso).toLocaleString(intlOf(lang), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }));
  return `<p><a href="/admin/verkaeufe">${esc(t.back)}</a></p><section class="admin-card"><h1>${esc(o.id)}${o.brand ? ` <span class="pill">${esc(o.brand.name)}</span>` : ''}</h1>
<div class="kpis"><div><span>${esc(t.thStatus)}</span><b>${esc(ST[o.status] || o.status)}</b></div><div><span>${esc(t.thTotal)}</span><b>${eur(o.total)}</b></div><div><span>${esc(t.ppFee)}</span><b>${x.fee ? `− ${eur(x.fee)}` : '–'}</b></div><div><span>Printify</span><b>${x.costKnown ? `− ${eur(x.pf)}` : esc(t.open)}</b></div>${o.partner ? `<div><span>${esc(partnerWord(lang))} · <a href="/admin/mitra/${esc(o.partner.id)}">${esc(o.partner.code)}</a></span><b>− ${eur(x.share)}</b></div>` : ''}<div class="hl"><span>${esc(t.result)}</span><b>${x.gross ? eur(x.result) : '–'}</b></div></div></section>
<section class="admin-grid three"><div class="admin-card"><h2>${esc(t.customer)}</h2><p>${esc(o.payer?.name || '–')}<br>${esc(o.payer?.email || '')}</p><p class="small">${esc([a.first_name, a.last_name].filter(Boolean).join(' '))}<br>${esc(a.address1 || '')} ${esc(a.address2 || '')}<br>${esc(a.zip || '')} ${esc(a.city || '')}<br>${esc(a.country || o.country)}</p></div>
<div class="admin-card"><h2>${esc(t.payment)}</h2><p>${esc(t.ppOrder)}: <code>${esc(o.paypal?.id || '–')}</code><br>${esc(t.capture)}: <code>${esc(o.paypal?.capture || '–')}</code> (${esc(o.paypal?.captureStatus || '–')})<br>${esc(t.net)}: ${o.paypal?.net ? eur(o.paypal.net) : '–'}</p></div>
<div class="admin-card"><h2>${esc(t.print)}</h2><p>${esc(t.pfOrder)}: ${o.printify?.id ? `<code>${esc(o.printify.id)}</code> (${esc(o.printify.status || '')})${pfLink ? ` · <a href="${esc(pfLink)}" target="_blank" rel="noopener">${esc(t.openPf)}</a>` : ''}` : '–'}</p>
${o.printful?.id ? `<p>${esc(t.pfulOrder)}: <code>${esc(o.printful.id)}</code> (${esc(o.printful.status || '')}) · <a href="https://www.printful.com/dashboard/default/orders?search=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">Printful ↗</a></p>` : ''}
${o.sendError ? `<p class="warn">${esc(t.sendErr)}: ${esc(o.sendError.text)}</p>` : ''}${o.wish ? `<p class="warn">${esc(t.kWish)}: ${esc(o.wish)}</p>` : ''}
${o.status === 'paid' || o.sendError ? `<form method="post"><input type="hidden" name="action" value="fulfil"><p class="small">${esc(fill(t.fSendNote, { who: [...new Set(o.items.map((i) => (i.provider === 'printful' ? 'Printful' : 'Printify')))].join(' + ') }))}</p><button class="btn gold">${esc(t.fSend)}</button></form>` : ''}
${[...(o.printify?.shipments || []), ...(o.printful?.shipments || [])].map((sh) => `<p>${esc((sh.carrier || '').toUpperCase())} <code>${esc(sh.number || '')}</code>${sh.url ? ` <a href="${esc(sh.url)}" target="_blank" rel="noopener">${esc(t.track)}</a>` : ''}</p>`).join('') || `<p class="muted">${esc(t.noShipment)}</p>`}</div></section>
<section class="admin-card"><h2>${esc(t.thItems)}</h2><div class="table-wrap"><table class="admin-table"><thead><tr><th></th><th>${esc(t.thItems)}</th><th>${esc(t.variant)}</th><th>${esc(t.pcs)}</th><th>${esc(t.price)}</th></tr></thead><tbody>${o.items.map((i) => `<tr><td><img src="${esc(i.image)}" alt="" width="56" height="56" loading="lazy"></td><td>${esc(i.name)}</td><td>${esc(i.detail)}</td><td>${i.qty}</td><td>${eur(i.unit * i.qty)}</td></tr>`).join('')}</tbody></table></div></section>
${o.complaint ? `<section class="admin-card"><h2>${esc(t.complaint)}</h2><p>${at(o.complaint.at)} · ${esc(o.complaint.kind)}</p><p>${esc(o.complaint.text)}</p></section>` : ''}
<section class="admin-grid"><div class="admin-card"><h2>${esc(t.history)}</h2><ol class="small">${(o.history || []).map((h) => `<li>${at(h.at)} – ${esc(ST[h.status] || h.status)}${h.note ? ` <span class="muted">(${esc(h.note)})</span>` : ''}</li>`).join('')}</ol></div>
<form class="admin-card" method="post"><h2>${esc(t.notes)}</h2>${(o.notes || []).map((n) => `<p class="small"><b>${at(n.at)}</b> ${esc(n.text)}</p>`).join('')}<label class="field"><span>${esc(t.newNote)}</span><textarea name="note" rows="3" maxlength="2000"></textarea></label><button class="btn ghost">${esc(t.save)}</button></form></section>`;
}
