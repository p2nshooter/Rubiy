// Server-rendered pages of rubiy.de (German at the root, every other language under /<code>, see src/langs.js). Styles: public/rubiy.css, behaviour: public/rubiy.js.
import { nftSales } from './nft-config.js';
import { invoiceWord } from './invoice.js';
import { esc } from './util.js';
import { T, COUNTRIES, LANGS } from './i18n.js';
import { META, dirOf } from './langs.js';
import { WORKS } from './locales/index.js';
import { GALLERIES, gallery } from './galleries.js';
import { EU } from './pricing.js';
import { xt } from './nft-extra.js';
import { pt } from './partner-text.js';
import { bt, fill } from './brand-text.js';
import { brandStyle, keep, letterIcon, logoUrl } from './brand.js';

const cdnOf = (env) => (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
const siteOf = (env) => (env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
export const pre = (lang) => (lang === 'de' ? '' : `/${lang}`);
export const VERSION = '20261229b';
// Version of the watermark on the public pictures (studio/derive.mjs WATERMARK_VERSION): part of their address, because
// browsers and the CDN keep them for a year.
export const WM = 'wm=2';

export function img(env, w, size = 'w', cls = '', eager = false, lang = 'de') {
  const c = cdnOf(env);
  const alt = esc(workTitle(w, lang));
  return `<img class="${cls}" src="${c}/${size}/${w.id}.webp?${WM}" ${size === 't' ? '' : `srcset="${c}/t/${w.id}.webp?${WM} 640w, ${c}/w/${w.id}.webp?${WM} 1600w" sizes="(max-width: 700px) 100vw, 60vw"`} width="${w.w}" height="${w.h}" alt="${alt}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" style="background-image:url('${w.lqip || ''}')">`;
}
// Title and story of a work in a language: the studio writes de/en/fr; other languages come from the hand-written
// files in src/locales/works/, English while a work has no translation yet.
export { workTitle, workStory } from './worktext.js';
import { workTitle, workStory } from './worktext.js';
const titleOf = (w, lang) => esc(workTitle(w, lang));

function head(env, lang, o) {
  const t = T[lang];
  const site = siteOf(env);
  const path = o.path || '/', b = env.BRAND;
  const icons = b ? `<link rel="icon" href="${esc(logoUrl(env, b) || letterIcon(b))}">` : '<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/img/icon-96.png" type="image/png" sizes="96x96"><link rel="icon" href="/img/icon-192.png" type="image/png" sizes="192x192"><link rel="apple-touch-icon" href="/img/apple-touch-icon.png?v=2">';
  const picture = o.image || (b ? '' : `${site}/img/og.jpg?v=2`);
  const alts = LANGS.map((l) => `<link rel="alternate" hreflang="${META[l].html}" href="${site}${pre(l)}${path === '/' && l !== 'de' ? '' : path}">`).join('');
  return `<!doctype html><html lang="${t.htmlLang}" dir="${dirOf(lang)}" translate="no" class="no-js notranslate"><head><meta charset="utf-8"><meta name="google" content="notranslate">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title || t.title)}</title><meta name="description" content="${esc(o.description || t.description)}">
<link rel="canonical" href="${site}${pre(lang)}${path === '/' && lang !== 'de' ? '' : path}">${alts}<link rel="alternate" hreflang="x-default" href="${site}${path}">
<meta property="og:type" content="${o.ogType || 'website'}"><meta property="og:site_name" content="Rubiy"><meta property="og:title" content="${esc(o.title || t.title)}">
<meta property="og:description" content="${esc(o.description || t.description)}">${picture ? `<meta property="og:image" content="${esc(picture)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#0d0b09">
${icons}
<link rel="preload" href="/fonts/cinzel-500-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/cormorantgaramond-500-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/fonts/fonts.css?v=${VERSION}"><link rel="stylesheet" href="/rubiy.css?v=${VERSION}">${b ? brandStyle(b) : ''}${b?.demo ? '<meta name="robots" content="noindex">' : ''}
<script src="/boot.js?v=${VERSION}"></script>
${o.jsonld ? `<script type="application/ld+json">${JSON.stringify(o.jsonld).replace(/</g, '\\u003c')}</script>` : ''}
${o.extraHead || ''}</head>`;
}

function header(env, lang, path, active) {
  const t = T[lang];
  const p = pre(lang);
  // Language menu: every link goes through /sprache/<code>, which remembers the choice (cookie) until it is changed here.
  const zu = encodeURIComponent(path);
  const sw = `<details class="langs"><summary aria-label="${esc(t.x.language)}"><span lang="${META[lang].html}">${esc(META[lang].native)}</span></summary><ul>${LANGS.map((l) => `<li><a href="/sprache/${l}?zu=${zu}" hreflang="${META[l].html}" lang="${META[l].html}" dir="${dirOf(l)}" class="${l === lang ? 'on' : ''}" rel="nofollow">${esc(META[l].native)}</a></li>`).join('')}<li class="auto"><a href="/sprache/auto?zu=${zu}" rel="nofollow">${esc(t.x.auto)}</a></li></ul></details>`;
  const b = env.BRAND, logo = b && logoUrl(env, b);
  const nav = [['/#hallen', t.nav.galleries, 'halls'], ['/werke', t.nav.works, 'works'], ...(nftSales(env) ? [['/nft', t.nav.nft, 'nft']] : []), ...(b && !b.about ? [] : [['/ueber', b ? fill(bt(lang).b.about, { b: b.name }) : t.nav.about, 'about']])];
  const mark = b ? `<a class="mark own" href="${p || '/'}" aria-label="${esc(b.name)}">${logo ? `<img src="${esc(logo)}" alt="" height="44">` : ''}<span class="mark-text"><span class="word">${esc(b.name)}</span>${b.tagline ? `<span class="sub">${esc(b.tagline)}</span>` : ''}</span></a>`
    : `<a class="mark" href="${p || '/'}" aria-label="Rubiy"><img src="/img/emblem.webp" alt="" width="59" height="44"><span class="mark-text"><span class="word">RUBIY</span><span class="sub">${esc(t.tagline)}</span></span></a>`;
  return `<header class="top">${mark}
<nav class="nav" aria-label="Navigation">${nav.map(([h, n, k]) => `<a href="${p}${h}" class="${active === k ? 'on' : ''}">${esc(n)}</a>`).join('')}</nav>
<div class="tools">${sw}<a class="cart" href="${p}/warenkorb" aria-label="${esc(t.nav.cart)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1.2 12.2a1 1 0 0 1-1 .8H8.2a1 1 0 0 1-1-.8z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M9 7a3 3 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><b data-cart-count hidden>0</b></a>
<button class="burger" aria-label="Menu" aria-expanded="false"><i></i><i></i></button></div></header>`;
}

// The foot of a brand shop: the brand, the halls, the legal pages – and always who sells and ships.
function brandFooter(env, lang) {
  const t = T[lang], p = pre(lang), L = t.legal, b = env.BRAND, w = bt(lang).b, logo = logoUrl(env, b);
  const seller = fill(esc(w.sold), { s: `<a href="${p}/impressum"><b>Rubiy</b></a>` });
  return `<footer class="foot own"><div class="foot-in"><div class="foot-brand">${logo ? `<img src="${esc(logo)}" alt="${esc(b.name)}" loading="lazy">` : `<span class="word">${esc(b.name)}</span>`}${b.tagline ? `<p>${esc(b.tagline)}</p>` : ''}${b.demo ? `<p class="small">${esc(w.demo)} <a href="${esc(env.MAIN_URL)}${p}/partner/white-label"><b>${esc(w.demoLink)} →</b></a></p>` : ''}</div>
<div class="foot-halls">${GALLERIES.map((g) => `<a href="${p}/galerie/${g.slug}"><i>${g.hall}</i> ${esc(g.name[lang])}</a>`).join('')}</div>
<div class="foot-legal"><a href="${p}/bestellstatus">${esc(L.status)}</a><a href="${p}/versand">${esc(L.versand)}</a><a href="${p}/agb">${esc(L.agb)}</a><a href="${p}/widerruf">${esc(L.widerruf)}</a><a href="${p}/datenschutz">${esc(L.datenschutz)}</a><a href="${p}/impressum">${esc(L.impressum)}</a></div></div>
<div class="foot-base"><span>© ${new Date().getUTCFullYear()} ${esc(b.name)}</span>${keep(`<span class="seller">${seller}</span>`)}<span class="pay">PayPal · Visa · Mastercard · SEPA</span></div></footer>`;
}

function footer(env, lang) {
  if (env.BRAND) return brandFooter(env, lang);
  const t = T[lang];
  const p = pre(lang);
  const L = t.legal;
  return `<footer class="foot"><div class="foot-in"><div class="foot-brand"><img src="/img/logo.webp" alt="Rubiy – Gallery &amp; Art Prints" width="168" height="168" loading="lazy"><p>${esc(t.footer)}</p></div>
<div class="foot-halls">${GALLERIES.map((g) => `<a href="${p}/galerie/${g.slug}"><i>${g.hall}</i> ${esc(g.name[lang])}</a>`).join('')}</div>
<div class="foot-legal"><a href="${p}/konto">${esc(t.x.account)}</a><a href="${p}/bestellstatus">${esc(L.status)}</a><a href="${p}/zertifikat">${esc(t.x.certificate)}</a><a href="${p}/pruefen">${esc(xt(lang).vTitle)}</a><a href="${p}/partner">${esc(pt(lang).nav)}</a><a href="${p}/versand">${esc(L.versand)}</a><a href="${p}/agb">${esc(L.agb)}</a><a href="${p}/widerruf">${esc(L.widerruf)}</a><a href="${p}/datenschutz">${esc(L.datenschutz)}</a><a href="${p}/impressum">${esc(L.impressum)}</a></div></div>
<div class="foot-base"><span>© ${new Date().getUTCFullYear()} Rubiy</span><span class="pay">PayPal · Visa · Mastercard · SEPA</span></div></footer>`;
}

export function page(env, lang, o) {
  return `${head(env, lang, o)}<body class="${o.bodyClass || ''}" data-lang="${lang}" data-intl="${META[lang].intl}" data-pp="${META[lang].pp}" data-cdn="${cdnOf(env)}"${env.BRAND ? ' data-brand="1"' : ''}${o.chatHint ? ' data-chat-hint="1"' : ''}>
<a class="skiplink" href="#main">${esc(T[lang].skip)}</a>${o.intro ? intro(env, lang) : ''}<div class="grain" aria-hidden="true"></div>
${header(env, lang, o.path || '/', o.active)}<main id="main">${o.body}</main>${footer(env, lang)}
<button class="chat-fab" type="button" data-chat-open aria-haspopup="dialog" aria-label="${esc(T[lang].chatOpen)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="9" cy="10.5" r="1" fill="currentColor"/><circle cx="12" cy="10.5" r="1" fill="currentColor"/><circle cx="15" cy="10.5" r="1" fill="currentColor"/></svg><span>${esc(T[lang].chatFab)}</span></button>
<section class="chat" data-chat hidden role="dialog" aria-modal="false" aria-label="${esc(T[lang].chatOpen)}"></section>
<script type="application/json" id="i18n">${JSON.stringify(T[lang].ui).replace(/</g, '\\u003c')}</script>
<script type="application/json" id="i18n-chat">${JSON.stringify(!nftSales(env) ? { ...T[lang].chat, chips: T[lang].chat.chips.filter(([k]) => k !== 'nft') } : T[lang].chat).replace(/</g, '\\u003c')}</script>
<script type="module" src="/rubiy.js?v=${VERSION}"></script>${o.scripts || ''}</body></html>`;
}

function intro(env, lang) {
  const t = T[lang], b = env.BRAND;
  if (b) {
    const logo = logoUrl(env, b), n = [...b.name].length, size = Math.min(92, Math.round(1100 / Math.max(6, n)));
    return `<div class="intro" id="intro" aria-hidden="true"><div class="curtain l"></div><div class="curtain r"></div>
<div class="intro-in">${logo ? `<img class="intro-logo" src="${esc(logo)}" alt="" height="88">` : ''}<span class="intro-line"></span><svg class="intro-word" viewBox="0 0 640 120"><text x="320" y="82" text-anchor="middle" style="font-size:${size}px;letter-spacing:${Math.round(size * .08)}px">${esc(b.name)}</text></svg>
${b.tagline ? `<p class="intro-sub">${esc(b.tagline)}</p>` : ''}</div><button class="intro-skip" type="button">${esc(t.enter)} →</button></div>`;
  }
  return `<div class="intro" id="intro" aria-hidden="true"><div class="curtain l"></div><div class="curtain r"></div>
<div class="intro-in"><img class="intro-logo" src="/img/emblem.webp" alt="" width="118" height="88"><span class="intro-line"></span><svg class="intro-word" viewBox="0 0 640 120"><text x="320" y="86" text-anchor="middle">RUBIY</text></svg>
<p class="intro-sub">${esc(t.tagline)}</p></div><button class="intro-skip" type="button">${esc(t.enter)} →</button></div>`;
}

// ---------- Home ----------
export function home(env, lang, index, extra = {}) {
  const t = T[lang];
  const p = pre(lang);
  const works = index?.works || [], nft = (x) => (nftSales(env) ? x : ''); // a brand shop sells prints only
  const day = Math.floor(Date.now() / 86400_000);
  const hero = works.length ? works[day % works.length] : null;
  const latest = [...works].sort((a, b) => (b.created || '').localeCompare(a.created || '')).slice(0, 8);
  const halls = GALLERIES.map((g) => {
    const ws = works.filter((w) => w.gallery === g.slug);
    const thumbs = ws.slice(0, 3).map((w) => `<img src="${cdnOf(env)}/t/${w.id}.webp?${WM}" alt="" loading="lazy" width="${w.w}" height="${w.h}" style="background-image:url('${w.lqip || ''}')">`).join('');
    return `<a class="hall reveal" href="${p}/galerie/${g.slug}" style="--hall:${g.color}"><span class="numeral">${g.hall}</span>
<span class="hall-thumbs">${thumbs || '<span class="hall-empty"></span>'}</span><span class="hall-name">${esc(g.name[lang])}</span>
<span class="hall-line">${esc(g.line[lang])}</span><span class="hall-count">${ws.length} ${esc(t.works)}${nft(` · ${ws.length} NFT`)}</span></a>`;
  }).join('');
  // the whole collection, counted at every request from the index, so a new work shows at once (owner, 24 Dec 2026:
  // "Total keseluruhan karya rubiy.de tampilkan di home page, dan jika ada tambahan selalu bertambah")
  const fmt = (n) => { try { return new Intl.NumberFormat(t.htmlLang || lang).format(n); } catch { return String(n); } };
  const today = new Date().toISOString().slice(0, 10);
  const fresh = works.filter((w) => String(w.created || '').startsWith(today)).length;
  const tally = works.length ? `<section class="tally reveal"><p class="kicker">${esc(t.tallyKicker)}</p>
<p class="tally-main"><span class="tally-num" data-count="${works.length}">${fmt(works.length)}</span><span class="tally-label">${esc(t.tallyWorks)}</span></p>
<ul class="tally-sub"><li><b>${fmt(GALLERIES.length)}</b> ${esc(t.tallyHalls)}</li>${fresh ? `<li><b>+${fmt(fresh)}</b> ${esc(t.tallyToday)}</li>` : ''}${nft(`<li>${esc(t.tallyNft)}</li>`)}</ul></section>` : '';
  const body = `<section class="hero">${hero ? `<div class="hero-art"><a class="frame gilded kenburns" href="${p}/werk/${hero.id}">${img(env, hero, 'w', '', true, lang)}</a>
<p class="hero-caption"><span>${esc(t.heroCta2)}</span> ${titleOf(hero, lang)} · ${esc(gallery(hero.gallery)?.name[lang] || '')}</p></div>` : ''}
<div class="hero-copy"><p class="kicker">${esc(t.heroKicker)}</p><h1 class="display split">${esc(t.heroTitle)}</h1><p class="lead">${esc(t.heroText)}</p>
<p class="ctas"><a class="btn gold" href="${p}/#hallen">${esc(t.heroCta)}</a>${hero ? `<a class="btn ghost" href="${p}/werk/${hero.id}">${esc(t.heroCta2)}</a>` : ''}</p></div></section>
${tally}
${extra.printful ? `<section class="printers-wrap reveal" id="pencetak"><header class="section-head"><h2 class="display">${esc(t.ui.pf.homeTitle)}</h2><p class="lead">${esc(t.ui.pf.homeText)}</p></header>${printerChoice(t, true)}</section>` : ''}
<section class="band promise reveal"><h2 class="eyebrow">${esc(t.promiseTitle)}</h2><ul>${t.promise.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
<section class="halls-wrap" id="hallen"><header class="section-head reveal"><p class="kicker">I – X</p><h2 class="display">${esc(t.hallsTitle)}</h2><p class="lead">${esc(t.hallsText)}</p></header>
<div class="halls">${halls}</div>${extra.stock || ''}</section>
${latest.length ? `<section class="latest"><header class="section-head reveal"><h2 class="display">${esc(t.newTitle)}</h2></header><div class="wall-grid">${latest.map((w) => card(env, lang, w)).join('')}</div>
<p class="center"><a class="btn ghost" href="${p}/werke">${esc(t.allWorks)}</a></p></section>` : ''}${extra.nft || ''}
<section class="how"><header class="section-head reveal"><h2 class="display">${esc(t.howTitle)}</h2></header><ol class="steps">${t.how.filter(([h]) => nftSales(env) || !/NFT/.test(h)).map(([h, x], i) => `<li class="reveal"><span class="step-n">${['I', 'II', 'III', 'IV'][i]}</span><h3>${esc(h)}</h3><p>${esc(x)}</p></li>`).join('')}</ol></section>`;
  return page(env, lang, {
    path: '/', body, intro: true, chatHint: true, bodyClass: 'home', image: hero ? `${cdnOf(env)}/og/${hero.id}.jpg?${WM}` : undefined,
    jsonld: env.BRAND ? { '@context': 'https://schema.org', '@type': 'OnlineStore', name: env.BRAND.name, url: siteOf(env), ...(logoUrl(env, env.BRAND) ? { logo: logoUrl(env, env.BRAND) } : {}), description: t.description } : { '@context': 'https://schema.org', '@type': 'ArtGallery', name: 'Rubiy', url: siteOf(env), logo: `${siteOf(env)}/img/logo.png`, image: `${siteOf(env)}/img/og.jpg?v=2`, description: t.description },
  });
}

// ---------- Page numbers: the collection grows every day, so lists are cut into pages of PER works ----------
export const PER = 48;
export const pageNo = (url) => Math.max(1, Math.min(9999, Math.floor(Number(url?.searchParams?.get('seite'))) || 1));
export function cut(list, n) {
  const pages = Math.max(1, Math.ceil(list.length / PER)), at = Math.min(n, pages);
  return { rows: list.slice((at - 1) * PER, at * PER), at, pages };
}
// `href(n)` gives the address of page n.
export function pager({ at, pages }, href) {
  if (pages < 2) return '';
  const show = [...new Set([1, at - 2, at - 1, at, at + 1, at + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const link = (n, label, rel = '') => `<a href="${esc(href(n))}"${rel ? ` rel="${rel}"` : ''}>${label}</a>`;
  let last = 0;
  const nums = show.map((n) => { const gap = n - last > 1 ? '<i>…</i>' : ''; last = n; return `${gap}${n === at ? `<b aria-current="page">${n}</b>` : link(n, n)}`; }).join('');
  return `<nav class="pager" aria-label="${at} / ${pages}">${at > 1 ? link(at - 1, '←', 'prev') : ''}${nums}${at < pages ? link(at + 1, '→', 'next') : ''}</nav>`;
}
const newest = (works) => [...works].sort((a, b) => (b.created || '').localeCompare(a.created || '') || a.id.localeCompare(b.id));
const withPage = (path, n) => (n > 1 ? `${path}${path.includes('?') ? '&' : '?'}seite=${n}` : path);

export function card(env, lang, w) {
  const g = gallery(w.gallery);
  return `<a class="card reveal" href="${pre(lang)}/werk/${w.id}" style="--hall:${g?.color || '#c8a45d'};--ar:${w.w}/${w.h}"><span class="frame">${img(env, w, 't', '', false, lang)}</span>
<span class="card-meta"><span class="card-title">${titleOf(w, lang)}</span><span class="card-hall">${esc(T[lang].hall)} ${g?.hall || ''} · ${esc(g?.name[lang] || '')}</span></span></a>`;
}

// ---------- Gallery hall ----------
export function hallPage(env, lang, g, all, no = 1) {
  const t = T[lang];
  const i = GALLERIES.indexOf(g);
  const prev = GALLERIES[(i + 9) % 10], next = GALLERIES[(i + 1) % 10];
  const works = newest(all), cutTo = cut(works, no), path = `/galerie/${g.slug}`;
  const body = `<section class="hall-head" style="--hall:${g.color}"><p class="numeral big">${g.hall}</p><p class="kicker">${esc(t.hall)} ${g.hall}</p>
<h1 class="display">${esc(g.name[lang])}</h1><p class="lead">${esc(g.line[lang])}</p><p class="hall-total">${works.length} ${esc(t.works)}${nftSales(env) ? ` · ${works.length} NFT` : ''}</p></section>
<section class="wall-grid hall-grid" style="--hall:${g.color}">${cutTo.rows.map((w) => card(env, lang, w)).join('') || `<p class="center muted">${esc(t.soon)}</p>`}</section>${pager(cutTo, (n) => `${pre(lang)}${withPage(path, n)}`)}
<nav class="hall-nav"><a href="${pre(lang)}/galerie/${prev.slug}">← ${prev.hall} · ${esc(prev.name[lang])}</a><a href="${pre(lang)}/galerie/${next.slug}">${next.hall} · ${esc(next.name[lang])} →</a></nav>`;
  return page(env, lang, { path: withPage(path, cutTo.at), title: `${g.name[lang]} – ${t.hall} ${g.hall} · Rubiy`, description: g.line[lang], body, active: 'halls', bodyClass: 'hall-page', image: works[0] ? `${cdnOf(env)}/og/${works[0].id}.jpg?${WM}` : undefined });
}

export function worksPage(env, lang, index, url) {
  const t = T[lang], p = pre(lang);
  const works = newest(index?.works || []);
  const g = gallery(url?.searchParams?.get('g') || '');
  const path = g ? `/werke?g=${g.slug}` : '/werke';
  const cutTo = cut(g ? works.filter((w) => w.gallery === g.slug) : works, pageNo(url));
  const count = (slug) => works.filter((w) => w.gallery === slug).length;
  const body = `<section class="section-head"><h1 class="display">${esc(t.allWorks)}</h1><p class="lead count">${works.length} ${esc(t.works)}${nftSales(env) ? ` · ${works.length} NFT` : ''}</p></section>
<nav class="filters" aria-label="${esc(t.nav.galleries)}"><a href="${p}/werke" class="${g ? '' : 'on'}">∗ ${works.length}</a>${GALLERIES.map((h) => `<a href="${p}/werke?g=${h.slug}" class="${g === h ? 'on' : ''}" style="--hall:${h.color}">${h.hall} · ${esc(h.name[lang])} (${count(h.slug)})</a>`).join('')}</nav>
<section class="wall-grid">${cutTo.rows.map((w) => card(env, lang, w)).join('') || `<p class="center muted">${esc(t.soon)}</p>`}</section>${pager(cutTo, (n) => `${p}${withPage(path, n)}`)}`;
  return page(env, lang, { path: withPage(path, cutTo.at), title: `${t.allWorks}${g ? ` · ${g.name[lang]}` : ''}${cutTo.at > 1 ? ` · ${cutTo.at}` : ''} · Rubiy`, description: `${t.hallsText} ${works.length} ${t.works}.`, body, active: 'works' });
}

// The buyer's choice of print shop (owner, 26 Dec 2026), with the honest word on why a print costs more than its printing.
function printerChoice(t, home = false) {
  const pf = t.ui.pf;
  const btn = (who, line) => `<button type="button" data-printer="${who}" aria-pressed="false"><b>${who === 'printify' ? 'Printify' : 'Printful'}</b><small>${esc(line)}</small></button>`;
  return `<div class="printers${home ? ' home' : ''}" data-printers${home ? '' : ' hidden'} role="group" aria-label="${esc(pf.title)}"><p class="printers-head">${esc(pf.title)}</p>
<div class="printer-choice">${btn('printify', pf.printifyLine)}${btn('printful', pf.printfulLine)}</div><p class="appreciation">${esc(pf.note)}</p></div>`;
}

// ---------- Work ----------
export function workPage(env, lang, w, ctx) {
  const t = T[lang];
  const g = gallery(w.gallery);
  const p = pre(lang);
  const paras = workStory(w, lang).split(/\n\n+/).map((x) => `<p>${esc(x)}</p>`).join('');
  const countries = EU.map((c) => `<option value="${c}" ${c === ctx.country ? 'selected' : ''}>${esc(COUNTRIES[c][lang])}</option>`).sort((a, b) => a.localeCompare(b, lang)).join('');
  const boot = { work: { id: w.id, title: workTitle(w, lang), w: w.w, h: w.h, orient: w.orient, gallery: w.gallery }, country: ctx.country, offers: ctx.boot || ctx.offers, lang, printful: Boolean(ctx.printful) };
  const body = `<article class="work" style="--hall:${g.color}">
<div class="work-art"><figure class="frame gilded zoomable">${img(env, w, 'w', '', true, lang)}</figure>
<p class="work-tools"><span>${esc(t.format[w.orient])}</span><span>${esc(t.hall)} ${g.hall} · ${esc(g.name[lang])}</span></p></div>
<div class="work-copy"><p class="kicker"><a href="${p}/galerie/${g.slug}">${esc(t.fromGallery)} ${esc(g.name[lang])}</a></p>
<h1 class="display">${titleOf(w, lang)}</h1><div class="story"><h2 class="eyebrow">${esc(t.story)}</h2>${paras}</div></div></article>
<section class="configurator" id="kaufen" style="--hall:${g.color}"><div class="conf-preview"><h2 class="eyebrow">${esc(t.preview)}</h2>
<div class="room" data-room><div class="room-wall"></div><div class="room-floor"></div><div class="room-art" data-room-art></div><div class="room-furniture" data-furniture></div></div>
<div class="goods" data-goods hidden></div><p class="note" data-preview-note>${esc(t.previewNote)}</p>
<div class="room-controls"><span>${esc(t.wall)}</span><button data-wall="#ece6dc" style="--c:#ece6dc" aria-label="ivory"></button><button data-wall="#cfd5cb" style="--c:#cfd5cb" aria-label="sage"></button><button data-wall="#2c2a28" style="--c:#2c2a28" aria-label="charcoal"></button><button data-wall="#b9a58d" style="--c:#b9a58d" aria-label="sand"></button>
<span>${esc(t.furniture)}</span><button data-furn="sofa">${esc(t.sofa)}</button><button data-furn="sideboard">${esc(t.sideboard)}</button><button data-furn="bed">${esc(t.bed)}</button></div></div>
<div class="conf-panel"><h2 class="display small">${esc(t.configure)}</h2>
<label class="field"><span>${esc(t.country)}</span><select data-country>${countries}</select></label>
${printerChoice(t)}
<div class="groups" data-groups></div><div class="products" data-products></div>
<label class="field"><span>${esc(t.chooseVariant)}</span><select data-variant></select></label>
<label class="field qty"><span>${esc(t.qty)}</span><select data-qty>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join('')}</select></label>
<p class="price"><span data-price>—</span><em class="price-split" data-price-split></em><small>${esc(t.priceNote)}</small></p>
<button class="btn gold wide" data-add>${esc(t.addToCart)}</button>${ctx.nftNote || ''}
<p class="eta" data-eta></p><div class="material" data-material></div><p class="muted" data-empty hidden>${esc(ctx.offers?.length ? t.notOffered : t.soon)}</p></div></section>
<script type="application/json" id="boot">${JSON.stringify(boot).replace(/</g, '\\u003c')}</script>`;
  const site = siteOf(env);
  return page(env, lang, {
    path: `/werk/${w.id}`, title: `${workTitle(w, lang)} – ${g.name[lang]} · Rubiy`, description: workStory(w, lang).split('\n')[0].slice(0, 155),
    image: `${cdnOf(env)}/og/${w.id}.jpg?${WM}`, ogType: 'product', body, bodyClass: 'work-page', active: 'works',
    jsonld: {
      '@context': 'https://schema.org', '@type': 'VisualArtwork', name: workTitle(w, lang), image: `${cdnOf(env)}/w/${w.id}.webp?${WM}`, url: `${site}${p}/werk/${w.id}`,
      artform: 'Painting (digital original)', ...(env.BRAND ? {} : { creator: { '@type': 'Organization', name: 'Rubiy Studio' } }), isPartOf: { '@type': 'Collection', name: g.name[lang] },
      offers: ctx.lowPrice ? { '@type': 'AggregateOffer', priceCurrency: 'EUR', lowPrice: ctx.lowPrice, highPrice: ctx.highPrice, offerCount: ctx.offers.reduce((n, o) => n + o.variants.length, 0), availability: 'https://schema.org/InStock' } : undefined,
    },
  });
}

// ---------- Cart, order, lookup ----------
export function cartPage(env, lang, ctx) {
  const t = T[lang];
  const countries = EU.map((c) => `<option value="${c}" ${c === ctx.country ? 'selected' : ''}>${esc(COUNTRIES[c][lang])}</option>`).sort((a, b) => a.localeCompare(b, lang)).join('');
  const body = `<section class="narrow cart-page"><h1 class="display">${esc(t.cartTitle)}</h1>
<label class="field"><span>${esc(t.country)}</span><select data-cart-country>${countries}</select></label>
<div data-cart-list data-browse="${esc(t.allWorks)}"><p class="muted">${esc(t.cartEmpty)}</p></div><div class="total" data-cart-total hidden></div>
<div id="paypal-buttons" class="paypal" data-paypal="${esc(ctx.clientId || '')}"></div><p class="muted small" data-pay-msg>${ctx.clientId ? '' : esc(env.BRAND?.demo ? bt(lang).b.demo : t.payOff)}</p>
<p class="small muted">${esc(t.checkoutNote)}</p>${env.BRAND ? keep(`<p class="small muted">${esc(fill(bt(lang).b.pay, { s: 'Rubiy' }))}</p>`) : ''}</section>`;
  return page(env, lang, { path: '/warenkorb', title: `${t.cartTitle} · Rubiy`, body, bodyClass: 'cart-body' });
}

const date = (iso, lang, opt = { day: 'numeric', month: 'long', year: 'numeric' }) => (iso ? new Date(iso).toLocaleDateString(META[lang].intl, { timeZone: 'Europe/Berlin', ...opt }) : '');
const when = (iso, lang) => (iso ? new Date(iso).toLocaleString(META[lang].intl, { timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const eur = (n, lang) => `${n.toFixed(2).replace('.', lang === 'en' ? '.' : ',')} €`;

export function orderPage(env, lang, o, ctx) {
  const t = T[lang];
  const p = pre(lang);
  const s = ctx.summary;
  const paid = ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'].includes(o.status);
  const items = s.items.map((i, n) => `<li><img src="${esc(i.image)}" alt="" width="80" height="80"><div><b>${esc(i.name)}</b><span>${esc(i.detail)} · × ${i.qty}</span></div><span class="money">${eur(o.items[n].unit * i.qty, lang)}</span></li>`).join('');
  const steps = s.steps.map((x) => `<li class="${x.done ? 'done' : ''}"><i></i><b>${esc(t.statuses[x.key])}</b><span>${x.at ? esc(when(x.at, lang)) : ''}</span></li>`).join('');
  const ship = s.shipments.map((x) => `<div class="parcel"><span class="eyebrow">${esc(t.carrier)}</span><b>${esc((x.carrier || '').toUpperCase())}</b>
<span class="track-no"><code>${esc(x.number)}</code><button type="button" class="copy" data-copy="${esc(x.number)}">${esc(t.copy)}</button></span>${x.url ? `<a class="btn ghost" href="${esc(x.url)}" rel="noopener" target="_blank">${esc(t.trackParcel)} →</a>` : ''}</div>`).join('');
  const etaLine = s.eta ? `<p class="eta-big">${esc(t.etaLabel)}: <b>${esc(date(s.eta[0], lang, { day: 'numeric', month: 'short' }))} – ${esc(date(s.eta[1], lang, { day: 'numeric', month: 'short', year: 'numeric' }))}</b></p>` : '';
  const sad = ['refunded', 'cancelled', 'payment_failed'].includes(o.status);
  const body = `<section class="narrow order-page"><p class="kicker">${esc(t.orderNumber)} ${esc(o.id)} · ${esc(date(o.created, lang))}</p><h1 class="display">${esc(t.orderTitle)}</h1>
${ctx.justPaid && paid ? `<p class="okay big">${esc(t.thanks)}</p>` : ''}
<div class="status-card ${sad ? 'sad' : ''}"><p class="eyebrow">${esc(t.status)}</p><p class="status-now">${esc(t.statuses[o.status] || o.status)}</p>${etaLine}
${sad ? '' : `<ol class="track">${steps}</ol>`}${ship ? `<div class="parcels">${ship}</div>` : paid && !sad ? `<p class="muted small">${esc(t.trackSoon)}</p>` : ''}</div>
<ul class="order-items">${items}</ul><p class="total">${esc(t.total)}: ${eur(o.total, lang)}</p>
${!o.gift && (paid || o.refunds) ? `<p><a class="btn ghost" href="${p}/bestellung/${esc(o.id)}/rechnung?k=${encodeURIComponent(ctx.k)}" target="_blank" rel="noopener">${esc(invoiceWord(lang))} (PDF)</a></p>` : ''}
<span hidden data-order-memo data-order="${esc(o.id)}" data-k="${esc(ctx.k)}"></span><p class="muted small">${esc(t.keepLink)} · <a href="${p}/vertrag-widerrufen?bestellung=${esc(o.id)}">${esc(t.withdrawLink)}</a></p></section>`;
  return page(env, lang, { path: `/bestellung/${o.id}`, title: `${t.orderTitle} ${o.id} · Rubiy`, body, extraHead: '<meta name="robots" content="noindex">' });
}

export function lookupPage(env, lang) {
  const t = T[lang];
  const body = `<section class="narrow"><h1 class="display">${esc(t.lookupTitle)}</h1><p>${esc(t.lookupText)}</p>
<form class="lookup" data-lookup><label class="field"><span>${esc(t.orderNumber)}</span><input name="id" required pattern="[Rr][Bb]-\\d{6}-[A-Za-z0-9]{6}" placeholder="RB-261221-ABC234" autocomplete="off"></label>
<label class="field"><span>${esc(t.email)}</span><input name="email" type="email" required autocomplete="email"></label><button class="btn gold">${esc(t.find)}</button><p class="muted" data-lookup-msg></p></form></section>`;
  return page(env, lang, { path: '/bestellstatus', title: `${t.lookupTitle} · Rubiy`, body, extraHead: '<meta name="robots" content="noindex">' });
}

export function notFound(env, lang) {
  const t = T[lang];
  return page(env, lang, { path: '/404', title: '404 · Rubiy', body: `<section class="narrow center"><h1 class="err-code">404</h1><p class="lead">${esc(t.notFoundPage)}</p><p><a class="btn gold" href="${pre(lang) || '/'}">${esc(t.home)}</a></p></section>`, extraHead: '<meta name="robots" content="noindex">' });
}

export function textPage(env, lang, path, title, html, opts = {}) {
  const b = env.BRAND, own = b && opts.legal ? keep(`<p class="legal-own">${esc(fill(bt(lang).b.legal, { b: b.name, s: 'Rubiy' }))}</p>${html}`) : html;
  return page(env, lang, { path, title: `${title} · Rubiy`, body: `<article class="narrow prose"><h1 class="display">${esc(title)}</h1>${own}</article>`, active: opts.active, extraHead: opts.noindex ? '<meta name="robots" content="noindex">' : '' });
}

export { cdnOf, siteOf };
