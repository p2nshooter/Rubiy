// Business documents of rubiy.de that the reader prints or saves as PDF: invoices, cancellation invoices, certificates and
// partner statements. One page skeleton (public/dokumen.css, the print button in public/cetak.js), one number series per kind.
import { esc, sleep } from './util.js';
import { META, dirOf } from './langs.js';
import { createJSON, getDoc } from './store.js';

export const DOC_V = '20261228a';
export const docIntl = (lang) => META[lang]?.intl || 'en-IE';
export const docDay = (iso, lang) => (iso ? new Date(iso).toLocaleDateString(docIntl(lang), { dateStyle: 'long', timeZone: 'Europe/Berlin' }) : '');
export const docMoney = (n, currency, lang) => new Intl.NumberFormat(docIntl(lang), { style: 'currency', currency }).format(Number(n) || 0);
export const docPercent = (r, lang) => new Intl.NumberFormat(docIntl(lang), { style: 'percent', maximumFractionDigits: 2 }).format(Number(r) || 0);

// Next number of a series, one after the other: RE-2026-00001, RE-2026-00002 … (compare-and-swap, never given twice). The last
// numbers are kept with what they were given for, so the same document asked for twice at the same moment gets one number.
export async function nextNumber(env, series, now = new Date(), ref = '') {
  const year = now.getUTCFullYear();
  const key = `counters/${series}-${year}.json`;
  const show = (n) => `${series}-${year}-${String(n).padStart(5, '0')}`;
  for (let i = 0; i < 12; i += 1) {
    const { doc, etag } = await getDoc(env.DATA, key);
    const given = ref && (doc?.last || []).find(([r]) => r === ref);
    if (given) return show(given[1]);
    const n = (Number(doc?.n) || 0) + 1;
    const next = { n, last: ref ? [...(doc?.last || []), [ref, n]].slice(-100) : doc?.last || [] };
    const ok = doc
      ? await env.DATA.put(key, JSON.stringify(next), { httpMetadata: { contentType: 'application/json; charset=utf-8' }, onlyIf: { etagMatches: etag } })
      : await createJSON(env.DATA, key, next);
    if (ok) return show(n);
    await sleep(60 * (i + 1) + Math.floor(Math.random() * 90));
  }
  throw new Error(`busy: ${key}`);
}

// One printable page. `body` is ready HTML; `kind` picks the look (invoice: white paper, cert: ivory with a gold frame).
export function docPage({ lang, title, body, kind = 'inv', print, back }) {
  return `<!doctype html><html lang="${esc(META[lang]?.html || lang)}" dir="${dirOf(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} · Rubiy</title><link rel="stylesheet" href="/fonts/fonts.css?v=${DOC_V}"><link rel="stylesheet" href="/dokumen.css?v=${DOC_V}"></head>
<body class="d-${kind}"><main class="doc">${body}</main><p class="d-btns">${print ? `<button type="button" class="d-btn" data-print>${esc(print)}</button>` : ''}${back ? `<a class="d-btn ghost" href="${esc(back.href)}">${esc(back.label)}</a>` : ''}</p>
<script src="/cetak.js?v=${DOC_V}" defer></script></body></html>`;
}
export const mark = '<p class="d-mark">RUBIY</p>';
export const rowsHtml = (rows, cls = 'd-kv') => `<dl class="${cls}">${rows.filter(([, v]) => v !== '' && v != null).map(([k, v, raw]) => `<dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd>`).join('')}</dl>`;
