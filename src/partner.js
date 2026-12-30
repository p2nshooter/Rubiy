// The partner programme (owner, 28 and 29 Dec 2026): who the partners are, how a sale is credited to one, what they earn and
// what was paid out. Everything is in R2 (never D1):
//
//   partners/p/<pid>.json        the partner: name, code, payout address, state (pending, active, blocked, rejected)
//   partners/email/<hash>.json   which partner an e-mail address belongs to   } created once,
//   partners/code/<CODE>.json    which partner a link code belongs to         } so neither is ever given twice
//   partners/new/<pid>           an application that waits for the owner (the number in the admin menu)
//   ledger/<pid>.json            every credited order and every payout of one partner in one document, changed only by
//                                compare-and-swap, so a commission can never be paid out twice
//   partners/shop/<slug>.json    which partner a brand shop's address belongs to (src/brand-partner.js)
//   clicks/<pid>/<yyyy-mm>.json  visits through the link, counted per day; no address, no browser, no person
//
// Through a partner's link the buyer always buys from rubiy.de at the normal price; a partner's own brand shop (white label) has
// its own address and prices and uses the same ledger. Money leaves the shop only when the owner sends it with PayPal and
// then records it in /admin/mitra. NFT sales happen on the chain and never carry a partner.
import { LANGS } from './langs.js';
import { getJSON, createJSON, update } from './store.js';
import { hmac, json, log, readJSON, same, sign, verify } from './util.js';
import * as A from './auth.js';
import { loadCatalog, loadRates, quoteOf } from './catalog.js';
import { leftOver } from './pricing.js';
import { nextNumber } from './dokumen.js';
import { partnerConfig } from './partner-config.js';
import { pt, fill, TERMS_VERSION } from './partner-text.js';

const COOKIE = 'rb_mitra', DAY = 86400_000;
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const rand = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALPHA[b % ALPHA.length]).join('');
export const PID = /^P[2-9A-HJ-NP-Z]{8}$/;
const CODE = /^[A-Z0-9]{4,16}$/;
const MAIL = /^[^@\s<>"',;]+@[^@\s<>"',;]+\.[^@\s<>"',;]{2,}$/;
const KEY = /^[0-9a-f]{64}$/;
const RESERVED = ['RUBIY', 'ADMIN', 'SUPPORT', 'PAYPAL', 'PRINTIFY', 'PRINTFUL', 'TEST', 'NULL', 'NONE', 'UNDEFINED'];

export const docKey = (pid) => `partners/p/${pid}.json`;
const codeKey = (code) => `partners/code/${code}.json`;
export const slugKey = (slug) => `partners/shop/${slug}.json`;
const newKey = (pid) => `partners/new/${pid}`;
const ledgerKey = (pid) => `ledger/${pid}.json`;
const mailKey = async (env, email) => `partners/email/${(await hmac(env.SIGNING_KEY, `partner-email|${email}`)).slice(0, 40)}.json`;

export const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
export const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const mail = (v) => clean(v, 160).toLowerCase();
const webOf = (v) => { const s = clean(v, 200); if (!s) return ''; try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return /\./.test(u.hostname) ? u.href.slice(0, 200) : ''; } catch { return ''; } };
export const cents = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const down = (n) => Math.floor(Math.round(n * 1e6) / 1e4) / 100; // to the cent, never above the exact figure

export const getPartner = (env, pid) => (PID.test(pid) ? getJSON(env.DATA, docKey(pid)) : null);
export const ledgerOf = async (env, pid) => (await getJSON(env.DATA, ledgerKey(pid))) || { v: 1, entries: {}, payouts: [] };
/** The active partner behind a link code, or null. */
export async function byCode(env, raw) {
  const code = cleanCode(raw);
  if (!CODE.test(code)) return null;
  const p = await getJSON(env.DATA, codeKey(code));
  const doc = p?.id ? await getPartner(env, p.id) : null;
  return doc?.status === 'active' ? doc : null;
}
export async function waiting(env) { return (await env.DATA.list({ prefix: 'partners/new/', limit: 100 })).objects.length; }
export async function allPartners(env, max = 400) {
  const keys = [];
  let cursor;
  do { const l = await env.DATA.list({ prefix: 'partners/p/', limit: 1000, cursor }); keys.push(...l.objects.map((o) => o.key)); cursor = l.truncated ? l.cursor : undefined; } while (cursor && keys.length < max);
  const out = [];
  for (let i = 0; i < Math.min(keys.length, max); i += 50) out.push(...(await Promise.all(keys.slice(i, i + 50).map((k) => getJSON(env.DATA, k)))));
  return out.filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1));
}

