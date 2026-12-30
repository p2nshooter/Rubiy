// rubiy.de – Worker entry: pages (German at the root, ten more languages under /<code>, see src/langs.js), shop API, PayPal and Printify webhooks, NFT metadata, the owner's
// /admin, and one cron (every 15 minutes) for order repair, NFT contracts, rates, webhooks and backups.
// A partner's own shop (white label) at <address>.rubiy.de is the same shop under the partner's name: see `brandShop` below.
// Storage: R2 only (DATA = rubiy-data, private; ART = rubiy-art behind cdn.rubiy.de; BACKUP = rubiy-backups).
import { html, json, esc } from './util.js';
import { GALLERIES, gallery } from './galleries.js';
import { EU } from './pricing.js';
import { loadIndex, loadCatalog, loadRates, loadWork, offers, staticOffers, priceTable } from './catalog.js';
import { shopOn } from './printful-shop.js';
import * as P from './pages.js';
import * as C from './content.js';
import * as O from './orders.js';
import * as N from './nft.js';
import * as NP from './nft-pages.js';
import * as S from './nft-sale.js';
import { nftSales, saleConfig } from './nft-config.js';
import { admin, webhooks, webhooksMissing } from './admin.js';
import { printCheck } from './print.js';
import { refreshRates } from './rates.js';
import { paypalReady } from './paypal.js';
import { getJSON } from './store.js';
import { summary } from './track.js';
import { invoicePage, noInvoicePage, parcelsOf } from './invoice.js';
import { documentsOf } from './invoices.js';
import * as M from './member.js';
import { chat } from './chat.js';
import { buildKB } from './kb.js';
import * as PP from './partner-pages.js';
import { partnerApi } from './partner.js';
import { shopApi } from './brand-partner.js';
import { partnerConfig } from './partner-config.js';
import { checkPage } from './nft-cert.js';
import { LANGS, META, langForCountry } from './langs.js';
import { brandEnv, brandIndex, brandOf, dress, renamed, shopHost, slugOf } from './brand.js';
import { closedPage, feePage, whiteLabel } from './brand-pages.js';

const LEGACY = { '/legal/impressum.html': '/impressum', '/legal/agb.html': '/agb', '/legal/datenschutz.html': '/datenschutz', '/index.html': '/', '/legal': '/impressum' };

function csp(env) {
  const cdn = new URL(P.cdnOf(env)).origin;
  const pp = 'https://*.paypal.com https://*.paypalobjects.com https://*.venmo.com';
  return [
    "default-src 'self'", `script-src 'self' ${pp}`, "style-src 'self' 'unsafe-inline'", `img-src 'self' data: blob: ${cdn} ${pp}`,
    "font-src 'self'", `connect-src 'self' ${pp}`, `frame-src ${pp}`, `form-action 'self' ${pp}`,
    "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'", 'upgrade-insecure-requests',
  ].join('; ');
}

const SEC = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=63072000; includeSubDomains', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
};
const pageRes = (env, body, status = 200, extra = {}) => html(body, status, { ...SEC, 'content-security-policy': csp(env), 'cache-control': 'public, max-age=60', ...extra });
const privateRes = (env, body, status = 200) => pageRes(env, body, status, { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });

const LANG_RE = new RegExp(`^/(${LANGS.filter((l) => l !== 'de').join('|')})(/.*)?$`);
function split(path) {
  const m = path.match(LANG_RE);
  return m ? { lang: m[1], rest: m[2] || '/', prefixed: true } : { lang: 'de', rest: path, prefixed: false };
}
const langPath = (lang, rest) => (lang === 'de' ? rest : `/${lang}${rest === '/' ? '' : rest}`);

