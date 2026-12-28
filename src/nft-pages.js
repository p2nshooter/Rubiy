// The NFT shop of rubiy.de (owner, 22 Dec 2026): every work is also sold as a single NFT (1/1) on Base, separately from
// the print, at its own price. /nft lists them with the live totals of works and NFTs, overall and per hall (owner:
// „Total Stok Karyanya d hitung total semuanya dan setiap galery … setiap ada penambahan nambah terus“, „Total NFT jg
// sama“: counted from the catalogue on every request, so each new work adds to them); /nft/<work> shows one NFT with its
// price, traits, benefits and chain data; the work page offers it under the basket button, with its price and benefits.
// There is no free NFT (owner, 22 Dec 2026: „sudah g ada NFT gratis“).
import { countries, NEEDS_STATE } from './kanvas.js';
import { esc } from './util.js';
import { T } from './i18n.js';
import { GALLERIES, gallery } from './galleries.js';
import { CHAINS } from './eth.js';
import { page, img, pre, cdnOf, siteOf, workTitle, workStory, cut, pageNo, pager, VERSION, WM } from './pages.js';
import { nt, fill } from './nft-text.js';
import { invoiceWord } from './invoice.js';
import { listPrice, traitsOf, tokenOf, usd, num } from './nft-config.js';
import { includesBlock, memberLinks, traitsCard, xt } from './nft-extra.js';

const hallNo = (w) => GALLERIES.findIndex((g) => g.slug === w.gallery);
// "Lead: rest" → <b>Lead</b>: rest (the benefits are written that way in every language).
const lead = (s) => { const m = /^([^:：]{2,60})([:：])\s*(.*)$/.exec(s); return m ? `<b>${esc(m[1])}</b>${esc(m[2])} ${esc(m[3])}` : esc(s); };

// The benefits of owning the NFT; the canvas print only where the work's price reaches the minimum.
function benefits(lang, price, min, canvas = true) {
  const x = nt(lang);
  const items = x.benefits.slice(0, 4);
  if (canvas && price >= min) items.push(fill(x.benefits[4], { min: usd(lang, min) }));
  return `<ul class="nft-benefits">${items.map((b) => `<li>${lead(b)}</li>`).join('')}</ul>`;
}

// Totals of works and NFTs (one NFT per work), available and sold; with halls, the same per hall.
export function stockBlock(lang, works, sold = new Set(), { halls = true, link = 'nft' } = {}) {
  const x = nt(lang), t = T[lang], p = pre(lang);
  const soldN = works.filter((w) => sold.has(w.id)).length;
  const cells = [[x.totalWorks, works.length], [x.totalNfts, works.length], [x.avail, works.length - soldN], [x.sold, soldN]];
  const rows = halls ? GALLERIES.map((g) => {
    const ws = works.filter((w) => w.gallery === g.slug);
    const s = ws.filter((w) => sold.has(w.id)).length;
    return `<li style="--hall:${g.color}"><a href="${p}${link === 'nft' ? `/nft?g=${g.slug}` : `/galerie/${g.slug}`}"><b>${g.hall}</b><span>${esc(g.name[lang])}</span>
<em>${num(lang, ws.length)} ${esc(t.works)} · ${num(lang, ws.length)} NFT</em><em>${esc(x.avail)}: ${num(lang, ws.length - s)}/${num(lang, ws.length)}</em></a></li>`;
  }).join('') : '';
  return `<section class="stock reveal"><h2 class="eyebrow">${esc(x.stockTitle)}</h2>
<dl class="stock-total">${cells.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${num(lang, v)}</dd></div>`).join('')}</dl>
${halls ? `<p class="stock-sub">${esc(x.perHall)}</p><ul class="stock-halls">${rows}</ul>` : ''}</section>`;
}

function nftCard(env, lang, w, cfg, sold) {
  const g = gallery(w.gallery), x = nt(lang), price = listPrice(cfg, w.id);
  const tag = sold ? `<em class="nft-tag sold">${esc(x.sold)}</em>` : price >= cfg.canvasMin ? `<em class="nft-tag gift">${esc(x.badge)}</em>` : '';
  return `<a class="card nft-card reveal" href="${pre(lang)}/nft/${w.id}" style="--hall:${g?.color || '#c8a45d'};--ar:${w.w}/${w.h}"><span class="frame">${img(env, w, 't', '', false, lang)}${tag}</span>