// ---------- What a sale is worth to a partner ----------
export const rateOf = (partner, cfg) => (Number.isFinite(partner?.rate) ? partner.rate : cfg.affiliate.rate);
/**
 * Commission on the product price of every printed item (shipping never counts). It is held back where it would leave the shop
 * less than `floor` of the product price after the print shop, VAT, shipping and PayPal: an order never goes below its cost.
 */
export function commission(env, items, { catalog, rates, country, rate, floor, vatDue }) {
  let base = 0, amount = 0;
  for (const it of items) {
    const price = cents(it.unit - it.ship);
    const q = quoteOf(env, catalog, rates, country, it.line, it.bp, it.variant);
    const room = q ? Math.max(0, leftOver(q, vatDue) - floor * price) : 0;
    base += price * it.qty;
    amount += Math.min(price * rate, room) * it.qty;
  }
  return { base: cents(base), amount: down(amount) };
}
/** The partner part of a new order: who sent the buyer and what it is worth. Null without a valid code. Never stops an order. */
export async function credit(env, ref, items, country) {
  if (!ref) return null;
  try {
    const p = await byCode(env, ref);
    if (!p) return null;
    const [cfg, catalog, rates, imp] = await Promise.all([partnerConfig(env), loadCatalog(env), loadRates(env), getJSON(env.DATA, 'config/impressum.json')]);
    const rate = rateOf(p, cfg);
    return { id: p.id, code: p.code, kind: 'affiliate', rate, ...commission(env, items, { catalog, rates, country, rate, floor: cfg.floor, vatDue: imp?.taxMode === 'vat' }) };
  } catch (e) { await log(env, 'partner-credit-error', { error: e.message }); return null; }
}

// ---------- The ledger ----------
// What a partner sees instead of the order number (V-0001 …): the order number together with the buyer's e-mail opens the buyer's
// account, so it is shown to the owner only.
export const saleNo = (n) => `V-${String(n).padStart(4, '0')}`;
const refundsOf = (o) => (o.refunds || []).reduce((n, r) => n + (Number(r.amount) || 0), 0);
const own = (p, o) => { const mine = [p.email, p.paypal].map(mail).filter(Boolean); return [o.payer?.email, o.address?.email].map(mail).some((x) => x && mine.includes(x)); };
/**
 * Writes a paid order into its partner's ledger, and brings the entry up to date after a refund, a withdrawal or a stop.
 * Safe to call any number of times: at payment, from the webhooks and from the hourly check of the open orders.
 */
export async function book(env, o) {
  const c = o?.partner, at = (o?.history || []).find((h) => h.status === 'paid')?.at;
  if (!c?.id || o.gift || !at) return null;
  const p = await getPartner(env, c.id);
  if (!p) return null;
  const cfg = await partnerConfig(env);
  const self = c.kind !== 'shop' && own(p, o), back = refundsOf(o), stopped = ['cancelled', 'payment_failed'].includes(o.status);
  const share = o.status === 'refunded' || o.status === 'payment_failed' ? 1 : Math.min(1, o.total > 0 ? back / o.total : 0);
  const fresh = {
    kind: c.kind, at, country: o.country, rate: c.rate, base: c.base, amount: self ? 0 : c.amount, net: self ? 0 : down(c.amount * (1 - share)),
    items: o.items.map((i) => [i.name, i.qty]).slice(0, 10), ...(self ? { self: true } : {}), ...(!back && (o.withdrawal || stopped) ? { hold: true } : {}),
  };
  const pick = ({ due, released, no, ...x }) => JSON.stringify(x);
  const put = (l) => {
    const have = l.entries[o.id];
    if (have && pick(have) === JSON.stringify(fresh)) return null;
    l.entries[o.id] = { ...fresh, no: have?.no || Object.keys(l.entries).length + 1, due: have?.due || new Date(Date.parse(at) + cfg.holdDays * DAY).toISOString(), ...(have?.released ? { released: have.released } : {}) };
    return l;
  };
  if (!(await getJSON(env.DATA, ledgerKey(p.id)))) await createJSON(env.DATA, ledgerKey(p.id), { v: 1, entries: {}, payouts: [] });
  const l = await update(env.DATA, ledgerKey(p.id), put, 8);
  if (self && c.amount) await update(env.DATA, `orders/${o.id}.json`, (d) => (d.partner?.amount ? { ...d, partner: { ...d.partner, amount: 0, self: true } } : null));
  return l.entries[o.id];
}

