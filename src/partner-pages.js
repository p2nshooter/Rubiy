// Pages of the partner programme: /partner (what it is, today's figures, the application), /partner/bedingungen (the conditions),
// /partner/konto (the partner's own area), /partner/passwort (a new password by one-time link) and the payout statement.
import qrcode from 'qrcode-generator';
import { LANGS, META, dirOf, fill } from './langs.js';
import { T as BASE } from './i18n.js';
import { esc, money } from './util.js';
import { getJSON } from './store.js';
import { page, pre, textPage, siteOf, cdnOf, WM } from './pages.js';
import { bpFor, loadCatalog, loadIndex, loadRates, loadWork, offers } from './catalog.js';
import { line } from './lines.js';
import { countries } from './kanvas.js';
import { workTitle } from './worktext.js';
import { panel } from './panel.js';
import { docPage, docDay, docIntl, docMoney, docPercent, mark, rowsHtml } from './dokumen.js';
import { partnerConfig } from './partner-config.js';
import { balance, clicksOf, commission, ledgerOf, rateOf, resetOk, saleNo, whoIs } from './partner.js';
import { pt, termsHtml } from './partner-text.js';

const V = '20261229a';
const SCRIPT = `<script type="module" src="/partner.js?v=${V}"></script>`;
const STYLE = `<link rel="stylesheet" href="/partner.css?v=${V}">`;
const NOINDEX = '<meta name="robots" content="noindex">';
const EXAMPLES = ['leinwand-galerie', 'poster-rahmen', 'poster', 'tshirt', 'tasse'];
const mailOf = (env, imp) => imp?.email || env.CONTACT_EMAIL || 'support@rubiy.de';
const mailLink = (m) => `<a href="mailto:${esc(m)}">${esc(m)}</a>`;
const landOptions = (lang, cur) => countries(lang).map(([c, n]) => `<option value="${c}"${c === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
const vars = (cfg, lang, rate = cfg.affiliate.rate) => ({ r: docPercent(rate, lang), d: cfg.refDays, h: cfg.holdDays });

/** Real prices of today: one work, delivery to Germany, the middle variant of some products, and what a partner earns on each. */
async function examples(env, lang, cfg) {
  const [index, catalog, rates, imp] = await Promise.all([loadIndex(env), loadCatalog(env), loadRates(env), getJSON(env.DATA, 'config/impressum.json')]);
  const first = [...(index?.works || [])].sort((a, b) => (b.created || '').localeCompare(a.created || ''))[0];
  const work = first && catalog && rates ? await loadWork(env, first.id) : null;
  if (!work) return [];
  const all = offers(env, work, catalog, rates, 'DE', lang).filter((o) => o.provider !== 'printful');
  return EXAMPLES.map((k) => all.find((o) => o.key === k)).filter(Boolean).map((o) => {
    const v = o.variants[Math.floor((o.variants.length - 1) / 2)];
    const c = commission(env, [{ line: o.key, bp: bpFor(line(o.key), work), variant: v.id, unit: v.price, ship: v.ship, qty: 1 }], { catalog, rates, country: 'DE', rate: cfg.affiliate.rate, floor: cfg.floor, vatDue: imp?.taxMode === 'vat' });
    return { name: o.name, label: v.label, price: v.item, amount: c.amount };
  });
}

export async function landing(env, lang, request) {
  const t = pt(lang), p = pre(lang), cfg = await partnerConfig(env), f = t.f, x = vars(cfg, lang);
  const ex = await examples(env, lang, cfg).catch(() => []);
  const cc = String(request.cf?.country || request.headers.get('cf-ipcountry') || '').toUpperCase();
  const field = (name, label, attrs = '', hint = '') => `<label class="field"><span>${esc(label)}${hint ? ` <small>(${esc(hint)})</small>` : ''}</span><input name="${name}" ${attrs}></label>`;
  const agree = esc(f.agree).replace('{a}', `<a href="${p}/partner/bedingungen" target="_blank" rel="noopener">`).replace('{/a}', '</a>');
  const body = `<section class="pt-hero"><p class="kicker">${esc(t.kicker)}</p><h1 class="display">${esc(t.h1)}</h1><p class="lead">${esc(fill(t.lead, x))}</p>
<p class="ctas"><a class="btn gold" href="#bewerben">${esc(t.join)}</a><a class="btn ghost" href="${p}/partner/konto">${esc(t.signin)}</a></p>
<ul class="pt-facts">${t.facts.map(([a, b]) => `<li><b>${esc(fill(a, x))}</b><span>${esc(fill(b, x))}</span></li>`).join('')}</ul></section>
<section class="how-partner"><header class="section-head reveal"><h2 class="display">${esc(t.stepsTitle)}</h2></header><ol class="steps">${t.steps.map(([h, s], i) => `<li class="reveal"><span class="step-n">${['I', 'II', 'III', 'IV'][i]}</span><h3>${esc(h)}</h3><p>${esc(fill(s, x))}</p></li>`).join('')}</ol></section>
<section class="pt-two">${ex.length ? `<div class="reveal"><h2 class="display small">${esc(t.exTitle)}</h2><p class="muted">${esc(t.exText)}</p>
<table class="pt-table"><thead><tr>${t.exCols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${ex.map((r) => `<tr><td><b>${esc(r.name)}</b><small>${esc(r.label)}</small></td><td>${esc(money(r.price, lang))}</td><td class="gold">${esc(money(r.amount, lang))}</td></tr>`).join('')}</tbody></table></div>` : ''}
<div class="reveal"><h2 class="display small">${esc(t.rulesTitle)}</h2><ul class="pt-rules">${t.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div></section>
<section class="pt-form" id="bewerben"><h2 class="display">${esc(t.formTitle)}</h2>${cfg.affiliate.open ? `<p class="lead">${esc(t.formText)}</p>
<form data-partner-apply data-lang="${lang}" data-e="${esc(JSON.stringify(t.e))}" data-to="${p}/partner/konto">
<div class="fields">${field('name', f.name, 'required maxlength="100" autocomplete="name"')}${field('company', f.company, 'maxlength="120" autocomplete="organization"', f.optional)}
<label class="field"><span>${esc(f.country)}</span><select name="country" required autocomplete="country">${cc ? '' : '<option value=""></option>'}${landOptions(lang, cc)}</select></label>${field('web', f.web, 'maxlength="200" inputmode="url" autocomplete="url"', f.optional)}</div>
<label class="field"><span>${esc(f.about)}</span><textarea name="about" rows="4" required maxlength="1200"></textarea></label>
<div class="fields">${field('paypal', f.paypal, 'type="email" required maxlength="160" autocomplete="off"')}${field('code', f.code, 'pattern="[A-Za-z0-9]{4,16}" maxlength="16" autocomplete="off" autocapitalize="characters"', `${f.optional}, ${f.codeHint}`)}
${field('email', f.email, 'type="email" required maxlength="160" autocomplete="username"')}${field('pw', f.pw, 'type="password" required minlength="10" maxlength="200" autocomplete="new-password"', f.pwHint)}</div>
<label class="pt-hide" aria-hidden="true">Fax <input name="fax" tabindex="-1" autocomplete="off"></label>
<label class="pt-agree"><input type="checkbox" name="agree" required><span>${agree}</span></label>
<button class="btn gold">${esc(f.send)}</button><p class="bad" data-msg role="alert"></p></form>` : `<p class="lead">${esc(t.closed)}</p>`}</section>`;
  return page(env, lang, { path: '/partner', title: `${t.title} · Rubiy`, description: fill(t.desc, x), body, bodyClass: 'partner-page', extraHead: STYLE, scripts: SCRIPT });
}

export async function terms(env, lang, imp) {
  const t = pt(lang), cfg = await partnerConfig(env);
  const who = [imp?.operator || 'Rubiy', imp?.street, [imp?.zip, imp?.city].filter(Boolean).join(' '), imp?.country].filter(Boolean).map(esc).join(', ');
  const say = ['de', 'fr'].includes(lang) ? lang : 'en'; // the figure is written the way the text's own language writes it
  return textPage(env, lang, '/partner/bedingungen', t.p.terms, termsHtml(lang, { who, ...vars(cfg, say), m: mailLink(mailOf(env, imp)) }));
}

// ---------- The partner's own area ----------
function frame(lang, rest, title, body, nav = [], who = '') {
  const tools = `<select data-cp-lang aria-label="${esc(BASE[lang].x?.language || 'Language')}">${LANGS.map((l) => `<option value="/sprache/${l}?zu=${encodeURIComponent(rest)}" ${l === lang ? 'selected' : ''} lang="${META[l].html}">${esc(META[l].native)}</option>`).join('')}</select>`;
  return panel({ lang: META[lang].html, dir: dirOf(lang), title, brand: pt(lang).p.brand, home: `${pre(lang)}/partner/konto`, who, nav, tools, body, scripts: SCRIPT });
}
const errs = (t) => `data-e="${esc(JSON.stringify(t.e))}"`;
const signIn = (lang, m) => {
  const t = pt(lang), p = pre(lang);
  return `<section class="admin-card narrow"><h1>${esc(t.loginTitle)}</h1><p class="muted">${esc(t.loginText)}</p>
<form data-partner-login ${errs(t)}><label class="field"><span>${esc(t.f.email)}</span><input name="email" type="email" required autocomplete="username"></label>
<label class="field"><span>${esc(t.f.pw)}</span><input name="pw" type="password" required autocomplete="current-password"></label><button class="btn gold">${esc(t.login)}</button><p class="bad small" data-msg role="alert"></p></form>
<p class="small muted">${fill(esc(t.forgot), { m: mailLink(m) })}</p><p class="small">${esc(t.noAccount)} <a href="${p}/partner#bewerben">${esc(t.join)}</a></p><p class="small"><a href="${p || '/'}">← rubiy.de</a></p></section>`;
};
const qrSvg = (text) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 5, margin: 8, scalable: true }); };

export async function account(request, env, lang, imp) {
  const t = pt(lang), x = t.p, m = mailOf(env, imp), p = await whoIs(request, env);
  if (!p) return frame(lang, '/partner/konto', t.loginTitle, signIn(lang, m));
  const cfg = await partnerConfig(env), rate = rateOf(p, cfg), h = cfg.holdDays;
  const [ledger, clicks, index] = await Promise.all([ledgerOf(env, p.id), clicksOf(env, p.id), loadIndex(env)]);
  const b = balance(ledger), site = siteOf(env), link = `${site}/?ref=${p.code}`;
  const eur = (n) => esc(money(n, lang)), day = (iso) => esc(new Date(iso).toLocaleDateString(docIntl(lang), { dateStyle: 'medium', timeZone: 'Europe/Berlin' }));
  const live = p.status === 'active';
  const note = live ? '' : `<section class="admin-card"><h2>${esc(x[p.status][0])}</h2><p>${fill(esc(x[p.status][1]), { m: mailLink(m) })}</p></section>`;
  const copyRow = (v) => `<div class="btn-row"><input class="cp-copy" readonly value="${esc(v)}" aria-label="${esc(x.linkTitle)}"><button type="button" class="btn gold" data-copy="${esc(v)}" data-done="${esc(x.copied)}">${esc(x.copy)}</button></div>`;
  const stateOf = (r) => fill(x.st[r.state], { t: r.state === 'wait' ? day(r.due) : '' });
  const td = (label, v, cls = '') => `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
  const c = x.cols, y = x.payCols;
  const sales = b.rows.length ? `<div class="table-wrap"><table class="admin-table stack"><thead><tr>${c.map((n, i) => `<th${i === 3 || i === 4 ? ' class="num"' : ''}>${esc(n)}</th>`).join('')}</tr></thead><tbody>${b.rows.slice(0, 300).map((r) => `<tr>${td(c[0], day(r.at))}${td(c[1], `<code>${saleNo(r.no)}</code>`)}${td(c[2], r.items.map(([n, q]) => `${esc(n)} × ${esc(q)}`).join('<br>'))}${td(c[3], eur(r.base), 'num')}${td(c[4], `<b>${eur(r.net)}</b>`, 'num')}${td(c[5], `<span class="pill">${esc(stateOf(r))}</span>`)}</tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(x.salesNone)}</p>`;
  const pays = b.payouts.length ? `<div class="table-wrap"><table class="admin-table stack"><thead><tr>${y.map((n, i) => `<th${i === 2 ? ' class="num"' : ''}>${esc(n)}</th>`).join('')}</tr></thead><tbody>${b.payouts.map((r) => `<tr>${td(y[0], `<a href="${pre(lang)}/partner/abrechnung/${esc(r.no)}" target="_blank" rel="noopener"><b>${esc(r.no)}</b></a>`)}${td(y[1], day(r.at))}${td(y[2], eur(r.total), 'num')}${td(y[3], `<code>${esc(r.tx || '–')}</code>`)}</tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(x.payNone)}</p>`;
  const fresh = [...(index?.works || [])].sort((a, z) => (z.created || '').localeCompare(a.created || '')).slice(0, 8);
  const works = fresh.map((w) => { const u = `${site}/werk/${w.id}?ref=${p.code}`; return `<article class="pt-work"><img src="${cdnOf(env)}/t/${esc(w.id)}.webp?${WM}" alt="" loading="lazy" width="${w.w}" height="${w.h}"><b>${esc(workTitle(w, lang))}</b><button type="button" class="btn ghost" data-copy="${esc(u)}" data-done="${esc(x.copied)}">${esc(x.copy)}</button><a class="small" href="${cdnOf(env)}/og/${esc(w.id)}.jpg?${WM}" target="_blank" rel="noopener">${esc(x.picture)} ↗</a></article>`; }).join('');
  const inp = (name, label, val, attrs = '') => `<label class="field"><span>${esc(label)}</span><input name="${name}" value="${esc(val || '')}" ${attrs}></label>`;
  const sec = (id, title, html) => `<section class="cp-section" id="${id}" data-cp-section data-title="${esc(title)}">${html}</section>`;
  const body = `${sec('ringkasan', x.overview, `${note}<div class="kpis"><div class="hl"><span>${esc(x.kReady)}</span><b>${eur(b.ready)}</b><small>${esc(x.kReadyNote)}</small></div><div><span>${esc(x.kWait)}</span><b>${eur(b.wait)}</b><small>${esc(fill(x.kWaitNote, { h }))}</small></div><div class="good"><span>${esc(x.kPaid)}</span><b>${eur(b.paid)}</b></div><div><span>${esc(x.kOrders)}</span><b>${b.rows.filter((r) => r.state !== 'self').length}</b></div><div><span>${esc(x.kClicks)}</span><b>${clicks}</b><small>${esc(x.kClicksNote)}</small></div></div>
${live ? `<section class="admin-card"><h2>${esc(x.linkTitle)}</h2><p>${esc(fill(x.linkText, { r: docPercent(rate, lang) }))}</p>${copyRow(link)}</section>` : ''}`)}
${live ? sec('tautan', x.links, `<section class="admin-grid"><div class="admin-card"><h2>${esc(x.linkTitle)}</h2>${copyRow(link)}<h3>${esc(x.anyTitle)}</h3><p class="small muted">${esc(x.anyText)}</p>
<form data-partner-link data-code="${esc(p.code)}" data-site="${esc(site)}" data-bad="${esc(x.anyBad)}"><label class="field"><input name="url" type="text" inputmode="url" placeholder="${esc(site)}/werk/…" required aria-label="${esc(x.anyTitle)}"></label><button class="btn ghost">${esc(x.make)}</button><div data-out hidden>${copyRow('')}</div><p class="bad small" data-msg role="alert"></p></form></div>
<div class="admin-card"><h2>${esc(x.qr)}</h2><p class="small muted">${esc(x.qrText)}</p><div class="qr">${qrSvg(link)}</div></div></section><section class="admin-card"><h2>${esc(x.worksTitle)}</h2><div class="pt-works">${works}</div></section>`) : ''}
${sec('penjualan', x.sales, `<section class="admin-card"><h2>${esc(x.sales)}</h2>${sales}</section>`)}
${sec('pencairan', x.payouts, `<section class="admin-card"><h2>${esc(x.payouts)}</h2><p>${esc(x.payText)}</p>${pays}</section>`)}
${sec('profil', x.profile, `<section class="admin-grid"><form class="admin-card" data-partner-profile data-email="${esc(p.email)}" data-paypal="${esc(p.paypal)}" data-saved="${esc(x.saved)}" ${errs(t)}><h2>${esc(x.profTitle)}</h2><p class="small muted">${esc(x.yourCode)}: <b>${esc(p.code)}</b> · ${esc(p.email)}</p>
${inp('name', t.f.name, p.name, 'required maxlength="100"')}${inp('company', t.f.company, p.company, 'maxlength="120"')}${inp('web', t.f.web, p.web, 'maxlength="200"')}${inp('paypal', t.f.paypal, p.paypal, 'type="email" required maxlength="160"')}
<div data-need-pw hidden><p class="small">${esc(x.payNote)}</p>${inp('pw', t.f.pw, '', 'type="password" autocomplete="current-password"')}</div><button class="btn gold">${esc(x.save)}</button><p class="small" data-msg role="status"></p></form>
<form class="admin-card" data-partner-password data-email="${esc(p.email)}" data-saved="${esc(x.saved)}" ${errs(t)}><h2>${esc(x.pwTitle)}</h2>${inp('pw', x.pwOld, '', 'type="password" required autocomplete="current-password"')}${inp('next', `${x.pwNew} (${t.f.pwHint})`, '', 'type="password" required minlength="10" autocomplete="new-password"')}<button class="btn gold">${esc(x.save)}</button><p class="small" data-msg role="status"></p></form></section>
<p class="small"><a href="${pre(lang)}/partner/bedingungen" target="_blank" rel="noopener">${esc(x.terms)}</a> · ${mailLink(m)}</p>`)}`;
  const link2 = (id, label, icon) => ({ href: `#${id}`, label, icon, section: true });
  const nav = [link2('ringkasan', x.overview, 'home'), ...(live ? [link2('tautan', x.links, 'tag')] : []), link2('penjualan', x.sales, 'orders'), link2('pencairan', x.payouts, 'card'), link2('profil', x.profile, 'user'), { href: pre(lang) || '/', label: 'rubiy.de ↗', icon: 'store' }, { href: '#abmelden', label: x.logout, icon: 'out' }];
  return frame(lang, '/partner/konto', x.overview, body, nav, `<b>${esc(p.name)}</b>${esc(p.code)}`);
}

export async function newPassword(env, lang, url, imp) {
  const t = pt(lang), p = await resetOk(env, url);
  const q = (k) => esc(url.searchParams.get(k) || '');
  const body = p ? `<section class="admin-card narrow"><h1>${esc(t.resetTitle)}</h1><p class="muted">${esc(t.resetText)}</p><form data-partner-reset data-email="${esc(p.email)}" data-p="${q('p')}" data-exp="${q('e')}" data-s="${q('s')}" data-to="${pre(lang)}/partner/konto" data-bad="${esc(t.resetBad)}" ${errs(t)}>
<input type="email" value="${esc(p.email)}" autocomplete="username" readonly hidden><label class="field"><span>${esc(t.f.pw)} (${esc(t.f.pwHint)})</span><input name="next" type="password" required minlength="10" maxlength="200" autocomplete="new-password"></label><button class="btn gold">${esc(t.resetBtn)}</button><p class="bad small" data-msg role="alert"></p></form></section>`
    : `<section class="admin-card narrow"><h1>${esc(t.resetTitle)}</h1><p>${esc(t.resetBad)}</p><p>${mailLink(mailOf(env, imp))}</p></section>`;
  return { ok: Boolean(p), body: frame(lang, '/partner/konto', t.resetTitle, body) };
}

/** The statement of one payout, for the partner (their language) and for the owner's books. */
export function statement(x, lang, back) {
  const t = pt(lang).doc, m = (n) => esc(docMoney(n, 'EUR', lang));
  return docPage({
    lang, title: `${t.title} ${x.no}`, print: t.print, back: { href: back, label: t.back },
    body: `<div class="d-top"><div>${mark}<p class="small muted">rubiy.de</p></div><div><h1>${esc(t.title)}</h1>${rowsHtml([[t.no, x.no], [t.date, docDay(x.at, lang)]])}</div></div>
${rowsHtml([[t.payer, x.payer.map(esc).join('<br>'), true], [t.payee, x.payee.map(esc).join('<br>'), true], [t.to, x.to], [t.tx, x.tx]])}
<table class="d-items" style="margin-top:26px"><thead><tr><th>${esc(t.order)}</th><th>${esc(t.sold)}</th><th class="num">${esc(t.base)}</th><th class="num">${esc(t.amount)}</th></tr></thead><tbody>${x.lines.map((l) => `<tr><td><b>${saleNo(l.no)}</b>${l.amount < 0 ? `<br><span class="small muted">${esc(t.corr)}</span>` : ''}</td><td>${esc(docDay(l.at, lang))}</td><td class="num">${m(l.base)}</td><td class="num">${m(l.amount)}</td></tr>`).join('')}</tbody></table>
<table class="d-tot"><tbody><tr class="grand"><td>${esc(t.total)}</td><td class="num">${m(x.total)}</td></tr></tbody></table><p class="d-note">${esc(t.note)}</p>`,
  });
}
export async function ownStatement(request, env, lang, no) {
  const p = await whoIs(request, env);
  const x = p && (await ledgerOf(env, p.id)).payouts.find((y) => y.no === no);
  return x ? statement(x, lang, `${pre(lang)}/partner/konto#pencairan`) : null;
}