<span class="card-meta"><span class="card-title">${esc(workTitle(w, lang))}</span><span class="card-hall">${esc(T[lang].hall)} ${g?.hall || ''} · ${esc(g?.name[lang] || '')}</span>
<span class="nft-price">${usd(lang, price)} <small>NFT 1/1</small></span></span></a>`;
}

// ---------- /nft ----------
export function listPage(env, lang, index, cfg, url, { sold = new Set(), live = false } = {}) {
  const x = nt(lang), t = T[lang], p = pre(lang);
  const all = index?.works || [];
  const q = url.searchParams;
  const sort = ['low', 'hall'].includes(q.get('sort')) ? q.get('sort') : 'high';
  const g = gallery(q.get('g') || '') ? q.get('g') : '';
  const f = ['avail', 'sold'].includes(q.get('f')) ? q.get('f') : 'all';
  const price = (w) => listPrice(cfg, w.id);
  const ws = all.filter((w) => (!g || w.gallery === g) && (f === 'all' || (f === 'sold') === sold.has(w.id)))
    .sort(sort === 'low' ? (a, b) => price(a) - price(b) || a.id.localeCompare(b.id) : sort === 'hall' ? (a, b) => hallNo(a) - hallNo(b) || a.id.localeCompare(b.id) : (a, b) => price(b) - price(a) || a.id.localeCompare(b.id));
  const cutTo = cut(ws, pageNo(url));
  const href = (o) => { const s = new URLSearchParams({ ...(sort !== 'high' && { sort }), ...(g && { g }), ...(f !== 'all' && { f }), ...o }); for (const [k, v] of [...s]) if (!v) s.delete(k); const z = s.toString(); return `${p}/nft${z ? `?${z}` : ''}`; };
  const link = (o, on, label, style = '') => `<a href="${esc(href(o))}" class="${on ? 'on' : ''}"${style}>${esc(label)}</a>`;
  const min = usd(lang, cfg.canvasMin);
  const body = `<section class="section-head nft-head"><p class="kicker">NFT · Base · 1/1</p><h1 class="display">${esc(x.title)}</h1><p class="lead">${esc(x.lead)}</p>
