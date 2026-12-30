// Pages around the brand shops (white label): the offer and application at /partner/white-label, the shop section of the partner's
// own area, the notice of a closed shop and the invoice of the fee. The shop itself is src/brand.js.
import { fill } from './langs.js';
import { esc, money } from './util.js';
import { getJSON } from './store.js';
import { page, pre } from './pages.js';
import { bpFor, loadCatalog, loadIndex, loadRates, loadWork, offers } from './catalog.js';
import { line } from './lines.js';
import { docIntl, docPercent } from './dokumen.js';
import { invoicePage } from './invoice.js';
import { feeInvoice } from './invoices.js';
import { partnerConfig } from './partner-config.js';
import { whoIs } from './partner.js';
import { pt } from './partner-text.js';
import { bt } from './brand-text.js';
import { shopHost, shopUrl } from './brand.js';
import { PACKAGES, captureFee, shopProfit, termsOf } from './brand-partner.js';
import { STYLE, SCRIPT, applyFields } from './partner-form.js';

export const usd = (n, lang) => new Intl.NumberFormat(docIntl(lang), { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
const domain = (env) => new URL(env.MAIN_URL || env.SITE_URL || 'https://rubiy.de').hostname;
const top = (cfg) => Math.max(...Object.values(cfg.shop.packages).map((x) => x.share));

export async function whiteLabel(request, env, lang) {
  const w = bt(lang), t = pt(lang), p = pre(lang), cfg = await partnerConfig(env), me = await whoIs(request, env);
  const pk = Object.entries(cfg.shop.packages), v = { s: docPercent(top(cfg), lang), h: cfg.holdDays, d: domain(env) };
  const canApply = !me?.shop || me.shop.state === 'rejected';
  const cards = pk.map(([k, x], i) => `<li class="pt-pack reveal${i === pk.length - 1 ? ' hi' : ''}"><h3>${esc(PACKAGES[k])}</h3><p class="fee"><b>${esc(usd(x.fee, lang))}</b><span>${esc(w.once)}</span></p><p class="share">${fill(esc(w.upTo), { s: `<b>${esc(docPercent(x.share, lang))}</b>` })}</p><a class="btn ${i === pk.length - 1 ? 'gold' : 'ghost'}" href="#bewerben" data-pick="${k}">${esc(w.choose)}</a></li>`).join('');
  const agree = esc(w.f.agree).replace('{a}', `<a href="${p}/partner/bedingungen" target="_blank" rel="noopener">`).replace('{/a}', '</a>');
  const field = (name, label, attrs = '', hint = '') => `<label class="field"><span>${esc(label)}${hint ? ` <small>(${esc(hint)})</small>` : ''}</span><input name="${name}" ${attrs}></label>`;
  const form = `<form data-shop-apply data-lang="${lang}"${me ? ' data-known="1"' : ''} data-e="${esc(JSON.stringify({ ...t.e, ...w.e }))}" data-to="${p}/partner/konto#toko">
<fieldset class="pt-pick"><legend>${esc(w.f.pkg)}</legend>${pk.map(([k, x], i) => `<label><input type="radio" name="pkg" value="${k}" required${i === 0 ? ' checked' : ''}><span><b>${esc(PACKAGES[k])}</b> ${esc(usd(x.fee, lang))}, ${fill(esc(w.upTo), { s: esc(docPercent(x.share, lang)) })}</span></label>`).join('')}</fieldset>
<div class="fields">${field('brand', w.f.brand, 'required minlength="2" maxlength="40" autocomplete="organization"')}<label class="field"><span>${esc(w.f.slug)} <small>(${esc(w.f.slugHint)})</small></span><span class="pt-slug" dir="ltr"><input name="slug" required minlength="3" maxlength="30" pattern="[a-zA-Z0-9][a-zA-Z0-9\\-]{1,28}[a-zA-Z0-9]" autocomplete="off" autocapitalize="none" spellcheck="false"><i>.${esc(domain(env))}</i></span></label></div>
${me ? '' : applyFields(lang, request, { about: w.f.about, code: false })}
<div class="fields">${field('street', w.f.street, 'required maxlength="120" autocomplete="street-address"')}${field('zip', w.f.zip, 'required maxlength="20" autocomplete="postal-code"')}${field('city', w.f.city, 'required maxlength="80" autocomplete="address-level2"')}${field('vat', w.f.vat, 'maxlength="30" autocomplete="off"', t.f.optional)}</div>
<label class="pt-hide" aria-hidden="true">Fax <input name="fax" tabindex="-1" autocomplete="off"></label>
<label class="pt-agree"><input type="checkbox" name="agree" required><span>${agree}</span></label><button class="btn gold">${esc(w.f.send)}</button><p class="bad" data-msg role="alert"></p></form>`;
  const body = `<section class="pt-hero"><p class="kicker">${esc(w.kicker)}</p><h1 class="display">${esc(w.h1)}</h1><p class="lead">${esc(w.lead)}</p>
<p class="ctas"><a class="btn gold" href="#bewerben">${esc(w.join)}</a>${cfg.shop.demo ? `<a class="btn ghost" href="${shopUrl(env, 'demo')}${p}" target="_blank" rel="noopener">${esc(w.demo)} ↗</a>` : `<a class="btn ghost" href="${p}/partner/konto">${esc(t.signin)}</a>`}</p></section>
<section class="pt-packs"><h2 class="display small">${esc(w.pkTitle)}</h2><ul>${cards}</ul></section>
<section class="pt-two"><div class="reveal"><h2 class="display small">${esc(w.getTitle)}</h2><ul class="pt-rules">${w.get.map((x) => `<li>${esc(fill(x, v))}</li>`).join('')}</ul></div>
<div class="reveal"><h2 class="display small">${esc(w.rulesTitle)}</h2><ul class="pt-rules">${w.rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></section>
<section class="how-partner"><header class="section-head reveal"><h2 class="display">${esc(w.stepsTitle)}</h2></header><ol class="steps">${w.steps.map(([h, x], i) => `<li class="reveal"><span class="step-n">${['I', 'II', 'III', 'IV'][i]}</span><h3>${esc(h)}</h3><p>${esc(fill(x, v))}</p></li>`).join('')}</ol></section>
<section class="pt-form" id="bewerben"><h2 class="display">${esc(w.formTitle)}</h2>${!cfg.shop.open ? `<p class="lead">${esc(w.closed)}</p>` : canApply && me?.status !== 'blocked' ? `<p class="lead">${esc(w.formText)}</p>${form}` : `<p class="lead"><a class="btn gold" href="${p}/partner/konto#toko">${esc(w.a.nav)} →</a></p>`}</section>`;
  return { signedIn: Boolean(me), body: page(env, lang, { path: '/partner/white-label', title: `${w.title} · Rubiy`, description: fill(w.desc, v), body, bodyClass: 'partner-page', extraHead: STYLE, scripts: SCRIPT }) };
}

/** What the partner earns on every product today: newest work, delivery to Germany, the middle variant. */
async function profits(env, lang, { k, share, floor }) {
  const [index, catalog, rates, imp] = await Promise.all([loadIndex(env), loadCatalog(env), loadRates(env), getJSON(env.DATA, 'config/impressum.json')]);
  const first = [...(index?.works || [])].sort((a, b) => (b.created || '').localeCompare(a.created || ''))[0];
  const work = first && catalog && rates ? await loadWork(env, first.id) : null;
  if (!work) return [];
  const own = { ...env, BRAND: { k } }, theirs = offers(own, work, catalog, rates, 'DE', lang);
  return offers(env, work, catalog, rates, 'DE', lang).flatMap((o) => {
    const v = o.variants[Math.floor((o.variants.length - 1) / 2)], mine = theirs.find((x) => x.key === o.key)?.variants.find((x) => x.id === v.id);
    if (!mine) return [];
    const l = o.provider === 'printful' ? null : line(o.key);
    const r = shopProfit(own, [{ line: o.key, bp: l ? bpFor(l, work) : o.bp, variant: v.id, qty: 1 }], { catalog, rates, country: 'DE', share, floor, vatDue: imp?.taxMode === 'vat' });
    return r.base ? [{ name: o.name, label: v.label, maker: o.provider === 'printful' ? 'Printful' : 'Printify', price: v.item, own: mine.item, amount: r.amount }] : [];
  });
}

/** The shop section of the partner's area. `note` = how a payment just ended ('wait' or 'open'). */
export async function shopSection(env, lang, p, m, note = '') {
  const w = bt(lang), a = w.a, t = pt(lang), cfg = await partnerConfig(env), s = p.shop, at = pre(lang);
  const card = (h, x, more = '') => `<section class="admin-card"><h2>${esc(h)}</h2>${x ? `<p>${x}</p>` : ''}${more}</section>`;
  if (!s) return cfg.shop.open ? card(a.none[0], esc(fill(a.none[1], { s: docPercent(top(cfg), lang) })), `<p><a class="btn gold" href="${at}/partner/white-label">${esc(a.none[2])}</a></p>`) : '';
  const { fee, share } = termsOf(s, cfg), host = shopHost(env, s.slug), link = `<a href="https://${esc(host)}" target="_blank" rel="noopener"><b>${esc(host)}</b> ↗</a>`;
  const [h, x] = a[s.state] || a.closed, say = fill(esc(x), { m, f: `<b>${esc(usd(fee, lang))}</b>`, u: `<b>${esc(host)}</b>`, p: esc(PACKAGES[s.pkg] || ''), s: esc(docPercent(share, lang)) });
  const errs = `data-e="${esc(JSON.stringify({ ...t.e, ...w.e }))}"`, bills = s.paid ? `<p class="small"><a href="${at}/partner/toko/rechnung" target="_blank" rel="noopener">${esc(a.invoice)}</a>${s.paid.back ? ` · <a href="${at}/partner/toko/storno" target="_blank" rel="noopener">${esc(a.invoice)} (−)</a>` : ''}</p>` : '';
  const state = card(`${s.name}: ${h}`, say, `${s.state === 'active' ? `<p class="lead">${link}</p>` : ''}${note ? `<p class="${note === 'wait' ? '' : 'bad'}" role="status">${esc(note === 'wait' ? a.payWait : a.payBad)}</p>` : ''}
${s.state === 'approved' ? `<form data-shop-pay data-lang="${lang}" ${errs}><button class="btn gold">${esc(fill(a.pay, { f: usd(fee, lang) }))}</button><p class="bad small" data-msg role="alert"></p></form>` : ''}${bills}${s.state === 'rejected' && cfg.shop.open ? `<p><a class="btn ghost" href="${at}/partner/white-label">${esc(a.none[2])}</a></p>` : ''}`);
  if (!['approved', 'active'].includes(s.state)) return state;
  const l = { ...s.look, ...s.next }, cdn = (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, ''), max = Math.round((cfg.shop.markup - 1) * 100), k = Math.min(cfg.shop.markup, Math.max(1, s.k || 1));
  const rows = await profits(env, lang, { k, share, floor: cfg.floor }).catch(() => []), c = a.cols, eur = (n) => esc(money(n, lang));
  const td = (n, v, cls = '') => `<td data-label="${esc(c[n])}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
  return `${state}<section class="admin-grid"><form class="admin-card" data-shop-look data-saved="${esc(a.wait)}" data-same="${esc(t.p.saved)}" ${errs}><h2>${esc(a.look)}</h2>${s.next ? `<p class="small">${esc(a.wait)}</p>` : ''}
<label class="field"><span>${esc(a.tag)}</span><input name="tagline" maxlength="80" value="${esc(l.tagline || '')}"></label>
<label class="field"><span>${esc(a.about)} <small>(${esc(a.aboutHint)})</small></span><textarea name="about" rows="7" maxlength="3000">${esc(l.about || '')}</textarea></label>
<label class="field"><span>${esc(a.color)}</span><input name="color" type="color" value="${esc(l.color || '#c8a45d')}"></label>
<div class="field"><span>${esc(a.logo)} <small>(${esc(a.logoHint)})</small></span><input type="file" accept="image/png,image/jpeg,image/webp" data-logo aria-label="${esc(a.logo)}"><input type="hidden" name="logo" value="${esc(l.logo || '')}"><div class="cp-logo" data-logo-view${l.logo ? '' : ' hidden'}><img src="${l.logo ? esc(`${cdn}/${l.logo}`) : ''}" alt=""><button type="button" class="btn ghost" data-logo-del>${esc(a.logoDel)}</button></div></div>
<button class="btn gold">${esc(a.send)}</button><p class="small" data-msg role="status"></p></form>
<form class="admin-card" data-shop-price data-saved="${esc(t.p.saved)}" ${errs}><h2>${esc(a.price)}</h2><label class="field"><span>${esc(a.k)}</span><input name="markup" type="number" min="0" max="${max}" step="1" required value="${Math.round((k - 1) * 100)}"></label><p class="small muted">${esc(fill(a.kHint, { x: max }))}</p>
<label class="check choice"><input type="checkbox" name="on" value="1"${s.on === false ? '' : ' checked'}> <span>${esc(a.open)}</span></label><button class="btn gold">${esc(t.p.save)}</button><p class="small" data-msg role="status"></p></form></section>
${rows.length ? `<section class="admin-card"><h2>${esc(a.table)}</h2><p class="small muted">${esc(a.tableText)}</p><div class="table-wrap"><table class="admin-table stack"><thead><tr>${c.map((n, i) => `<th${i ? ' class="num"' : ''}>${esc(n)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${td(0, `<b>${esc(r.name)}</b><br><small>${esc(r.label)} · ${r.maker}</small>`)}${td(1, eur(r.price), 'num')}${td(2, eur(r.own), 'num')}${td(3, `<b>${eur(r.amount)}</b>`, 'num')}</tr>`).join('')}</tbody></table></div></section>` : ''}`;
}
/** The partner comes back from PayPal's page (/partner/konto?bayar=1&token=…): book the fee; what to say about it, or null. */
export async function backFromPaypal(env, p, url) {
  if (!url.searchParams.has('bayar') || !p?.shop) return null;
  const r = await captureFee(env, p.id, String(url.searchParams.get('token') || '')).catch(() => 'open');
  return r === 'paid' ? '' : r;
}
export async function feePage(request, env, lang, back) {
  const p = await whoIs(request, env);
  if (!p?.shop?.paid || (back && !p.shop.paid.back)) return null;
  const doc = await feeInvoice(env, p, back ? p.shop.paid.back : null);
  return doc && invoicePage(doc, lang, { back: `${pre(lang)}/partner/konto#toko` });
}
export const closedPage = (env, lang) => page(env, lang, { path: '/', title: env.BRAND.name, body: `<section class="narrow center lost"><h1 class="display">${esc(env.BRAND.name)}</h1><p class="lead">${esc(bt(lang).b.closed)}</p></section>`, extraHead: '<meta name="robots" content="noindex">' });
