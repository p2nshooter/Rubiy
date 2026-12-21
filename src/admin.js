// /admin – the owner's control room: real figures (orders, works, catalog, rates, free-tier usage with 70/90/100 %
// warnings), NFT and webhook state, withdrawals, and the two things only the owner can provide (Impressum details and
// the NFT owner wallet). No GitHub step: the access key is created by the Worker itself and stored in the private
// bucket – the owner reads it in the Cloudflare dashboard (R2 → rubiy-data → private/admin-key.txt).
import qrcode from 'qrcode-generator';
import { getJSON, putJSON } from './store.js';
import { esc, json, html, sign, verify, b64url, same, log } from './util.js';
import { loadIndex, loadCatalog, loadRates } from './catalog.js';
import { status as nftStatus, nftState, deployStep, chainOf } from './nft.js';
import { CHAINS, isAddress, checksum } from './eth.js';
import { sync } from './orders.js';
import { refreshRates } from './rates.js';
import { ensureWebhooks, printifyReady, shopId } from './printify.js';
import { ensureWebhook, paypalReady } from './paypal.js';
import * as A from './auth.js';
import { salesPage, salesCsv, orderDetail } from './sales.js';
import { complaintsAdmin } from './member.js';

const KEY_FILE = 'private/admin-key.txt';
const COOKIE = 'rb_admin';
// same-origin, not no-referrer: with no-referrer browsers send `Origin: null` on form posts, which the origin check refuses
const H = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'same-origin' };

async function adminKey(env) {
  const o = await env.DATA.get(KEY_FILE);
  if (o) return (await o.text()).trim();
  const k = b64url(crypto.getRandomValues(new Uint8Array(24)));
  await env.DATA.put(KEY_FILE, `${k}\n`, { httpMetadata: { contentType: 'text/plain' }, onlyIf: { etagDoesNotMatch: '*' } });
  return ((await (await env.DATA.get(KEY_FILE)).text()) || k).trim();
}

async function session(request, env) {
  const c = (request.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`));
  if (!c) return false;
  const [exp, sig] = c.slice(COOKIE.length + 1).split('.');
  return verify(env, 'admin', 'session', sig, exp);
}

const sameOrigin = (request) => {
  const o = request.headers.get('origin');
  // `Origin: null` (privacy settings, older pages still open with no-referrer): trust the browser's own Sec-Fetch-Site
  if (o === 'null') return request.headers.get('sec-fetch-site') === 'same-origin';
  return !o || o === new URL(request.url).origin;
};

function shell(title, body) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} · Rubiy Admin</title><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/rubiy.css"><script src="/admin.js" defer></script></head>
<body class="admin"><main class="admin-main"><header class="admin-head"><span class="word">RUBIY</span><span>Admin</span><nav class="admin-nav"><a href="/admin">Übersicht</a><a href="/admin/verkaeufe">Verkäufe</a><a href="/admin/reklamationen">Reklamationen</a><a href="/admin/logout">Abmelden</a></nav></header>${body}</main></body></html>`;
}

const EYE = '<button type="button" class="eye" data-eye aria-pressed="false">Anzeigen</button>';

function loginPage(env, msg = '') {
  const pw = A.passwordReady(env);
  return shell('Anmelden', `<form method="post" action="/admin/login" class="admin-card narrow"><h1>Anmelden</h1>
${pw ? `<label class="field"><span>E-Mail</span><input name="email" type="email" required autocomplete="username"></label>
<label class="field pw"><span>Passwort</span><span class="pw-row"><input name="password" type="password" required autocomplete="current-password">${EYE}</span></label>` : '<p class="small muted">E-Mail-Anmeldung ist noch nicht eingerichtet (Worker-Secrets ADMIN_EMAIL und ADMIN_PASSWORD fehlen).</p>'}
<details ${pw ? '' : 'open'}><summary class="small">Mit Notfall-Schlüssel anmelden</summary>
<p class="small muted">Den Notfall-Schlüssel finden Sie im Cloudflare-Dashboard: R2 → <b>rubiy-data</b> → <code>${KEY_FILE}</code>.</p>
<label class="field pw"><span>Notfall-Schlüssel</span><span class="pw-row"><input name="key" type="password" autocomplete="off">${EYE}</span></label></details>
<button class="btn gold">Weiter</button>${msg ? `<p class="warn">${esc(msg)}</p>` : ''}</form>`);
}

function codePage(t, msg = '') {
  return shell('Bestätigungscode', `<form method="post" action="/admin/2fa" class="admin-card narrow"><h1>Bestätigungscode</h1>
<p>Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein.</p><input type="hidden" name="t" value="${esc(t)}">
<label class="field"><span>Code</span><input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" required autocomplete="one-time-code" autofocus></label>
<button class="btn gold">Anmelden</button>${msg ? `<p class="warn">${esc(msg)}</p>` : ''}</form>`);
}

// QR code of the otpauth link, drawn on the server as SVG (no external service sees the key)
function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
}