${live ? '' : `<p class="nft-soon">◆ ${esc(x.soon)}</p>`}</section>
${stockBlock(lang, all, sold)}
<section class="nft-why reveal"><h2 class="display small">${esc(x.benefitsTitle)}</h2>${benefits(lang, Infinity, cfg.canvasMin, false)}</section>
<nav class="nft-tools" aria-label="${esc(x.sort)}"><p><span>${esc(x.sort)}</span>${link({ sort: '' }, sort === 'high', x.sortHigh)}${link({ sort: 'low' }, sort === 'low', x.sortLow)}${link({ sort: 'hall' }, sort === 'hall', x.sortHall)}</p>
<p>${link({ f: '' }, f === 'all', x.all)}${link({ f: 'avail' }, f === 'avail', x.avail)}${link({ f: 'sold' }, f === 'sold', x.sold)}</p>
<p class="nft-halls">${link({ g: '' }, !g, '∗')}${GALLERIES.map((h) => link({ g: h.slug }, g === h.slug, `${h.hall} · ${h.name[lang]} (${all.filter((w) => w.gallery === h.slug).length})`, ` style="--hall:${h.color}"`)).join('')}</p></nav>
<section class="wall-grid nft-grid" id="nft">${cutTo.rows.map((w) => nftCard(env, lang, w, cfg, sold.has(w.id))).join('') || `<p class="center muted">${esc(t.soon)}</p>`}</section>${pager(cutTo, (n) => `${href({ seite: n > 1 ? String(n) : '' })}#nft`)}
<div class="nft-why nft-with reveal">${includesBlock(lang, Infinity, cfg.canvasMin, usd)}<p class="nft-check"><a class="btn ghost" href="${p}/pruefen">${esc(xt(lang).vTitle)}</a></p></div>
<section class="nft-how reveal"><h2 class="display small">${esc(x.howTitle)}</h2><ol class="steps">${x.how.map(([h, s], i) => `<li><span class="step-n">${['I', 'II', 'III', 'IV'][i]}</span><h3>${esc(h)}</h3><p>${esc(s)}</p></li>`).join('')}</ol></section>
<section class="nft-canvas reveal"><h2 class="display small">${esc(fill(x.canvasTitle, { min }))}</h2><p>${esc(fill(x.canvas, { min }))}</p></section>
<section class="nft-rules"><p class="muted small">${esc(x.rules)}</p></section>`;
  return page(env, lang, {
    path: '/nft', title: `${x.title} · Rubiy`, description: x.lead, body, active: 'nft', bodyClass: 'nft-page',
    jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: x.title, url: `${siteOf(env)}${p}/nft`, description: x.lead },
  });
}

// ---------- /nft/<work> ----------
export function detailPage(env, lang, w, cfg, { sold = false, contract = '', chainId = 8453, live = false } = {}) {
  const x = nt(lang), t = T[lang], p = pre(lang);
  const g = gallery(w.gallery), tok = tokenOf(w.id), price = listPrice(cfg, w.id), title = workTitle(w, lang);
  const chain = CHAINS[chainId] || CHAINS[8453];
  const tr = traitsOf(cfg, w.id);
  const rank = (v) => (v >= 50 ? fill(x.top, { p: Math.max(1, 100 - v) }) : `${v}/100`);
  const traits = tr ? `<h2 class="display small">${esc(x.traits)}</h2><dl class="nft-traits">${[[x.uniq, tr[2]], [x.colour, tr[3]], [x.detail, tr[4]], [x.contrast, tr[5]], [x.tone, tr[6]]]
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(rank(v))}</dd><i style="--v:${v}%"></i></div>`).join('')}<div><dt>${esc(x.score)}</dt><dd>${Math.round(tr[1] * 100)}/100</dd><i style="--v:${Math.round(tr[1] * 100)}%"></i></div></dl>` : '';
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`;
  const story = workStory(w, lang);
  const buy = sold
    ? `<p class="nft-sold">◆ ${esc(x.workSold)}</p>`
    : `<p class="nft-soon">◆ ${esc(x.soon)}</p><p class="nft-pay"><button class="btn gold" type="button" disabled>${esc(x.payEth)}</button><button class="btn ghost" type="button" disabled>${esc(x.payUsdc)}</button></p><p class="muted small">${esc(x.payNote)}</p>`;
  // Live: the visitor's wallet buys here (public/nft.js). Without a wallet in this browser: links that open this page in
  // the browser of a wallet app.
  const here = `${siteOf(env)}${p}/nft/${w.id}`;
  const shop = `<form class="nft-buy-form" data-nft-buy data-work="${esc(w.id)}" data-chain="0x${Number(chainId).toString(16)}" data-chain-name="${esc(chain.name)}" data-rpc="${esc(chain.rpc[0])}" data-explorer="${esc(chain.explorer)}" data-opensea="${esc(chain.opensea || '')}" data-t="${esc(JSON.stringify({ ...x.st, consentNeed: x.consentNeed, mine: x.myNfts }))}" data-konto="${p}/konto">