/** The ledger as it stands now: every entry with its state, and the three sums a partner cares about. */
export function balance(ledger, now = Date.now()) {
  const paid = {};
  for (const x of ledger.payouts || []) for (const l of x.lines) paid[l.order] = cents((paid[l.order] || 0) + l.amount);
  let ready = 0, wait = 0;
  const rows = Object.entries(ledger.entries || {}).map(([id, e]) => {
    const open = cents(e.net - (paid[id] || 0));
    let state = 'ready';
    if (e.self) state = 'self';
    else if (!open) state = e.net > 0 ? 'paid' : 'back';
    else if (open > 0 && e.hold && !e.released) state = 'hold';
    else if (open > 0 && Date.parse(e.due) > now) state = 'wait'; // money paid out too much is taken back at once, whatever the date
    if (state === 'ready') ready += open;
    if (state === 'wait' || state === 'hold') wait += open;
    return { id, ...e, open, state };
  }).sort((a, b) => (a.at < b.at ? 1 : -1));
  return { rows, ready: cents(ready), wait: cents(wait), paid: cents((ledger.payouts || []).reduce((n, x) => n + x.total, 0)), payouts: [...(ledger.payouts || [])].reverse() };
}

/**
 * Records a payout the owner has sent with PayPal: every free commission, less what was refunded after it had been paid. `seen`
 * is the state of the page the owner pressed the button on; when anything changed since, nothing is recorded.
 */
export async function recordPayout(env, pid, { seen, amount, tx }) {
  const p = await getPartner(env, pid);
  if (!p?.paypal) return { error: 'PAYPAL' };
  const first = await ledgerOf(env, pid);
  if (first.payouts.length !== Number(seen)) return { error: 'CHANGED' };
  const b0 = balance(first);
  if (!(b0.ready > 0) || Math.abs(b0.ready - Number(amount)) > 0.004) return { error: 'CHANGED' };
  const no = await nextNumber(env, 'PA', new Date(), `${pid}/${first.payouts.length + 1}`);
  const imp = (await getJSON(env.DATA, 'config/impressum.json')) || {};
  let done = null;
  await update(env.DATA, ledgerKey(pid), (l) => {
    const b = balance(l);
    if (l.payouts.length !== first.payouts.length || b.ready !== b0.ready) return null;
    done = {
      no, at: new Date().toISOString(), total: b.ready, to: p.paypal, tx: clean(tx, 40), lines: b.rows.filter((r) => r.state === 'ready').reverse().map((r) => ({ order: r.id, no: r.no, at: r.at, base: r.base, amount: r.open })),
      payer: [imp.operator || imp.person || 'Rubiy', imp.street, [imp.zip, imp.city].filter(Boolean).join(' '), imp.country].filter(Boolean), payee: [p.name, p.company, p.country].filter(Boolean),
    };
    l.payouts.push(done);
    return l;
  });
  if (!done) return { error: 'CHANGED' };
  await log(env, 'partner-payout', { pid, no, total: done.total });
  return { ok: true, payout: done };
}
export const release = (env, pid, order) => update(env.DATA, ledgerKey(pid), (l) => { const e = l.entries[order]; if (!e?.hold || e.released) return null; e.released = new Date().toISOString(); return l; });