// ---------- Language: the visitor's country decides the first language; a choice in the menu is kept until changed ----------
const COOKIE = 'rubiy_lang';
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|lighthouse|headless|bingpreview|embedly|whatsapp|telegram/i;
const chosen = (request) => {
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)rubiy_lang=([a-z]{2})/);
  return m && LANGS.includes(m[1]) ? m[1] : null;
};
// A page without a language prefix is German. A visitor who chose another language, or (with no choice yet) whose
// country speaks another language, is sent once to that language's address. Crawlers are never redirected.
function langRedirect(request, url, rest) {
  if (BOT.test(request.headers.get('user-agent') || '')) return null;
  const cc = request.cf?.country || request.headers.get('cf-ipcountry');
  const want = chosen(request) || (cc && cc !== 'XX' && cc !== 'T1' ? langForCountry(cc) : 'de');
  if (want === 'de') return null;
  return new Response(null, { status: 302, headers: { location: `${langPath(want, rest)}${url.search}`, 'cache-control': 'no-store', vary: 'cookie, cf-ipcountry' } });
}
// /sprache/<code>?zu=<path> remembers the choice for a year; /sprache/auto forgets it (back to the visitor's country).
function setLang(url, code) {
  const zu = url.searchParams.get('zu') || '/';
  const rest = /^\/(?!\/)[^\s]*$/.test(zu) ? split(zu.split('?')[0]).rest : '/';
  const auto = code === 'auto';
  const target = auto ? rest : langPath(code, rest);
  const cookie = auto ? `${COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax` : `${COOKIE}=${code}; Path=/; Max-Age=31536000; Secure; SameSite=Lax`;
  const ref = (url.searchParams.get('ref') || '').match(/^[A-Za-z0-9]{4,16}$/)?.[0]; // a partner's link keeps its code when the language changes
  return new Response(null, { status: 302, headers: { location: ref ? `${target}?ref=${ref}` : target, 'set-cookie': cookie, 'cache-control': 'no-store' } });
}

function countryOf(request, url) {
  const q = (url.searchParams.get('land') || '').toUpperCase();
  if (EU.includes(q)) return q;
  const c = request.cf?.country || request.headers.get('cf-ipcountry');
  return EU.includes(c) ? c : 'DE';
}

