// /admin – the owner's control room: real figures (orders, works, catalog, rates, free-tier usage with 70/90/100 %
// warnings), NFT and webhook state, withdrawals, and the two things only the owner can provide (Impressum details and
// the NFT owner wallet). No GitHub step: the access key is created by the Worker itself and stored in the private
// bucket – the owner reads it in the Cloudflare dashboard (R2 → rubiy-data → private/admin-key.txt).
import qrcode from 'qrcode-generator';
import { getJSON, putJSON } from './store.js';
import { esc, json, html, sign, verify, b64url, same, log } from './util.js';
import { loadIndex, loadCatalog, loadRates } from './catalog.js';
import { status as nftStatus, nftState, chainOf, estimate, planStep, deployState } from './nft.js';
import { CHAINS, isAddress, checksum } from './eth.js';
import { sync, fulfil, fulfilMode, awaiting, MODE_KEY } from './orders.js';
import { refreshRates } from './rates.js';
import { ensureWebhooks, printifyReady, shopId } from './printify.js';
import { ensureWebhook, paypalReady } from './paypal.js';
import * as A from './auth.js';
import { salesPage, salesCsv, orderDetail, money as salesMoney } from './sales.js';
import { complaintsAdmin } from './member.js';
import { ADMIN_LANGS, ADMIN_NAMES, adminLang, textOf, statusOf, eurOf, numOf, intlOf, fill } from './admin-text.js';
import { panel, icon } from './panel.js';
import { LINES, GROUPS } from './lines.js';
import { printFile, printSize, DOWNLOAD_LONG, PRINT_LONG } from './print.js';
import { soldSet } from './nft-sale.js';
import { canvasList, canvasSet, CANVAS_STATES } from './kanvas.js';
import { trackLink } from './nft-pages.js';
import { GALLERIES, gallery } from './galleries.js';
import { workTitle } from './worktext.js';
import { quote, settings, multOf, MULT_MIN, MULT_MAX } from './pricing.js';
import { loadPrintful, productsPage, printfulReady } from './printful.js';
import { ensurePfWebhook } from './printful-shop.js';
import { printifyPage, printfulPage, providerData } from './admin-providers.js';
import { invoicePage, noInvoicePage, parcelsOf } from './invoice.js';
import { documentsOf, TAX_MODES } from './invoices.js';
import { partnerAction, partnerPage, partnersPage, partnerStatement, partnerWord } from './partner-admin.js';
import { waiting as partnersWaiting } from './partner.js';
import { WM } from './pages.js';
import { booksPage, booksCsv, booksWord, bookDoc, gapsNote, printfulFile, printifyRecord } from './admin-books.js';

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

// Every admin page: a classic control panel (menu on the left, owner 21 Dec 2026), its own language (id/en/de, switch at
// the top right), translate="no" so the browser does not machine-translate it. Sign-in pages have no menu.
const SECTIONS = [['ringkasan', 'overview', 'home'], ['pesanan', 'latest', 'orders']];
function shell(lang, title, body, here = '/admin', bare = false) {
  const t = textOf(lang);
  const zu = encodeURIComponent(/^\/admin(\/[a-z0-9/.-]*)?$/i.test(here) && !/\/(save|run|login|2fa|logout)$/.test(here) ? here : '/admin');
  const tools = ADMIN_LANGS.map((l) => `<a href="/admin/sprache/${l}?zu=${zu}" class="${l === lang ? 'on' : ''}" lang="${l}" hreflang="${l}" title="${esc(ADMIN_NAMES[l])}">${l.toUpperCase()}</a>`).join('');
  const sec = (id, label, ic) => ({ href: `/admin#${id}`, label, icon: ic, section: here === '/admin' });
  const nav = bare ? [] : [
    ...SECTIONS.map(([id, k, ic]) => sec(id, t[k], ic)),
    { href: '/admin/verkaeufe', label: t.sales, icon: 'chart', on: here.startsWith('/admin/verkaeufe') },
    { href: '/admin/rechnungen', label: booksWord(lang), icon: 'doc', on: here.startsWith('/admin/rechnung') },
    { href: '/admin/reklamationen', label: t.complaints, icon: 'alert', on: here.startsWith('/admin/reklamationen') },
    { href: '/admin/kanvas', label: t.kLink, icon: 'gem', on: here.startsWith('/admin/kanvas') },
    { href: '/admin/mitra', label: partnerWord(lang), icon: 'user', on: here.startsWith('/admin/mitra') },
    { group: t.gPrint },
    sec('menunggu', t.nAwait, 'orders'),
    { href: '/admin/printify', label: 'Printify', icon: 'store', on: here.startsWith('/admin/printify') },
    { href: '/admin/printful', label: 'Printful', icon: 'store', on: here.startsWith('/admin/printful') },
    { href: '/admin/produk', label: t.nCompare, icon: 'chart', on: here.startsWith('/admin/produk') },
    sec('pencetak', t.nPrinters, 'card'),
    { group: t.gShop },
    sec('harga', t.pricing, 'tag'), sec('katalog', t.gallery, 'image'), sec('pembayaran', t.payments, 'card'), sec('nft', 'NFT', 'hex'),
    { group: t.gSystem },
    sec('pemakaian', t.freeTier, 'gauge'), sec('widerruf', t.withdrawals, 'undo'), sec('impressum', t.impTitle, 'doc'), sec('pemeliharaan', t.maint, 'wrench'),
    { href: '/', label: 'rubiy.de ↗', icon: 'store' },
    { href: '/admin/logout', label: t.logout, icon: 'out' },
  ];
  return panel({ lang, title, brand: t.admin, home: '/admin', nav, tools, body, scripts: '<script src="/admin.js?v=20261227a" defer></script>' });
}

const bare = (lang, title, body) => shell(lang, title, body, '/admin', true);