<label class="nft-consent"><input type="checkbox" name="consent"> <span>${esc(x.consent)}</span></label>
<p class="nft-pay"><button class="btn gold" type="submit" name="pay" value="eth">${esc(x.payEth)}</button><button class="btn ghost" type="submit" name="pay" value="usdc">${esc(x.payUsdc)}</button></p>
<p class="muted small">${esc(x.payNote)}</p><p class="nft-status" role="status" aria-live="polite" hidden></p>
<div class="nft-nowallet" hidden><p>${esc(x.noWallet)}</p><p class="nft-pay"><a class="btn ghost" href="https://metamask.app.link/dapp/${esc(here.replace(/^https?:\/\//, ''))}">${esc(x.openMM)}</a><a class="btn ghost" href="https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(here)}">${esc(x.openCB)}</a></p></div></form>`;
  const body = `<nav class="crumbs"><a href="${p}/nft">← ${esc(x.viewAll)}</a> · <a href="${p}/galerie/${w.gallery}">${esc(t.hall)} ${g?.hall || ''} · ${esc(g?.name[lang] || '')}</a></nav>
<section class="nft-detail" style="--hall:${g?.color || '#c8a45d'}"><div class="nft-art"><a class="frame gilded" href="${p}/werk/${w.id}">${img(env, w, 'w', '', true, lang)}</a></div>
<div class="nft-info"><p class="kicker">NFT 1/1 · ${esc(chain.name)}</p><h1 class="display">${esc(title)}</h1>
<p class="nft-price big">${usd(lang, price)}</p>${!sold && price >= cfg.canvasMin ? `<p class="nft-tag gift inline">${esc(x.badge)}</p>` : ''}
<div class="nft-buy"><h2 class="eyebrow">${esc(x.buyTitle)}</h2>${live && !sold ? shop : buy}</div>
<p><a class="btn ghost" href="${p}/werk/${w.id}">${esc(x.printLink)} →</a></p>
<h2 class="display small">${esc(x.benefitsTitle)}</h2>${benefits(lang, price, cfg.canvasMin, false)}
${includesBlock(lang, price, cfg.canvasMin, usd)}
${traitsCard(lang, w, g, `${g?.hall || ''} · ${g?.name[lang] || ''}`)}
${traits}
<h2 class="display small">${esc(x.chainTitle)}</h2><table class="nft-chain">${row(x.chain, esc(chain.name))}${row(x.standard, 'ERC-1155')}${row(x.supply, '1 (1/1)')}${row(x.token, String(tok?.n ?? ''))}
${row(x.contract, contract ? `<a href="${chain.explorer}/address/${esc(contract)}" target="_blank" rel="noopener"><code>${esc(contract.slice(0, 6))}…${esc(contract.slice(-4))}</code></a>` : '—')}${row(x.royalty, ['de', 'fr', 'id', 'es', 'pt'].includes(lang) ? '2,5 %' : '2.5 %')}</table>
${story ? `<h2 class="display small">${esc(x.about)}</h2><p class="story">${esc(story)}</p>` : ''}</div></section>`;
  return page(env, lang, {
    path: `/nft/${w.id}`, title: `${title} – NFT 1/1 · Rubiy`, scripts: live && !sold ? `<script type="module" src="/nft.js?v=${VERSION}"></script>` : '', description: `${fill(x.workSale, { price: usd(lang, price) })} ${x.benefits[0]}`, body, active: 'nft', bodyClass: 'nft-page',
    image: `${cdnOf(env)}/og/${w.id}.jpg?${WM}`,
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Product', name: `${title} – NFT 1/1`, sku: `nft-${w.id}`, image: `${cdnOf(env)}/og/${w.id}.jpg?${WM}`, brand: { '@type': 'Brand', name: 'Rubiy' },
      description: story.slice(0, 300), url: `${siteOf(env)}${p}/nft/${w.id}`,
      offers: { '@type': 'Offer', price: String(price), priceCurrency: 'USD', url: `${siteOf(env)}${p}/nft/${w.id}`, availability: sold ? 'https://schema.org/SoldOut' : live ? 'https://schema.org/InStock' : 'https://schema.org/PreOrder' },
    },
  });
}

// ---------- the work page: the NFT offer under the basket button ----------
export function workNote(lang, w, cfg, sold = false) {
  const x = nt(lang), p = pre(lang);
  if (sold) return `<aside class="nft-offer sold"><p class="nft-offer-head">◆ ${esc(x.workSold)}</p><a class="nft-offer-cta" href="${p}/nft/${w.id}">${esc(x.viewNft)} →</a></aside>`;
  const price = listPrice(cfg, w.id);
  const [a, b = ''] = x.workSale.split('{price}');
  return `<aside class="nft-offer"><p class="nft-offer-head">◆ ${esc(a)}<b>${usd(lang, price)}</b>${esc(b)}</p><p class="nft-offer-k">${esc(x.benefitsTitle)}</p>${benefits(lang, price, cfg.canvasMin)}