const worksOf = async (env) => brandIndex(env, await loadIndex(env));
async function routePage(request, env, url, lang, rest) {
  const notFound = () => privateRes(env, P.notFound(env, lang), 404);
  if (rest === '/' && env.BRAND) return pageRes(env, P.home(env, lang, await worksOf(env), { printful: shopOn(env) }));
  if (rest === '/') {
    const [index, cfg, sold] = await Promise.all([loadIndex(env), saleConfig(env), S.soldSet(env)]);
    return pageRes(env, P.home(env, lang, index, { printful: shopOn(env), stock: nftSales(env) ? NP.stockBlock(lang, index?.works || [], sold, { halls: false }) : '', nft: nftSales(env) ? NP.homeSection(env, lang, index, cfg, sold) : '' }));
  }
  if (rest === '/werke') return pageRes(env, P.worksPage(env, lang, await worksOf(env), url));
  let m = rest.match(/^\/galerie\/([a-z-]+)$/);
  if (m) {
    const g = gallery(m[1]);
    if (!g) return notFound();
    const index = await worksOf(env);
    return pageRes(env, P.hallPage(env, lang, g, (index?.works || []).filter((w) => w.gallery === g.slug), P.pageNo(url)));
  }
  m = rest.match(/^\/werk\/([a-z-]+-\d{2,4})$/);
  if (m) {
    const work = await loadWork(env, m[1]);
    if (!work || (env.BRAND && !(await worksOf(env))?.works?.some((w) => w.id === work.id))) return notFound();
    const [catalog, rates] = await Promise.all([loadCatalog(env), loadRates(env)]);
    const country = countryOf(request, url);
    const priced = offers(env, work, catalog, rates, country, lang);
    const all = priced.flatMap((o) => o.variants.map((v) => v.price));
    // The page script needs every product that suits the work (with its Printify blueprint) and takes the prices of the
    // visitor's country from /p/<country>.json – the same formula as checkout, so a country change needs no reload.
    const ctx = {
      nftNote: !nftSales(env) ? '' : NP.workNote(lang, work, await saleConfig(env), (await S.soldSet(env)).has(work.id)),
      country, offers: priced, boot: rates ? staticOffers(work, catalog, lang) : [], printful: shopOn(env), paypal: paypalReady(env) && !env.BRAND?.demo, catalogReady: Boolean(catalog && rates),
      lowPrice: all.length ? Math.min(...all) : null, highPrice: all.length ? Math.max(...all) : null,
    };
    return pageRes(env, P.workPage(env, lang, work, ctx), 200, { vary: 'cf-ipcountry' });
  }
  if (rest === '/warenkorb') return privateRes(env, P.cartPage(env, lang, { country: countryOf(request, url), clientId: paypalReady(env) && !env.BRAND?.demo ? env.PAYPAL_CLIENT_ID : '' }));
  m = rest.match(/^\/bestellung\/(RB-\d{6}-[A-Z0-9]{6})\/rechnung$/);
  if (m) {
    // the buyer's invoice: only what they paid to rubiy.de, never the print shops' costs
    const k = url.searchParams.get('k') || '';
    const o = await O.view(env, m[1], k);
    if (!o || o.gift) return notFound();
    const at = `${lang === 'de' ? '' : `/${lang}`}/bestellung/${o.id}`;
    const back = `${at}?k=${encodeURIComponent(k)}`;
    const docs = (await documentsOf(env, o)).map((d) => ({ ...d, href: `${at}/rechnung?k=${encodeURIComponent(k)}&nr=${d.no}` }));
    const nr = url.searchParams.get('nr');
    const doc = nr ? docs.find((d) => d.no === nr) : docs[0];
    if (nr && !doc) return notFound();
    return privateRes(env, doc ? invoicePage(doc, lang, { parcels: parcelsOf(o), back, docs }) : noInvoicePage(lang, back));
  }
  m = rest.match(/^\/bestellung\/(RB-\d{6}-[A-Z0-9]{6})$/);
  if (m) {
    const k = url.searchParams.get('k') || '';
    let o = await O.view(env, m[1], k);
    if (!o) return notFound();
    const token = url.searchParams.get('token');
    if (o.status === 'created' && token && token === o.paypal?.id) {
      await O.captureOrder(env, token).catch(() => null); // full-page PayPal return (no popup)
      o = await O.view(env, m[1], k);
    }
    const paid = O.PAID.includes(o.status);
    const ctx = { summary: summary(o), k, justPaid: url.searchParams.has('paypal') || url.searchParams.has('neu') };
    return privateRes(env, P.orderPage(env, lang, o, ctx));
  }
  if (rest === '/bestellstatus') return privateRes(env, P.lookupPage(env, lang));
  if (rest === '/konto') return privateRes(env, await M.portal(request, env, lang));
  m = rest.match(/^\/konto\/rechnung\/([a-z-]+-\d{2,4})$/);
  if (m) { const inv = await M.nftBill(request, env, lang, m[1]); return inv ? privateRes(env, inv) : notFound(); }
  m = rest.match(/^\/konto\/zertifikat\/([a-z-]+-\d{2,4})$/);
  if (m) { const c = await M.certificate(request, env, lang, m[1], url.searchParams.get('art') === 'nft' ? 'nft' : 'own'); return c ? privateRes(env, c) : notFound(); }
  if (rest === '/pruefen') return privateRes(env, await checkPage(env, lang, url, loadWork));
  if (rest === '/zertifikat') return pageRes(env, C.certificatePage(env, lang, await C.loadImpressum(env)));
  if (rest === '/ueber') return pageRes(env, C.aboutPage(env, lang, await loadIndex(env)));
  if (rest === '/nft') {
    if (!nftSales(env)) return Response.redirect(`${url.origin}${P.pre(lang)}/werke`, 302);
    const [index, cfg, sold, st] = await Promise.all([loadIndex(env), saleConfig(env), S.soldSet(env), N.nftState(env)]);
    return pageRes(env, NP.listPage(env, lang, index, cfg, url, { sold, live: Boolean(env.NFT_SIGNER_KEY && Object.keys(st?.contracts || {}).some((s) => N.saleContract(st, s))) }));
  }
  m = rest.match(/^\/nft\/([a-z-]+-\d{2,4})$/);
  if (m) {
    const [work, cfg, st, sold] = await Promise.all([loadWork(env, m[1]), saleConfig(env), N.nftState(env), S.soldSet(env)]);
    if (!work) return notFound();
    // Print only: an unsold work has no NFT page; a sold one keeps it for its owner.
    if (!nftSales(env) && !sold.has(work.id)) return Response.redirect(`${url.origin}${P.pre(lang)}/werk/${work.id}`, 302);
    const contract = N.saleContract(st, work.gallery) || '';
    return pageRes(env, NP.detailPage(env, lang, work, cfg, { contract, chainId: N.chainOf(env), sold: sold.has(work.id), live: Boolean(contract && env.NFT_SIGNER_KEY) }));
  }
  if (rest === '/partner') return pageRes(env, await PP.landing(env, lang, request), 200, { vary: 'cf-ipcountry' });
  if (rest === '/partner/bedingungen') return pageRes(env, await PP.terms(env, lang, await C.loadImpressum(env)));
  if (rest === '/partner/white-label') { const r = await whiteLabel(request, env, lang); return r.signedIn ? privateRes(env, r.body) : pageRes(env, r.body, 200, { 'cache-control': 'private, max-age=0' }); }
  if (rest === '/partner/konto') return privateRes(env, await PP.account(request, env, lang, await C.loadImpressum(env)));
  if (rest === '/partner/passwort') { const r = await PP.newPassword(env, lang, url, await C.loadImpressum(env)); return privateRes(env, r.body, r.ok ? 200 : 403); }
  m = rest.match(/^\/partner\/abrechnung\/(PA-\d{4}-\d{5,})$/);
  if (m) { const s = await PP.ownStatement(request, env, lang, m[1]); return s ? privateRes(env, s) : notFound(); }
  m = rest.match(/^\/partner\/toko\/(rechnung|storno)$/);
  if (m) { const inv = await feePage(request, env, lang, m[1] === 'storno'); return inv ? privateRes(env, inv) : notFound(); }
  if (rest === '/versand') return pageRes(env, C.versandPage(env, lang, await loadCatalog(env)));
  if (rest === '/impressum') return pageRes(env, C.impressumPage(env, lang, await C.loadImpressum(env)));
  if (rest === '/agb') return pageRes(env, C.agbPage(env, lang, await C.loadImpressum(env)));
  if (rest === '/widerruf') return pageRes(env, C.widerrufPage(env, lang, await C.loadImpressum(env)));
  if (rest === '/datenschutz') return pageRes(env, C.datenschutzPage(env, lang, await C.loadImpressum(env), (await partnerConfig(env)).refDays));
  if (rest === '/vertrag-widerrufen') return privateRes(env, C.withdrawPage(env, lang, { order: (url.searchParams.get('bestellung') || '').slice(0, 40) }));
  return null;
}