// ---------- Visits through a link ----------
async function click(env, pid) {
  const d = new Date().toISOString(), key = `clicks/${pid}/${d.slice(0, 7)}.json`, day = d.slice(8, 10);
  if (await createJSON(env.DATA, key, { n: 1, d: { [day]: 1 } })) return;
  await update(env.DATA, key, (x) => ({ n: x.n + 1, d: { ...x.d, [day]: (x.d[day] || 0) + 1 } }), 3).catch(() => null);
}
export async function clicksOf(env, pid, now = new Date()) {
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const [a, b] = await Promise.all([now, last].map((d) => getJSON(env.DATA, `clicks/${pid}/${d.toISOString().slice(0, 7)}.json`)));
  return (a?.n || 0) + (b?.n || 0);
}
const langOf = (l) => (LANGS.includes(l) ? l : 'en');
/** What the shop's script shows for a link code: the question (once) and the line in the basket. */
export async function refInfo(env, ref, lang) {
  const p = ref ? await byCode(env, ref).catch(() => null) : null;
  if (!p) return null;
  const t = pt(lang).ref, d = (await partnerConfig(env)).refDays;
  return { code: p.code, days: d, ask: fill(t.ask, { c: p.code, d }), yes: t.yes, no: t.no, by: fill(t.by, { c: p.code }), drop: t.drop };
}
// POST /api/partner/klik { code, first, lang }
async function visit(request, env) {
  const b = await readJSON(request, 1000);
  const r = await refInfo(env, b.code, langOf(b.lang));
  if (!r) return json({ error: 'CODE' }, 404);
  if (b.first) { const p = await byCode(env, r.code); if (p) await click(env, p.id); }
  return json({ ok: true, ...r });
}

// ---------- Signing up, in and out ----------
// The browser turns the password into a key (PBKDF2, 310,000 rounds, public/partner.js); only that key travels, and only its
// HMAC with the Worker's own secret is stored. Neither the password nor anything it can be read from is ever kept.
const keyMac = (env, pid, key) => hmac(env.SIGNING_KEY, `partner-pw|${pid}|${key}`);
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
async function signedIn(env, p) {
  const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
  return json({ ok: true }, 200, { 'set-cookie': cookie(`${p.id}|${exp}|${await sign(env, 'partner', `${p.id}:${p.pwv}`, exp)}`, 30 * 86400) });
}
/** The signed-in partner of a request, or null. A new password ends every older session. */
export async function whoIs(request, env) {
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)rb_mitra=(P[2-9A-HJ-NP-Z]{8})\|(\d{10})\|([0-9a-f]{40})/);
  if (!m) return null;
  const p = await getPartner(env, m[1]);
  return p && (await verify(env, 'partner', `${p.id}:${p.pwv}`, m[3], m[2])) ? p : null;
}