<a class="nft-offer-cta" href="${p}/nft/${w.id}">${esc(x.viewNft)} →</a></aside>`;
}

// ---------- home: the NFT shop as its own section ----------
export function homeSection(env, lang, index, cfg, sold = new Set()) {
  const x = nt(lang), p = pre(lang), works = index?.works || [];
  if (!works.length) return '';
  const top = [...works].sort((a, b) => listPrice(cfg, b.id) - listPrice(cfg, a.id)).slice(0, 4);
  return `<section class="nft-home"><header class="section-head reveal"><p class="kicker">NFT · Base · 1/1</p><h2 class="display">${esc(x.title)}</h2>
<p class="lead">${esc(fill(x.homeText, { min: usd(lang, cfg.canvasMin) }))}</p></header>
<div class="wall-grid">${top.map((w) => nftCard(env, lang, w, cfg, sold.has(w.id))).join('')}</div>
<p class="center"><a class="btn gold" href="${p}/nft">${esc(x.homeCta)}</a></p></section>`;
}

// ---------- the member portal (/konto): the NFT shop and the member's own NFTs, next to the orders ----------
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
// A tracking page for the number when there is no link: 17TRACK follows the postal services and couriers worldwide.
export const trackLink = (c) => c.url || (c.number ? `https://t.17track.net/en#nums=${encodeURIComponent(c.number)}` : '');
// The recommended canvas on a wall, to scale (everything in centimetres, the sofa is 210 cm wide); public/konto.js redraws
// the picture when another size is picked.
function canvasScene(env, lang, w, list) {
  const top = Math.max(...list.map((s) => s.cm[1])) + 30, [cw, ch] = list[0].cm, W = Math.max(320, ...list.map((s) => s.cm[0] + 60));
  return `<svg class="canvas-scene" viewBox="0 0 ${W} ${top + 113}" role="img" aria-label="${esc(workTitle(w, lang))}" data-cx="${W / 2}" data-by="${top - 16}"><rect width="${W}" height="${top + 113}" fill="#ece5d9"/><rect y="${top + 85}" width="${W}" height="28" fill="#c3a886"/>
<rect class="shade" x="${W / 2 - cw / 2 + 2}" y="${top - 13 - ch}" width="${cw}" height="${ch}" fill="#000" opacity=".16"/><image href="${cdnOf(env)}/t/${w.id}.webp?${WM}" x="${W / 2 - cw / 2}" y="${top - 16 - ch}" width="${cw}" height="${ch}" preserveAspectRatio="xMidYMid slice"/>
<g transform="translate(${W / 2 - 105} ${top})"><rect x="8" y="6" width="194" height="56" rx="9" fill="#91877a"/><rect y="28" width="26" height="50" rx="9" fill="#7d7365"/><rect x="184" y="28" width="26" height="50" rx="9" fill="#7d7365"/><rect x="24" y="42" width="81" height="26" rx="6" fill="#b1a798"/><rect x="105" y="42" width="81" height="26" rx="6" fill="#b1a798"/><rect x="20" y="66" width="170" height="12" fill="#6f6558"/><rect x="18" y="78" width="6" height="7" fill="#4b4136"/><rect x="186" y="78" width="6" height="7" fill="#4b4136"/></g></svg>`;
}
// "122 × 81 cm" keeps its order in Arabic text.
const cm = (s) => `\u2066${s}\u2069`;
function canvasBox(env, lang, cfg, h, work, visitor) {
  const x = nt(lang);
  const c = h.canvas;
  if (c) {
    const tr = trackLink(c);
    return `<div class="canvas-state"><p><span class="badge">${esc(x.cst[c.status] || c.status)}</span>${c.size?.label ? ` <span class="small muted">${esc(x.canvasPick)}: ${c.canvas?.name ? `${esc(c.canvas.name)}, ` : ''}${esc(cm(c.size.label))}</span>` : ''}</p>${c.wish ? `<p class="small muted">${esc(x.canvasWish)}: ${esc(c.wish)}</p>` : ''}
${c.number ? `<p class="small">${esc(x.tracking)}: ${esc(c.carrier || '')} <code>${esc(c.number)}</code>${tr ? ` <a href="${esc(tr)}" target="_blank" rel="noopener">↗</a>` : ''}</p>` : `<p class="small muted">${esc(x.canvasDone)}</p>`}
<ol class="canvas-steps small">${(c.history || []).map((s) => `<li>${esc(x.cst[s.status] || s.status)} · ${esc(new Date(s.at).toLocaleDateString(lang))}</li>`).join('')}</ol></div>`;
  }
  const t = JSON.stringify({ ...x.err, BELOW_MIN: fill(x.err.BELOW_MIN, { min: usd(lang, cfg.canvasMin) }), done: x.canvasDone, fail: x.err.WALLET });
  const f = (k, type = 'text', req = true, extra = '') => `<label class="field"><span>${esc(x.f[k])}</span><input name="${k}" type="${type}" ${req ? 'required' : ''} ${extra}></label>`;
  const list = h.choices || [];
  const rec = list.length ? `<section class="canvas-rec"><h3>${esc(x.canvasRec)}</h3>${canvasScene(env, lang, work, list)}
<dl><dt>${esc(x.canvasKind)}</dt><dd>${esc(list[0].name)}</dd><dt>${esc(x.canvasSize)}</dt><dd><b>${esc(cm(list[0].label))}</b><br><span class="small muted">${esc(x.canvasWhy)}</span></dd></dl></section>` : '';
  // One group per kind of canvas, the recommended kind first.
  const kinds = [...new Set(list.map((s) => s.name))];
  const pick = `${list.length ? `<label class="field size"><span>${esc(x.canvasPick)}</span><select name="choice" data-canvas-size>${kinds.map((k) => `<optgroup label="${esc(k)}">${list.filter((s) => s.name === k).map((s) => `<option value="${esc(s.id)}" data-cm="${s.cm.join(',')}"${s.best ? ' selected' : ''}>${esc(cm(s.label))}${s.best ? ` – ${esc(x.canvasBest)}` : ''}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
<label class="field wide"><span>${esc(x.canvasWish)}</span><textarea name="wish" rows="2" maxlength="300" placeholder="${esc(x.canvasWishPh)}"></textarea><span class="small muted">${esc(x.canvasWishNote)}</span></label>`;
  return `<details class="canvas-claim"><summary class="btn gold">${esc(x.canvasClaim)}</summary><p class="small muted">${esc(x.canvasOnce)}</p>${rec}
<form data-canvas-claim data-work="${esc(work.id)}" data-lang="${lang}" data-t="${esc(t)}">${pick}${f('name', 'text', true, 'autocomplete="name" minlength="2" maxlength="80"')}${f('street', 'text', true, 'autocomplete="address-line1" minlength="3" maxlength="120"')}${f('extra', 'text', false, 'autocomplete="address-line2" maxlength="120"')}
${f('zip', 'text', true, 'autocomplete="postal-code" minlength="2" maxlength="20"')}${f('city', 'text', true, 'autocomplete="address-level2" minlength="2" maxlength="80"')}${f('region', 'text', false, 'autocomplete="address-level1" maxlength="80"')}<label class="field"><span>${esc(x.f.country)}</span><select name="country" required autocomplete="country" data-states="${NEEDS_STATE.join(' ')}"><option value=""></option>${countries(lang).map(([code, n]) => `<option value="${code}"${code === visitor ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
${f('phone', 'tel', true, 'autocomplete="tel" pattern="[+0-9][0-9 ()/-]{4,}" maxlength="30"')}${f('email', 'email', true, 'autocomplete="email" maxlength="120"')}
<button class="btn gold">${esc(x.canvasSend)}</button><p class="small" data-canvas-msg></p></form></details>`;
}
function mineCards(env, lang, cfg, index, my) {
  const x = nt(lang), p = pre(lang);
  const byId = new Map((index?.works || []).map((w) => [w.id, w]));
  const wallets = my?.wallets || [];
  const items = (my?.items || []).filter((h) => byId.has(h.id));
  const list = items.map((h) => {
    const w = byId.get(h.id);
    const price = h.usd ?? listPrice(cfg, h.id);
    return `<article class="nft-own"><a href="${p}/nft/${w.id}"><img src="${cdnOf(env)}/t/${w.id}.webp?${WM}" alt="" loading="lazy" width="${w.w}" height="${w.h}"></a><div><b>${esc(workTitle(w, lang))}</b><span class="small muted">${esc(usd(lang, price))}</span>
${memberLinks(lang, h.id, p, h.bill ? { href: h.bill, label: `${invoiceWord(lang)} (PDF)` } : null)}
${price >= cfg.canvasMin ? canvasBox(env, lang, cfg, h, w, my?.country) : ''}</div></article>`;
  }).join('');
  return `<div class="admin-card"><h2>${esc(x.wallets)}</h2>${wallets.length ? `<ul class="wallet-list">${wallets.map((a) => `<li><code title="${esc(a)}">${esc(short(a))}</code></li>`).join('')}</ul>` : `<p class="muted">${esc(x.walletNone)}</p>`}${my?.button || ''}</div>
<div class="admin-card"><h2>${esc(x.myNfts)}</h2><p class="muted">${esc(x.memberNote)}</p>${list || `<p class="note">${esc(wallets.length ? x.noNfts : x.walletNone)}</p>`}</div>`;
}

export function portalSection(env, lang, index, cfg, sold = new Set(), my = null) {
  const x = nt(lang), t = T[lang], p = pre(lang), works = index?.works || [];
  const soldN = works.filter((w) => sold.has(w.id)).length;
  const top = works.filter((w) => !sold.has(w.id)).sort((a, b) => listPrice(cfg, b.id) - listPrice(cfg, a.id)).slice(0, 8);
  const rows = GALLERIES.map((g) => {
    const ws = works.filter((w) => w.gallery === g.slug), s = ws.filter((w) => sold.has(w.id)).length;
    return `<tr><td><b>${g.hall}</b> ${esc(g.name[lang])}</td><td>${num(lang, ws.length)}</td><td>${num(lang, ws.length)}</td><td>${num(lang, ws.length - s)}</td></tr>`;
  }).join('');
  return `<div class="kpis"><div><span>${esc(x.totalWorks)}</span><b>${num(lang, works.length)}</b></div><div><span>${esc(x.totalNfts)}</span><b>${num(lang, works.length)}</b></div><div class="hl"><span>${esc(x.avail)}</span><b>${num(lang, works.length - soldN)}</b></div><div><span>${esc(x.sold)}</span><b>${num(lang, soldN)}</b></div></div>
${mineCards(env, lang, cfg, index, my)}
<div class="admin-card"><h2>${esc(x.title)}</h2><div class="nft-mini">${top.map((w) => `<a href="${p}/nft/${w.id}"><img src="${cdnOf(env)}/t/${w.id}.webp?${WM}" alt="" loading="lazy" width="${w.w}" height="${w.h}"><b>${esc(workTitle(w, lang))}</b><span>${usd(lang, listPrice(cfg, w.id))} · 1/1</span></a>`).join('')}</div>
<p><a class="btn gold" href="${p}/nft">${esc(x.viewAll)} →</a></p></div>
<div class="admin-card"><h2>${esc(x.perHall)}</h2><div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.hall)}</th><th>${esc(x.totalWorks)}</th><th>${esc(x.totalNfts)}</th><th>${esc(x.avail)}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}