async function routeApi(request, env, url, path) {
  const method = request.method;
  let m = path.match(/^\/api\/offers\/([a-z-]+-\d{2,4})$/);
  if (m && method === 'GET') {
    const work = await loadWork(env, m[1]);
    if (!work) return json({ error: 'WORK' }, 404);
    const lang = LANGS.includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'de';
    const country = countryOf(request, url);
    const [catalog, rates] = await Promise.all([loadCatalog(env), loadRates(env)]);
    return json({ country, offers: offers(env, work, catalog, rates, country, lang) }, 200, { 'cache-control': 'public, max-age=300' });
  }
  m = path.match(/^\/api\/konto\/master\/([a-z-]+-\d{2,4})\.jpg$/);
  if (m && method === 'GET') return (await M.masterFile(request, env, m[1])) || json({ error: 'NOT_OWNER' }, 403);
  if (method === 'POST') {
    if (request.headers.get('origin') && request.headers.get('origin') !== url.origin && !path.endsWith('/webhook')) return json({ error: 'ORIGIN' }, 403);
    try {
      if (path === '/api/quote') return await O.quoteCart(request, env);
      if (path === '/api/checkout') return await O.checkout(request, env);
      if (path === '/api/checkout/shipping') return await O.shippingChange(request, env);
      if (path === '/api/checkout/capture') return await O.captureRoute(request, env);
      if (path === '/api/paypal/webhook') return await O.paypalWebhook(request, env);
      if (path === '/api/printify/webhook') return await O.printifyWebhook(request, env);
      if (path === '/api/printful/webhook') return await O.printfulWebhook(request, env);
      if (path === '/api/bestellung/suche') return await O.lookup(request, env);
      if (path === '/api/widerruf') return await O.withdraw(request, env, await C.loadImpressum(env));
      if (path === '/api/track') return await O.track(request, env);
      if (path === '/api/chat') return await chat(request, env);
      if (path === '/api/nft/quote') return await S.quote(request, env);
      if (path === '/api/nft/confirm') return await S.confirm(request, env);
      if (path === '/api/konto/login') return await M.login(request, env);
      if (path === '/api/konto/logout') return M.logout();
      if (path === '/api/konto/warenkorb') return await M.cart(request, env);
      if (path === '/api/konto/dompet/pesan') return await M.walletNonce(request, env);
      if (path === '/api/konto/dompet') return await M.walletSignIn(request, env);
      if (path === '/api/konto/kanvas') return await M.canvasClaim(request, env);
      if (path === '/api/reklamation') return await M.complaint(request, env);
      if (path === '/api/partner/toko' || path.startsWith('/api/partner/toko/')) return await shopApi(request, env, path);
      if (path.startsWith('/api/partner/')) return await partnerApi(request, env, path);
    } catch (e) {
      console.log(`api ${path}: ${e?.name}: ${String(e?.message).replace(/0x[0-9a-fA-F]{6,}/g, '0x…').slice(0, 200)}`);
      return json({ error: e instanceof SyntaxError ? 'INPUT' : 'SERVER' }, e instanceof SyntaxError ? 400 : 500);
    }
  }
  m = path.match(/^\/api\/master\/([a-z0-9-]+\.jpg)$/);
  if (m && method === 'GET') return O.master(env, m[1], url);
  if (path === '/api/pay-config' && method === 'GET') return json({ clientId: paypalReady(env) && !env.BRAND?.demo ? env.PAYPAL_CLIENT_ID : '', currency: 'EUR' }, 200, { 'cache-control': 'public, max-age=300' });
  if (path === '/api/status' && method === 'GET') {
    const [index, catalog, rates, nft, pc] = await Promise.all([loadIndex(env), loadCatalog(env), loadRates(env), N.deployState(env), getJSON(env.DATA, 'stats/print-check.json').catch(() => null)]);
    return json({
      ok: true, works: index?.works?.length || 0, catalog: catalog?.built || null, rates: rates?.date || null,
      payments: paypalReady(env) ? env.PAYPAL_MODE || 'live' : false, fulfilment: Boolean(env.PRINTIFY_API_KEY),
      nft, print: pc ? { mode: pc.mode, date: pc.date } : null,
    });
  }
  return json({ error: 'NOT_FOUND' }, 404);
}