async function freeCode(env, pid, want, name) {
  if (want) return !RESERVED.includes(want) && (await createJSON(env.DATA, codeKey(want), { id: pid })) ? want : null;
  const stem = String(name).normalize('NFKD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'ART';
  for (let i = 0; i < 8; i += 1) { const c = `${stem}${rand(i < 4 ? 3 : 6)}`; if (await createJSON(env.DATA, codeKey(c), { id: pid })) return c; }
  return null;
}
// POST /api/partner/daftar. `shop` = the checked application for a brand shop, when the partner applies with one.
const apply = async (request, env) => register(request, env, await readJSON(request, 6000), null);
export async function register(request, env, b, shop) {
  if (b.fax) return json({ ok: true }); // a field nobody sees: only programs fill it in
  const cfg = await partnerConfig(env);
  if (!(shop ? cfg.shop.open : cfg.affiliate.open)) return json({ error: 'CLOSED' }, 403);
  if (await A.locked(env, request, 'partner-new/')) return json({ error: 'LOCKED' }, 429);
  const f = { name: clean(b.name, 100), company: clean(b.company, 120), country: /^[A-Z]{2}$/.test(b.country) ? b.country : '', web: webOf(b.web), about: String(b.about || '').trim().slice(0, 1200), paypal: mail(b.paypal), email: mail(b.email) };
  if (!f.name || !f.country || !f.about || !MAIL.test(f.email) || !MAIL.test(f.paypal) || (b.web && !f.web)) return json({ error: 'INPUT' }, 422);
  if (!KEY.test(b.key || '')) return json({ error: 'PW' }, 422);
  if (b.agree !== true) return json({ error: 'TERMS' }, 422);
  const want = cleanCode(b.code);
  if (want && !CODE.test(want)) return json({ error: 'CODE' }, 422);
  await A.failed(env, request, 'partner-new/'); // counts applications of one address: five in a quarter of an hour, then a pause
  const pid = `P${rand(8)}`, mk = await mailKey(env, f.email), at = new Date().toISOString();
  if (await getJSON(env.DATA, mk)) return json({ error: 'EMAIL' }, 409);
  const code = await freeCode(env, pid, want, f.company || f.name);
  if (!code) return json({ error: 'CODE' }, 409);
  if (shop && !(await createJSON(env.DATA, slugKey(shop.slug), { id: pid }))) { await env.DATA.delete(codeKey(code)); return json({ error: 'SLUG' }, 409); }
  if (!(await createJSON(env.DATA, mk, { id: pid }))) { await env.DATA.delete([codeKey(code), ...(shop ? [slugKey(shop.slug)] : [])]); return json({ error: 'EMAIL' }, 409); }
  const p = { id: pid, kind: 'affiliate', status: 'pending', at, code, lang: langOf(b.lang), ...f, pw: await keyMac(env, pid, b.key), pwv: 1, terms: { v: TERMS_VERSION, at }, ...(shop ? { shop } : {}), history: [{ at, what: shop ? 'applied (shop)' : 'applied' }] };
  await createJSON(env.DATA, docKey(pid), p);
  await createJSON(env.DATA, newKey(pid), { at });
  await log(env, 'partner-applied', { pid });
  return signedIn(env, p);
}
// POST /api/partner/masuk { email, key }
async function login(request, env) {
  if (await A.locked(env, request, 'partner/')) return json({ error: 'LOCKED' }, 429);
  const b = await readJSON(request, 1000);
  const ptr = MAIL.test(mail(b.email)) ? await getJSON(env.DATA, await mailKey(env, mail(b.email))) : null;
  const p = ptr?.id ? await getPartner(env, ptr.id) : null;
  const mac = await keyMac(env, p?.id || 'none', KEY.test(b.key || '') ? b.key : '');
  if (!p || !same(mac, p.pw)) { await A.failed(env, request, 'partner/'); return json({ error: 'AUTH' }, 401); }
  await A.cleared(env, request, 'partner/');
  return signedIn(env, p);
}
// POST /api/partner/profil { name, company, web, paypal, key? } – a new payout address needs the password again
async function profile(request, env) {
  const p = await whoIs(request, env);
  if (!p) return json({ error: 'AUTH' }, 401);
  const b = await readJSON(request, 3000);
  const f = { name: clean(b.name, 100), company: clean(b.company, 120), web: webOf(b.web), paypal: mail(b.paypal) };
  if (!f.name || !MAIL.test(f.paypal) || (b.web && !f.web)) return json({ error: 'INPUT' }, 422);
  const moved = f.paypal !== p.paypal;
  if (moved) {
    if (await A.locked(env, request, 'partner/')) return json({ error: 'LOCKED' }, 429);
    if (!KEY.test(b.key || '') || !same(await keyMac(env, p.id, b.key), p.pw)) { await A.failed(env, request, 'partner/'); return json({ error: 'AUTH' }, 401); }
  }
  const at = new Date().toISOString();
  await update(env.DATA, docKey(p.id), (d) => ({ ...d, ...f, ...(moved ? { paypalAt: at, history: [...(d.history || []), { at, what: 'paypal' }].slice(-50) } : {}) }));
  return json({ ok: true });
}
// POST /api/partner/sandi – a new password: signed in with the present one, or with the one-time link the owner sent
async function password(request, env) {
  const b = await readJSON(request, 2000);
  if (!KEY.test(b.next || '')) return json({ error: 'PW' }, 422);
  let p;
  if (b.p) {
    p = await getPartner(env, String(b.p));
    if (!p || !(await verify(env, 'partner-reset', `${p.id}:${p.pwv}`, b.s, b.e || 1))) return json({ error: 'LINK' }, 403);
  } else {
    if (await A.locked(env, request, 'partner/')) return json({ error: 'LOCKED' }, 429);
    p = await whoIs(request, env);
    if (!p || !KEY.test(b.key || '') || !same(await keyMac(env, p.id, b.key), p.pw)) { await A.failed(env, request, 'partner/'); return json({ error: 'AUTH' }, 401); }
  }
  const pw = await keyMac(env, p.id, b.next), at = new Date().toISOString();
  const d = await update(env.DATA, docKey(p.id), (x) => (x.pwv === p.pwv ? { ...x, pw, pwv: x.pwv + 1, history: [...(x.history || []), { at, what: 'password' }].slice(-50) } : null));
  return d.pw === pw ? signedIn(env, d) : json({ error: 'LINK' }, 403);
}
/** The link for a new password (48 hours, used once: a new password changes what the link was signed for). */
export async function resetLink(env, p) {
  const e = Math.floor(Date.now() / 1000) + 48 * 3600;
  return `/partner/passwort?p=${p.id}&e=${e}&s=${await sign(env, 'partner-reset', `${p.id}:${p.pwv}`, e)}`;
}
export async function resetOk(env, url) {
  const p = await getPartner(env, url.searchParams.get('p') || '');
  return p && (await verify(env, 'partner-reset', `${p.id}:${p.pwv}`, url.searchParams.get('s'), url.searchParams.get('e') || 1)) ? p : null;
}

export async function partnerApi(request, env, path) {
  if (path === '/api/partner/klik') return visit(request, env);
  if (path === '/api/partner/daftar') return apply(request, env);
  if (path === '/api/partner/masuk') return login(request, env);
  if (path === '/api/partner/keluar') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  if (path === '/api/partner/profil') return profile(request, env);
  if (path === '/api/partner/sandi') return password(request, env);
  return json({ error: 'NOT_FOUND' }, 404);
}

// ---------- The owner's decisions (/admin/mitra) ----------
export async function decide(env, pid, status) {
  if (!['active', 'blocked', 'rejected'].includes(status)) return null;
  const at = new Date().toISOString();
  const d = await update(env.DATA, docKey(pid), (p) => (p.status === status ? null : { ...p, status, history: [...(p.history || []), { at, what: status }].slice(-50) }));
  if (d) await notice(env, d);
  return d;
}
/** The owner's bell in the admin menu: on while something of this partner waits for a decision, off as soon as nothing does. */
export async function notice(env, p) {
  if (p.status === 'pending' || p.shop?.state === 'requested' || p.shop?.next) await createJSON(env.DATA, newKey(p.id), { at: new Date().toISOString() });
  else await env.DATA.delete(newKey(p.id));
}
/** The owner's own rate for one partner (null = the programme's rate) and a note only the owner sees. */
export const adjust = (env, pid, { rate, note }) => update(env.DATA, docKey(pid), (p) => {
  const next = { ...p, note: String(note || '').trim().slice(0, 1000) };
  if (rate === null) delete next.rate; else if (rate >= 0 && rate <= 0.5) next.rate = rate;
  return next;
});
/** Deletes a partner and their data. Only without sales and without a paid shop: those belong to the books. */
export async function forget(env, pid) {
  const p = await getPartner(env, pid);
  if (!p || p.shop?.paid || Object.keys((await ledgerOf(env, pid)).entries).length) return false;
  const clicks = await env.DATA.list({ prefix: `clicks/${pid}/`, limit: 1000 });
  if (p.shop?.slug && (await getJSON(env.DATA, slugKey(p.shop.slug)))?.id === pid) await env.DATA.delete([slugKey(p.shop.slug), `brand/${p.shop.slug}.json`]);
  await env.DATA.delete([docKey(pid), codeKey(p.code), await mailKey(env, p.email), newKey(pid), ledgerKey(pid), ...clicks.objects.map((o) => o.key)]);
  await log(env, 'partner-deleted', { pid });
  return true;
}
