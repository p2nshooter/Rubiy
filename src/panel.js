// The control-panel frame shared by /admin and the customer account /konto (owner, 21 Dec 2026: classic SaaS control
// panel, menu on the left, for the admin and the member portal alike). Styles: public/panel.css; the menu opens on phones
// with a checkbox (no script needed), sections of one page switch by #hash in public/admin.js and public/konto.js.
// Pages without a menu (sign-in, code, enrolment) wear the gallery's night-and-gold look instead (owner, 22 Dec 2026:
// „Portal login admin juga yg indah bininya, jgn putih begitu“).
import { esc } from './util.js';

export const PANEL_CSS = '/panel.css?v=20270101b';

const P = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  orders: 'M6 7h12l-1.2 12.2a1 1 0 0 1-1 .8H8.2a1 1 0 0 1-1-.8zM9 7a3 3 0 0 1 6 0',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  alert: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  card: 'M2 6h20v12H2zM2 10h20M6 15h4',
  hex: 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M21 7l-9 5-9-5',
  gauge: 'M4 18a8 8 0 1 1 16 0M12 18l4-6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  doc: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h6',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  out: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  store: 'M4 9l1.5-5h13L20 9M4 9h16v11H4zM9 20v-6h6v6',
  gem: 'M6 3h12l4 6-10 12L2 9zM2 9h20M12 21L8 9l4-6 4 6z',
};
export const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k] || P.doc}"/></svg>`;

// nav: [{ href, label, icon, on, badge }] or { group: 'Label' } for a heading.
export function panel({ lang = 'en', dir = 'ltr', title, brand = 'Admin', home = '/admin', who = '', nav = [], tools = '', body = '', head = '', scripts = '' }) {
  const items = nav.map((n) => (n.group
    ? `<p class="grp">${esc(n.group)}</p>`
    : `<a href="${esc(n.href)}"${n.section ? ' data-cp-link' : ''} class="${n.on ? 'on' : ''}">${icon(n.icon)}<span>${esc(n.label)}</span>${n.badge ? `<em class="badge">${esc(n.badge)}</em>` : ''}</a>`)).join('');
  return `<!doctype html><html lang="${esc(lang)}" dir="${dir}" translate="no" class="notranslate"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="google" content="notranslate"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/img/icon-96.png" type="image/png" sizes="96x96"><link rel="apple-touch-icon" href="/img/apple-touch-icon.png?v=2">
<title>${esc(title)} · Rubiy ${esc(brand)}</title>${nav.length ? '' : '<link rel="stylesheet" href="/fonts/fonts.css?v=20261221w">'}<link rel="stylesheet" href="${PANEL_CSS}">${head}</head>
<body class="cp${nav.length ? '' : ' cp-bare'}"><input type="checkbox" id="cp-menu" class="cp-toggle" hidden>
<aside class="cp-side" aria-label="Menu"><a class="cp-brand" href="${esc(home)}"><img src="/img/icon-96.png" alt="" width="38" height="38"><b>RUBIY</b><span>${esc(brand)}</span></a>${who ? `<div class="cp-who">${who}</div>` : ''}<nav class="cp-nav">${items}</nav></aside>
<label for="cp-menu" class="cp-scrim"></label>
<div class="cp-main"><header class="cp-top"><label for="cp-menu" class="cp-burger" aria-label="Menu"><i></i><i></i><i></i></label>${nav.length ? `<h1 class="cp-title" data-cp-title>${esc(title)}</h1>` : `<a class="cp-mark" href="/" aria-label="rubiy.de"><img src="/img/emblem.webp" alt="" width="46" height="34">RUBIY</a>`}<div class="cp-tools">${tools}</div></header>
<main class="cp-body">${body}</main></div>${scripts}</body></html>`;
}