async function nftRoute(env, slug, file) {
  if (file === 'cover.svg') {
    const svg = C.coverSvg(slug);
    return svg ? new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*' } }) : null;
  }
  const meta = await N.metadata(env, slug, file);
  return meta ? json(meta, 200, { 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' }) : json({ error: 'NOT_FOUND' }, 404, { 'access-control-allow-origin': '*' });
}

// The chat's knowledge base, built from the live catalog, the works and the Impressum (public facts only).
export async function knowledge(env, lang) {
  const [catalog, index, imp, partner] = await Promise.all([loadCatalog(env), worksOf(env), C.loadImpressum(env), partnerConfig(env)]);
  const kb = buildKB(lang, { print: !nftSales(env), partner, catalog, index, contact: imp?.email || env.CONTACT_EMAIL || 'support@rubiy.de', site: P.siteOf(env) });
  return env.BRAND ? brandKB(kb, env.BRAND, shopHost(env, env.BRAND.slug)) : kb;
}
// In a brand shop the chat knows neither NFTs nor the partner programme nor customer accounts, and speaks of the shop by its name.
function brandKB(kb, brand, host) {
  const topics = kb.topics.filter((t) => !['partner', 'white-label'].includes(t.id) && !/NFT/.test(t.a)).map((t) => ({
    ...t, a: renamed(t.a.replace(/ (?:und unter „Mein Konto“|and under “My account”|et dans « Mon compte »)/, ''), brand, host),
    ...(t.l ? { l: t.l.filter(([, to]) => brand.about || !to.endsWith('/ueber')).map(([n, to]) => [renamed(n, brand, host), to]) } : {}),
  }));
  return { ...kb, topics, brand: brand.name };
}

async function sitemap(env) {
  const site = P.siteOf(env);
  const index = await worksOf(env), b = env.BRAND;
  const pages = b ? ['/', '/werke', ...(b.about ? ['/ueber'] : []), '/versand', '/impressum', '/agb', '/widerruf', '/datenschutz'] : ['/', '/werke', '/nft', '/ueber', '/versand', '/zertifikat', '/pruefen', '/partner', '/partner/white-label', '/impressum', '/agb', '/widerruf', '/datenschutz'];
  const paths = [...pages.filter((x) => x !== '/nft' || nftSales(env)), ...GALLERIES.map((g) => `/galerie/${g.slug}`), ...(index?.works || []).flatMap((w) => (nftSales(env) ? [`/werk/${w.id}`, `/nft/${w.id}`] : [`/werk/${w.id}`]))];
  const loc = (l, p) => `${site}${P.pre(l)}${p === '/' && l !== 'de' ? '' : p}`;
  const urls = paths.map((p) => `<url><loc>${esc(loc('de', p))}</loc>${LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${META[l].html}" href="${esc(loc(l, p))}"/>`).join('')}<xhtml:link rel="alternate" hreflang="x-default" href="${esc(loc('de', p))}"/></url>`).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

// ---------- Brand shops: <address>.rubiy.de ----------
// Only what a shop needs is reachable there: works, cart, checkout, the buyer's order and the legal pages. Accounts, NFTs, the
// partner area and /admin exist on the main address alone. A closed shop still shows its buyers their orders.
const SHOP_PAGE = /^\/(?:$|werke$|galerie\/|werk\/|warenkorb$|bestellung\/|bestellstatus$|ueber$|versand$|impressum$|agb$|widerruf$|datenschutz$|vertrag-widerrufen$)/;
const SHOP_AFTER = /^\/(?:bestellung\/|bestellstatus$|versand$|impressum$|agb$|widerruf$|datenschutz$|vertrag-widerrufen$)/;
const SHOP_API = /^\/api\/(?:offers\/|quote$|checkout$|checkout\/shipping$|checkout\/capture$|bestellung\/suche$|widerruf$|track$|chat$|pay-config$)/;
const SHOP_FILE = /^\/(?:sprache\/|kb\/|harga\/|p\/|robots\.txt$|sitemap\.xml$)/;
async function brandShop(request, main, url, slug) {
  const { lang, rest } = split(url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/'), brand = await brandOf(main, slug, lang);
  if (!brand) return new Response(null, { status: 302, headers: { location: `${P.siteOf(main)}/`, 'cache-control': 'no-store' } });
  const env = await brandEnv(main, brand), api = url.pathname.startsWith('/api/'), host = shopHost(main, slug);
  if (rest === '/konto') return new Response(null, { status: 302, headers: { location: `${langPath(lang, '/bestellstatus')}`, 'cache-control': 'no-store' } });
  if (api && (!SHOP_API.test(url.pathname) || (!brand.open && /\/(?:quote|checkout)$/.test(url.pathname)))) return json({ error: brand.open ? 'NOT_FOUND' : 'CLOSED' }, 404);
  const known = api || SHOP_FILE.test(url.pathname) || (brand.open ? SHOP_PAGE.test(rest) && (rest !== '/ueber' || brand.about) : SHOP_AFTER.test(rest));
  const res = known ? await handle(request, env) : privateRes(env, SHOP_PAGE.test(rest) && !brand.open ? closedPage(env, lang) : P.notFound(env, lang), 404);
  if (!/^text\/html/.test(res.headers.get('content-type') || '') || /\/rechnung$/.test(rest)) return res; // an invoice is the seller's own document
  const out = new Response(dress(await res.text(), brand, host), res);
  if (brand.demo) out.headers.set('x-robots-tag', 'noindex');
  return out;
}

async function handle(request, env) {
  const url = new URL(request.url);
  let path = url.pathname;
  const slug = env.BRAND ? '' : slugOf(env, url.hostname);
  if (slug === 'cdn') return fetch(request); // never ours: the pictures' own address (deploy.yml also keeps it off this Worker)
  if (slug && slug !== 'www') return brandShop(request, env, url, slug);
  if (LEGACY[path]) return Response.redirect(`${url.origin}${LEGACY[path]}`, 301);
  if (path.length > 1 && path.endsWith('/')) return Response.redirect(`${url.origin}${path.replace(/\/+$/, '')}${url.search}`, 301);
  if (path.startsWith('/api/')) return routeApi(request, env, url, path);
  if (path === '/admin' || path.startsWith('/admin/')) return admin(request, env, path);
  let m = path.match(/^\/nft\/([a-z-]+)\/img\/(\d{1,3})\.webp$/);
  if (m) return (await N.nftImage(env, m[1], Number(m[2]))) || json({ error: 'NOT_FOUND' }, 404);
  m = path.match(/^\/nft\/([a-z-]+)\/(contract\.json|cover\.svg|\d{1,3}\.json)$/);
  if (m) return (await nftRoute(env, m[1], m[2])) || json({ error: 'NOT_FOUND' }, 404);
  if (path === '/sitemap.xml') return sitemap(env);
  m = path.match(/^\/(p|harga)\/([A-Z]{2})\.json$/);
  if (m) {
    // Prices of every product line for one delivery country: { "<line>:<blueprint>": { "<variant>": euro } } (/p/,
    // all-inclusive, for pages cached before 21 Dec 2026) or { "<variant>": [product price, shipping] } (/harga/).
    if (!EU.includes(m[2])) return json({}, 404);
    const [catalog, rates] = await Promise.all([loadCatalog(env), loadRates(env)]);
    const ready = Boolean(catalog && rates);
    return json(ready ? priceTable(env, catalog, rates, m[2], m[1] === 'harga') : {}, 200, { 'cache-control': ready ? 'public, max-age=60' : 'no-store' });
  }
  m = path.match(/^\/kb\/([a-z]{2})\.json$/);
  if (m && !LANGS.includes(m[1])) m = null;
  if (m) return json(await knowledge(env, m[1]), 200, { 'cache-control': 'public, max-age=600' });
  if (path === '/robots.txt') {
    if (env.BRAND) return new Response(env.BRAND.demo ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /bestellung/\nDisallow: /warenkorb\nSitemap: ${P.siteOf(env)}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain' } });
    return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /bestellung/\nDisallow: /warenkorb\nDisallow: /konto\nDisallow: /partner/konto\nDisallow: /*/partner/konto\nSitemap: ${P.siteOf(env)}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain' } });
  }
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('method not allowed', { status: 405 });
  m = path.match(/^\/sprache\/([a-z]{2}|auto)$/);
  if (m && (m[1] === 'auto' || LANGS.includes(m[1]))) return setLang(url, m[1]);
  const { lang, rest, prefixed } = split(path);
  if (!prefixed && request.method === 'GET' && !/\.[a-z0-9]{2,5}$/i.test(path)) {
    const r = langRedirect(request, url, rest);
    if (r) return r;
  }
  const res = await routePage(request, env, url, lang, rest);
  if (res) return res;
  if (env.ASSETS) {
    const a = await env.ASSETS.fetch(request);
    if (a.status !== 404) return a;
  }
  return privateRes(env, P.notFound(env, lang), 404);
}

// ---------- Backups: changed orders, withdrawals and config copied daily to the private backup bucket (35 days) ----------
async function backup(env) {
  if (!env.BACKUP) return 'no backup bucket';
  const day = new Date().toISOString().slice(0, 10);
  const since = Date.now() - 26 * 3600_000;
  let copied = 0;
  for (const prefix of ['orders/', 'withdrawals/', 'config/', 'events/', 'customers/', 'wallets/', 'canvas/', 'complaints/', 'counters/', 'invoices/', 'supplier/', 'partners/', 'ledger/', 'payouts/', 'brand/', 'nft/owners', 'nft/sales']) {
    let cursor;
    do {
      const l = await env.DATA.list({ prefix, cursor, limit: 1000 });
      for (const o of l.objects) {
        if (o.uploaded.getTime() < since && prefix !== 'config/') continue;
        const obj = await env.DATA.get(o.key);
        if (!obj) continue;
        const body = await obj.arrayBuffer();
        await env.BACKUP.put(`current/${o.key}`, body);
        await env.BACKUP.put(`daily/${day}/${o.key}`, body);
        copied += 1;
      }
      cursor = l.truncated ? l.cursor : undefined;
    } while (cursor);
  }
  const old = new Date(Date.now() - 35 * 86400_000).toISOString().slice(0, 10);
  const days = await env.BACKUP.list({ prefix: 'daily/', delimiter: '/' });
  for (const p of days.delimitedPrefixes || []) {
    if (p.slice(6, 16) >= old) continue;
    let cursor;
    do {
      const l = await env.BACKUP.list({ prefix: p, cursor, limit: 1000 });
      if (l.objects.length) await env.BACKUP.delete(l.objects.map((o) => o.key));
      cursor = l.truncated ? l.cursor : undefined;
    } while (cursor);
  }
  return `backup ${day}: ${copied} objects`;
}

async function cron(event, env) {
  const d = new Date(event.scheduledTime || Date.now());
  const slot = d.getUTCHours() * 4 + Math.floor(d.getUTCMinutes() / 15);
  const rates = await getJSON(env.DATA, 'rates/current.json');
  if (!rates || slot === 20) return refreshRates(env); // 05:00 UTC
  if (slot === 21) return webhooks(env); // 05:15 UTC
  if (slot === 22) return backup(env); // 05:30 UTC
  // until both webhooks are registered, try again every hour (first quarter of each hour)
  // NFTs (owner, 22 Dec 2026: 1/1 lazy mint on Base, gas paid by the buyer): the plan for the ten sale contracts goes first
  // (GitHub Actions creates them from it once the owner wallet is saved), then who bought which work is read from the chain.
  if (nftSales(env)) await N.planStep(env).catch((e) => console.log(`nft plan: ${e.message}`));
  if (slot % 4 === 0 && env.REGISTER_WEBHOOKS === '1' && (await webhooksMissing(env))) await webhooks(env).catch((e) => console.log(`webhooks: ${e.message}`));
  await O.sync(env, { hourly: slot % 4 === 0 }).catch((e) => console.log(`orders: ${e.message}`));
  await S.syncOwners(env).catch((e) => console.log(`nft owners: ${e.message}`));
  await printCheck(env, d).catch((e) => console.log(`print check: ${e.message}`)); // once a day: does enlarging work?
  return 'ok';
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      console.log(`error ${new URL(request.url).pathname}: ${e.stack || e.message}`);
      return new Response('Rubiy ist gleich wieder da. / Rubiy will be back in a moment.', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30' } });
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cron(event, env).catch((e) => console.log(`cron: ${e.message}`)));
  },
};

