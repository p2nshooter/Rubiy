// A partner's own brand shop, from the application to the sale (the shop itself: src/brand.js). Everything about it is kept in the
// partner's document under `shop`:
//   requested → approved (the owner said yes) → active (the fee is paid) ⇄ closed; or rejected
// Name, logo, colour and texts show only after the owner has seen them (`next` waits, `look` is live); the price factor and the
// open/closed switch belong to the partner and count at once. The fee is a one-time PayPal payment in US dollars.
//
// What a sale is worth to the partner: the package's share of the product price on the main shop, cut to 5% steps where a
// product cannot carry it, plus everything the partner's own price brings on top (less PayPal and VAT). The shop itself always
// keeps at least `floor` of its product price after the print shop, VAT, shipping and PayPal.
import { LANGS } from './langs.js';
import { createJSON, getJSON, putJSON, remember, update } from './store.js';
import { enc, hex, json, log, readJSON } from './util.js';
import * as paypal from './paypal.js';
import { loadCatalog, loadRates, quoteOf } from './catalog.js';
import { leftOver } from './pricing.js';
import { feeInvoice } from './invoices.js';
import { partnerConfig } from './partner-config.js';
import { cents, clean, docKey, down, getPartner, notice, register, slugKey, whoIs } from './partner.js';
import { COLOR, NAME, SLUG, TAKEN, brandOf } from './brand.js';