function enrolPage(t, secret, account, msg = '') {
  const grouped = secret.match(/.{1,4}/g).join(' ');
  return shell('Zwei-Faktor einrichten', `<form method="post" action="/admin/2fa" class="admin-card narrow"><h1>Zwei-Faktor-Anmeldung einrichten</h1>
<ol class="small"><li>Öffnen Sie eine Authenticator-App (Google Authenticator, Microsoft Authenticator, 1Password, Aegis …).</li>
<li>Fügen Sie ein Konto hinzu: <a href="${esc(A.otpauth(secret, account))}">direkt in der App öffnen</a> oder den Schlüssel von Hand eingeben:</li></ol>
<div class="qr">${qrSvg(A.otpauth(secret, account))}</div><p class="small">Auf einem anderen Gerät: diesen QR-Code mit der Authenticator-App scannen.</p>
<p class="secret"><code>${esc(grouped)}</code></p><p class="small muted">Konto: Rubiy Admin · zeitbasiert · 6 Ziffern. Dieser Schlüssel wird nur jetzt angezeigt.</p>
<input type="hidden" name="t" value="${esc(t)}"><input type="hidden" name="enrol" value="1">
<label class="field"><span>Code aus der App</span><input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" required autocomplete="one-time-code"></label>
<button class="btn gold">Bestätigen und anmelden</button>${msg ? `<p class="warn">${esc(msg)}</p>` : ''}</form>`);
}

async function startSession(env) {
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const sig = await sign(env, 'admin', 'session', exp);
  return new Response(null, { status: 303, headers: { ...H, location: '/admin', 'set-cookie': `${COOKIE}=${exp}.${sig}; Path=/admin; Max-Age=43200; HttpOnly; Secure; SameSite=Strict` } });
}

const pct = (used, limit) => (limit ? Math.round((used / limit) * 1000) / 10 : 0);
function meter(label, used, limit, unit = '') {
  const p = pct(used, limit);
  const cls = p >= 100 ? 'stop' : p >= 90 ? 'hot' : p >= 70 ? 'warm' : 'ok';
  return `<div class="meter ${cls}"><span>${esc(label)}</span><b>${Number(used).toLocaleString('de-DE')} / ${Number(limit).toLocaleString('de-DE')} ${esc(unit)}</b><i style="--p:${Math.min(100, p)}%"></i><em>${p} %${p >= 100 ? ' – Limit erreicht' : p >= 90 ? ' – fast erreicht' : p >= 70 ? ' – beobachten' : ''}</em></div>`;
}

function ymd(d) { return d.toISOString().slice(2, 10).replace(/-/g, ''); }

async function recentOrders(env, days = 30, max = 60) {
  const keys = [];
  for (let i = 0; i < days && keys.length < max; i += 1) {
    const d = new Date(Date.now() - i * 86400_000);
    const l = await env.DATA.list({ prefix: `orders/RB-${ymd(d)}-`, limit: 100 });
    keys.push(...l.objects.map((o) => o.key).reverse());
  }
  const docs = await Promise.all(keys.slice(0, max).map((k) => getJSON(env.DATA, k)));
  return docs.filter(Boolean);
}