// Print files for the owner (22 Dec 2026: „pastikan di portal admin bisa download karya NFT untuk di cetak, saat download
// otomatis di Resize biar filenya jadi sangat besar dan tajam“): the stored original stays small, src/print.js enlarges
// it while it is downloaded.
const titleOf = (w, lang) => (w ? workTitle(w, lang) || w.title?.[lang] || w.title?.en || w.title?.de || (typeof w.title === 'string' ? w.title : '') || w.id : '');
const galleryName = (g, lang) => g.name[lang] || g.name.en;
const dlLinks = (t, id) => `<a class="btn gold" href="/admin/cetak/${esc(id)}.jpg" download>${esc(t.printBig)}</a> <a class="small" href="/admin/cetak/${esc(id)}-ringan.jpg" download>${esc(t.printLight)}</a>`;
function printCard(t, lang, index, sold) {
  const byId = new Map((index?.works || []).map((w) => [w.id, w]));
  const ids = [...sold].sort();
  const count = (slug) => (index?.works || []).filter((w) => w.gallery === slug).length;
  return `<div class="admin-card"><h2>${esc(t.printTitle)}</h2><p class="small muted">${esc(t.printNote)}</p>
<p><a class="btn gold" href="/admin/kanvas">${esc(t.kLink)} →</a></p>
<h3>${esc(t.printSold)}</h3>${ids.length ? `<div class="table-wrap"><table class="admin-table"><tbody>${ids.map((id) => `<tr><td><code>${esc(id)}</code></td><td>${esc(titleOf(byId.get(id), lang))}</td><td>${dlLinks(t, id)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(t.printNoSold)}</p>`}
<h3>${esc(t.printGalleries)}</h3><p>${GALLERIES.map((g) => `<a class="btn ghost" href="/admin/cetak/${g.slug}">${esc(galleryName(g, lang))} · ${count(g.slug)}</a>`).join(' ')}</p></div>`;
}
// Canvas claims from NFT owners (owner, 22 Dec 2026: „munculkan di portal admin semua yg claim NFT untuk di cetak“; 28 Dec:
// „Nanti portal admin menerima pesanan dr member, dan langsung memesan ke perusahaan itu dengan detil yg di isi member“): the
// member's choice and address, the order at the print shop with its cost, one button to accept it while it waits (manual
// path, a wish, or a print shop that could not charge), and the parcel. A canvas can still be sent another way by hand.
async function canvasPage(env, lang) {
  const t = textOf(lang);
  const [list, index, rates] = await Promise.all([canvasList(env), loadIndex(env), loadRates(env)]);
  const eur = eurOf(lang);
  const byId = new Map((index?.works || []).map((w) => [w.id, w]));
  const cards = list.map((c) => {
    const a = c.address || {};
    const addr = [a.name, a.street, a.extra, [a.zip, a.city].filter(Boolean).join(' '), a.region, a.country].filter(Boolean).map(esc).join('<br>');
    const tr = trackLink(c);
    const o = c.orderDoc;
    const x = o && salesMoney(o, Number(rates?.usd) || 0);
    const waits = o && (o.status === 'paid' || o.sendError);
    return `<article class="admin-card" id="${esc(c.work)}"><h2>${esc(titleOf(byId.get(c.work), lang))} <code class="small">${esc(c.work)}</code></h2>
<dl class="kv"><dt>${esc(t.kStatus)}</dt><dd><b>${esc(t.kSt[c.status] || c.status)}</b></dd><dt>${esc(t.kAt)}</dt><dd>${esc(String(c.at).slice(0, 16).replace('T', ' '))}</dd>
<dt>${esc(t.kValue)}</dt><dd>${esc(new Intl.NumberFormat(intlOf(lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(c.usd) || 0))}</dd><dt>${esc(t.kCanvas)}</dt><dd>${c.canvas ? `<b>${esc(c.canvas.name)}</b><br>` : ''}${esc(c.size?.label || '—')}${c.size?.best ? ` <span class="small muted">(${esc(t.kBest)})</span>` : ''}</dd>
<dt>${esc(t.kOrder)}</dt><dd>${c.order ? `<a href="/admin/bestellung/${esc(c.order)}"><code>${esc(c.order)}</code></a>` : esc(t.kNoOrder)}</dd>${x?.pf ? `<dt>${esc(t.kCost)}</dt><dd>${eur(x.pf)}</dd>` : ''}${c.wish ? `<dt>${esc(t.kWish)}</dt><dd><b>${esc(c.wish)}</b></dd>` : ''}
<dt>${esc(t.kAddress)}</dt><dd>${addr}</dd><dt>${esc(t.kContact)}</dt><dd>${esc(a.phone || '')}<br>${esc(a.email || '')}</dd><dt>${esc(t.kWallet)}</dt><dd><code>${esc(c.wallet || '')}</code></dd>
${c.number ? `<dt>${esc(t.kNumber)}</dt><dd>${esc(c.carrier || '')} <code>${esc(c.number)}</code>${tr ? ` <a href="${esc(tr)}" target="_blank" rel="noopener">↗</a>` : ''}</dd>` : ''}</dl>
${o?.sendError ? `<p class="warn">${esc(t.sendErr)}: ${esc(o.sendError.text)}</p>` : ''}${waits && c.wish ? `<p class="note">${esc(t.kWaitWish)}</p>` : ''}
${waits ? `<form method="post" action="/admin/bestellung/${esc(c.order)}"><input type="hidden" name="action" value="fulfil"><p><button class="btn gold" data-confirm="${esc(`${c.order}: ${t.sendConfirm}`)}">${esc(t.kAccept)}</button></p></form>` : ''}
<details${c.order && !c.own ? '' : ' open'}><summary>${esc(t.kOwn)}</summary><p class="small muted">${esc(t.kOwnNote)}</p><p>${dlLinks(t, c.work)}</p>
<form method="post" action="/admin/save" class="admin-grid"><input type="hidden" name="type" value="canvas"><input type="hidden" name="work" value="${esc(c.work)}">
<label class="field"><span>${esc(t.kStatus)}</span><select name="status">${CANVAS_STATES.map((s) => `<option value="${s}" ${s === c.status ? 'selected' : ''}>${esc(t.kSt[s])}</option>`).join('')}</select></label>
<label class="field"><span>${esc(t.kCarrier)}</span><input name="carrier" value="${esc(c.carrier || '')}" maxlength="60" placeholder="DHL"></label>
<label class="field"><span>${esc(t.kNumber)}</span><input name="number" value="${esc(c.number || '')}" maxlength="80"></label>
<label class="field"><span>${esc(t.kUrl)}</span><input name="url" type="url" value="${esc(c.url || '')}" placeholder="https://"></label>
<p><button class="btn ghost">${esc(t.save)}</button></p></form></details></article>`;
  }).join('');
  return `<div class="admin-card"><h1>${esc(t.kTitle)}</h1><p class="small muted">${esc(t.kNote)}</p></div>${cards || `<div class="admin-card"><p class="muted">${esc(t.kNone)}</p></div>`}`;
}

async function printPage(env, lang, slug) {
  const t = textOf(lang);
  const [index, sold] = await Promise.all([loadIndex(env), soldSet(env).catch(() => new Set())]);
  const works = (index?.works || []).filter((w) => w.gallery === slug).sort((a, b) => a.id.localeCompare(b.id));
  const cdn = (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
  const rows = works.map((w) => {
    const [pw, ph] = printSize(w.mw || w.w, w.mh || w.h, DOWNLOAD_LONG);
    return `<tr><td><img src="${cdn}/t/${esc(w.id)}.webp?${WM}" alt="" width="56" height="56" loading="lazy"></td><td><b>${esc(titleOf(w, lang))}</b><br><code class="small">${esc(w.id)}</code>${sold.has(w.id) ? ` · <b>${esc(t.printSoldBadge)}</b>` : ''}</td><td class="small">${pw} × ${ph} px</td><td>${dlLinks(t, w.id)}</td></tr>`;
  }).join('');
  return `<p><a href="/admin#nft">← NFT</a></p><div class="admin-card"><h2>${esc(t.printTitle)} · ${esc(galleryName(gallery(slug), lang))}</h2><p class="small muted">${esc(t.printNote)} ${esc(t.printWait)}</p>
${works.length ? `<div class="table-wrap"><table class="admin-table"><tbody>${rows}</tbody></table></div>` : `<p class="muted">${esc(t.printNone)}</p>`}</div>`;
}
const eye = (t) => `<button type="button" class="eye" data-eye aria-pressed="false" data-show="${esc(t.show)}" data-hide="${esc(t.hide)}">${esc(t.show)}</button>`;

function loginPage(env, lang, msg = '') {
  const t = textOf(lang);
  const pw = A.passwordReady(env);
  return bare(lang, t.signIn, `<form method="post" action="/admin/login" class="admin-card narrow"><h1>${esc(t.signIn)}</h1>
${pw ? `<label class="field"><span>${esc(t.email)}</span><input name="email" type="email" autocomplete="username"></label>
<label class="field pw"><span>${esc(t.password)}</span><span class="pw-row"><input name="password" type="password" autocomplete="current-password">${eye(t)}</span></label>` : `<p class="small muted">${esc(t.pwMissing)}</p>`}
<details ${pw ? '' : 'open'}><summary class="small">${esc(t.withKey)}</summary>
<p class="small muted">${esc(t.keyWhere)} R2 → <b>rubiy-data</b> → <code>${KEY_FILE}</code>.</p>
<label class="field pw"><span>${esc(t.key)}</span><span class="pw-row"><input name="key" type="password" autocomplete="new-password" data-lpignore="true" data-1p-ignore>${eye(t)}</span></label></details>
<button class="btn gold">${esc(t.next)}</button>${msg ? `<p class="warn">${esc(msg)}</p>` : ''}</form>`);
}

function codePage(lang, tk, msg = '') {
  const t = textOf(lang);
  return bare(lang, t.codeTitle, `<form method="post" action="/admin/2fa" class="admin-card narrow"><h1>${esc(t.codeTitle)}</h1>
<p>${esc(t.codeText)}</p><input type="hidden" name="t" value="${esc(tk)}">
<label class="field"><span>${esc(t.code)}</span><input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" required autocomplete="one-time-code" autofocus></label>
<button class="btn gold">${esc(t.signIn)}</button>${msg ? `<p class="warn">${esc(msg)}</p>` : ''}</form>`);
}

// QR code of the otpauth link, drawn on the server as SVG (no external service sees the key)
function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
}

function enrolPage(lang, tk, secret, account, msg = '') {
  const t = textOf(lang);
  const grouped = secret.match(/.{1,4}/g).join(' ');
  return bare(lang, t.enrolShort, `<form method="post" action="/admin/2fa" class="admin-card narrow"><h1>${esc(t.enrolTitle)}</h1>
<ol class="small"><li>${esc(t.enrol1)}</li>
<li>${esc(t.enrol2)} <a href="${esc(A.otpauth(secret, account))}">${esc(t.enrolOpen)}</a> ${esc(t.enrolHand)}</li></ol>
<div class="qr">${qrSvg(A.otpauth(secret, account))}</div><p class="small">${esc(t.enrolScan)}</p>
<p class="secret"><code>${esc(grouped)}</code></p><p class="small muted">${esc(t.enrolNote)}</p>
<input type="hidden" name="t" value="${esc(tk)}"><input type="hidden" name="enrol" value="1">
<label class="field"><span>${esc(t.codeFromApp)}</span><input name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" required autocomplete="one-time-code"></label>
<button class="btn gold">${esc(t.confirmSignIn)}</button>${msg ? `<p class="warn">${esc(msg)}</p>` : ''}</form>`);
}

async function startSession(env) {
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const sig = await sign(env, 'admin', 'session', exp);
  return new Response(null, { status: 303, headers: { ...H, location: '/admin', 'set-cookie': `${COOKIE}=${exp}.${sig}; Path=/admin; Max-Age=43200; HttpOnly; Secure; SameSite=Strict` } });
}

const pct = (used, limit) => (limit ? Math.round((used / limit) * 1000) / 10 : 0);
function meter(lang, label, used, limit, unit = '') {
  const t = textOf(lang);
  const num = numOf(lang);
  if (used === null || used === undefined) return `<div class="meter na"><span>${esc(label)}</span><b>${esc(t.unknown)}</b><i style="--p:0%"></i><em></em></div>`;
  const p = pct(used, limit);
  const cls = p >= 100 ? 'stop' : p >= 90 ? 'hot' : p >= 70 ? 'warm' : 'ok';
  const note = p >= 100 ? t.limitReached : p >= 90 ? t.almost : p >= 70 ? t.watch : '';
  return `<div class="meter ${cls}"><span>${esc(label)}</span><b>${num(used)} / ${num(limit)} ${esc(unit)}</b><i style="--p:${Math.min(100, p)}%"></i><em>${num(p)} %${note ? ` · ${esc(note)}` : ''}</em></div>`;
}

function ymd(d) { return d.toISOString().slice(2, 10).replace(/-/g, ''); }
const stamp = (iso, lang) => (iso ? new Date(iso).toLocaleString(intlOf(lang), { timeZone: lang === 'id' ? 'Asia/Jakarta' : 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' }) : '–');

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

const NOTICE = 'private/admin-notice.json';
// Messages after a save or a job: the page redirects (no form re-sent on reload) and shows the message once.
async function notice(env, lang, q) {
  const t = textOf(lang);
  if (!q) return '';
  if (q === 'run') {
    const n = await getJSON(env.DATA, NOTICE);
    if (!n || Date.now() - Date.parse(n.at) > 300_000) return '';
    return n[lang] || n.en || '';
  }
  return t[q] && typeof t[q] === 'string' ? t[q] : '';
}

async function dashboard(env, lang, msg = '', warn = false) {
  const t = textOf(lang);
  const ST = statusOf(lang);
  const eur = eurOf(lang);
  const mode = await fulfilMode(env);
  const [index, catalog, rates, nft, usage, orders, imp, ownerCfg, est, sold] = await Promise.all([
    loadIndex(env), loadCatalog(env), loadRates(env), nftStatus(env), getJSON(env.DATA, 'stats/usage.json'), recentOrders(env),
    getJSON(env.DATA, 'config/impressum.json'), getJSON(env.DATA, 'config/nft-owner.json'), estimate(env).catch(() => null),
    soldSet(env).catch(() => new Set()),
  ]);
  const wd = (await env.DATA.list({ prefix: 'withdrawals/', limit: 1000 })).objects.slice(-15).reverse();
  const withdrawals = (await Promise.all(wd.map((o) => getJSON(env.DATA, o.key)))).filter(Boolean);
  const today = new Date().toISOString().slice(0, 10);
  const logs = (await env.DATA.list({ prefix: `log/${today}/`, limit: 1000 })).objects.map((o) => o.key.split('/').pop()).filter((k) => /failed|error|dispute/.test(k)).slice(-12);
  const [ppHook, pfHook, hookTry, pfulHook, waitIds] = await Promise.all([getJSON(env.DATA, `config/paypal-webhook-${env.PAYPAL_MODE === 'sandbox' ? 'sandbox' : 'live'}.json`), getJSON(env.DATA, 'config/printify-webhooks.json'), getJSON(env.DATA, 'config/webhook-status.json'), getJSON(env.DATA, 'config/printful-webhook.json'), awaiting(env).catch(() => [])]);
  const waiting = (await Promise.all(waitIds.slice(0, 50).map((id) => getJSON(env.DATA, `orders/${id}.json`)))).filter(Boolean).sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const paid = orders.filter((o) => !o.gift && ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'].includes(o.status));
  const revenue = paid.reduce((n, o) => n + o.total, 0);
  const weekAgo = Date.now() - 7 * 864e5;
  const revenue7 = paid.filter((o) => Date.parse(o.created) >= weekAgo).reduce((n, o) => n + o.total, 0);
  const aov = paid.length ? revenue / paid.length : 0;
  const printerOf = (i) => (i.provider === 'printful' ? 'printful' : 'printify');
  const split = paid.flatMap((o) => o.items).reduce((m, i) => ({ ...m, [printerOf(i)]: (m[printerOf(i)] || 0) + (i.qty || 1) }), {});
  const printers = (o) => [...new Set(o.items.map(printerOf))].map((x) => (x === 'printful' ? 'Printful' : 'Printify')).join(' + ');
  const byStatus = orders.reduce((m, o) => ({ ...m, [o.status]: (m[o.status] || 0) + 1 }), {});
  const chain = CHAINS[chainOf(env)];
  const variants = catalog ? Object.values(catalog.lines).reduce((n, l) => n + l.variants.length, 0) : 0;
  const u = usage || {};
  const warnS = (x) => `<span class="warn">${esc(x)}</span>`;
  const okS = (x) => `<span class="ok">${esc(x)}</span>`;
  const usageHtml = usage ? `<div class="meters">${[
    meter(lang, t.mReq, u.workersRequests, 100000),
    meter(lang, t.mAi, u.neurons === undefined ? null : Math.round(u.neurons), 10000),
    meter(lang, t.mR2, u.r2Bytes === undefined ? null : Math.round(u.r2Bytes / 1e6), 10000, 'MB'),
    meter(lang, t.mA, u.r2ClassA, 1000000),
    meter(lang, t.mB, u.r2ClassB, 10000000),
  ].join('')}</div><p class="muted small">${esc(fill(t.usageNote, { at: stamp(u.at, lang) }))}</p>` : `<p class="muted">${esc(t.noUsage)}</p>`;
  const c = imp || {};
  const field = (k, label, ph = '') => `<label class="field"><span>${esc(label)}</span><input name="${k}" value="${esc(c[k] || '')}" placeholder="${esc(ph)}"></label>`;
  const deployed = Object.values(nft.contracts).filter(Boolean).length;
  const ppState = ppHook?.id ? okS(t.registered) : warnS(t.notRegistered);
  const pfCount = Object.keys(pfHook?.topics || {}).length;
  const pfState = pfCount ? okS(fill(t.nRegistered, { n: pfCount })) : warnS(t.notRegistered);
  const tryErr = [hookTry?.paypal?.error && `PayPal: ${hookTry.paypal.error}`, hookTry?.printify?.error && `Printify: ${hookTry.printify.error}`, hookTry?.printful?.error && `Printful: ${hookTry.printful.error}`].filter(Boolean).join(' · ');
  const pfulState = pfulHook?.ok ? okS(t.registered) : warnS(t.notRegistered);
  const gas = est ? `<p class="small">${esc(fill(t.needPer, { e: est.per.toFixed(6), n: 10 - deployed || 10, t: (est.per * (10 - deployed || 10)).toFixed(6) }))} · ${esc(t.gasWallet)}: ${est.balance.toFixed(6)} ETH</p>` : '';
  // Prices: the owner's factor and what it gives for one variant of every product, delivered to Germany.
  const ps = settings(env, rates?.pricing);
  const cfg = rates?.pricing || {};
  const examples = rates && catalog ? LINES.map((l) => {
    const c = catalog.lines[`${l.key}:${l.bp}`];
    const vs = (c?.variants || []).filter((v) => v.ship?.DE).sort((a, b) => a.cost - b.cost);
    const v = vs[Math.floor(vs.length / 2)];
    const q = v && quote({ cost: v.cost, ship: v.ship.DE[0], country: 'DE', origin: c.provider.country, group: l.group }, rates, ps);
    return q ? { l, v, q, prod: v.cost / 100 / rates.usd } : null;
  }).filter(Boolean) : [];
  const todo = [
    !catalog && `${t.catalog}: ${t.missing}`, !rates && `${t.rates}: ${t.missing}`,
    !paypalReady(env) && `${t.paypal}: ${t.noCreds}`, !printifyReady(env) && `${t.printify}: ${t.noKey}`,
    paypalReady(env) && !ppHook?.id && `${t.paypal} · ${t.webhook}: ${t.notRegistered}`,
    printfulReady(env) && !pfulHook?.ok && `${t.printful} · ${t.webhook}: ${t.notRegistered}`,
    waiting.length && fill(t.fAwait, { n: waiting.length }),
    !nft.owner && `${t.ownerTitle}: ${t.enterBelow}`, !nft.gasWallet && `${t.gasWallet}: ${t.keysMissing}`,
    !c.operator && `${t.impTitle}: ${t.missing}`,
  ].filter(Boolean);
  const ownerNow = ownerCfg?.address || env.NFT_OWNER || '';
  const orderTable = (list, filterable) => `<div class="table-wrap"><table class="admin-table stack"${filterable ? ' data-filter-table="orders"' : ''}><thead><tr><th>${esc(t.thNo)}</th><th>${esc(t.thDate)}</th><th>${esc(t.thCountry)}</th><th>${esc(t.thStatus)}</th><th>${esc(t.thPrinter)}</th><th class="num">${esc(t.thTotal)}</th><th>${esc(t.thItems)}</th></tr></thead><tbody>
${list.map((o) => `<tr data-status="${esc(o.status)}" data-text="${esc(`${o.id} ${o.country} ${o.items.map((i) => i.name).join(' ')}`.toLowerCase())}"><td data-label="${esc(t.thNo)}"><a href="/admin/bestellung/${esc(o.id)}"><code>${esc(o.id)}</code></a></td><td data-label="${esc(t.thDate)}">${esc(stamp(o.created, lang))}</td><td data-label="${esc(t.thCountry)}">${esc(o.country)}</td><td data-label="${esc(t.thStatus)}"><span class="pill st-${esc(o.status)}">${esc(ST[o.status] || o.status)}</span>${o.withdrawal ? ` · <b>${esc(t.withdrawal)}</b>` : ''}</td><td data-label="${esc(t.thPrinter)}">${esc(printers(o))}</td><td class="num" data-label="${esc(t.thTotal)}">${o.gift ? `<em class="pill">${esc(t.gift)}</em>` : eur(o.total)}</td><td class="small" data-label="${esc(t.thItems)}">${o.items.map((i) => `${esc(i.name)} (${esc(i.detail)}) ×${i.qty}`).join('<br>')}</td></tr>`).join('') || `<tr><td colspan="7" class="muted">${esc(t.noOrders)}</td></tr>`}
</tbody></table></div>`;
  const sec = (id, title, html) => `<section id="${id}" class="cp-section" data-cp-section data-title="${esc(title)}">${html}</section>`;
  const body = `${msg ? `<p class="${warn ? 'warn' : 'okay'} admin-msg">${esc(msg)}</p>` : ''}
${sec('ringkasan', t.overview, `<div class="kpis">
<a class="${waiting.length ? 'bad' : 'good'}" href="/admin#menunggu"><span>${esc(t.kAwait)}</span><b>${waiting.length}</b><small>${esc(t.nAwait)} →</small></a>
<div class="good"><span>${esc(t.revenue)} · 30</span><b>${eur(revenue)}</b><small>${esc(t.paid)}: ${paid.length}</small></div>
<div><span>${esc(t.kRev7)}</span><b>${eur(revenue7)}</b></div>
<div><span>${esc(t.kAov)}</span><b>${eur(aov)}</b></div>
<div><span>${esc(t.orders30)}</span><b>${orders.length}</b></div>
<div class="hl"><span>${esc(t.priceTitle)}</span><b>× ${String(ps.mult).replace('.', lang === 'en' ? '.' : ',')}</b><small>Printful × ${String(ps.printful ?? ps.mult).replace('.', lang === 'en' ? '.' : ',')}</small></div>
<div><span>${esc(t.works)}</span><b>${numOf(lang)(index?.works?.length || 0)}</b></div>
<div class="${deployed ? 'good' : 'bad'}"><span>NFT · ${esc(t.contracts)}</span><b>${deployed}/10</b></div></div>
<div class="admin-card"><h2>${esc(t.quick)}</h2><div class="quick">
<a href="/admin#menunggu">${icon('orders')}<span>${esc(t.qSend)}</span>${waiting.length ? `<em class="badge">${waiting.length}</em>` : ''}</a>
<a href="/admin/produk">${icon('tag')}<span>${esc(t.qPrices)}</span></a>
<a href="/admin#pencetak">${icon('card')}<span>${esc(t.nPrinters)}</span></a>
<a href="/admin/verkaeufe">${icon('chart')}<span>${esc(t.qSales)}</span></a>
<a href="/admin#harga">${icon('gauge')}<span>${esc(t.pricing)}</span></a>
<a href="/" target="_blank" rel="noopener">${icon('store')}<span>${esc(t.qShop)}</span></a></div></div>
<div class="admin-grid"><div class="admin-card"><h2>${esc(t.todo)}</h2>${todo.length ? `<ul class="todo">${todo.map((x) => `<li class="warn">${esc(x)}</li>`).join('')}</ul>` : `<p class="ok">${esc(t.allGood)}</p>`}</div>
<div class="admin-card"><h2>${esc(t.splitTitle)}</h2>${['printify', 'printful'].map((k) => { const n = split[k] || 0; const all = (split.printify || 0) + (split.printful || 0); return `<div class="bar-row"><span>${k === 'printful' ? 'Printful' : 'Printify'}</span><i><b style="width:${all ? Math.round((n / all) * 100) : 0}%"></b></i><em>${n} ${esc(t.items)}</em></div>`; }).join('')}
<p class="small muted">${Object.entries(byStatus).map(([k, v]) => `${esc(ST[k] || k)}: ${v}`).join(' · ') || '–'}</p></div></div>
<div class="admin-card"><h2>${esc(t.recent)}</h2>${orderTable(orders.slice(0, 5), false)}<p><a class="btn ghost" href="/admin#pesanan">${esc(t.latest)} →</a></p></div>`)}
${sec('menunggu', t.nAwait, `<div class="admin-card"><h2>${esc(t.awaitTitle)}</h2><p class="note">${esc(t.awaitNote)}</p>
${waiting.length ? `<div class="table-wrap"><table class="admin-table stack"><thead><tr><th>${esc(t.thNo)}</th><th>${esc(t.thDate)}</th><th>${esc(t.thCountry)}</th><th>${esc(t.thPrinter)}</th><th class="num">${esc(t.thTotal)}</th><th>${esc(t.thItems)}</th><th>${esc(t.thAction)}</th></tr></thead><tbody>
${waiting.map((o) => `<tr><td data-label="${esc(t.thNo)}"><a href="/admin/bestellung/${esc(o.id)}"><code>${esc(o.id)}</code></a></td><td data-label="${esc(t.thDate)}">${esc(stamp(o.created, lang))}</td><td data-label="${esc(t.thCountry)}">${esc(o.country)}</td><td data-label="${esc(t.thPrinter)}">${esc(printers(o))}</td><td class="num" data-label="${esc(t.thTotal)}">${o.gift ? `<em class="pill">${esc(t.gift)}</em>` : eur(o.total)}</td><td class="small" data-label="${esc(t.thItems)}">${o.items.map((i) => `${esc(i.name)} (${esc(i.detail)}) ×${i.qty}`).join('<br>')}</td>
<td data-label="${esc(t.thAction)}"><form method="post" action="/admin/bestellung/${esc(o.id)}" class="inline"><input type="hidden" name="action" value="fulfil"><button class="btn gold" data-confirm="${esc(`${o.id}: ${t.sendConfirm}`)}">${esc(t.send)}</button></form> <a class="btn ghost" href="/admin/bestellung/${esc(o.id)}">${esc(t.open)}</a></td></tr>`).join('')}
</tbody></table></div>` : `<p class="ok">${esc(t.awaitNone)}</p>`}</div>`)}
${sec('pesanan', t.latest, `<div class="admin-card"><h2>${esc(t.latest)}</h2>
<div class="admin-filter" data-filter="orders"><input type="search" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" data-filter-q><select data-filter-status aria-label="${esc(t.thStatus)}"><option value="">${esc(t.allStatus)}</option>${[...new Set(orders.map((o) => o.status))].map((k) => `<option value="${esc(k)}">${esc(ST[k] || k)}</option>`).join('')}</select></div>
${orderTable(orders.slice(0, 50), true)}<p class="muted small" data-filter-none hidden>${esc(t.noMatch)}</p></div>`)}
${sec('harga', t.pricing, `<div class="admin-grid"><a class="admin-card provider-card" href="/admin/printify"><h2>Printify</h2><p class="big">× ${String(ps.mult).replace('.', lang === 'en' ? '.' : ',')}</p><p class="small muted">${esc(t.pyCard)}</p><span class="btn ghost">${esc(t.manage)} →</span></a>
<a class="admin-card provider-card" href="/admin/printful"><h2>Printful</h2><p class="big">× ${String(ps.printful).replace('.', lang === 'en' ? '.' : ',')}</p><p class="small muted">${esc(t.pfCard)}</p><span class="btn ghost">${esc(t.manage)} →</span></a></div>
<div class="admin-card"><h2>${esc(t.exTitle)}</h2>${examples.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.exLine)}</th><th class="num">${esc(t.exCost)}</th><th class="num">×</th><th class="num">${esc(t.exItem)}</th><th class="num">${esc(t.exShip)}</th><th class="num">${esc(t.exTotal)}</th><th class="num">${esc(t.exProfit)}</th></tr></thead><tbody>
${examples.map(({ l, v, q, prod }) => `<tr><td>${esc(l.name[lang] || l.name.en)}<br><small class="muted">${esc(v.title)}</small></td><td class="num">${eur(prod)}</td><td class="num">${multOf(ps, l.group)}</td><td class="num">${eur(q.item)}</td><td class="num">${eur(q.shipping)}</td><td class="num"><b>${eur(q.total)}</b></td><td class="num">${eur(q.margin)}</td></tr>`).join('')}
</tbody></table></div><p class="small muted">${esc(t.exNote)}</p>` : `<p class="muted">${esc(t.missing)}</p>`}</div>`)}
${sec('katalog', t.gallery, `<div class="admin-card"><h2>${esc(t.gallery)}</h2><p class="big"><b>${numOf(lang)(index?.works?.length || 0)}</b> ${esc(t.works)}</p>
<p>${esc(t.catalog)}: ${catalog ? `${esc(fill(t.lines, { n: Object.keys(catalog.lines).length, v: numOf(lang)(variants) }))} <span class="muted small">(${esc(fill(t.builtOn, { d: catalog.built.slice(0, 10) }))})</span>` : warnS(t.missing)}</p>
<p>${esc(t.rates)}: ${rates ? esc(fill(t.ratesLine, { usd: rates.usd, date: rates.date, n: Object.keys(rates.vat || {}).length })) : warnS(t.missing)}</p></div>`)}
${sec('pembayaran', t.payments, `<div class="admin-card"><h2>PayPal</h2>
<dl class="kv"><dt>${esc(t.paypal)}</dt><dd>${paypalReady(env) ? okS(env.PAYPAL_MODE === 'sandbox' ? t.sandbox : t.live) : warnS(t.noCreds)}</dd>
<dt>${esc(t.paypal)} · ${esc(t.webhook)}</dt><dd>${ppState}</dd></dl><p class="small muted">${esc(t.fModeNote)}</p></div>`)}
${sec('pencetak', t.nPrinters, `<div class="admin-grid"><form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="fulfil"><h2>${esc(t.fMode)}</h2>
<label class="check choice${mode === 'manual' ? ' on' : ''}"><input type="radio" name="mode" value="manual" ${mode === 'manual' ? 'checked' : ''}> <span>${esc(t.fManual)}</span></label>
<label class="check choice${mode === 'auto' ? ' on' : ''}"><input type="radio" name="mode" value="auto" ${mode === 'auto' ? 'checked' : ''}> <span>${esc(t.fAuto)}</span></label>
<p class="note">${esc(t.fModeNote)}</p><button class="btn gold">${esc(t.save)}</button></form>
<form class="admin-card" method="post" action="/admin/run"><h2>${esc(t.hooksTitle)}</h2>
<dl class="kv"><dt>${esc(t.paypal)} · ${esc(t.webhook)}</dt><dd>${ppState}</dd>
<dt>${esc(t.printify)}</dt><dd>${printifyReady(env) ? okS(t.connected) : warnS(t.noKey)}</dd>
<dt>${esc(t.printify)} · ${esc(t.webhooks)}</dt><dd>${pfState}</dd>
<dt>${esc(t.printful)}</dt><dd>${printfulReady(env) ? okS(t.connected) : warnS(t.noKey)}</dd>
<dt>${esc(t.printful)} · ${esc(t.webhook)}</dt><dd>${pfulState}</dd></dl>
<p class="small muted">${esc(t.hookNote)} ${esc(t.autoReg)}${hookTry?.at ? ` ${esc(fill(t.lastTry2, { at: stamp(hookTry.at, lang) }))}.` : ''}${tryErr ? `<br><span class="warn">${esc(tryErr)}</span>` : ''}</p>
<button class="btn gold" name="job" value="webhooks">${esc(t.hookNow)}</button></form></div>
<div class="admin-card"><h2>${esc(t.nProducts)}</h2><p>${esc(t.productsNote)}</p><p><a class="btn gold" href="/admin/produk">${esc(t.qPrices)} →</a></p></div>`)}
${sec('nft', 'NFT', `<div class="admin-grid"><div class="admin-card"><h2>NFT · ${esc(chain.name)}</h2>
<dl class="kv"><dt>${esc(t.contracts)}</dt><dd><b>${deployed}/10</b>${nft.pending.length ? ` · ${esc(fill(t.underway, { n: nft.pending.length }))}` : ''}</dd>
<dt>${esc(t.ownerWallet)}</dt><dd>${nft.owner ? `<code>${esc(nft.owner)}</code>` : warnS(t.enterBelow)}</dd>
<dt>${esc(t.gasWallet)} <span class="muted small">(${esc(t.gasWhat)})</span></dt><dd>${nft.gasWallet ? `<code>${esc(nft.gasWallet)}</code>` : warnS(t.keysMissing)}</dd></dl>
${gas}<p class="small muted">${esc(t.autoDeploy)}</p>${nft.gasWallet ? '' : `<p class="note">${esc(t.deployerHow)}</p>`}</div>
<form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="nft-owner"><h2>${esc(t.ownerTitle)}</h2>
<p class="small muted">${esc(t.ownerNote)}</p>${deployed ? '' : `<p class="small">${esc(t.ownerGas)}</p>`}
<label class="field"><span>${esc(t.address)}</span><input name="address" value="${esc(ownerNow)}" pattern="0x[0-9a-fA-F]{40}" placeholder="0x…" autocomplete="off" spellcheck="false" required ${deployed ? 'readonly' : ''}></label>
${deployed ? `<p class="small">${esc(t.alreadySet)}</p>` : `<p class="small muted">${esc(t.ownerChange)}</p><button class="btn gold">${esc(t.save)}</button>`}</form></div>${printCard(t, lang, index, sold)}`)}
${sec('pemakaian', t.freeTier, `<div class="admin-card"><h2>${esc(t.freeTier)}</h2>${usageHtml}</div>`)}
${sec('widerruf', t.withdrawals, `<div class="admin-card"><h2>${esc(t.withdrawals)}</h2>${withdrawals.map((w) => `<p><b>${esc(w.order)}</b> · ${esc(w.name)} · ${esc(w.email)} · ${esc(stamp(w.at, lang))} · ${w.scope === 'part' ? `${esc(t.part)}: ${esc(w.note)}` : esc(t.whole)}${w.matched ? '' : ` · ${warnS(t.orderNotFound)}`}
<br><a href="mailto:${esc(w.email)}?subject=${encodeURIComponent(`Eingangsbestätigung Ihres Widerrufs – ${w.order}`)}&body=${encodeURIComponent(w.receipt || '')}">${esc(t.sendReceipt)}</a> · ${esc(t.refundNote)}</p>`).join('') || `<p class="muted">${esc(t.none)}</p>`}</div>`)}
${sec('impressum', t.impTitle, `${gapsNote(c, lang)}<form class="admin-card" method="post" action="/admin/save"><input type="hidden" name="type" value="impressum"><h2>${esc(t.impTitle)}</h2>
<p class="small muted">${esc(t.impNote)}</p><div class="fields">
${field('operator', t.fOperator)}${field('person', t.fPerson)}${field('street', t.fStreet)}${field('zip', t.fZip)}${field('city', t.fCity)}${field('country', t.fCountry)}
${field('email', t.fEmail, env.CONTACT_EMAIL || 'support@rubiy.de')}${field('phone', t.fPhone)}${field('vatId', t.fVat)}${field('register', t.fRegister)}
${field('taxNo', t.fTaxNo)}<label class="field"><span>${esc(t.fTaxMode)}</span><select name="taxMode">${TAX_MODES.map((m) => `<option value="${m}"${(c.taxMode || '') === m ? ' selected' : ''}>${esc(t[`tm_${m || 'none'}`])}</option>`).join('')}</select></label>
${field('responsible', t.fResponsible)}${field('returnAddress', t.fReturn)}</div>
<h3>${esc(t.certH)}</h3><div class="fields">${field('certTitle', t.fCertTitle, t.phCertTitle)}${field('certNumber', t.fCertNumber)}${field('certIssuer', t.fCertIssuer, t.phCertIssuer)}${field('certDate', t.fCertDate, t.phCertDate)}</div>
<button class="btn gold">${esc(t.save)}</button></form>`)}
${sec('pemeliharaan', t.maint, `<form class="admin-card" method="post" action="/admin/run"><h2>${esc(t.maint)}</h2><p class="small muted">${esc(t.maintNote)}</p>
<div class="btn-row"><button class="btn ghost" name="job" value="sync">${esc(t.jSync)}</button><button class="btn ghost" name="job" value="rates">${esc(t.jRates)}</button>
<button class="btn ghost" name="job" value="webhooks">${esc(t.jHooks)}</button><button class="btn ghost" name="job" value="nft">${esc(t.jNft)}</button></div>
<h3>${esc(t.errLog)}</h3>${logs.length ? `<ul class="small">${logs.map((k) => `<li><code>${esc(k)}</code></li>`).join('')}</ul>` : `<p class="muted">${esc(t.noErr)}</p>`}</form>`)}`;
  return shell(lang, t.overview, body);
}

const IMPRESSUM_FIELDS = ['operator', 'person', 'street', 'zip', 'city', 'country', 'email', 'phone', 'vatId', 'register', 'responsible', 'returnAddress', 'certTitle', 'certNumber', 'certIssuer', 'certDate', 'taxNo', 'taxMode'];
const back = (q, sec = '') => new Response(null, { status: 303, headers: { ...H, location: `/admin?m=${q}${sec ? `#${sec}` : ''}` } });

export async function admin(request, env, path) {
  const method = request.method;
  const url = new URL(request.url);
  const lang = adminLang(request);
  const t = textOf(lang);
  // Language menu: kept for a year for /admin only; works before and after sign-in.
  const lm = path.match(/^\/admin\/sprache\/([a-z]{2})$/);
  if (lm && ADMIN_LANGS.includes(lm[1])) {
    const zu = url.searchParams.get('zu') || '/admin';
    const to = /^\/admin(\/[a-z0-9/.-]*)?$/i.test(zu) ? zu : '/admin';
    return new Response(null, { status: 303, headers: { ...H, location: to, 'set-cookie': `rb_admin_lang=${lm[1]}; Path=/admin; Max-Age=31536000; Secure; SameSite=Lax` } });
  }
  if (path === '/admin/login' && method === 'POST') {
    if (!sameOrigin(request)) return html(loginPage(env, lang, t.badRequest), 403, H);
    if (await A.locked(env, request)) return html(loginPage(env, lang, t.locked), 429, H);
    const form = await request.formData();
    const key = String(form.get('key') || '').trim();
    const password = String(form.get('password') || '');
    // A phone's password manager may also fill the folded emergency-key field (it is a password field too, 22 Dec 2026:
    // the owner saw „Gagal masuk.“): a key that matches opens the admin, otherwise e-mail and password decide.
    if (key && same(key, await adminKey(env))) {
      await A.cleared(env, request);
      return startSession(env);
    }
    if (!password) {
      if (!key) return html(loginPage(env, lang, t.wrongPw), 401, H);
      await A.failed(env, request);
      await log(env, 'admin-login-failed', { via: 'key' });
      return html(loginPage(env, lang, t.failed), 401, H);
    }
    if (!(await A.checkPassword(env, form.get('email'), password))) {
      await A.failed(env, request);
      await log(env, 'admin-login-failed', { via: 'password' });
      return html(loginPage(env, lang, t.wrongPw), 401, H);
    }
    const tk = await A.ticket(env);
    const st = await A.totpState(env);
    if (st?.confirmed) return html(codePage(lang, tk), 200, H);
    const fresh = await A.newTotpSecret(env);
    return html(enrolPage(lang, tk, fresh.secret, env.ADMIN_EMAIL), 200, H);
  }
  if (path === '/admin/2fa' && method === 'POST') {
    if (!sameOrigin(request)) return html(loginPage(env, lang, t.badRequest), 403, H);
    if (await A.locked(env, request)) return html(loginPage(env, lang, t.locked), 429, H);
    const form = await request.formData();
    const tk = String(form.get('t') || '');
    if (!(await A.ticketOk(env, tk))) return html(loginPage(env, lang, t.expired), 401, H);
    const st = await A.totpState(env);
    if (!st?.secret) return html(loginPage(env, lang, t.again), 401, H);
    if (!st.confirmed) {
      if (await A.confirmTotp(env, form.get('code'))) { await A.cleared(env, request); return startSession(env); }
      await A.failed(env, request);
      return html(enrolPage(lang, tk, st.secret, env.ADMIN_EMAIL, t.enrolWrong), 401, H);
    }
    const step = await A.checkCode(st.secret, form.get('code'), st.lastStep || 0);
    if (!step) {
      await A.failed(env, request);
      await log(env, 'admin-login-failed', { via: '2fa' });
      return html(codePage(lang, tk, t.codeWrong), 401, H);
    }
    await putJSON(env.DATA, 'private/admin-totp.json', { ...st, lastStep: step });
    await A.cleared(env, request);
    return startSession(env);
  }
  if (!(await session(request, env))) {
    await adminKey(env); // make sure the key exists before the owner looks for it
    return html(loginPage(env, lang), 200, H);
  }
  if (path === '/admin/logout') return new Response(null, { status: 303, headers: { ...H, location: '/admin', 'set-cookie': `${COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict` } });
  const res = await signedIn(request, env, path, method, url, lang, t);
  // Every admin page: the order path (manual/automatic) in the top bar, and new paid orders waiting for the owner
  // (manual path) as a notice and a menu badge, not only under Orders.
  if (res.headers.get('content-type')?.includes('text/html')) {
    const [ids, mode, fresh] = await Promise.all([awaiting(env).catch(() => []), fulfilMode(env).catch(() => 'manual'), partnersWaiting(env).catch(() => 0)]);
    let page = await res.text();
    const chip = `<a class="cp-chip ${mode === 'auto' ? 'auto' : 'manual'}" href="/admin#pencetak" title="${esc(t.modeNow)}">${esc(mode === 'auto' ? t.modeAuto : t.modeManual)}</a>`;
    page = page.replace('<div class="cp-tools">', (x) => x + chip);
    if (fresh) page = page.replace(`<span>${esc(partnerWord(lang))}</span>`, (x) => `${x}<em class="badge">${fresh}</em>`);
    if (ids.length) {
      page = page.replace(`<span>${esc(t.nAwait)}</span>`, (x) => `${x}<em class="badge">${ids.length}</em>`);
      const note = `<div class="admin-notice" role="status"><b>${esc(fill(t.fAwait, { n: ids.length }))}</b> ${ids.slice(0, 5).map((id) => `<a href="/admin/bestellung/${esc(id)}">${esc(id)}</a>`).join(' · ')} · <a href="/admin#menunggu">${esc(t.fAwaitLink)} →</a></div>`;
      page = page.search(/<main[^>]*>/) >= 0 ? page.replace(/<main[^>]*>/, (x) => x + note) : page.replace(/<body[^>]*>/, (x) => x + note);
    }
    return new Response(page, { status: res.status, headers: res.headers });
  }
  return res;
}

async function signedIn(request, env, path, method, url, lang, t) {
  if (method === 'POST' && !sameOrigin(request)) return html(shell(lang, t.error, `<p class="warn">${esc(t.badRequest)}</p>`), 403, H);
  if (path === '/admin/save' && method === 'POST') {
    const form = await request.formData();
    const type = form.get('type');
    if (type === 'impressum') {
      const doc = Object.fromEntries(IMPRESSUM_FIELDS.map((k) => [k, String(form.get(k) || '').trim().slice(0, 300)]).filter(([, v]) => v));
      if (doc.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(doc.email)) return html(await dashboard(env, lang, t.emailInvalid, true), 400, H);
      if (!TAX_MODES.includes(doc.taxMode || '')) delete doc.taxMode;
      await putJSON(env.DATA, 'config/impressum.json', { ...doc, updated: new Date().toISOString() });
      return back('impSaved', 'impressum');
    }
    if (type === 'canvas') {
      const work = String(form.get('work') || '');
      const f = Object.fromEntries(['status', 'carrier', 'number', 'url'].map((k) => [k, String(form.get(k) || '')]));
      if (!(await canvasSet(env, work, f))) return html(shell(lang, t.error, `<p class="warn">${esc(t.badRequest)}</p>`, '/admin/kanvas'), 400, H);
      return new Response(null, { status: 303, headers: { ...H, location: `/admin/kanvas#${work}` } });
    }
    if (type === 'nft-owner') {
      const a = String(form.get('address') || '').trim();
      const st = await nftState(env);
      if (Object.keys(st?.contracts || {}).length) return html(await dashboard(env, lang, t.ownerFixed, true), 409, H);
      if (!isAddress(a)) return html(await dashboard(env, lang, t.badAddr, true), 400, H);
      await putJSON(env.DATA, 'config/nft-owner.json', { address: checksum(a), updated: new Date().toISOString() });
      return back('ownerSaved', 'nft');
    }
    if (type === 'fulfil') {
      const mode = form.get('mode') === 'auto' ? 'auto' : 'manual';
      await putJSON(env.DATA, MODE_KEY, { mode, updated: new Date().toISOString() });
      return back('fSaved', 'pencetak');
    }
    if (type === 'pricing-printify' || type === 'pricing-printful') {
      // Printify and Printful each keep their own factor; saving one leaves the other as it is.
      const num = (k) => { const r = String(form.get(k) || '').trim().replace(',', '.'); return r === '' ? null : Number(r); };
      const okM = (x) => x >= MULT_MIN && x <= MULT_MAX;
      const cur = (await getJSON(env.DATA, 'config/pricing.json')) || {};
      const to = type === 'pricing-printify' ? '/admin/printify' : '/admin/printful';
      const bad = () => new Response(null, { status: 303, headers: { ...H, location: `${to}?m=priceBad` } });
      let next = { ...cur };
      if (type === 'pricing-printify') {
        const mult = num('mult');
        const groups = {};
        for (const g of Object.keys(GROUPS)) { const v = num(`g_${g}`); if (v !== null) groups[g] = Math.round(v * 10) / 10; }
        if (!okM(mult) || !Object.values(groups).every(okM)) return bad();
        next = { ...next, mult: Math.round(mult * 10) / 10, groups };
      } else {
        const pf = num('printful');
        if (pf === null || !okM(pf)) return bad();
        next = { ...next, printful: Math.round(pf * 10) / 10, mult: next.mult ?? settings(env, cur).mult };
      }
      await putJSON(env.DATA, 'config/pricing.json', { ...next, updated: new Date().toISOString() });
      return new Response(null, { status: 303, headers: { ...H, location: `${to}?m=priceSaved` } });
    }
    if (type === 'pricing') {
      const num = (k) => { const r = String(form.get(k) || '').trim().replace(',', '.'); return r === '' ? null : Number(r); };
      const ok = (x) => x >= MULT_MIN && x <= MULT_MAX;
      const mult = num('mult');
      const groups = {};
      for (const g of Object.keys(GROUPS)) { const v = num(`g_${g}`); if (v !== null) groups[g] = Math.round(v * 10) / 10; }
      if (!ok(mult) || !Object.values(groups).every(ok)) return html(await dashboard(env, lang, t.priceBad, true), 400, H);
      const printful = num('printful');
      if (printful !== null && !ok(printful)) return html(await dashboard(env, lang, t.priceBad, true), 400, H);
      await putJSON(env.DATA, 'config/pricing.json', { mult: Math.round(mult * 10) / 10, groups, ...(printful !== null ? { printful: Math.round(printful * 10) / 10 } : {}), updated: new Date().toISOString() });
      return back('priceSaved', 'harga');
    }
  }
  if (path === '/admin/run' && method === 'POST') {
    const job = (await request.formData()).get('job');
    const out = {};
    const all = (fn) => { for (const l of ADMIN_LANGS) out[l] = fn(textOf(l), l); };
    try {
      if (job === 'sync') { await sync(env); all((x) => x.synced); }
      if (job === 'rates') { const r = await refreshRates(env); all((x) => (r ? fill(x.ratesOk, { usd: r.usd, date: r.date }) : x.ratesFail)); }
      if (job === 'webhooks') { const r = await webhooks(env, true); all((x, l) => r[l]); }
      if (job === 'nft') { await planStep(env); const r = await deployState(env); all((x) => `${fill(x.nftRun, { state: r.state })} ${fill(x.nftLeft, { n: r.left })}`); }
    } catch (e) { all((x) => `${x.error}: ${e.message}`); }
    await putJSON(env.DATA, NOTICE, { ...out, at: new Date().toISOString() });
    return back('run');
  }
  if (path === '/admin/status.json') return json(await nftStatus(env), 200, H);
  if (path === '/admin/reklamationen') return html(shell(lang, t.complaints, await complaintsAdmin(env, lang), path), 200, H);
  if (path === '/admin/kanvas') return html(shell(lang, t.kTitle, await canvasPage(env, lang), path), 200, H);
  if (path === '/admin/printify' || path === '/admin/printful') {
    const [catalog, rates, [pyHooks, pfHook, pfStore]] = await Promise.all([loadCatalog(env), loadRates(env), providerData(env)]);
    const q = url.searchParams.get('m');
    const msg = q === 'priceSaved' ? `<p class="admin-msg">${esc(t.priceSaved)}</p>` : q === 'priceBad' ? `<p class="admin-msg warn">${esc(t.priceBad)}</p>` : '';
    const body = path === '/admin/printify'
      ? await printifyPage(env, lang, url, { catalog, rates, ready: printifyReady(env), hooks: pyHooks })
      : await printfulPage(env, lang, url, { catalog, rates, ready: printfulReady(env), hook: pfHook, store: pfStore });
    return html(shell(lang, path === '/admin/printify' ? 'Printify' : 'Printful', msg + body, path), 200, H);
  }
  if (path === '/admin/produk') {
    const [catalog, pf, rates] = await Promise.all([loadCatalog(env), loadPrintful(env), loadRates(env)]);
    return html(shell(lang, t.productsLink || 'Printify · Printful', productsPage(lang, catalog, pf, rates), path), 200, H);
  }
  if (path === '/admin/verkaeufe') return html(shell(lang, t.sales, await salesPage(env, url, lang), path), 200, H);
  if (path === '/admin/verkaeufe.csv') return salesCsv(env, url, lang);
  const im = path.match(/^\/admin\/bestellung\/(RB-\d{6}-[A-Z0-9]{6})\/rechnung$/);
  if (im) {
    // the customer's invoice as the customer sees it (sale prices only), in the admin's language
    const o = await getJSON(env.DATA, `orders/${im[1]}.json`);
    if (!o) return html(shell(lang, t.error, `<p class="warn">${esc(t.orderNotFound)}</p>`, path), 404, H);
    const docs = (await documentsOf(env, o)).map((d) => ({ ...d, href: `/admin/rechnung/${d.no}` })), back = `/admin/bestellung/${o.id}`;
    return html(docs[0] ? invoicePage(docs[0], lang, { parcels: parcelsOf(o), back, docs }) : noInvoicePage(lang, back), 200, H);
  }
  // partners: applications, balances, payouts and the programme's settings
  const mp = path.match(/^\/admin\/mitra(?:\/(P[2-9A-HJ-NP-Z]{8})(?:\/(PA-\d{4}-\d{5,}))?)?$/);
  if (mp) {
    const word = partnerWord(lang), missing = () => html(shell(lang, t.error, `<p class="warn">${esc(t.orderNotFound)}</p>`, '/admin/mitra'), 404, H);
    if (method === 'POST') {
      const r = await partnerAction(env, mp[1], await request.formData(), url, lang);
      return !r ? missing() : r.html ? html(shell(lang, word, r.html, path), 200, H) : new Response(null, { status: 303, headers: { ...H, location: r.to } });
    }
    if (mp[2]) { const s = await partnerStatement(env, mp[1], mp[2], lang); return s ? html(s, 200, H) : missing(); }
    const body = mp[1] ? await partnerPage(env, mp[1], url, lang) : await partnersPage(env, url, lang);
    return body ? html(shell(lang, word, body, path), 200, H) : missing();
  }
  // the invoice books: what buyers paid, and what Printify and Printful billed
  if (path === '/admin/rechnungen') return html(shell(lang, booksWord(lang), await booksPage(env, url, lang), path), 200, H);
  if (path === '/admin/rechnungen.csv') return booksCsv(env, url, lang);
  const bd = path.match(/^\/admin\/rechnung\/(RE-\d{4}-\d{5,})$/);
  if (bd) { const d = await bookDoc(env, bd[1], lang); return d ? html(d, 200, H) : html(shell(lang, t.error, `<p class="warn">${esc(t.orderNotFound)}</p>`, path), 404, H); }
  const sb = path.match(/^\/admin\/bestellung\/(RB-\d{6}-[A-Z0-9]{6})\/(rechnung-printful\.pdf|beleg-printify)$/);
  if (sb) {
    const o = await getJSON(env.DATA, `orders/${sb[1]}.json`);
    const usd = Number((await loadRates(env))?.usd) || 0;
    const out = o && (sb[2] === 'beleg-printify' ? printifyRecord(o, usd, lang) : o.printful?.id ? await printfulFile(env, o, usd, lang) : null);
    if (!out) return html(shell(lang, t.error, `<p class="warn">${esc(t.orderNotFound)}</p>`, path), 404, H);
    return out instanceof Response ? out : html(out, 200, H);
  }
  const m = path.match(/^\/admin\/bestellung\/(RB-\d{6}-[A-Z0-9]{6})$/);
  if (m) {
    if (method === 'POST') {
      const form = await request.formData();
      if (form.get('action') === 'fulfil') {
        let msg = t.fSent, bad = false;
        try {
          const d = await fulfil(env, m[1]);
          if (!d || ['paid', 'submitting', 'submitted'].includes(d.status)) { bad = true; msg = fill(t.fSendFail, { err: d?.sendError?.text || (d?.history || []).at(-1)?.note || d?.status || '?' }); }
        } catch (e) { bad = true; msg = fill(t.fSendFail, { err: e.message.slice(0, 200) }); }
        const body = await orderDetail(env, m[1], lang);
        return html(shell(lang, m[1], `<p class="${bad ? 'warn' : 'ok'}">${esc(msg)}</p>${body || ''}`, path), bad ? 502 : 200, H);
      }
      const note = String(form.get('note') || '').trim().slice(0, 2000);
      const doc = await getJSON(env.DATA, `orders/${m[1]}.json`);
      if (doc && note) { doc.notes = [...(doc.notes || []), { at: new Date().toISOString(), text: note }]; await putJSON(env.DATA, `orders/${m[1]}.json`, doc); }
    }
    const body = await orderDetail(env, m[1], lang);
    return html(shell(lang, m[1], body || `<p class="warn">${esc(t.orderNotFound)}</p>`, path), body ? 200 : 404, H);
  }
  const pm = path.match(/^\/admin\/cetak\/([a-z-]+-\d{2,4})(-ringan)?\.jpg$/);
  if (pm) {
    const res = await printFile(env, pm[1], { long: pm[2] ? PRINT_LONG : DOWNLOAD_LONG });
    if (!res) return html(shell(lang, t.error, `<p class="warn">${esc(t.printMissing)}</p>`, path), 404, H);
    res.headers.set('content-disposition', `attachment; filename="rubiy-${pm[1]}-cetak${pm[2] ? '-ringan' : ''}.jpg"`);
    for (const [k, v] of Object.entries(H)) res.headers.set(k, v);
    return res;
  }
  const gm = path.match(/^\/admin\/cetak\/([a-z-]+)$/);
  if (gm && gallery(gm[1])) return html(shell(lang, t.printTitle, await printPage(env, lang, gm[1]), path), 200, H);
  const q = url.searchParams.get('m');
  return html(await dashboard(env, lang, await notice(env, lang, q)), 200, H);
}

// Registers our webhooks at PayPal and Printify (production only). Runs from the cron every hour until both are
// registered, then once a day; the result of every attempt is kept for the admin page (config/webhook-status.json).
export async function webhooks(env, force = false) {
  const site = (env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
  const say = (fn) => Object.fromEntries(ADMIN_LANGS.map((l) => [l, fn(textOf(l))]));
  if (env.REGISTER_WEBHOOKS !== '1' && !force) return say((x) => x.hooksProdOnly);
  const st = { at: new Date().toISOString() };
  const parts = [];
  if (paypalReady(env)) {
    const r = await ensureWebhook(env, `${site}/api/paypal/webhook`).catch((e) => ({ error: e.message }));
    st.paypal = r.id ? { ok: true } : { error: String(r.error).slice(0, 200) };
    parts.push((x) => `PayPal: ${r.id ? x.registered : `${x.error} (${r.error})`}`);
  }
  if (printifyReady(env)) {
    const r = await shopId(env, await loadCatalog(env)).then((shop) => ensureWebhooks(env, shop, `${site}/api/printify/webhook`)).catch((e) => ({ error: e.message }));
    st.printify = r.topics ? { ok: true, n: Object.keys(r.topics).length } : { error: String(r.error).slice(0, 200) };
    parts.push((x) => `Printify: ${r.topics ? fill(x.nRegistered, { n: Object.keys(r.topics).length }) : `${x.error} (${r.error})`}`);
  }
  if (printfulReady(env)) {
    const r = await ensurePfWebhook(env, `${site}/api/printful/webhook`).then(() => ({ ok: true })).catch((e) => ({ error: e.message }));
    st.printful = r.ok ? { ok: true } : { error: String(r.error).slice(0, 200) };
    parts.push((x) => `Printful: ${r.ok ? x.registered : `${x.error} (${r.error})`}`);
  }
  await putJSON(env.DATA, 'config/webhook-status.json', st);
  return say((x) => parts.map((p) => p(x)).join(' · ') || x.noCredsAll);
}

// Cron helper: are both webhooks registered?
export async function webhooksMissing(env) {
  const [pp, pf, pful] = await Promise.all([getJSON(env.DATA, `config/paypal-webhook-${env.PAYPAL_MODE === 'sandbox' ? 'sandbox' : 'live'}.json`), getJSON(env.DATA, 'config/printify-webhooks.json'), getJSON(env.DATA, 'config/printful-webhook.json')]);
  return (paypalReady(env) && !pp?.id) || (printifyReady(env) && !Object.keys(pf?.topics || {}).length) || (printfulReady(env) && !pful?.ok);
}