export const PACKAGES = { studio: 'Studio', maison: 'Maison' };
const site = (env) => (env.MAIN_URL || env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
const step = (x) => Math.max(0, Math.floor((x + 1e-9) * 20) / 20); // 5% steps: the partner sees a round share, not our costs
/** Fee and highest share of a partner's shop: the owner's own terms for this partner, else those of the package. */
export const termsOf = (shop, cfg) => ({ fee: shop?.fee ?? cfg.shop.packages[shop?.pkg]?.fee, share: shop?.share ?? cfg.shop.packages[shop?.pkg]?.share });

// ---------- What a sale is worth ----------
export function shopProfit(env, items, { catalog, rates, country, share, floor, vatDue }) {
  const plain = { ...env, BRAND: null };
  let base = 0, amount = 0, least = 1;
  for (const it of items) {
    const q = quoteOf(env, catalog, rates, country, it.line, it.bp, it.variant), q0 = quoteOf(plain, catalog, rates, country, it.line, it.bp, it.variant);
    if (!q || !q0) continue;
    const s = step(Math.min(share, leftOver(q0, vatDue) / q0.item - floor));
    base += q.item * it.qty;
    amount += (s * q0.item + Math.max(0, leftOver(q, vatDue) - leftOver(q0, vatDue))) * it.qty;
    least = Math.min(least, s);
  }
  return { base: cents(base), amount: down(amount), share: least };
}
/** The partner part of a new order in a brand shop. Never stops an order: without it the cron and the owner still see the sale. */
export async function shopCredit(env, items, country) {
  const b = env.BRAND;
  if (!b?.id) return null;
  try {
    const [cfg, catalog, rates, imp] = await Promise.all([partnerConfig(env), loadCatalog(env), loadRates(env), getJSON(env.DATA, 'config/impressum.json')]);
    const r = shopProfit(env, items, { catalog, rates, country, share: b.share, floor: cfg.floor, vatDue: imp?.taxMode === 'vat' });
    return { id: b.id, code: b.slug, kind: 'shop', rate: r.share, base: r.base, amount: r.amount };
  } catch (e) { await log(env, 'partner-credit-error', { error: e.message }); return null; }
}

// ---------- The public side of a shop ----------
/** Writes what the shop's pages need. A shop that was never paid has no public side at all. */
export async function publish(env, p) {
  const s = p?.shop;
  if (!s?.paid) return null;
  const cfg = await partnerConfig(env), doc = {
    id: p.id, slug: s.slug, name: s.name, tagline: s.look?.tagline || '', about: s.look?.about || '', color: s.look?.color || '', logo: s.look?.logo || '',
    k: Math.min(cfg.shop.markup, Math.max(1, s.k || 1)), share: termsOf(s, cfg).share, open: s.state === 'active' && p.status === 'active' && s.on !== false,
  };
  await putJSON(env.DATA, `brand/${s.slug}.json`, doc);
  remember(`brand/${s.slug}.json`, doc);
  return doc;
}
const change = async (env, pid, fn) => {
  const at = new Date().toISOString();
  let what = null;
  const p = await update(env.DATA, docKey(pid), (d) => { if (!d.shop) return null; const w = fn(d.shop, d, at); if (!w) return null; what = w; if (typeof w === 'string') d.history = [...(d.history || []), { at, what: `shop: ${w}` }].slice(-50); return d; });
  if (!what) return null;
  await notice(env, p);
  await publish(env, p);
  return p;
};

// ---------- Applying ----------
function wanted(b) {
  const s = { state: 'requested', at: new Date().toISOString(), pkg: PACKAGES[b.pkg] ? b.pkg : '', name: clean(b.brand, 41), slug: clean(b.slug, 40).toLowerCase(), street: clean(b.street, 120), zip: clean(b.zip, 20), city: clean(b.city, 80), vat: clean(b.vat, 30), k: 1, on: true };
  if (!NAME.test(s.name) || /rubiy/i.test(s.name)) return { error: 'BRAND' };
  if (!SLUG.test(s.slug) || s.slug.includes('--') || TAKEN.includes(s.slug) || s.slug.includes('rubiy')) return { error: 'SLUG' };
  return s.pkg && s.street && s.zip && s.city ? { shop: s } : { error: 'INPUT' };
}
// POST /api/partner/toko/daftar – a new partner with a shop, or a shop for a partner who is signed in
async function apply(request, env) {
  const b = await readJSON(request, 6000), w = b.fax ? {} : wanted(b);
  if (w.error) return json({ error: w.error }, 422);
  const p = await whoIs(request, env);
  if (!p) return register(request, env, b, w.shop || null);
  if (!(await partnerConfig(env)).shop.open) return json({ error: 'CLOSED' }, 403);
  if (p.status === 'blocked' || (p.shop && p.shop.state !== 'rejected')) return json({ error: 'STATE' }, 409);
  if (b.agree !== true) return json({ error: 'TERMS' }, 422);
  const have = await getJSON(env.DATA, slugKey(w.shop.slug));
  if (have ? have.id !== p.id : !(await createJSON(env.DATA, slugKey(w.shop.slug), { id: p.id }))) return json({ error: 'SLUG' }, 409);
  const d = await update(env.DATA, docKey(p.id), (x) => ({ ...x, shop: w.shop, history: [...(x.history || []), { at: w.shop.at, what: 'shop: applied' }].slice(-50) }));
  await notice(env, d);
  await log(env, 'shop-applied', { pid: p.id });
  return json({ ok: true });
}

// ---------- The fee ----------
// POST /api/partner/toko/bayar → { url }: PayPal's own page; the partner comes back to /partner/konto?bayar=1&token=…
async function pay(request, env) {
  const p = await whoIs(request, env), b = await readJSON(request, 200), cfg = await partnerConfig(env);
  if (!p) return json({ error: 'AUTH' }, 401);
  if (p.shop?.state !== 'approved') return json({ error: 'STATE' }, 409);
  if (!paypal.paypalReady(env)) return json({ error: 'SERVER' }, 503);
  const { fee } = termsOf(p.shop, cfg), lang = LANGS.includes(b.lang) ? b.lang : 'en', back = `${site(env)}${lang === 'de' ? '' : `/${lang}`}/partner/konto`;
  const o = await paypal.createFee(env, { ref: `WL-${p.id}`, usd: fee, text: `Rubiy white label ${PACKAGES[p.shop.pkg]} – ${p.shop.name}`, lang, returnUrl: `${back}?bayar=1`, cancelUrl: `${back}#toko` });
  const url = o.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href || '';
  if (!/^https:\/\/www\.(?:sandbox\.)?paypal\.com\//.test(url)) throw new Error('paypal: no payment page');
  await update(env.DATA, docKey(p.id), (d) => ({ ...d, shop: { ...d.shop, pay: { id: o.id, usd: fee, at: new Date().toISOString() } } }));
  return json({ ok: true, url });
}
/** Books the fee and opens the shop. Safe to call again: from the return page, from PayPal's webhook, or by the owner's hand. */
export async function feePaid(env, pid, { usd, capture, by }) {
  const p = await change(env, pid, (s, d, at) => {
    if (s.paid || !['approved', 'closed'].includes(s.state)) return null;
    Object.assign(s, { paid: { usd, capture, at, by }, state: 'active', pay: undefined });
    return `fee paid (${by})`;
  });
  if (p) { await feeInvoice(env, p); await log(env, 'shop-paid', { pid }); }
  return p;
}
/** The partner is back from PayPal, or PayPal says the payment was approved. Answers 'paid', 'wait' or 'open'. */
export async function captureFee(env, pid, token) {
  const p = await getPartner(env, pid), want = p?.shop?.pay;
  if (p?.shop?.paid) return 'paid';
  if (!want || want.id !== token) return 'open';
  let o = await paypal.getOrder(env, token);
  const u = o.purchase_units?.[0];
  if (u?.custom_id !== `WL-${pid}` || u.amount?.currency_code !== 'USD' || Number(u.amount?.value) !== want.usd) return 'open';
  if (o.status === 'APPROVED') o = await paypal.capture(env, token, `fee-${token}`);
  const c = o.purchase_units?.[0]?.payments?.captures?.[0];
  if (c?.status === 'COMPLETED') { await feePaid(env, pid, { usd: want.usd, capture: c.id, by: 'PayPal' }); return 'paid'; }
  return c?.status === 'PENDING' ? 'wait' : 'open';
}
/** PayPal's webhook events about a fee (custom id WL-<partner>). False when the event is not about one. */
export async function feeEvent(env, ev) {
  const r = ev.resource || {}, pid = String(r.custom_id || r.purchase_units?.[0]?.custom_id || '').match(/^WL-(P[2-9A-HJ-NP-Z]{8})$/)?.[1];
  if (!pid) return false;
  if (ev.event_type === 'CHECKOUT.ORDER.APPROVED') await captureFee(env, pid, r.id);
  if (ev.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
    const p = await getPartner(env, pid);
    if (p?.shop?.pay && r.amount?.currency_code === 'USD' && Number(r.amount.value) === p.shop.pay.usd) await feePaid(env, pid, { usd: p.shop.pay.usd, capture: r.id, by: 'PayPal' });
  }
  if (['PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED'].includes(ev.event_type)) {
    const p = await getPartner(env, pid), whole = !r.amount?.value || Number(r.amount.value) >= (p?.shop?.paid?.usd || Infinity) - 0.005;
    if (whole && p?.shop?.paid && !p.shop.paid.back) {
      const d = await change(env, pid, (s, x, at) => { s.paid.back = { at, id: r.id }; s.state = 'closed'; return 'fee refunded'; });
      if (d) await feeInvoice(env, d, d.shop.paid.back);
    }
  }
  return true;
}

// ---------- What the partner sets ----------
// POST /api/partner/toko { tagline, about, color, logo, markup, on }
async function save(request, env) {
  const p = await whoIs(request, env);
  if (!p) return json({ error: 'AUTH' }, 401);
  if (!['approved', 'active'].includes(p.shop?.state)) return json({ error: 'STATE' }, 409);
  const b = await readJSON(request, 12_000), cfg = await partnerConfig(env), s = p.shop;
  if ('markup' in b || 'on' in b) {
    const m = Number(b.markup);
    if (!(m >= 0 && 1 + m / 100 <= cfg.shop.markup + 1e-9)) return json({ error: 'INPUT' }, 422);
    await change(env, p.id, (x) => { x.k = Math.round((1 + m / 100) * 1000) / 1000; x.on = b.on !== false; return true; });
    return json({ ok: true });
  }
  const about = String(b.about || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, 3000);
  const next = { tagline: clean(b.tagline, 80), about, color: COLOR.test(b.color || '') ? b.color.toLowerCase() : '', logo: String(b.logo || '') };
  if (next.logo && !next.logo.startsWith(`brand/${s.slug}-`)) return json({ error: 'LOGO' }, 422);
  const same = JSON.stringify(next) === JSON.stringify({ tagline: '', about: '', color: '', logo: '', ...s.look });
  await change(env, p.id, (x, d, at) => { x.next = same ? undefined : { ...next, at }; return true; });
  return json({ ok: true, wait: !same });
}
const KIND = (u) => (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47 ? ['png', 'image/png'] : u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff ? ['jpg', 'image/jpeg'] : String.fromCharCode(...u.slice(0, 4), ...u.slice(8, 12)) === 'RIFFWEBP' ? ['webp', 'image/webp'] : null);
// POST /api/partner/toko/logo – the picture itself (made small in the browser). It is public only as an address nobody links yet.
async function logo(request, env) {
  const p = await whoIs(request, env);
  if (!p) return json({ error: 'AUTH' }, 401);
  if (!['approved', 'active'].includes(p.shop?.state) || (p.shop.logos || 0) >= 60) return json({ error: 'STATE' }, 409);
  if (Number(request.headers.get('content-length')) > 400_000) return json({ error: 'LOGO' }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer()), kind = bytes.length > 60 && bytes.length <= 400_000 && KIND(bytes);
  if (!kind) return json({ error: 'LOGO' }, 422);
  const key = `brand/${p.shop.slug}-${hex(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 12)}.${kind[0]}`;
  await env.ART.put(key, bytes, { httpMetadata: { contentType: kind[1], cacheControl: 'public, max-age=31536000, immutable' } });
  await update(env.DATA, docKey(p.id), (d) => ({ ...d, shop: { ...d.shop, logos: (d.shop.logos || 0) + 1 } }));
  return json({ ok: true, logo: key });
}
export async function shopApi(request, env, path) {
  if (path === '/api/partner/toko/daftar') return apply(request, env);
  if (path === '/api/partner/toko/bayar') return pay(request, env);
  if (path === '/api/partner/toko/logo') return logo(request, env);
  if (path === '/api/partner/toko') return save(request, env);
  return json({ error: 'NOT_FOUND' }, 404);
}

// ---------- The owner's decisions (/admin/mitra/<partner>) ----------
export async function shopAction(env, pid, action, form) {
  const num = (k) => { const s = String(form.get(k) ?? '').trim().replace(',', '.'); return s === '' ? undefined : Number(s); };
  if (action === 'shop-approve') return Boolean(await change(env, pid, (s, d) => { if (!['requested', 'rejected'].includes(s.state)) return null; s.state = 'approved'; if (d.status === 'pending' || d.status === 'rejected') d.status = 'active'; return 'approved'; }));
  if (action === 'shop-reject') return Boolean(await change(env, pid, (s) => { if (!['requested', 'approved'].includes(s.state) || s.paid) return null; s.state = 'rejected'; return 'rejected'; }));
  if (action === 'shop-paid') {
    const usd = num('usd'), tx = clean(form.get('tx'), 40);
    return usd > 0 && usd <= 100_000 && tx ? Boolean(await feePaid(env, pid, { usd, capture: tx, by: 'admin' })) : false;
  }
  if (action === 'shop-look') return Boolean(await change(env, pid, (s) => { if (!s.next) return null; const { at, ...look } = s.next; s.look = look; s.next = undefined; return 'look approved'; }));
  if (action === 'shop-look-no') return Boolean(await change(env, pid, (s) => { if (!s.next) return null; s.next = undefined; return 'look declined'; }));
  if (action === 'shop-close') return Boolean(await change(env, pid, (s) => { if (s.state !== 'active') return null; s.state = 'closed'; return 'closed'; }));
  if (action === 'shop-open') return Boolean(await change(env, pid, (s) => { if (s.state !== 'closed' || !s.paid) return null; s.state = 'active'; return 'opened'; }));
  if (action === 'shop-edit') {
    const name = clean(form.get('name'), 41), share = num('share'), fee = num('fee');
    if (!NAME.test(name) || (share !== undefined && !(share >= 0 && share <= 90)) || (fee !== undefined && !(fee >= 1 && fee <= 100_000))) return false;
    return Boolean(await change(env, pid, (s) => { s.name = name; s.share = share === undefined ? undefined : share / 100; s.fee = fee; return 'terms changed'; }));
  }
  return false;
}
export { brandOf };
