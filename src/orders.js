// Orders: checkout (PayPal), capture, fulfilment at Printify, webhooks and the cron that repairs anything a webhook or
// a browser missed. Every order is one JSON document in R2 (orders/<id>.json), changed only by compare-and-swap.
import { LANGS, META } from './langs.js';
import { workTitle } from './worktext.js';
import { T as TT } from './i18n.js';
import { rememberCustomer } from './member.js';
import { getJSON, createJSON, update, putJSON } from './store.js';
import { json, sign, verify, orderId, log, readJSON } from './util.js';
import { loadCatalog, loadRates, loadWork, priceOf, bpFor } from './catalog.js';
import { line, placement } from './lines.js';
import { EU, VAT_FALLBACK } from './pricing.js';
import { summary } from './track.js';
import * as paypal from './paypal.js';
import * as printify from './printify.js';
import { printFile } from './print.js';
import * as PF from './printful-shop.js';
import { invoiceOf, refundOf, fileSupplier } from './invoices.js';
import { book, credit, refInfo } from './partner.js';
import { feeEvent, shopCredit } from './brand-partner.js';

const MAX_ITEMS = 10, MAX_QTY = 5;
// One switch for every order that goes to a print shop – sales, and the free canvas of an NFT (owner, 26 and 28 Dec 2026:
// „Klo admin menghidupkan otomatis, seluruh alurnya sampe pembayaran otomatis tp klo manual berarti nunggu admin menerima
// pesanan, ini berlaku di semua prosesnya, hawatir saldo admin di PayPal kosong“): 'manual' (default) waits until the owner
// accepts the order in /admin; 'auto' orders and pays it at once with the owner's payment method at the print shop. Either way
// the buyer's payment is captured at once; nothing is charged at a print shop before the order is sent there. An order that
// waits for the owner, or that a print shop could not charge or refused, keeps a marker await/<id> (the admin notification).
export const MODE_KEY = 'config/fulfil.json';
export const fulfilMode = async (env) => ((await getJSON(env.DATA, MODE_KEY).catch(() => null))?.mode === 'auto' ? 'auto' : 'manual');
const AWAIT = (id) => `await/${id}`;
// `hold`: the owner looks at it first in either mode (a member's wish).
export async function paidNext(env, id, { hold = false } = {}) {
  if (!hold && (await fulfilMode(env)) === 'auto') return fulfil(env, id);
  if (hold) await update(env.DATA, `orders/${id}.json`, (d) => ({ ...d, hold: true }));
  await waitFor(env, id);
  await log(env, 'awaiting-owner', { id });
  return null;
}
const waitFor = (env, id) => createJSON(env.DATA, AWAIT(id), { at: new Date().toISOString() });
export async function awaiting(env) {
  const l = await env.DATA.list({ prefix: 'await/', limit: 200 });
  return l.objects.map((o) => o.key.slice(6));
}
const OPEN = (id) => `open/${id}`;
const site = (env) => (env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
const cdn = (env) => (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
const main = (env) => (env.MAIN_URL || env.SITE_URL || 'https://rubiy.de').replace(/\/$/, ''); // the print shops always fetch from the main address
// Who earns on an order: the owner of the brand shop it was placed in, or the partner whose link brought the buyer.
const earner = (env, ref, items, country) => (env.BRAND ? shopCredit(env, items, country) : credit(env, ref, items, country));
const orderWord = (lang) => TT[lang]?.x?.order || 'Order';

function push(doc, status, note) {
  doc.status = status;
  doc.history = [...(doc.history || []), { at: new Date().toISOString(), status, ...(note ? { note: String(note).slice(0, 300) } : {}) }];
  return doc;
}

// Build the priced items from the cart; throws a short code when something is not orderable.
async function priced(env, cart, country, lang) {
  const [catalog, rates] = await Promise.all([loadCatalog(env), loadRates(env)]);
  if (!catalog || !rates) throw Object.assign(new Error('catalog'), { code: 'CATALOG' });
  if (!Array.isArray(cart) || !cart.length || cart.length > MAX_ITEMS) throw Object.assign(new Error('cart'), { code: 'CART' });
  const items = [];
  for (const c of cart) {
    const work = await loadWork(env, String(c.work || ''));
    if (!work) throw Object.assign(new Error('work'), { code: 'WORK' });
    const qty = Math.max(1, Math.min(MAX_QTY, Number(c.qty) || 1));
    const p = priceOf(env, work, catalog, rates, country, String(c.line), c.variant, lang);
    if (!p) throw Object.assign(new Error('variant'), { code: 'COUNTRY' });
    items.push({
      work: work.id, gallery: work.gallery, token: work.token, title: workTitle(work, lang),
      line: p.offer.key, bp: p.offer.provider === 'printful' ? p.offer.bp : bpFor(line(p.offer.key), work), variant: p.variant.id,
      ...(p.offer.provider === 'printful' ? { provider: 'printful' } : {}), qty, unit: p.variant.price, ship: p.variant.ship,
      name: `${workTitle(work, lang)} – ${p.offer.name}${p.offer.provider === 'printful' ? ' · Printful' : ''}`, detail: p.variant.label,
      days: { make: Number(p.offer.handling?.value) || null, ship: p.offer.delivery || null },
      image: `${cdn(env)}/t/${work.id}.webp`, url: `${site(env)}/werk/${work.id}`,
    });
  }
  return { items, total: Math.round(items.reduce((n, i) => n + i.unit * i.qty, 0) * 100) / 100, rates: rates.date, vatRate: rates.vat?.[country] ?? VAT_FALLBACK[country] ?? null };
}

// POST /api/checkout { cart: [{work, line, variant, qty}], country, lang, ref? } → { id, paypal }; `ref` = a partner's link code
export async function checkout(request, env) {
  if (!paypal.paypalReady(env) || env.BRAND?.demo) return json({ error: 'PAYMENTS_OFF' }, 503);
  const b = await readJSON(request);
  const country = String(b.country || '').toUpperCase();
  const lang = LANGS.includes(b.lang) ? b.lang : 'de';
  if (!EU.includes(country)) return json({ error: 'COUNTRY' }, 422);
  let p;
  try { p = await priced(env, b.cart, country, lang); } catch (e) { return json({ error: e.code || 'CART' }, 422); }
  const id = orderId();
  const partner = await earner(env, b.ref, p.items, country), shop = env.BRAND;
  const doc = push({ id, ...(shop ? { brand: { id: shop.id, slug: shop.slug, name: shop.name } } : {}), lang, country, created: new Date().toISOString(), items: p.items, total: p.total, rates: p.rates, vatRate: p.vatRate, ...(partner ? { partner } : {}), history: [] }, 'created');
  await createJSON(env.DATA, `orders/${id}.json`, doc);
  const k = await sign(env, 'order', id);
  const back = `${site(env)}${lang === 'de' ? '' : `/${lang}`}/bestellung/${id}?k=${k}`;
  let pp;
  try {
    pp = await paypal.createOrder(env, doc, { returnUrl: `${back}&paypal=return`, cancelUrl: `${site(env)}${lang === 'de' ? '' : `/${lang}`}/warenkorb` });
  } catch (e) {
    await log(env, 'paypal-create-failed', { id, error: e.message });
    return json({ error: 'PAYPAL' }, 502);
  }
  await update(env.DATA, `orders/${id}.json`, (d) => ({ ...d, paypal: { id: pp.id, status: pp.status } }));
  await createJSON(env.DATA, `pp/${pp.id}`, { id });
  await putJSON(env.DATA, OPEN(id), { id, at: doc.created });
  return json({ id, paypal: pp.id, total: p.total });
}

async function byPaypal(env, ppId) {
  const m = await getJSON(env.DATA, `pp/${String(ppId).replace(/[^A-Z0-9]/gi, '')}`);
  return m?.id ? { id: m.id, doc: await getJSON(env.DATA, `orders/${m.id}.json`) } : null;
}

// POST /api/checkout/shipping { paypal, country } — the buyer changed the address inside PayPal: re-price for the country.
export async function shippingChange(request, env) {
  const b = await readJSON(request);
  const country = String(b.country || '').toUpperCase();
  const o = await byPaypal(env, b.paypal);
  if (!o?.doc) return json({ error: 'ORDER' }, 404);
  if (o.doc.status !== 'created' || (o.doc.brand?.slug || '') !== (env.BRAND?.slug || '')) return json({ error: 'STATE' }, 409); // priced only by the shop it was placed in
  if (!EU.includes(country)) return json({ error: 'COUNTRY' }, 422);
  if (country === o.doc.country) return json({ ok: true, total: o.doc.total });
  let p;
  try {
    p = await priced(env, o.doc.items.map((i) => ({ work: i.work, line: i.line, variant: i.variant, qty: i.qty })), country, o.doc.lang);
  } catch (e) { return json({ error: e.code === 'COUNTRY' ? 'COUNTRY' : 'CART' }, 422); }
  const partner = o.doc.partner || env.BRAND ? await earner(env, o.doc.partner?.code, p.items, country) : null;
  const next = await update(env.DATA, `orders/${o.id}.json`, (d) => (d.status === 'created' ? { ...d, country, items: p.items, total: p.total, rates: p.rates, vatRate: p.vatRate, ...(partner ? { partner } : {}) } : null));
  await paypal.updateAmount(env, b.paypal, next);
  return json({ ok: true, total: p.total });
}

// Capture a PayPal order (from the browser or a webhook). Idempotent: PayPal-Request-Id = capture-<order id>.
async function captureOrder(env, ppId) {
  const o = await byPaypal(env, ppId);
  if (!o?.doc) return { error: 'ORDER', status: 404 };
  if (['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'].includes(o.doc.status)) return { ok: true, id: o.id };
  const ppo = await paypal.getOrder(env, ppId);
  const unit = ppo.purchase_units?.[0];
  if (unit?.custom_id !== o.id) return { error: 'MISMATCH', status: 409 };
  const country = unit?.shipping?.address?.country_code;
  if (country && country !== o.doc.country) return { error: 'COUNTRY_CHANGED', status: 409 };
  if (Number(unit.amount?.value) !== o.doc.total || unit.amount?.currency_code !== 'EUR') return { error: 'AMOUNT', status: 409 };
  let cap = ppo;
  if (ppo.status !== 'COMPLETED') {
    if (ppo.status !== 'APPROVED') return { error: 'NOT_APPROVED', status: 409 };
    cap = await paypal.capture(env, ppId, o.id);
  }
  const c = cap.purchase_units?.[0]?.payments?.captures?.[0];
  if (cap.status !== 'COMPLETED' || !['COMPLETED', 'PENDING'].includes(c?.status)) {
    await update(env.DATA, `orders/${o.id}.json`, (d) => push(d, 'payment_failed', c?.status || cap.status));
    return { error: 'DECLINED', status: 402 };
  }
  const ship = cap.purchase_units[0].shipping;
  const done = await update(env.DATA, `orders/${o.id}.json`, (d) => (['created', 'payment_failed'].includes(d.status) ? push({
    ...d,
    paypal: { ...d.paypal, status: cap.status, capture: c.id, captureStatus: c.status, fee: c.seller_receivable_breakdown?.paypal_fee?.value, net: c.seller_receivable_breakdown?.net_amount?.value },
    payer: { email: cap.payer?.email_address || '', name: `${cap.payer?.name?.given_name || ''} ${cap.payer?.name?.surname || ''}`.trim() },
    address: printify.addressTo(ship, cap.payer),
  }, c.status === 'PENDING' ? 'payment_pending' : 'paid') : null));
  await log(env, 'paid', { id: o.id, total: o.doc.total, capture: c.id, status: c.status });
  await rememberCustomer(env, o.id).catch(() => null);
  await bookInvoice(env, done);
  await bookPartner(env, done);
  if (c.status === 'COMPLETED') await paidNext(env, o.id).catch((e) => log(env, 'fulfil-error', { id: o.id, error: e.message }));
  return { ok: true, id: o.id };
}

// POST /api/checkout/capture { paypal } → { id, url }
export async function captureRoute(request, env) {
  const b = await readJSON(request);
  let r;
  try { r = await captureOrder(env, String(b.paypal || '')); } catch (e) {
    await log(env, 'capture-error', { paypal: b.paypal, error: e.message, issue: e.issue });
    return json({ error: e.issue === 'INSTRUMENT_DECLINED' ? 'DECLINED' : 'CAPTURE' }, 502);
  }
  if (r.error) return json({ error: r.error }, r.status);
  const doc = await getJSON(env.DATA, `orders/${r.id}.json`);
  const k = await sign(env, 'order', r.id);
  const prefix = doc.lang === 'de' ? '' : `/${doc.lang}`;
  return json({ id: r.id, url: `${prefix}/bestellung/${r.id}?k=${k}` });
}

const masterUrl = async (env, work, sq) => {
  const e = Math.floor(Date.now() / 1000) + 60 * 86400;
  const name = `${work}${sq ? '-sq' : ''}`;
  return `${main(env)}/api/master/${name}.jpg?e=${e}&s=${await sign(env, 'master', name, e)}`;
};

// GET /api/master/<id>[-sq].jpg?e=&s= — the print file for Printify (signed, expiring link to the private bucket)
export async function master(env, name, url) {
  const m = name.match(/^([a-z-]+-\d{2,4})(-sq)?\.jpg$/);
  if (!m || !(await verify(env, 'master', `${m[1]}${m[2] || ''}`, url.searchParams.get('s'), url.searchParams.get('e')))) return new Response('forbidden', { status: 403 });
  const res = await printFile(env, m[1], { square: Boolean(m[2]) });
  if (!res) return new Response('not found', { status: 404 });
  res.headers.set('cache-control', 'private, max-age=3600');
  return res;
}

// Paid → the order at each print shop the buyer chose: Printful items as one Printful order (sent to production at once),
// Printify items as one Printify order (inline print files with exact placement, then sent to production).
export async function fulfil(env, id, fetcher) {
  let out;
  try { out = await place(env, id, fetcher); } catch (e) {
    await waitFor(env, id); // refused: it stays with the owner, with the reason in the order's history
    throw e;
  }
  if (out && !['paid', 'submitting', 'submitted'].includes(out.status)) await env.DATA.delete(AWAIT(id));
  return out;
}
async function place(env, id, fetcher) {
  const key = `orders/${id}.json`;
  const claimed = await update(env.DATA, key, (d) => {
    if (d.status === 'paid' || (d.status === 'submitting' && Date.now() - Date.parse(d.updated || 0) > 10 * 60_000)) return push(d, 'submitting');
    return null;
  });
  if (claimed?.status === 'submitted') return sendOff(env, claimed, fetcher);
  if (claimed?.status !== 'submitting') return claimed;
  let doc = claimed;
  const pfItems = doc.items.map((it, i) => [it, i]).filter(([it]) => it.provider === 'printful');
  const pyItems = doc.items.map((it, i) => [it, i]).filter(([it]) => it.provider !== 'printful');
  if ((pfItems.length && !PF.printfulReady(env)) || (pyItems.length && !printify.printifyReady(env))) return doc;
  const catalog = await loadCatalog(env);

  if (pfItems.length && !doc.printful?.id) {
    const items = [];
    for (const [it, i] of pfItems) {
      const work = await loadWork(env, it.work);
      const p = PF.pfProducts(catalog).find((x) => x.id === it.bp);
      const pos = p && work && PF.pfPosition(p, it.variant, work);
      if (!pos || !p.variants.some((v) => v.id === it.variant)) throw new Error(`item ${i} not in the Printful catalog`);
      items.push({ variant_id: it.variant, quantity: it.qty, external_id: `${id}-${i + 1}`, name: it.name.slice(0, 100), files: [{ type: pos.placement, url: await masterUrl(env, it.work, false), position: pos.position }] });
    }
    let o;
    try {
      o = await PF.createPfOrder(env, doc, items, fetcher);
    } catch (e) {
      await update(env.DATA, key, (d) => push(d, 'paid', `printful: ${e.message}`));
      await log(env, 'printful-create-failed', { id, error: e.message });
      throw e;
    }
    doc = await update(env.DATA, key, (d) => ({ ...d, printful: { id: o.id, status: o.status, cost: o.costs || null, shipments: [] } }));
    await log(env, 'printful-order', { id, printful: o.id, status: o.status });
  }
  if (!pyItems.length) {
    const stuck = PF.PF_STUCK.includes(doc.printful?.status);
    const next = await update(env.DATA, key, (d) => (d.status === 'submitting' ? push(d, stuck ? 'submitted' : 'in_production') : null)) || doc;
    return stuck ? sendOff(env, next, fetcher) : next;
  }

  const shop = await printify.shopId(env, catalog);
  const items = [];
  for (const [it, i] of pyItems) {
    const l = line(it.line);
    const work = await loadWork(env, it.work);
    const v = catalog.lines[`${it.line}:${it.bp}`]?.variants.find((x) => x.id === it.variant);
    if (!l || !work || !v) throw new Error(`item ${i} not in catalog`);
    const src = await masterUrl(env, it.work, l.master === 'sq');
    items.push({
      print_provider_id: l.pp, blueprint_id: it.bp, variant_id: it.variant, quantity: it.qty, external_id: `${id}-${i + 1}`,
      print_areas: { front: placement(l, v, work).map((p) => ({ src, ...p })) },
      ...(l.canvas ? { print_details: { print_on_side: 'mirror' } } : {}),
    });
  }
  let pfo;
  try {
    pfo = await printify.createOrder(env, shop, doc, items, doc.address);
  } catch (e) {
    if (e.status === 409) pfo = await printify.findByExternal(env, shop, id);
    if (!pfo?.id) {
      await update(env.DATA, key, (d) => push(d, 'paid', `printify: ${e.message}`));
      await log(env, 'printify-create-failed', { id, error: e.message });
      throw e;
    }
  }
  await createJSON(env.DATA, `pfo/${pfo.id}`, { id });
  const next = await update(env.DATA, key, (d) => push({ ...d, printify: { id: pfo.id, shop, status: 'on-hold', shipments: [] } }, 'submitted'));
  return sendOff(env, next, fetcher);
}

const costOf = (p) => ({ items: Number(p.total_price) || 0, shipping: Number(p.total_shipping) || 0, tax: Number(p.total_tax) || 0, at: new Date().toISOString() });

// The last step: the print shop starts and charges the owner's payment method there. When it cannot (an empty balance), the
// order stays "submitted" with the reason, waits in /admin and is tried again by the cron until it goes through.
async function sendOff(env, doc, fetcher) {
  const key = `orders/${doc.id}.json`;
  const errors = [];
  let d = doc;
  if (d.printful?.id && PF.PF_STUCK.includes(d.printful.status)) {
    try {
      const o = await PF.confirmPfOrder(env, d.id, fetcher);
      d = await update(env.DATA, key, (x) => ({ ...x, printful: { ...x.printful, status: o.status, cost: o.costs || x.printful.cost || null } })) || d;
      if (PF.PF_STUCK.includes(o.status)) errors.push(`printful: ${o.status}`);
    } catch (e) { errors.push(e.message); }
  }
  if (d.printify?.id) {
    try {
      await printify.sendToProduction(env, d.printify.shop, d.printify.id);
      // Printify bills its print and shipping cost to the shop's payment method in Printify when the order goes to
      // production; we record that cost on the order for the sales report (cents, Printify shop currency).
      const p = await printify.getOrder(env, d.printify.shop, d.printify.id).catch(() => null);
      if (p) d = await update(env.DATA, key, (x) => ({ ...x, printify: { ...x.printify, cost: costOf(p) } })) || d;
    } catch (e) { errors.push(e.message); }
  }
  if (errors.length) {
    const text = errors.join(' · ').slice(0, 300);
    await log(env, 'send-to-production-failed', { id: doc.id, error: text });
    await waitFor(env, doc.id);
    return await update(env.DATA, key, (x) => ({ ...x, sendError: { at: new Date().toISOString(), text } })) || d;
  }
  await env.DATA.delete(AWAIT(doc.id));
  return await update(env.DATA, key, (x) => (x.status === 'submitted' ? push({ ...x, sendError: null }, 'in_production') : null)) || d;
}

async function once(env, ns, eventId) {
  if (!eventId) return true;
  return Boolean(await createJSON(env.DATA, `events/${ns}/${String(eventId).replace(/[^\w.-]/g, '')}`, { at: new Date().toISOString() }));
}

// Money sent back to the buyer. The whole amount ends the order and stops the print shops; a part of it (a discount for a
// damaged frame, say) leaves the order as it is. Either way the buyer gets the matching document from the invoice book.
async function refunded(env, id, r, ev) {
  const back = { id: String(r.id || ev.id), at: r.create_time || ev.create_time || new Date().toISOString(), amount: Number(r.amount?.value) || 0 };
  const d = await update(env.DATA, `orders/${id}.json`, (x) => {
    const before = (x.refunds || []).filter((y) => y.id !== back.id);
    const sofar = before.reduce((n, y) => n + y.amount, 0);
    if (!(back.amount > 0)) back.amount = Math.round((x.total - sofar) * 100) / 100; // a reversal without a figure: all of the rest
    const next = { ...x, refunds: [...before, back] };
    const whole = Math.max(sofar + back.amount, Number(r.seller_payable_breakdown?.total_refunded_amount?.value) || 0) >= x.total - 0.005;
    return push(next, whole ? 'refunded' : x.status, `${ev.event_type} ${back.amount.toFixed(2)} EUR`);
  });
  if (!d) return;
  if (d.status === 'refunded') {
    await env.DATA.delete(AWAIT(id));
    if (d.printify?.id) await printify.cancelOrder(env, d.printify.shop, d.printify.id).catch((e) => log(env, 'printify-cancel-failed', { id, error: e.message }));
    if (d.printful?.id) await PF.cancelPfOrder(env, id).catch((e) => log(env, 'printful-cancel-failed', { id, error: e.message }));
  }
  await refundOf(env, d, back).catch((e) => log(env, 'invoice-error', { id, error: e.message }));
  await bookPartner(env, d);
}

export async function paypalWebhook(request, env) {
  const raw = await request.text();
  let ok = false;
  try { ok = await paypal.verifyWebhook(env, request, raw); } catch (e) { await log(env, 'paypal-webhook-verify-error', { error: e.message }); }
  if (!ok) return new Response('invalid', { status: 400 });
  const ev = JSON.parse(raw);
  if (!(await once(env, 'paypal', ev.id))) return new Response('ok');
  const r = ev.resource || {};
  await log(env, 'paypal-webhook', { type: ev.event_type, resource: r.id });
  try {
    if (await feeEvent(env, ev)) return new Response('ok'); // the fee of a partner's own shop, not an order
    if (ev.event_type === 'CHECKOUT.ORDER.APPROVED') await captureOrder(env, r.id);
    if (ev.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
      const ppId = r.supplementary_data?.related_ids?.order_id;
      if (ppId) await captureOrder(env, ppId);
      const id = r.custom_id || r.invoice_id;
      if (id) {
        const d = await update(env.DATA, `orders/${id}.json`, (x) => (x.status === 'payment_pending' ? push(x, 'paid') : null));
        if (d?.status === 'paid') { await bookInvoice(env, d); await bookPartner(env, d); await paidNext(env, id); }
      }
    }
    if (['PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED', 'PAYMENT.CAPTURE.DENIED'].includes(ev.event_type)) {
      const id = r.custom_id || r.invoice_id;
      if (id && ev.event_type === 'PAYMENT.CAPTURE.DENIED') { await bookPartner(env, await update(env.DATA, `orders/${id}.json`, (x) => push(x, 'payment_failed', ev.event_type))); await env.DATA.delete(AWAIT(id)); }
      else if (id) await refunded(env, id, r, ev);
    }
    if (ev.event_type === 'CUSTOMER.DISPUTE.CREATED') await log(env, 'dispute', { resource: r.dispute_id, reason: r.reason });
  } catch (e) {
    await log(env, 'paypal-webhook-error', { type: ev.event_type, error: e.message });
    return new Response('retry', { status: 500 });
  }
  return new Response('ok');
}

// POST /api/printful/webhook?k=… — Printful says something changed on an order; the Worker reads the order back.
export async function printfulWebhook(request, env) {
  const url = new URL(request.url);
  if (!(await PF.pfHookOk(env, url.searchParams.get('k')))) return new Response('invalid', { status: 400 });
  let ev = {};
  try { ev = JSON.parse(await request.text()); } catch { return new Response('invalid', { status: 400 }); }
  const id = String(ev.data?.order?.external_id || '');
  await log(env, 'printful-webhook', { type: ev.type, order: id });
  if (!/^RB-\d{6}-[A-Z0-9]{6}$/.test(id)) return new Response('ok');
  const d = await getJSON(env.DATA, `orders/${id}.json`);
  if (!d?.printful?.id) return new Response('ok');
  try { await syncPrintful(env, id, !d.printify?.id); } catch (e) { await log(env, 'printful-webhook-error', { id, error: e.message }); return new Response('retry', { status: 500 }); }
  return new Response('ok');
}

const PF_STATUS = { 'on-hold': 'submitted', 'sending-to-production': 'in_production', 'in-production': 'in_production', fulfilled: 'shipped', 'partially-fulfilled': 'shipped', canceled: 'cancelled', 'has-issues': 'in_production' };

export async function printifyWebhook(request, env) {
  const raw = await request.text();
  if (!(await printify.verifyWebhook(env, request, raw))) return new Response('invalid', { status: 400 });
  const ev = JSON.parse(raw);
  if (!(await once(env, 'printify', ev.id))) return new Response('ok');
  const pfId = ev.resource?.id;
  const map = pfId && (await getJSON(env.DATA, `pfo/${pfId}`));
  await log(env, 'printify-webhook', { type: ev.type, order: map?.id, printify: pfId });
  if (!map?.id) return new Response('ok');
  const data = ev.resource?.data || {};
  const doc = await update(env.DATA, `orders/${map.id}.json`, (d) => {
    const p = { ...(d.printify || {}), shipments: [...(d.printify?.shipments || [])] };
    let status = d.status;
    if (ev.type === 'order:updated' && data.status) { p.status = data.status; status = PF_STATUS[data.status] || status; }
    if (ev.type === 'order:sent-to-production') status = 'in_production';
    if (ev.type === 'order:shipment:created') {
      p.shipments.push({ carrier: data.carrier?.code, number: data.carrier?.tracking_number, url: data.carrier?.tracking_url, at: data.shipped_at });
      status = 'shipped';
    }
    if (ev.type === 'order:shipment:delivered') status = 'delivered';
    if (['refunded'].includes(d.status)) status = d.status;
    const next = { ...d, printify: p };
    return status !== d.status ? push(next, status) : next;
  });
  if (ev.type === 'order:shipment:created' && doc?.paypal?.capture && data.carrier?.tracking_number) {
    await paypal.addTracking(env, doc.paypal.id, doc.paypal.capture, data.carrier.tracking_number, data.carrier.code).catch((e) => log(env, 'paypal-tracking-failed', { id: map.id, error: e.message }));
  }
  if (['delivered', 'cancelled', 'refunded'].includes(doc?.status)) await env.DATA.delete(OPEN(map.id));
  return new Response('ok');
}

// The Printful part of an order: status and parcels. `own` = the order has no Printify part, so Printful sets its status.
async function syncPrintful(env, id, own = true, fetcher) {
  const o = await PF.getPfOrder(env, id, fetcher);
  const shipments = PF.pfShipments(o);
  const before = await getJSON(env.DATA, `orders/${id}.json`);
  const known = new Set((before?.printful?.shipments || []).map((x) => x.number));
  for (const sh of shipments.filter((x) => x.number && !known.has(x.number))) {
    if (before?.paypal?.capture) await paypal.addTracking(env, before.paypal.id, before.paypal.capture, sh.number, sh.carrier).catch((e) => log(env, 'paypal-tracking-failed', { id, error: e.message }));
  }
  return update(env.DATA, `orders/${id}.json`, (x) => {
    const next = { ...x, printful: { ...x.printful, status: o.status, cost: o.costs || x.printful?.cost || null, shipments: shipments.length ? shipments : x.printful?.shipments || [] } };
    const status = own ? PF.PFUL_STATUS[o.status] || x.status : x.status;
    return status !== x.status && !['refunded', 'delivered'].includes(x.status) ? push(next, status) : next;
  });
}

// ---------- Cron: repair what a browser or webhook missed ----------
// The two invoice books of an order (src/invoices.js). An error never stops an order: the cron comes back to it.
const bookInvoice = (env, d) => invoiceOf(env, d).catch((e) => log(env, 'invoice-error', { id: d?.id, error: e.message }));
const bookPartner = (env, d) => (d?.partner ? book(env, d).catch((e) => log(env, 'partner-error', { id: d.id, error: e.message })) : null);
export async function books(env, d, now = false) {
  await bookInvoice(env, d);
  await bookPartner(env, d);
  for (const back of d.refunds || []) await refundOf(env, d, back).catch((e) => log(env, 'invoice-error', { id: d.id, error: e.message }));
  if (d.printify?.id || d.printful?.id) await fileSupplier(env, d, Number((await loadRates(env))?.usd) || 0, { now }).catch((e) => log(env, 'supplier-error', { id: d.id, error: e.message }));
}

export async function sync(env, { hourly = true } = {}) {
  const list = await env.DATA.list({ prefix: 'open/', limit: 200 });
  for (const o of list.objects) {
    const id = o.key.slice(5);
    const d = await getJSON(env.DATA, `orders/${id}.json`);
    if (!d) { await env.DATA.delete(o.key); continue; }
    const age = Date.now() - Date.parse(d.updated || d.created);
    try {
      const closed = ['delivered', 'cancelled', 'refunded'].includes(d.status);
      if (closed || (hourly && PAID.includes(d.status))) await books(env, d, closed);
      if (d.status === 'created') {
        if (age > 3 * 86400_000) { await env.DATA.delete(o.key); continue; }
        if (d.paypal?.id && age > 5 * 60_000) {
          const ppo = await paypal.getOrder(env, d.paypal.id).catch(() => null);
          if (['APPROVED', 'COMPLETED'].includes(ppo?.status)) await captureOrder(env, d.paypal.id);
        }
      } else if (d.status === 'paid' || d.status === 'submitting') {
        // a send the owner (or the automatic path) started is finished; a paid order waits for the owner in manual mode
        if (age > 2 * 60_000 && (d.status === 'submitting' || (!d.hold && (await fulfilMode(env)) === 'auto'))) await fulfil(env, id);
        else if (d.status === 'paid') await waitFor(env, id);
      } else if (d.status === 'submitted') {
        if (!d.sendError || Date.now() - Date.parse(d.sendError.at) > 55 * 60_000) await sendOff(env, d); // the balance may be there now
      } else if (['in_production', 'shipped'].includes(d.status) && age > 6 * 3600_000 && d.printful?.id && !d.printify?.id) {
        await syncPrintful(env, id);
      } else if (['in_production', 'shipped'].includes(d.status) && age > 6 * 3600_000 && d.printify?.id) {
        if (d.printful?.id) await syncPrintful(env, id, false).catch(() => null);
        const p = await printify.getOrder(env, d.printify.shop, d.printify.id);
        await update(env.DATA, `orders/${id}.json`, (x) => {
          const shipments = (p.shipments || []).map((s) => ({ carrier: s.carrier, number: s.number, url: s.url, at: s.shipped_at || s.delivered_at }));
          const status = p.status === 'fulfilled' ? (p.shipments?.every((s) => s.delivered_at) ? 'delivered' : 'shipped') : PF_STATUS[p.status] || x.status;
          const next = { ...x, printify: { ...x.printify, status: p.status, cost: costOf(p), shipments: shipments.length ? shipments : x.printify.shipments } };
          return status !== x.status ? push(next, status) : next;
        });
      } else if (['delivered', 'cancelled', 'refunded', 'payment_failed'].includes(d.status)) {
        await env.DATA.delete(o.key);
      }
    } catch (e) {
      await log(env, 'sync-error', { id, error: e.message });
    }
  }
}

// Public view of an order (token required).
export async function view(env, id, k) {
  if (!/^RB-\d{6}-[A-Z0-9]{6}$/.test(id) || !(await verify(env, 'order', id, k))) return null;
  return getJSON(env.DATA, `orders/${id}.json`);
}

// POST /api/track { id, email } or { id, k } → the order's tracking (Shopee style) for the chat and the status page.
// A wrong number and a wrong e-mail give the same answer, so order numbers cannot be probed.
export async function track(request, env) {
  const b = await readJSON(request, 2000);
  const id = String(b.id || '').trim().toUpperCase();
  if (!/^RB-\d{6}-[A-Z0-9]{6}$/.test(id)) return json({ error: 'INPUT' }, 400);
  const d = await getJSON(env.DATA, `orders/${id}.json`);
  const email = String(b.email || '').trim().toLowerCase();
  const ok = d && ((b.k && (await verify(env, 'order', id, String(b.k)))) || (email && [d.payer?.email, d.address?.email].some((x) => x && x.toLowerCase() === email)));
  if (!ok) return json({ error: 'NOT_FOUND' }, 404);
  const prefix = d.lang === 'de' ? '' : `/${d.lang}`;
  return json({ ...summary(d), url: `${prefix}/bestellung/${id}?k=${await sign(env, 'order', id)}` });
}

// POST /api/bestellung/suche { id, email } → link with token (order number + the PayPal/shipping e-mail)
export async function lookup(request, env) {
  const b = await readJSON(request);
  const id = String(b.id || '').trim().toUpperCase();
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^RB-\d{6}-[A-Z0-9]{6}$/.test(id) || !email) return json({ error: 'INPUT' }, 400);
  const d = await getJSON(env.DATA, `orders/${id}.json`);
  const ok = d && [d.payer?.email, d.address?.email].some((x) => x && x.toLowerCase() === email);
  if (!ok) return json({ error: 'NOT_FOUND' }, 404);
  const prefix = d.lang === 'de' ? '' : `/${d.lang}`;
  return json({ url: `${prefix}/bestellung/${id}?k=${await sign(env, 'order', id)}` });
}

// POST /api/quote { cart, country, lang } → current prices of the cart for one country (nothing is stored).
export async function quoteCart(request, env) {
  const b = await readJSON(request);
  const country = String(b.country || '').toUpperCase();
  const lang = LANGS.includes(b.lang) ? b.lang : 'de';
  if (!EU.includes(country)) return json({ error: 'COUNTRY' }, 422);
  if (!Array.isArray(b.cart) || b.cart.length > MAX_ITEMS) return json({ error: 'CART' }, 422);
  const items = [];
  for (const c of b.cart) {
    try {
      const p = await priced(env, [c], country, lang);
      items.push({ ok: true, ...p.items[0] });
    } catch (e) {
      if (e.code === 'CATALOG') return json({ error: 'CATALOG' }, 503);
      items.push({ ok: false, error: e.code || 'CART', work: c.work, line: c.line, variant: c.variant });
    }
  }
  const ok = items.filter((i) => i.ok);
  const total = Math.round(ok.reduce((n, i) => n + i.unit * i.qty, 0) * 100) / 100;
  const shipping = Math.round(ok.reduce((n, i) => n + (i.ship || 0) * i.qty, 0) * 100) / 100;
  const who = env.BRAND ? null : await refInfo(env, b.ref, lang); // only the code and two words for the basket, never what the partner earns
  return json({ ...(who ? { partner: { code: who.code, by: who.by, drop: who.drop } } : {}), country, items, total, shipping, products: Math.round((total - shipping) * 100) / 100, payable: items.length > 0 && items.every((i) => i.ok) });
}

// POST /api/widerruf { name, order, email, scope, note, lang } – the withdrawal function (§ 356a BGB): every declaration
// is stored with its time of receipt; the acknowledgement is shown at once and can be saved by the consumer.
export async function withdraw(request, env, impressum) {
  const b = await readJSON(request, 5000);
  const name = String(b.name || '').trim().slice(0, 120);
  const order = String(b.order || '').trim().toUpperCase().slice(0, 40);
  const email = String(b.email || '').trim().slice(0, 160);
  const scope = b.scope === 'part' ? 'part' : 'all';
  const note = String(b.note || '').trim().slice(0, 600);
  const lang = LANGS.includes(b.lang) ? b.lang : 'de';
  if (!name || !order || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'INPUT' }, 400);
  const at = new Date();
  const when = at.toLocaleString(META[lang].intl, { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'medium' });
  const doc0 = /^RB-\d{6}-[A-Z0-9]{6}$/.test(order) ? await getJSON(env.DATA, `orders/${order}.json`) : null;
  const matched = Boolean(doc0);
  const trader = [impressum?.operator || 'Rubiy', impressum?.street, [impressum?.zip, impressum?.city].filter(Boolean).join(' '), impressum?.country].filter(Boolean).join(', ');
  const L = TT[lang].x.receipt;
  const receipt = `${L[0]}\n\n${L[1]} ${when} (Europe/Berlin).\n${L[2]}: ${order}\n${L[3]}: ${name} <${email}>\n${L[4]}: ${scope === 'part' ? `${L[6]} – ${note}` : L[5]}\n${L[7]}: ${trader}\nrubiy.de`;
  const rnd = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
  await createJSON(env.DATA, `withdrawals/${at.toISOString()}-${rnd}.json`, { at: at.toISOString(), name, order, email, scope, note, lang, matched, receipt });
  if (matched) await bookPartner(env, await update(env.DATA, `orders/${order}.json`, (d) => ({ ...d, withdrawal: { at: at.toISOString(), scope, note }, history: [...(d.history || []), { at: at.toISOString(), status: d.status, note: `withdrawal received (${scope})` }] })));
  await log(env, 'withdrawal', { order, matched, scope });
  return json({ ok: true, at: at.toISOString(), when, receipt });
}

export const orderTitle = (lang) => orderWord(lang);
export { captureOrder };
export const PAID = ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'];
