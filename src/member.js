// "Mein Konto" – the customer portal. No password to forget: a customer signs in with one of their order numbers and
// the e-mail used at PayPal; that proves the purchase and opens a signed, HttpOnly session for that e-mail (30 days).
// The portal shows every order of that e-mail with its timeline, delivery estimate, parcels, NFT claim link, the
// complaint form, and the saved shopping basket (kept in the browser and mirrored here so it follows the customer).
// Complaints about print or delivery are handled with the print partner Printify: the complaint is recorded on the
// order, appears in /admin/reklamationen and is forwarded to Printify's support from there.
import { EXTRA } from './langs.js';
import { LOC } from './locales/index.js';
import { getJSON, putJSON, update } from './store.js';
import { esc, enc, hex, json, readJSON, sign, verify, money } from './util.js';
import { summary } from './track.js';
import { page, pre } from './pages.js';
import { T as BASE } from './i18n.js';

const COOKIE = 'rb_konto';
const ID = /^RB-\d{6}-[A-Z0-9]{6}$/;
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const custKey = async (env, email) => `customers/${(await sha(`${env.SIGNING_KEY || ''}|${String(email).trim().toLowerCase()}`)).slice(0, 32)}.json`;
const emailsOf = (d) => [d?.payer?.email, d?.address?.email].filter(Boolean).map((x) => x.toLowerCase());

export const TX = {
  de: {
    title: 'Mein Konto', intro: 'Melden Sie sich mit einer Ihrer Bestellnummern und der E-Mail-Adresse Ihres PayPal-Kontos an. Ein Passwort brauchen Sie nicht.',
    login: 'Anmelden', logout: 'Abmelden', orders: 'Ihre Bestellungen', none: 'Unter dieser E-Mail-Adresse gibt es noch keine bezahlte Bestellung.',
    open: 'Bestellung öffnen', basket: 'Ihr Warenkorb', basketEmpty: 'Ihr Warenkorb ist leer.', toBasket: 'Zum Warenkorb', spent: 'Bestellungen gesamt',
    complain: 'Problem mit der Lieferung melden', kind: 'Worum geht es?', kinds: { damaged: 'Ware beschädigt angekommen', wrong: 'Falscher Artikel oder falsche Größe', quality: 'Druckqualität', missing: 'Sendung nicht angekommen', other: 'Etwas anderes' },
    describe: 'Beschreibung (bitte mit Fotos per E-Mail nachreichen, falls vorhanden)', send: 'Reklamation senden',
    printify: 'Unsere Werke werden von unserem Druckpartner Printify im Lieferland gedruckt und versendet. Druck- und Versandmängel klärt der Printify-Kundendienst: Wir leiten Ihre Meldung sofort dorthin weiter und melden uns mit dem Ergebnis – in der Regel kostenloser Neudruck oder Erstattung.',
    sent: 'Danke – Ihre Meldung ist eingegangen und wird an den Printify-Kundendienst weitergeleitet.', already: 'Für diese Bestellung liegt bereits eine Meldung vor.',
    wrong: 'Bestellnummer oder E-Mail-Adresse stimmen nicht.', error: 'Das hat nicht geklappt. Bitte später erneut versuchen.',
  },
  en: {
    title: 'My account', intro: 'Sign in with one of your order numbers and the e-mail address of your PayPal account. No password needed.',
    login: 'Sign in', logout: 'Sign out', orders: 'Your orders', none: 'There is no paid order under this e-mail address yet.',
    open: 'Open order', basket: 'Your basket', basketEmpty: 'Your basket is empty.', toBasket: 'Go to basket', spent: 'Orders in total',
    complain: 'Report a problem with the delivery', kind: 'What is it about?', kinds: { damaged: 'Arrived damaged', wrong: 'Wrong item or size', quality: 'Print quality', missing: 'Parcel did not arrive', other: 'Something else' },
    describe: 'Description (please send photos by e-mail if you have any)', send: 'Send complaint',
    printify: 'Our works are printed and shipped in your country by our print partner Printify. Print and shipping defects are handled by Printify’s customer service: we forward your report there at once and come back to you with the result – usually a free reprint or a refund.',
    sent: 'Thank you – your report has been received and is being forwarded to Printify’s customer service.', already: 'There is already a report for this order.',
    wrong: 'Order number or e-mail address do not match.', error: 'That did not work. Please try again later.',
  },
  fr: {
    title: 'Mon compte', intro: 'Connectez-vous avec l’un de vos numéros de commande et l’adresse e-mail de votre compte PayPal. Aucun mot de passe.',
    login: 'Se connecter', logout: 'Se déconnecter', orders: 'Vos commandes', none: 'Aucune commande payée sous cette adresse e-mail pour le moment.',
    open: 'Ouvrir la commande', basket: 'Votre panier', basketEmpty: 'Votre panier est vide.', toBasket: 'Aller au panier', spent: 'Total des commandes',
    complain: 'Signaler un problème de livraison', kind: 'De quoi s’agit-il ?', kinds: { damaged: 'Arrivé endommagé', wrong: 'Mauvais article ou format', quality: 'Qualité d’impression', missing: 'Colis non reçu', other: 'Autre chose' },
    describe: 'Description (envoyez les photos par e-mail si possible)', send: 'Envoyer la réclamation',
    printify: 'Nos œuvres sont imprimées et expédiées dans votre pays par notre partenaire d’impression Printify. Les défauts d’impression et de livraison sont traités par le service client de Printify : nous lui transmettons votre signalement immédiatement et revenons vers vous avec le résultat – en général une réimpression gratuite ou un remboursement.',
    sent: 'Merci – votre signalement a été reçu et est transmis au service client de Printify.', already: 'Un signalement existe déjà pour cette commande.',
    wrong: 'Le numéro de commande ou l’adresse e-mail ne correspondent pas.', error: 'Cela n’a pas fonctionné. Veuillez réessayer plus tard.',
  },
};// Other languages: the hand-written locale file (src/locales/<lang>.js, key `account`), English where missing.
for (const l of EXTRA) TX[l] = { ...TX.en, ...(LOC[l]?.account || {}), kinds: { ...TX.en.kinds, ...(LOC[l]?.account?.kinds || {}) } };