async function dashboard(env, msg) {
  const [index, catalog, rates, nft, usage, orders, imp, ownerCfg] = await Promise.all([
    loadIndex(env), loadCatalog(env), loadRates(env), nftStatus(env), getJSON(env.DATA, 'stats/usage.json'), recentOrders(env),
    getJSON(env.DATA, 'config/impressum.json'), getJSON(env.DATA, 'config/nft-owner.json'),
  ]);
  const wd = (await env.DATA.list({ prefix: 'withdrawals/', limit: 1000 })).objects.slice(-15).reverse();
  const withdrawals = await Promise.all(wd.map((o) => getJSON(env.DATA, o.key)));
  const today = new Date().toISOString().slice(0, 10);
  const logs = (await env.DATA.list({ prefix: `log/${today}/`, limit: 1000 })).objects.map((o) => o.key.split('/').pop()).filter((k) => /failed|error|dispute/.test(k)).slice(-12);
  const [ppHook, pfHook] = await Promise.all([getJSON(env.DATA, `config/paypal-webhook-${env.PAYPAL_MODE === 'sandbox' ? 'sandbox' : 'live'}.json`), getJSON(env.DATA, 'config/printify-webhooks.json')]);
  const paid = orders.filter((o) => ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'].includes(o.status));
  const revenue = paid.reduce((n, o) => n + o.total, 0);
  const byStatus = orders.reduce((m, o) => ({ ...m, [o.status]: (m[o.status] || 0) + 1 }), {});
  const chain = CHAINS[chainOf(env)];
  const variants = catalog ? Object.values(catalog.lines).reduce((n, l) => n + l.variants.length, 0) : 0;
  const u = usage || {};
  const usageHtml = usage ? [
    meter('Workers-Anfragen heute', u.workersRequests || 0, 100000),
    meter('Workers AI heute (Neuronen)', u.neurons || 0, 10000),
    meter('R2-Speicher', Math.round((u.r2Bytes || 0) / 1e6), 10000, 'MB'),
    meter('R2 Klasse A (Monat)', u.r2ClassA || 0, 1000000),
    meter('R2 Klasse B (Monat)', u.r2ClassB || 0, 10000000),
  ].join('') + `<p class="muted small">Stand: ${esc(u.at || '–')} (aus Cloudflare-Analytics, täglich vom Studio-Workflow gemessen). Alles bleibt im kostenlosen Rahmen; bei 100 % pausiert die betroffene Funktion bis zum nächsten Tag bzw. Monat.</p>` : '<p class="muted">Noch keine Messung – der Studio-Workflow schreibt sie täglich.</p>';
  const c = imp || {};
  const field = (k, label, ph = '') => `<label class="field"><span>${esc(label)}</span><input name="${k}" value="${esc(c[k] || '')}" placeholder="${esc(ph)}"></label>`;
  const deployed = Object.values(nft.contracts).filter(Boolean).length;
  const body = `${msg ? `<p class="okay">${esc(msg)}</p>` : ''}
<section class="admin-grid">
<div class="admin-card"><h2>Galerie</h2><p><b>${index?.works?.length || 0}</b> Werke · Katalog: ${catalog ? `${Object.keys(catalog.lines).length} Produktlinien, ${variants} Varianten (${esc(catalog.built.slice(0, 10))})` : '<span class="warn">fehlt</span>'}</p>
<p>Kurse: ${rates ? `1 € = ${rates.usd} USD (EZB ${esc(rates.date)}), MwSt. ${Object.keys(rates.vat || {}).length} Länder` : '<span class="warn">fehlen</span>'}</p></div>
<div class="admin-card"><h2>Bestellungen (30 Tage)</h2><p><b>${orders.length}</b> Bestellungen · bezahlt: <b>${paid.length}</b> · Umsatz: <b>${revenue.toFixed(2).replace('.', ',')} €</b></p>
<p class="small">${Object.entries(byStatus).map(([k, v]) => `${esc(k)}: ${v}`).join(' · ') || '–'}</p>
<p>PayPal: ${paypalReady(env) ? esc(env.PAYPAL_MODE || 'live') : '<span class="warn">keine Zugangsdaten</span>'} · Webhook: ${ppHook?.id ? 'aktiv' : '<span class="warn">noch nicht registriert</span>'}<br>Printify: ${printifyReady(env) ? 'verbunden' : '<span class="warn">kein API-Schlüssel</span>'} · Webhooks: ${Object.keys(pfHook?.topics || {}).length ? `${Object.keys(pfHook.topics).length} aktiv` : '<span class="warn">noch nicht registriert</span>'}</p></div>
<div class="admin-card"><h2>Kostenloser Rahmen</h2>${usageHtml}</div>
<div class="admin-card"><h2>NFT · ${esc(chain.name)}</h2><p>Verträge: <b>${deployed}/10</b>${nft.pending.length ? ` · ${nft.pending.length} unterwegs` : ''}</p>
<p>Eigentümer-Wallet: ${nft.owner ? `<code>${esc(nft.owner)}</code>` : '<span class="warn">fehlt – unten eintragen</span>'}</p>
<p>Gas-Wallet (bezahlt nur das Anlegen der 10 Verträge): ${nft.gasWallet ? `<code>${esc(nft.gasWallet)}</code>` : '<span class="warn">Schlüssel fehlen</span>'}${nft.need && deployed < 10 ? `<br>benötigt je Vertrag ca. <b>${Number(nft.need.eth).toFixed(6)} ETH</b> auf Base (alle ${10 - deployed}: ca. ${(Number(nft.need.eth) * (10 - deployed)).toFixed(6)} ETH)` : ''}</p>
<p class="small muted">Sobald genug ETH auf der Gas-Wallet liegt, legt der Worker die Verträge selbst an (alle 15 Minuten geprüft).</p></div>
</section>
<section class="admin-card"><h2>Letzte Bestellungen</h2><table class="admin-table"><thead><tr><th>Nr.</th><th>Datum</th><th>Land</th><th>Status</th><th>Summe</th><th>Artikel</th></tr></thead><tbody>
${orders.slice(0, 25).map((o) => `<tr><td><code>${esc(o.id)}</code></td><td>${esc((o.created || '').slice(0, 16).replace('T', ' '))}</td><td>${esc(o.country)}</td><td>${esc(o.status)}${o.withdrawal ? ' · <b>Widerruf</b>' : ''}</td><td>${o.total.toFixed(2)} €</td><td class="small">${o.items.map((i) => `${esc(i.name)} (${esc(i.detail)}) ×${i.qty}`).join('<br>')}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Noch keine Bestellungen.</td></tr>'}
</tbody></table></section>
<section class="admin-card"><h2>Widerrufe</h2>${withdrawals.filter(Boolean).map((w) => `<p><b>${esc(w.order)}</b> · ${esc(w.name)} · ${esc(w.email)} · ${esc(w.at)} · ${w.scope === 'part' ? `Teil: ${esc(w.note)}` : 'gesamte Bestellung'}${w.matched ? '' : ' · <span class="warn">Bestellung nicht gefunden</span>'}
<br><a href="mailto:${esc(w.email)}?subject=${encodeURIComponent(`Eingangsbestätigung Ihres Widerrufs – ${w.order}`)}&body=${encodeURIComponent(w.receipt || '')}">Eingangsbestätigung per E-Mail senden</a> · Erstattung nach Rücksendung im PayPal-Konto</p>`).join('') || '<p class="muted">Keine.</p>'}</section>
<section class="admin-grid">
<form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="impressum"><h2>Impressum (Pflichtangaben)</h2>
<p class="small muted">Erscheint in Impressum, AGB, Widerrufsbelehrung und Datenschutzerklärung. Eine Postanschrift ist in Deutschland Pflicht.</p>
${field('operator', 'Name / Firma')}${field('person', 'Vertreten durch (bei Firmen)')}${field('street', 'Straße und Hausnummer')}${field('zip', 'PLZ')}${field('city', 'Ort')}${field('country', 'Land')}
${field('email', 'E-Mail', env.CONTACT_EMAIL || 'support@rubiy.de')}${field('phone', 'Telefon (optional)')}${field('vatId', 'USt-IdNr. (falls vorhanden)')}${field('register', 'Registereintrag (falls vorhanden)')}
${field('responsible', 'Inhaltlich verantwortlich (Name, Anschrift)')}${field('returnAddress', 'Rücksendeadresse (falls abweichend)')}
<h3>Zertifikat (eine Gewerbeerlaubnis, erscheint auf /zertifikat)</h3>${field('certTitle', 'Art des Zertifikats', 'z. B. Nomor Induk Berusaha (NIB) – Online-Handel')}${field('certNumber', 'Nummer')}${field('certIssuer', 'Ausgestellt von', 'z. B. OSS / BKPM, Republik Indonesien')}${field('certDate', 'Ausgestellt am', 'TT.MM.JJJJ')}
<button class="btn gold">Speichern</button></form>
<form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="nft-owner"><h2>NFT-Eigentümer-Wallet</h2>
<p class="small muted">Diese Adresse wird Eigentümerin der 10 Verträge und erhält die 10 % Creator-Gebühr. Nach dem Anlegen der Verträge ist sie fest.</p>
<label class="field"><span>Adresse (0x…)</span><input name="address" value="${esc(ownerCfg?.address || '')}" pattern="0x[0-9a-fA-F]{40}" ${deployed || env.NFT_OWNER ? 'readonly' : ''}></label>
${deployed || env.NFT_OWNER ? '<p class="small">Bereits festgelegt.</p>' : '<button class="btn gold">Speichern</button>'}</form>
<form class="admin-card" method="post" action="/admin/run"><h2>Wartung</h2><p class="small muted">Läuft sonst automatisch (alle 15 Minuten bzw. täglich).</p>
<button class="btn ghost" name="job" value="sync">Bestellungen abgleichen</button> <button class="btn ghost" name="job" value="rates">Kurse aktualisieren</button>
<button class="btn ghost" name="job" value="webhooks">Webhooks prüfen</button> <button class="btn ghost" name="job" value="nft">NFT-Verträge prüfen</button></form>
<div class="admin-card"><h2>Fehlerprotokoll heute</h2>${logs.length ? `<ul class="small">${logs.map((k) => `<li><code>${esc(k)}</code></li>`).join('')}</ul>` : '<p class="muted">Keine Fehler.</p>'}</div>
</section>`;
  return shell('Übersicht', body);
}

const IMPRESSUM_FIELDS = ['operator', 'person', 'street', 'zip', 'city', 'country', 'email', 'phone', 'vatId', 'register', 'responsible', 'returnAddress', 'certTitle', 'certNumber', 'certIssuer', 'certDate'];

export async function admin(request, env, path) {
  const method = request.method;
  if (path === '/admin/login' && method === 'POST') {
    if (!sameOrigin(request)) return html(loginPage(env, 'Ungültige Anfrage.'), 403, H);
    if (await A.locked(env, request)) return html(loginPage(env, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.'), 429, H);
    const form = await request.formData();
    const key = String(form.get('key') || '').trim();
    if (key) {
      if (!same(key, await adminKey(env))) {
        await A.failed(env, request);
        await log(env, 'admin-login-failed', { via: 'key' });
        return html(loginPage(env, 'Anmeldung fehlgeschlagen.'), 401, H);
      }
      await A.cleared(env, request);
      return startSession(env);
    }
    if (!(await A.checkPassword(env, form.get('email'), form.get('password')))) {
      await A.failed(env, request);
      await log(env, 'admin-login-failed', { via: 'password' });
      return html(loginPage(env, 'E-Mail oder Passwort falsch.'), 401, H);
    }
    const t = await A.ticket(env);
    const st = await A.totpState(env);
    if (st?.confirmed) return html(codePage(t), 200, H);
    const fresh = await A.newTotpSecret(env);
    return html(enrolPage(t, fresh.secret, env.ADMIN_EMAIL), 200, H);
  }
  if (path === '/admin/2fa' && method === 'POST') {
    if (!sameOrigin(request)) return html(loginPage(env, 'Ungültige Anfrage.'), 403, H);
    if (await A.locked(env, request)) return html(loginPage(env, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.'), 429, H);
    const form = await request.formData();
    const t = String(form.get('t') || '');
    if (!(await A.ticketOk(env, t))) return html(loginPage(env, 'Die Anmeldung ist abgelaufen. Bitte erneut anmelden.'), 401, H);
    const st = await A.totpState(env);
    if (!st?.secret) return html(loginPage(env, 'Bitte erneut anmelden.'), 401, H);
    if (!st.confirmed) {
      if (await A.confirmTotp(env, form.get('code'))) { await A.cleared(env, request); return startSession(env); }
      await A.failed(env, request);
      return html(enrolPage(t, st.secret, env.ADMIN_EMAIL, 'Code falsch – bitte die Uhrzeit des Telefons prüfen und erneut versuchen.'), 401, H);
    }
    const step = await A.checkCode(st.secret, form.get('code'), st.lastStep || 0);
    if (!step) {
      await A.failed(env, request);
      await log(env, 'admin-login-failed', { via: '2fa' });
      return html(codePage(t, 'Code falsch oder bereits benutzt.'), 401, H);
    }
    await putJSON(env.DATA, 'private/admin-totp.json', { ...st, lastStep: step });
    await A.cleared(env, request);
    return startSession(env);
  }
  if (!(await session(request, env))) {
    await adminKey(env); // make sure the key exists before the owner looks for it
    return html(loginPage(env), 200, H);
  }
  if (path === '/admin/logout') return new Response(null, { status: 303, headers: { ...H, location: '/admin', 'set-cookie': `${COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict` } });
  if (method === 'POST' && !sameOrigin(request)) return html(shell('Fehler', '<p class="warn">Ungültige Anfrage.</p>'), 403, H);
  if (path === '/admin/save' && method === 'POST') {
    const form = await request.formData();
    const type = form.get('type');
    if (type === 'impressum') {
      const doc = Object.fromEntries(IMPRESSUM_FIELDS.map((k) => [k, String(form.get(k) || '').trim().slice(0, 300)]).filter(([, v]) => v));
      if (doc.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(doc.email)) return html(await dashboard(env, 'E-Mail-Adresse ungültig.'), 400, H);
      await putJSON(env.DATA, 'config/impressum.json', { ...doc, updated: new Date().toISOString() });
      return html(await dashboard(env, 'Impressum gespeichert.'), 200, H);
    }
    if (type === 'nft-owner') {
      const a = String(form.get('address') || '').trim();
      const st = await nftState(env);
      if (env.NFT_OWNER || Object.keys(st?.contracts || {}).length) return html(await dashboard(env, 'Die Eigentümer-Wallet ist bereits festgelegt.'), 409, H);
      if (!isAddress(a)) return html(await dashboard(env, 'Das ist keine gültige Adresse (0x + 40 Zeichen).'), 400, H);
      await putJSON(env.DATA, 'config/nft-owner.json', { address: checksum(a), updated: new Date().toISOString() });
      return html(await dashboard(env, 'NFT-Eigentümer-Wallet gespeichert.'), 200, H);
    }
  }
  if (path === '/admin/run' && method === 'POST') {
    const job = (await request.formData()).get('job');
    let out = '';
    try {
      if (job === 'sync') { await sync(env); out = 'Bestellungen abgeglichen.'; }
      if (job === 'rates') { const r = await refreshRates(env); out = r ? `Kurse: 1 € = ${r.usd} USD (${r.date}).` : 'Kurse nicht erreichbar.'; }
      if (job === 'webhooks') { out = await webhooks(env, true); }
      if (job === 'nft') { const r = await deployStep(env); out = `NFT: ${r.state}${r.left !== undefined ? ` (${r.left} offen)` : ''}.`; }
    } catch (e) { out = `Fehler: ${e.message}`; }
    return html(await dashboard(env, out), 200, H);
  }
  if (path === '/admin/status.json') return json(await nftStatus(env), 200, H);
  if (path === '/admin/reklamationen') return html(shell('Reklamationen', await complaintsAdmin(env)), 200, H);
  if (path === '/admin/verkaeufe') return html(shell('Verkäufe', await salesPage(env, new URL(request.url))), 200, H);
  if (path === '/admin/verkaeufe.csv') return salesCsv(env, new URL(request.url));
  let m = path.match(/^\/admin\/bestellung\/(RB-\d{6}-[A-Z0-9]{6})$/);
  if (m) {
    if (method === 'POST') {
      const form = await request.formData();
      const note = String(form.get('note') || '').trim().slice(0, 2000);
      const doc = await getJSON(env.DATA, `orders/${m[1]}.json`);
      if (doc && note) { doc.notes = [...(doc.notes || []), { at: new Date().toISOString(), text: note }]; await putJSON(env.DATA, `orders/${m[1]}.json`, doc); }
    }
    const body = await orderDetail(env, m[1]);
    return html(shell(m[1], body || '<p class="warn">Bestellung nicht gefunden.</p>'), body ? 200 : 404, H);
  }
  return html(await dashboard(env), 200, H);
}

// Registers our webhooks at PayPal and Printify (production only; also from the daily cron).
export async function webhooks(env, force = false) {
  const site = (env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
  if (env.REGISTER_WEBHOOKS !== '1' && !force) return 'Webhooks: nur in der Produktion.';
  const out = [];
  if (paypalReady(env)) {
    const r = await ensureWebhook(env, `${site}/api/paypal/webhook`).catch((e) => ({ error: e.message }));
    out.push(`PayPal: ${r.id ? 'aktiv' : `Fehler (${r.error})`}`);
  }
  if (printifyReady(env)) {
    const r = await shopId(env, await loadCatalog(env)).then((shop) => ensureWebhooks(env, shop, `${site}/api/printify/webhook`)).catch((e) => ({ error: e.message }));
    out.push(`Printify: ${r.topics ? `${Object.keys(r.topics).length} aktiv` : `Fehler (${r.error})`}`);
  }
  return out.join(' · ') || 'Keine Zugangsdaten.';
}