// Called once an order is paid: the customer index lets the portal list all orders of one e-mail.
export async function rememberCustomer(env, id) {
  const d = await getJSON(env.DATA, `orders/${id}.json`);
  for (const email of new Set(emailsOf(d))) {
    const key = await custKey(env, email);
    const cur = (await getJSON(env.DATA, key)) || { orders: [], cart: [] };
    if (!cur.orders.includes(id)) await putJSON(env.DATA, key, { ...cur, orders: [id, ...cur.orders].slice(0, 500), updated: new Date().toISOString() });
  }
}

async function who(request, env) {
  const c = (request.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`));
  if (!c) return null;
  const [key, exp, sig] = decodeURIComponent(c.slice(COOKIE.length + 1)).split('|');
  return key && (await verify(env, 'member', key, sig, exp)) ? key : null;
}

const cookie = (v, age) => `${COOKIE}=${encodeURIComponent(v)}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;

// POST /api/konto/login { id, email } – same answer for a wrong number and a wrong e-mail.
export async function login(request, env) {
  const b = await readJSON(request, 2000);
  const id = String(b.id || '').trim().toUpperCase();
  const email = String(b.email || '').trim().toLowerCase();
  if (!ID.test(id) || !email) return json({ error: 'INPUT' }, 400);
  const d = await getJSON(env.DATA, `orders/${id}.json`);
  if (!d || !emailsOf(d).includes(email)) return json({ error: 'NOT_FOUND' }, 404);
  const key = await custKey(env, email);
  if (!(await getJSON(env.DATA, key))) await rememberCustomer(env, id);
  const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
  const v = `${key}|${exp}|${await sign(env, 'member', key, exp)}`;
  return json({ ok: true }, 200, { 'set-cookie': cookie(v, 30 * 86400), 'cache-control': 'no-store' });
}

export const logout = () => json({ ok: true }, 200, { 'set-cookie': cookie('', 0), 'cache-control': 'no-store' });

// POST /api/konto/warenkorb { cart } – mirrors the browser basket for a signed-in customer; returns the stored one.
export async function cart(request, env) {
  const key = await who(request, env);
  if (!key) return json({ error: 'AUTH' }, 401);
  const b = await readJSON(request, 20_000);
  const doc = (await getJSON(env.DATA, key)) || { orders: [], cart: [] };
  if (Array.isArray(b.cart)) {
    const clean = b.cart.slice(0, 10).map((i) => ({ work: String(i.work || '').slice(0, 40), line: String(i.line || '').slice(0, 40), variant: Number(i.variant) || 0, qty: Math.max(1, Math.min(5, Number(i.qty) || 1)), title: String(i.title || '').slice(0, 120), name: String(i.name || '').slice(0, 120), label: String(i.label || '').slice(0, 120) }));
    await putJSON(env.DATA, key, { ...doc, cart: clean, cartAt: new Date().toISOString() });
    return json({ ok: true, cart: clean });
  }
  return json({ ok: true, cart: doc.cart || [] });
}

// POST /api/reklamation { id, kind, text } – only for a signed-in customer and only for their own order.
export async function complaint(request, env) {
  const key = await who(request, env);
  if (!key) return json({ error: 'AUTH' }, 401);
  const b = await readJSON(request, 6000);
  const id = String(b.id || '').trim().toUpperCase();
  const kind = ['damaged', 'wrong', 'quality', 'missing', 'other'].includes(b.kind) ? b.kind : 'other';
  const text = String(b.text || '').trim().slice(0, 3000);
  const doc = await getJSON(env.DATA, key);
  if (!ID.test(id) || !doc?.orders?.includes(id) || text.length < 5) return json({ error: 'INPUT' }, 400);
  let dup = false;
  const at = new Date().toISOString();
  await update(env.DATA, `orders/${id}.json`, (d) => { if (d.complaint) { dup = true; return null; } return { ...d, complaint: { at, kind, text, state: 'open' } }; });
  if (dup) return json({ error: 'DUPLICATE' }, 409);
  await putJSON(env.DATA, `complaints/${at}-${id}.json`, { id, at, kind, text, state: 'open' });
  return json({ ok: true });
}

export async function portal(request, env, lang) {
  const t = TX[lang];
  const p = pre(lang);
  const key = await who(request, env);
  const head = '<meta name="robots" content="noindex">';
  const scripts = '<script src="/konto.js" defer></script>';
  if (!key) {
    const body = `<section class="narrow"><p class="kicker">Rubiy</p><h1 class="display">${esc(t.title)}</h1><p class="lead">${esc(t.intro)}</p>
<form class="lookup" data-konto-login data-msg-wrong="${esc(t.wrong)}" data-msg-error="${esc(t.error)}"><label class="field"><span>${esc(BASE[lang].orderNumber)}</span><input name="id" required pattern="[Rr][Bb]-\\d{6}-[A-Za-z0-9]{6}" placeholder="RB-261221-ABC234" autocomplete="off"></label>
<label class="field"><span>${esc(BASE[lang].email)}</span><input name="email" type="email" required autocomplete="email"></label><button class="btn gold">${esc(t.login)}</button><p class="muted" data-konto-msg></p></form></section>`;
    return page(env, lang, { path: '/konto', title: `${t.title} · Rubiy`, body, extraHead: head, scripts });
  }
  const doc = (await getJSON(env.DATA, key)) || { orders: [], cart: [] };
  const orders = (await Promise.all(doc.orders.slice(0, 100).map((id) => getJSON(env.DATA, `orders/${id}.json`)))).filter(Boolean);
  const total = orders.reduce((n, o) => n + (['refunded', 'cancelled'].includes(o.status) ? 0 : o.total), 0);
  const step = (s) => `<li class="${s.done ? 'done' : ''}"><i></i><b>${esc(BASE[lang].statuses[s.key])}</b><span>${s.at ? esc(new Date(s.at).toLocaleDateString(lang, { day: 'numeric', month: 'short' })) : ''}</span></li>`;
  const cards = await Promise.all(orders.map(async (o) => {
    const s = summary(o);
    const k = await sign(env, 'order', o.id);
    const form = o.complaint
      ? `<p class="okay small">${esc(t.sent)}</p>`
      : `<details class="complain"><summary>${esc(t.complain)}</summary><p class="small muted">${esc(t.printify)}</p>
<form data-complaint data-id="${esc(o.id)}" data-sent="${esc(t.sent)}" data-dup="${esc(t.already)}" data-error="${esc(t.error)}"><label class="field"><span>${esc(t.kind)}</span><select name="kind">${Object.entries(t.kinds).map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></label>
<label class="field"><span>${esc(t.describe)}</span><textarea name="text" rows="4" required minlength="5" maxlength="3000"></textarea></label><button class="btn ghost">${esc(t.send)}</button><p class="small" data-complaint-msg></p></form></details>`;
    return `<article class="konto-order"><header><p class="eyebrow">${esc(o.id)} · ${esc(new Date(o.created).toLocaleDateString(lang))}</p><p class="status-now">${esc(BASE[lang].statuses[o.status] || o.status)}</p><b>${esc(money(o.total, lang))}</b></header>
<ul class="konto-items">${s.items.map((i) => `<li><img src="${esc(i.image)}" alt="" width="56" height="56" loading="lazy"><span>${esc(i.name)}<small>${esc(i.detail)} · × ${i.qty}</small></span></li>`).join('')}</ul>
${['refunded', 'cancelled', 'payment_failed'].includes(o.status) ? '' : `<ol class="track">${s.steps.map(step).join('')}</ol>`}
${s.shipments.map((x) => `<p class="small">${esc((x.carrier || '').toUpperCase())} <code>${esc(x.number)}</code>${x.url ? ` <a href="${esc(x.url)}" target="_blank" rel="noopener">↗</a>` : ''}</p>`).join('')}
<p><a class="btn ghost" href="${p}/bestellung/${esc(o.id)}?k=${esc(k)}">${esc(t.open)} →</a></p>${form}</article>`;
  }));
  const basket = (doc.cart || []).length
    ? `<ul class="konto-items" data-konto-cart>${doc.cart.map((i) => `<li><span>${esc(i.name || i.title || i.work)}<small>${esc(i.label || '')} · × ${i.qty}</small></span></li>`).join('')}</ul>`
    : `<p class="muted" data-konto-cart-empty>${esc(t.basketEmpty)}</p>`;
  const body = `<section class="wide konto"><p class="kicker">Rubiy</p><h1 class="display">${esc(t.title)}</h1>
<div class="kpis"><div><span>${esc(t.orders)}</span><b>${orders.length}</b></div><div><span>${esc(t.spent)}</span><b>${esc(money(total, lang))}</b></div></div>
<div class="konto-grid"><div><h2 class="display small">${esc(t.orders)}</h2>${cards.join('') || `<p class="muted">${esc(t.none)}</p>`}</div>
<aside><h2 class="display small">${esc(t.basket)}</h2><div data-konto-basket data-signed-in="1">${basket}</div><p><a class="btn gold" href="${p}/warenkorb">${esc(t.toBasket)}</a></p>
<p><button class="link" type="button" data-konto-logout>${esc(t.logout)}</button></p></aside></div></section>`;
  return page(env, lang, { path: '/konto', title: `${t.title} · Rubiy`, body, extraHead: head, scripts });
}

// /admin/reklamationen – open complaints, each with the order, the customer's words and a direct way to Printify.
export async function complaintsAdmin(env) {
  const l = await env.DATA.list({ prefix: 'complaints/', limit: 1000 });
  const docs = (await Promise.all(l.objects.slice(-100).reverse().map((o) => getJSON(env.DATA, o.key)))).filter(Boolean);
  const orders = await Promise.all(docs.map((c) => getJSON(env.DATA, `orders/${c.id}.json`)));
  return `<section class="admin-card"><h1>Reklamationen</h1>
<p class="small muted">Druck- und Versandmängel klärt der Printify-Kundendienst (Live-Chat im Printify-Konto, unten rechts, oder <a href="https://help.printify.com" target="_blank" rel="noopener">help.printify.com</a>). Printify braucht die Printify-Auftragsnummer und Fotos; bei Druck- oder Versandfehlern druckt Printify in der Regel kostenlos neu oder erstattet.</p>
<table class="admin-table"><thead><tr><th>Eingang</th><th>Bestellung</th><th>Art</th><th>Beschreibung</th><th>Printify</th></tr></thead><tbody>
${docs.map((c, i) => { const o = orders[i]; return `<tr><td>${esc(c.at.slice(0, 16).replace('T', ' '))}</td><td><a href="/admin/bestellung/${esc(c.id)}"><code>${esc(c.id)}</code></a><br><small>${esc(o?.payer?.email || '')}</small></td><td>${esc(TX.de.kinds[c.kind] || c.kind)}</td><td class="small">${esc(c.text)}</td><td>${o?.printify?.id ? `<code>${esc(o.printify.id)}</code><br><a href="https://printify.com/app/store/${encodeURIComponent(o.printify.shop)}/orders/${encodeURIComponent(o.printify.id)}" target="_blank" rel="noopener">Auftrag öffnen ↗</a>` : '–'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">Keine Reklamationen.</td></tr>'}
</tbody></table></section>`;
}
