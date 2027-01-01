// Rubiy – behaviour of the static pages: intro, menu, reveal, configurator with true-to-scale wall preview, cart and
// PayPal checkout, order tracking, the withdrawal form and the chat (customer service + advisor).
import { match, findWorks, orderNo } from '/match.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const lang = document.body.dataset.lang || 'de';
const P = lang === 'de' ? '' : `/${lang}`;
const CDN = document.body.dataset.cdn || 'https://cdn.rubiy.de';
// Artwork pictures carry the RUBIY.DE watermark; on top of that, no drag-out and no "save image" menu on them.
const isArt = (el) => /^(IMG|image)$/.test(el?.tagName || '') && String(el.currentSrc || el.src || el.href?.baseVal || '').startsWith(CDN);
for (const ev of ['contextmenu', 'dragstart']) document.addEventListener(ev, (e) => { if (isArt(e.target)) e.preventDefault(); });
const UI = JSON.parse($('#i18n')?.textContent || '{}');
const LOC = document.body.dataset.intl || 'de-DE';
const eur = (n) => new Intl.NumberFormat(LOC, { style: 'currency', currency: 'EUR' }).format(n);
const t = (s, o = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, ...j };
};
function toast(html, ms = 4200) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.innerHTML = html;
  el.classList.add('on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('on'), ms);
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- intro, header, menu, reveal ----------
function intro() {
  const el = $('#intro');
  if (!el) return;
  const done = () => { el.classList.add('done'); document.documentElement.classList.add('seen'); try { sessionStorage.setItem('rubiy-intro', '1'); } catch { /* */ } };
  if (document.documentElement.classList.contains('seen') || reduced) return done();
  requestAnimationFrame(() => el.classList.add('open'));
  setTimeout(done, 3300);
  $('.intro-skip', el)?.addEventListener('click', done);
}
function chrome() {
  const top = $('.top');
  const onScroll = () => top?.classList.toggle('scrolled', scrollY > 30);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  const burger = $('.burger');
  burger?.addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    document.body.classList.toggle('nav-open', open);
    burger.setAttribute('aria-expanded', String(open));
  });
  $$('.nav a').forEach((a) => a.addEventListener('click', () => { document.body.classList.remove('menu-open', 'nav-open'); burger?.setAttribute('aria-expanded', 'false'); }));
  $$('.split').forEach((h) => { h.innerHTML = h.textContent.split(' ').map((w, i) => `<span style="--i:${i}">${esc(w)}</span>`).join(' '); });
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
  // Staggered reveal (rhythm taken from the old rubiy.de shelves: 0 / 90 / 180 ms in rows of three).
  $$('.reveal').forEach((el, i) => { if (!el.style.transitionDelay) el.style.transitionDelay = `${(i % 3) * 90}ms`; });
  $$('.reveal, .split').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));
  // The collection counter counts up once it comes into view (shown in full without motion, or without IntersectionObserver).
  const tally = $('[data-count]');
  if (tally && io && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const n = Number(tally.dataset.count) || 0, fmt = new Intl.NumberFormat(document.documentElement.lang || 'de');
    const io2 = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io2.disconnect();
      const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 1400); tally.textContent = fmt.format(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, { threshold: .4 });
    io2.observe(tally);
  }
  // Reading progress line under the header (the old rubiy.de jar gauge, now a thin gold thread).
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && document.body.scrollHeight > innerHeight * 1.6) {
    const bar = document.createElement('div');
    bar.className = 'progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.append(bar);
    const measure = () => bar.style.setProperty('--p', Math.min(1, Math.max(0, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))).toFixed(4));
    addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    measure();
  }
  // Owner's door: five quick taps on the RUBIY mark open /admin; a single tap still goes home.
  const mark = $('.top .mark');
  if (mark && !document.body.dataset.brand) { // a partner's own shop has no such door
    let taps = 0, timer = null;
    mark.addEventListener('click', (e) => {
      e.preventDefault();
      taps += 1;
      clearTimeout(timer);
      if (taps >= 5) { taps = 0; location.href = '/admin'; return; }
      timer = setTimeout(() => { if (taps === 1) location.href = mark.getAttribute('href'); taps = 0; }, 420);
    });
  }
  $$('.zoomable').forEach((fig) => fig.addEventListener('click', () => {
    const img = $('img', fig);
    const box = document.createElement('div');
    box.className = 'lightbox';
    box.innerHTML = `<img src="${esc(img.currentSrc || img.src)}" alt="${esc(img.alt)}"><button type="button" aria-label="×">×</button>`;
    box.addEventListener('click', () => box.remove());
    document.body.append(box);
  }));
  $$('[data-copy]').forEach((b) => b.addEventListener('click', () => copy(b)));
  badge();
}
async function copy(b) {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = UI.copied; } catch { /* */ }
}

// ---------- partner links (/partner): ?ref=CODE ----------
// Nothing is kept in the browser before the visitor says yes. Until they answer, the code only travels in the links of this
// visit; after a no it is gone. In the basket it can be removed at any time.
let visitRef = null;
const keptRef = () => { const r = store.get('rubiy-ref', null); return r && r.until > Date.now() ? r.code : null; };
const refCode = () => visitRef || keptRef() || undefined;
const cleanUrl = () => { const u = new URL(location.href); if (u.searchParams.has('ref')) { u.searchParams.delete('ref'); history.replaceState(history.state, '', u); } };
const dropRef = () => { visitRef = null; try { localStorage.removeItem('rubiy-ref'); } catch { /* */ } cleanUrl(); };
async function partnerLink() {
  if (store.get('rubiy-ref', null) && !keptRef()) { try { localStorage.removeItem('rubiy-ref'); } catch { /* */ } }
  const code = new URLSearchParams(location.search).get('ref');
  if (!code) return;
  if (!/^[a-z0-9]{4,16}$/i.test(code)) { cleanUrl(); return; }
  visitRef = code.toUpperCase(); // the server knows whether it is a partner's
  let from = '';
  try { from = new URL(document.referrer).host; } catch { /* typed, scanned or opened from an app */ }
  const r = await post('/api/partner/klik', { code, first: from !== location.host, lang }).catch(() => ({}));
  if (!r.ok) { visitRef = null; cleanUrl(); return; }
  visitRef = r.code;
  const keep = () => { store.set('rubiy-ref', { code: r.code, until: Date.now() + r.days * 86400_000 }); cleanUrl(); };
  if (keptRef() === r.code) { keep(); return; }
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || !visitRef || keptRef() === visitRef) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || /^\/(admin|api|konto)/.test(u.pathname)) return;
    u.searchParams.set('ref', visitRef);
    a.href = u.pathname + u.search + u.hash;
  }, true);
  const bar = document.createElement('div');
  bar.className = 'refbar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', r.by);
  bar.innerHTML = `<p>${esc(r.ask)}</p><div><button type="button" class="btn ghost" data-no>${esc(r.no)}</button><button type="button" class="btn ghost" data-yes>${esc(r.yes)}</button></div>`;
  $('[data-yes]', bar).addEventListener('click', () => { keep(); bar.remove(); });
  $('[data-no]', bar).addEventListener('click', () => { visitRef = null; cleanUrl(); bar.remove(); });
  document.body.append(bar);
}

// ---------- country & prices ----------
const EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
async function country() {
  const saved = store.get('rubiy-country', null);
  if (EU.includes(saved)) return saved;
  try {
    const txt = await (await fetch('/cdn-cgi/trace')).text();
    const loc = (txt.match(/^loc=([A-Z]{2})$/m) || [])[1];
    if (EU.includes(loc)) return loc;
  } catch { /* */ }
  return 'DE';
}
const tables = new Map();
async function prices(cc) {
  if (!tables.has(cc)) tables.set(cc, fetch(`/harga/${cc}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  return tables.get(cc);
}

// ---------- cart ----------
const cart = () => store.get('rubiy-cart', []);
function badge(pulse = false) {
  const n = cart().reduce((s, i) => s + i.qty, 0);
  $$('[data-cart-count]').forEach((b) => {
    b.textContent = n; b.hidden = !n;
    if (pulse) { b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); }
  });
}

// ---------- work page: configurator & wall preview ----------
const TONE = { black: '#141210', white: '#f3f1ec', natural: '#c9a878', walnut: '#5b3b27', espresso: '#3b2a20', gold: '#b8954a', silver: '#bfc2c4' };
const WM = 'wm=2'; // raise with studio/derive.mjs WATERMARK_VERSION: browsers keep the pictures for a year
const ART = (id) => `${CDN}/w/${id}.webp?${WM}`;
const THUMB = (id) => `${CDN}/t/${id}.webp?${WM}`;
// Furniture of the wall preview, drawn in centimetres (a sofa of 210 cm, a sideboard of 160 cm, a bed of 180 cm), so the
// work hangs at its true size beside something everybody knows.
const FURNITURE = {
  sofa: `<svg viewBox="0 0 210 85" aria-hidden="true"><defs><linearGradient id="fa" x2="0" y2="1"><stop stop-color="#a59a8b"/><stop offset="1" stop-color="#7d7365"/></linearGradient><linearGradient id="fb" x2="0" y2="1"><stop stop-color="#b5ab9d"/><stop offset="1" stop-color="#91877a"/></linearGradient></defs>
<path d="M22 74h6v11h-4zM188 74h-6v11h4z" fill="#3a2a1d"/><rect x="16" y="6" width="178" height="56" rx="13" fill="url(#fa)"/><path d="M105 9v42" stroke="#6a6054" stroke-width=".9"/><rect x="22" y="42" width="82" height="24" rx="7" fill="url(#fb)"/><rect x="106" y="42" width="82" height="24" rx="7" fill="url(#fb)"/>
<rect x="17" y="63" width="176" height="14" rx="5" fill="#756b5e"/><rect x="2" y="27" width="25" height="50" rx="11" fill="url(#fb)"/><rect x="183" y="27" width="25" height="50" rx="11" fill="url(#fb)"/>
<rect x="33" y="20" width="31" height="29" rx="7" fill="#7d1a2c" transform="rotate(-9 48 35)"/><rect x="149" y="21" width="30" height="28" rx="7" fill="#c8a45d" transform="rotate(8 164 35)"/></svg>`,
  sideboard: `<svg viewBox="0 0 160 80" aria-hidden="true"><defs><linearGradient id="fc" x2="0" y2="1"><stop stop-color="#8d6646"/><stop offset="1" stop-color="#5f4129"/></linearGradient></defs>
<path d="M14 70h5l-3 10h-3zM146 70h-5l3 10h3z" fill="#2e2016"/><rect x="4" y="24" width="152" height="48" rx="2.5" fill="url(#fc)"/><rect x="2" y="21" width="156" height="4.5" rx="1.6" fill="#a57a55"/><path d="M54 27v43M106 27v43" stroke="#4a3220" stroke-width="1"/><g fill="#d9b877"><circle cx="49" cy="47" r="1.5"/><circle cx="59" cy="47" r="1.5"/><circle cx="111" cy="47" r="1.5"/></g>
<path d="M17 21c-4-7-4-13 0-17h8c4 4 4 10 0 17z" fill="#ece4d6"/><path d="M21 5c-2-9-8-13-9-19M21 5c0-10 2-15 5-21M21 5c3-7 8-9 11-15" stroke="#6b7d5a" stroke-width="1.1" fill="none"/><g fill="#8fa37c"><ellipse cx="12" cy="-13" rx="2" ry="4" transform="rotate(-22 12 -13)"/><ellipse cx="26" cy="-16" rx="2" ry="4" transform="rotate(14 26 -16)"/><ellipse cx="32" cy="-10" rx="2" ry="4" transform="rotate(38 32 -10)"/></g>
<rect x="122" y="17" width="26" height="4" fill="#7d1a2c"/><rect x="124" y="13" width="22" height="4" fill="#c8a45d"/><rect x="123" y="9.5" width="24" height="3.5" fill="#39434d"/></svg>`,
  bed: `<svg viewBox="0 0 180 100" aria-hidden="true"><defs><linearGradient id="fd" x2="0" y2="1"><stop stop-color="#8b7f73"/><stop offset="1" stop-color="#655b50"/></linearGradient></defs>
<path d="M10 92h6v8h-5zM170 92h-6v8h5z" fill="#2e2016"/><rect x="4" y="2" width="172" height="74" rx="9" fill="url(#fd)"/><path d="M47 5v68M90 5v68M133 5v68" stroke="#574d43" stroke-width=".9"/><rect x="16" y="37" width="68" height="29" rx="11" fill="#f5f1ea"/><rect x="96" y="37" width="68" height="29" rx="11" fill="#f5f1ea"/><rect x="58" y="46" width="64" height="21" rx="9" fill="#7d1a2c"/>
<path d="M6 62c30-7 138-7 168 0v32H6z" fill="#eee8dd"/><path d="M6 76c42-8 126-8 168 0v18H6z" fill="#c9b79a"/></svg>`,
};
function goodsSvg(key, img) {
  const pic = (x, y, w, h, r = 0) => `<clipPath id="c-${key}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath><image href="${img}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#c-${key})"/>`;
  const S = {
    tshirt: `<path d="M70 30l40-18h40l40 18 40 40-34 26-16-14v160H80V82L64 96 30 70z" fill="#efebe4" stroke="#bbb"/>${pic(92, 70, 76, 96, 2)}`,
    hoodie: `<g transform="translate(-10 0)"><path d="M70 34l38-20c8 22 56 22 64 0l38 20 40 46-32 24-18-16v152H80V88L62 104 30 80z" fill="#2b2a2e" stroke="#555"/>${pic(104, 80, 72, 90, 2)}</g>`,
    sweatshirt: `<g transform="translate(-10 0)"><path d="M70 32l40-18c10 14 50 14 60 0l40 18 40 44-32 24-18-16v150H80V84L62 100 30 76z" fill="#d9d3c8" stroke="#aaa"/>${pic(104, 76, 72, 92, 2)}</g>`,
    tasse: `<rect x="70" y="60" width="120" height="150" rx="10" fill="#f6f4ef" stroke="#bbb"/><path d="M190 95c40 0 40 80 0 80" fill="none" stroke="#bbb" stroke-width="12"/>${pic(78, 78, 104, 114, 4)}`,
    flasche: `<rect x="105" y="20" width="50" height="26" rx="6" fill="#999"/><rect x="88" y="44" width="84" height="196" rx="24" fill="#eceae5" stroke="#bbb"/>${pic(96, 80, 68, 120, 6)}`,
    tasche: `<path d="M100 70c0-40 60-40 60 0" fill="none" stroke="#c9b99a" stroke-width="8"/><rect x="60" y="70" width="140" height="170" rx="4" fill="#eadfc9" stroke="#c9b99a"/>${pic(76, 92, 108, 126, 2)}`,
    kissen: `<rect x="40" y="40" width="180" height="180" rx="28" fill="#eee" stroke="#ccc"/>${pic(52, 52, 156, 156, 22)}`,
    decke: `<rect x="30" y="30" width="200" height="200" rx="14" fill="#f0ece4" stroke="#ccc"/>${pic(40, 40, 180, 180, 10)}`,
    huelle: `<rect x="80" y="20" width="100" height="210" rx="18" fill="#222"/>${pic(86, 26, 88, 198, 14)}<rect x="94" y="34" width="26" height="26" rx="8" fill="#111" opacity=".85"/>`,
    acryl: `<rect x="60" y="30" width="140" height="180" rx="4" fill="#fff" opacity=".35" stroke="#ddd"/>${pic(66, 36, 128, 168, 2)}<rect x="50" y="210" width="160" height="16" rx="4" fill="#222"/>`,
  };
  return `<svg viewBox="0 0 260 260" role="img" aria-label="">${S[key] || S.decke}</svg>`;
}
// Printful layout template + the work in its print area (percent positions, so it scales with the box). Wall-like goods,
// pillows, blankets and phone cases are covered edge to edge; garments, bags, mugs and bottles carry the motif fitted inside.
const FILL = ['canvas', 'framed-canvas', 'poster', 'framed-poster', 'acrylic', 'tapestry', 'clock', 'pillow', 'blanket', 'phone-case'];
function mockup(o, v, img, color, wk) {
  const tp = o.templates?.[v.tpl];
  if (!tp?.cdn || !tp.w || !tp.h || !Array.isArray(tp.area)) return goodsSvg(o.key, img);
  // the work exactly where Printful prints it (same rule as the order: src/printful-shop.js pfPosition)
  const [l, top, aw, ah] = tp.area;
  const ia = (wk?.w || 1) / (wk?.h || 1);
  let w, h;
  if (FILL.includes(o.kind)) { if (aw / ah > ia) { w = aw; h = aw / ia; } else { h = ah; w = ah * ia; } }
  else { const m = ['tshirt', 'hoodie', 'sweatshirt', 'tote'].includes(o.kind) ? 0.86 : 0.94; if (aw / ah > ia) { h = ah * m; w = h * ia; } else { w = aw * m; h = w / ia; } }
  const garment = ['tshirt', 'hoodie', 'sweatshirt'].includes(o.kind);
  const x = l + (aw - w) / 2, y = top + (garment ? Math.max(0, (ah - h) * 0.12) : (ah - h) / 2);
  const pc = (a, b) => `${(a / b * 100).toFixed(3)}%`;
  const clip = `<div class="mk-area" style="left:${pc(l, tp.w)};top:${pc(top, tp.h)};width:${pc(aw, tp.w)};height:${pc(ah, tp.h)}"><div class="mk-art" style="left:${pc(x - l, aw)};top:${pc(y - top, ah)};width:${pc(w, aw)};height:${pc(h, ah)};background-image:url('${img}')"></div></div>`;
  const pic = `<img class="mk-tpl" src="${CDN}/${tp.cdn}" alt="" loading="lazy" decoding="async">`;
  const bg = tp.cdnBg ? `<img class="mk-bg" src="${CDN}/${tp.cdnBg}" alt="" loading="lazy" decoding="async">` : '';
  const fillColor = /^#[0-9a-f]{3,8}$/i.test(tp.bgColor || '') ? tp.bgColor : /^#[0-9a-f]{3,8}$/i.test(color || '') ? color : 'transparent';
  return `<div class="mockup" style="aspect-ratio:${tp.w}/${tp.h};background:${fillColor}">${bg}${tp.front ? clip + pic : pic + clip}</div>`;
}
async function configurator() {
  const bootEl = $('#boot');
  if (!bootEl) return;
  const boot = JSON.parse(bootEl.textContent);
  const { work } = boot;
  // The product list comes as its own cached file; a busy first request is simply asked again.
  let offers = boot.offers || [];
  for (let i = 0; boot.offersUrl && !offers.length && i < 3; i += 1) {
    const r = await fetch(boot.offersUrl).catch(() => null);
    if (r?.ok) offers = await r.json().catch(() => []);
    else await new Promise((done) => setTimeout(done, 700 * (i + 1)));
  }
  const el = {
    country: $('[data-country]'), groups: $('[data-groups]'), products: $('[data-products]'), variant: $('[data-variant]'), qty: $('[data-qty]'),
    price: $('[data-price]'), split: $('[data-price-split]'), add: $('[data-add]'), eta: $('[data-eta]'), material: $('[data-material]'), empty: $('[data-empty]'),
    room: $('[data-room]'), art: $('[data-room-art]'), furn: $('[data-furniture]'), goods: $('[data-goods]'), note: $('[data-preview-note]'),
    printers: $('[data-printers]'),
  };
  const qs = new URLSearchParams(location.search);
  const want = qs.get('linie');
  // The buyer's print shop (owner, 26 Dec 2026): Printify or Printful, remembered across works (also chosen on the home page).
  const pfShown = Boolean(boot.printful) || qs.get('printful') === '1';
  const st = { cc: await country(), table: {}, offer: null, v: null, furn: 'sofa', printer: /^pf\d+$/.test(want || '') ? 'printful' : store.get('rubiy-printer', 'printify') };
  el.country.value = st.cc;
  // st.table: { "<line>:<bp>": { "<variant>": [product price, shipping to the country] } }
  const cell = (o, v) => st.table[`${o.key}:${o.bp}`]?.[v.id];
  const avail = (o) => o.variants.filter((v) => Array.isArray(cell(o, v)));
  const priceOf = (o, v) => { const c = cell(o, v); return Math.round((c[0] + c[1]) * 100) / 100; };

  function groups() {
    const all = offers.filter((o) => avail(o).length && (o.provider !== 'printful' || pfShown));
    const has = (who) => all.some((o) => (o.provider || 'printify') === who);
    const both = has('printify') && has('printful');
    if (!has(st.printer)) st.printer = has('printify') ? 'printify' : 'printful';
    if (el.printers) {
      el.printers.hidden = !both;
      $$('[data-printer]', el.printers).forEach((b) => { const on = b.dataset.printer === st.printer; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    }
    const ORDER = ['wall', 'home', 'fashion', 'goods'];
    const live = all.filter((o) => (o.provider || 'printify') === st.printer).sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
    el.empty.hidden = live.length > 0;
    el.add.disabled = !live.length;
    const gs = [...new Map(live.map((o) => [o.group, o.groupName])).entries()].sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
    if (!st.offer || !live.includes(st.offer)) st.offer = live.find((o) => o.key === want) || live[0] || null;
    el.groups.innerHTML = gs.map(([g, n]) => `<button type="button" data-g="${g}" class="${st.offer?.group === g ? 'on' : ''}">${esc(n)}</button>`).join('');
    $$('button', el.groups).forEach((b) => b.addEventListener('click', () => { st.offer = live.find((o) => o.group === b.dataset.g); st.v = null; groups(); }));
    el.products.innerHTML = live.filter((o) => o.group === st.offer?.group).map((o) => {
      const from = Math.min(...avail(o).map((v) => priceOf(o, v)));
      return `<button type="button" data-k="${o.key}" class="${o === st.offer ? 'on' : ''}"><b>${esc(o.name)}</b><span>${esc(UI.from)} ${eur(from)}</span></button>`;
    }).join('');
    $$('button', el.products).forEach((b) => b.addEventListener('click', () => { st.offer = live.find((o) => o.key === b.dataset.k); st.v = null; groups(); }));
    variants();
  }
  function variants() {
    const o = st.offer;
    if (!o) { el.variant.innerHTML = ''; el.price.textContent = '—'; el.material.innerHTML = ''; el.eta.textContent = ''; return; }
    const vs = avail(o);
    // first choice on the wall: the size nearest to 70 cm on the long side; elsewhere the second variant
    const near = (v) => Math.abs(Math.max(...v.size) - 70);
    if (!st.v || !vs.includes(st.v)) st.v = (o.wall && vs.every((v) => v.size) ? [...vs].sort((x, y) => near(x) - near(y))[0] : vs[Math.min(1, vs.length - 1)]) || vs[0];
    el.variant.innerHTML = vs.map((v) => `<option value="${v.id}" ${v === st.v ? 'selected' : ''}>${esc(v.label)} – ${eur(priceOf(o, v))}</option>`).join('');
    show();
  }
  function show() {
    const o = st.offer, v = st.v;
    if (!o || !v) return;
    const q = Number(el.qty.value || 1);
    const [item, ship] = cell(o, v);
    el.price.textContent = eur(Math.round((item + ship) * q * 100) / 100);
    if (el.split) el.split.textContent = `${t(UI.itemPrice, { p: eur(item * q) })} + ${t(UI.shipTo, { c: el.country.selectedOptions[0]?.textContent || st.cc, p: eur(ship * q) })}`;
    const d = o.delivery?.[st.cc];
    const make = Number(o.handling?.value) || 0;
    const pful = o.provider === 'printful';
    el.eta.textContent = [make ? t(UI.makeDays, { d: make }) : '', d ? t(UI.shipDays, { a: d[0], b: d[1] }) : '', t(UI.deliveryTo, { c: el.country.selectedOptions[0]?.textContent || st.cc })].filter(Boolean).join(' · ') + (make || d ? ` (${pful ? UI.pf?.byPrintful : UI.byPrintify})` : '');
    const m = o.maker || {};
    // a canvas larger than any wood-framed one: said plainly that it comes without a frame (owner, 1 Jan 2027)
    const cm = (s) => `${s.map((x) => Math.round(x)).join(' × ')} cm`, framed = offers.filter((x) => x.canvas && x.framed).flatMap((x) => x.variants.map((y) => y.size).filter(Boolean)).reduce((a, s) => (!a || Math.max(...s) > Math.max(...a) ? s : a), null);
    const bare = o.canvas && !o.framed && v.size && framed && Math.max(...v.size) > Math.max(...framed) && UI.pf?.noFrame ? `<p class="no-frame">${esc(t(UI.pf.noFrame, { m: cm(v.size), s: cm(framed) }))}</p>` : '';
    el.material.innerHTML = `<h3 class="eyebrow">${esc(UI.material)}</h3>${bare}<p>${esc(o.facts)}</p>${o.canvas && UI.pf?.art ? `<h3 class="eyebrow">${esc(UI.pf.art[0])}</h3><ul class="why">${UI.pf.art.slice(1).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
<p class="small muted">${esc(UI.madeBy)} ${esc(m.provider || '')}${pful ? ` ${esc(UI.pf?.madeIn || '')}` : `${m.city ? ` ${esc(UI.in)} ${esc(m.city)}` : ''}${m.country ? `, ${esc(m.country)}` : ''}`}</p>`;
    preview();
  }
  function preview() {
    const o = st.offer, v = st.v;
    const wall = o.wall && v.size;
    el.room.hidden = !wall;
    el.goods.hidden = wall;
    const ctl = $('.room-controls');
    if (ctl) ctl.hidden = !wall; // wall colour and furniture only mean something on the wall
    if (!wall) {
      // The product itself with this work on it: Printful's layout template of the chosen variant; a Printify product is shown
      // on the template of the same kind of Printful product (said so below it); the drawing only when neither exists.
      const own = o.provider === 'printful' ? [o, v] : null;
      const twin = own || similar(o);
      if (twin) {
        el.goods.innerHTML = mockup(twin[0], twin[1], ART(work.id), own ? v.color : null, work);
        el.note.textContent = own ? UI.pf?.previewMock : UI.pf?.previewSimilar;
      } else {
        el.goods.innerHTML = goodsSvg(o.key, ART(work.id));
        el.note.textContent = UI.previewGoods;
      }
      return;
    }
    el.note.textContent = UI.previewNote;
    const W = el.room.clientWidth || 600, H = el.room.clientHeight || W * 0.625;
    const [wc, hc] = v.size;
    // the wall shown: 340 cm wide (260 on a phone); wider only when the work needs it
    const k = W / Math.max(W < 560 ? 260 : 340, wc * 1.25);
    const a = el.art;
    a.className = `room-art ${o.canvas ? 'canvas' : 'paper'} ${o.framed ? 'framed' : ''} ${o.key === 'wanduhr' ? 'round' : ''}`;
    a.style.width = `${wc * k}px`;
    a.style.height = `${hc * k}px`;
    a.style.left = '50%';
    const floor = H * 0.07;
    const furnH = { sofa: 85, sideboard: 80, bed: 100 }[st.furn];
    // hung 18 cm above the furniture; a tall work moves down behind it rather than off the top of the wall
    a.style.bottom = `${Math.max(floor + 30 * k, Math.min(floor + (furnH + 18) * k, H * 0.96 - hc * k))}px`;
    a.style.backgroundImage = `url('${ART(work.id)}')`;
    a.style.setProperty('--depth', `${Math.max(2, (o.depthIn || (o.canvas ? 0.75 : 0.1)) * 2.54 * k)}px`);
    a.style.setProperty('--fc', TONE[v.tone] || '#141210');
    a.style.setProperty('--fw', o.framed ? `${Math.max(3, 2.5 * k)}px` : '0px');
    if (el.furn.dataset.kind !== st.furn) { el.furn.innerHTML = FURNITURE[st.furn]; el.furn.dataset.kind = st.furn; }
    el.furn.className = `room-furniture ${st.furn}`;
    el.furn.style.width = `${{ sofa: 210, sideboard: 160, bed: 180 }[st.furn] * k}px`;
    el.furn.style.bottom = `${floor * 0.55}px`;
    $$('[data-furn]').forEach((b) => { b.classList.toggle('on', b.dataset.furn === st.furn); b.setAttribute('aria-pressed', String(b.dataset.furn === st.furn)); });
  }
  $$('[data-printer]', el.printers || document.createElement('i')).forEach((b) => b.addEventListener('click', () => {
    if (st.printer === b.dataset.printer) return;
    st.printer = b.dataset.printer;
    store.set('rubiy-printer', st.printer);
    st.offer = null; st.v = null;
    groups();
  }));
  // A Printify product of a kind Printful also makes: the Printful template of that kind, for a realistic preview.
  function similar(o) {
    if (!o.kind) return null;
    const p = offers.find((x) => x.provider === 'printful' && x.kind === o.kind && x.variants?.length);
    return p ? [p, p.variants[0]] : null;
  }
  el.country.addEventListener('change', async () => { st.cc = el.country.value; store.set('rubiy-country', st.cc); st.table = await prices(st.cc); groups(); });
  el.variant.addEventListener('change', () => { st.v = st.offer.variants.find((v) => v.id === Number(el.variant.value)); show(); });
  el.qty.addEventListener('change', show);
  $$('[data-wall]').forEach((b) => b.addEventListener('click', () => el.room.style.setProperty('--wall', b.dataset.wall)));
  $$('[data-furn]').forEach((b) => b.addEventListener('click', () => { st.furn = b.dataset.furn; preview(); }));
  addEventListener('resize', () => st.offer && st.v && preview());
  el.add.addEventListener('click', () => {
    const o = st.offer, v = st.v;
    if (!o || !v) return;
    if (o.provider === 'printful' && !boot.printful) return; // ?printful=1 is a look only, until the shop sells Printful
    const items = cart();
    const qty = Number(el.qty.value) || 1;
    const same = items.find((i) => i.work === work.id && i.line === o.key && i.variant === v.id);
    if (same) same.qty = Math.min(5, same.qty + qty);
    else if (items.length < 10) items.push({ work: work.id, title: work.title, line: o.key, name: o.name, variant: v.id, label: v.label, qty });
    store.set('rubiy-cart', items);
    badge(true);
    el.add.textContent = UI.added;
    el.add.classList.add('done');
    setTimeout(() => { el.add.textContent = el.add.dataset.label || el.add.textContent; el.add.classList.remove('done'); }, 1600);
  });
  el.add.dataset.label = el.add.textContent;
  st.table = await prices(st.cc);
  groups();
}

// ---------- cart page & PayPal ----------
async function cartPage() {
  const list = $('[data-cart-list]');
  if (!list) return;
  const sel = $('[data-cart-country]');
  const msg = $('[data-pay-msg]');
  sel.value = await country();
  let quote = null;
  let seq = 0;
  const tot = $('[data-cart-total]');
  const setItems = (fn) => { const it = cart(); fn(it); store.set('rubiy-cart', it); badge(); };
  async function render(soft = false) {
    const items = cart();
    if (!items.length) { list.innerHTML = `<div class="cart-empty"><p class="muted">${esc(UI.cartEmpty)}</p><a class="btn gold" href="${P}/werke">${esc(list.dataset.browse || '')}</a></div>`; tot.hidden = true; $('#paypal-buttons').hidden = true; return; }
    if (!soft) list.innerHTML = `<p class="muted">${esc(UI.loading)}</p>`;
    else tot.classList.add('busy');
    const my = ++seq;
    const q = await post('/api/quote', { cart: items.map(({ work, line, variant, qty }) => ({ work, line, variant, qty })), country: sel.value, lang, ref: refCode() });
    if (my !== seq) return; // a newer change is already being priced
    quote = q;
    tot.classList.remove('busy');
    if (!quote.ok) { list.innerHTML = `<p class="bad">${esc(quote.error === 'COUNTRY' ? UI.countryError : UI.error)}</p>`; return; }
    list.innerHTML = items.map((i, n) => {
      const r = quote.items[n] || {};
      return `<div class="cart-item ${r.ok ? '' : 'bad'}" data-row="${n}"><img src="${THUMB(esc(i.work))}" alt="" width="88" height="88" loading="lazy">
<div><b>${esc(r.name || `${i.title} – ${i.name}`)}</b><span>${esc(r.detail || i.label)}</span>${r.ok ? '' : `<span class="bad">${esc(UI.unavailable)}</span>`}
<label class="qty">${esc(UI.qty)} <select data-q="${n}">${[1, 2, 3, 4, 5].map((x) => `<option ${x === i.qty ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
<div class="right">${r.ok ? `<b>${eur(r.unit * r.qty)}</b><small>${eur(r.unit - (r.ship || 0))} + ${esc(UI.shipping)} ${eur(r.ship || 0)} ${esc(UI.perPiece)}</small>` : ''}<button type="button" class="link" data-rm="${n}">${esc(UI.remove)}</button></div></div>`;
    }).join('');
    $$('[data-rm]', list).forEach((b) => b.addEventListener('click', () => {
      const n = Number(b.dataset.rm);
      setItems((it) => it.splice(n, 1));
      b.closest('.cart-item')?.remove(); // gone at once; the totals follow
      render(true);
    }));
    $$('[data-q]', list).forEach((s) => s.addEventListener('change', () => { setItems((it) => { it[Number(s.dataset.q)].qty = Number(s.value); }); render(true); }));
    tot.hidden = false;
    const country = sel.selectedOptions[0]?.textContent || sel.value;
    tot.innerHTML = `<span>${esc(UI.products)}</span><b>${eur(quote.products ?? quote.total)}</b><span>${esc(t(UI.shipToShort, { c: country }))}</span><b>${eur(quote.shipping || 0)}</b><span class="sum">${esc(UI.total)}</span><b class="sum">${eur(quote.total)}</b><small>${esc(UI.shipWho)}</small>${quote.partner ? `<small class="by-partner">${esc(quote.partner.by)} · <button type="button" class="link" data-drop-ref>${esc(quote.partner.drop)}</button></small>` : ''}`;
    $('[data-drop-ref]', tot)?.addEventListener('click', () => { dropRef(); render(true); });
    $('#paypal-buttons').hidden = !quote.payable;
    if (quote.payable) paypal();
  }
  let loaded = false;
  async function paypal() {
    if (loaded) return;
    const cfg = await fetch('/api/pay-config').then((r) => r.json()).catch(() => ({}));
    if (!cfg.clientId) { msg.textContent = UI.error; return; }
    loaded = true;
    const s = document.createElement('script');
    const locale = document.body.dataset.pp || 'en_GB';
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg.clientId)}&currency=EUR&intent=capture&commit=true&components=buttons&locale=${locale}`;
    s.onload = () => window.paypal.Buttons({
      style: { layout: 'vertical', shape: 'rect', color: 'gold', label: 'pay' },
      createOrder: async () => {
        msg.textContent = '';
        const r = await post('/api/checkout', { cart: cart().map(({ work, line, variant, qty }) => ({ work, line, variant, qty })), country: sel.value, lang, ref: refCode() });
        if (!r.ok || !r.paypal) { msg.textContent = r.error === 'COUNTRY' ? UI.countryError : UI.payError; throw new Error(r.error || 'checkout'); }
        return r.paypal;
      },
      onShippingAddressChange: async (data, actions) => {
        const cc = data.shippingAddress?.countryCode;
        const r = await post('/api/checkout/shipping', { paypal: data.orderID, country: cc });
        if (!r.ok) return actions.reject(data.errors?.COUNTRY_ERROR);
        if (cc && cc !== sel.value && EU.includes(cc)) { sel.value = cc; store.set('rubiy-country', cc); }
        return undefined;
      },
      onApprove: async (data, actions) => {
        msg.textContent = UI.loading;
        const r = await post('/api/checkout/capture', { paypal: data.orderID });
        if (r.error === 'DECLINED') return actions.restart();
        if (!r.ok || !r.url) { msg.textContent = UI.payError; return undefined; }
        const k = new URL(r.url, location.origin).searchParams.get('k');
        store.set('rubiy-orders', [{ id: r.id, k, at: new Date().toISOString() }, ...store.get('rubiy-orders', []).filter((o) => o.id !== r.id)].slice(0, 10));
        store.set('rubiy-cart', []);
        location.href = `${r.url}&neu=1`;
        return undefined;
      },
      onError: () => { msg.textContent = UI.payError; },
    }).render('#paypal-buttons');
    document.head.append(s);
  }
  sel.addEventListener('change', () => { store.set('rubiy-country', sel.value); render(); });
  render();
}

// ---------- order status lookup, withdrawal ----------
function forms() {
  const look = $('form[data-lookup]');
  look?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(look);
    const r = await post('/api/bestellung/suche', { id: f.get('id'), email: f.get('email') });
    if (r.url) location.href = r.url;
    else $('[data-lookup-msg]').textContent = UI.notFound;
  });
  const wd = $('form[data-withdraw]');
  if (wd) {
    const q = new URLSearchParams(location.search).get('bestellung');
    if (q && !wd.order.value) wd.order.value = q.slice(0, 40);
    wd.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(wd);
      const r = await post('/api/widerruf', { ...Object.fromEntries(f), lang });
      const out = $('[data-withdraw-msg]');
      out.hidden = false;
      if (!r.ok) { out.textContent = UI.error; return; }
      out.innerHTML = `<p><b>${esc(wd.dataset.ok)}</b></p><pre>${esc(r.receipt)}</pre><p><a class="btn ghost" download="rubiy-widerruf.txt" href="data:text/plain;charset=utf-8,${encodeURIComponent(r.receipt)}">${esc(wd.dataset.save)}</a></p>`;
      $$('input, textarea, button.btn', wd).forEach((x) => { x.disabled = true; });
    });
  }
  const memo = $('[data-order-memo]');
  if (memo) {
    const id = memo.dataset.order, k = memo.dataset.k;
    if (id && k) store.set('rubiy-orders', [{ id, k, at: new Date().toISOString() }, ...store.get('rubiy-orders', []).filter((o) => o.id !== id)].slice(0, 10));
  }
}
// ---------- chat: customer service (tracking like a marketplace) + advisor ----------
const C = JSON.parse($('#i18n-chat')?.textContent || '{}');

// Language menu: close it on a click outside or Escape.
document.addEventListener('click', (e) => { for (const d of $$('details.langs[open]')) if (!d.contains(e.target)) d.open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const d of $$('details.langs[open]')) d.open = false; });
const MOODS = { classic: ['alte-meister', 'legenden', 'portraets'], light: ['impressionen', 'landschaften'], modern: ['moderne', 'abstraktion'], calm: ['landschaften', 'stillleben'], fun: ['heiterkeit'], dream: ['traumwelten'] };
const BUDGET = { low: ['poster', 'leinwand-baumwolle'], mid: ['leinwand-klassik', 'poster-rahmen'], high: ['leinwand-galerie', 'leinwand-rahmen'], any: ['leinwand-galerie', 'leinwand-rahmen'] };
const WEAR = ['tshirt', 'hoodie', 'sweatshirt', 'tasse', 'tasche', 'kissen', 'decke', 'huelle'];

let kbP = null;
const kb = () => (kbP ||= fetch(`/kb/${lang}.json`).then((r) => r.json()).catch(() => ({ topics: [], works: [], lines: [] })));

function chatUi() {
  const fab = $('[data-chat-open]'), box = $('[data-chat]');
  if (!fab || !box) return;
  box.innerHTML = `<header><b>${esc(C.title)}</b><button type="button" class="chat-x" aria-label="${esc(C.close)}">×</button></header>
<div class="chat-log" aria-live="polite"></div><div class="chat-chips"></div>
<form class="chat-in"><input name="q" maxlength="300" autocomplete="off" placeholder="${esc(C.ph)}" aria-label="${esc(C.ph)}"><button class="btn gold">${esc(C.send)}</button></form>`;
  const log = $('.chat-log', box), chips = $('.chat-chips', box), form = $('.chat-in', box);
  let mode = null; // { kind: 'order' } | { kind: 'email', id } | advisor state
  const say = (html, who = 'bot') => { const m = document.createElement('div'); m.className = `msg ${who}`; m.innerHTML = html; log.append(m); log.scrollTop = log.scrollHeight; return m; };
  const setChips = (list) => {
    chips.innerHTML = list.map(([k, label]) => `<button type="button" data-c="${esc(k)}">${esc(label)}</button>`).join('');
    $$('button', chips).forEach((b) => b.addEventListener('click', () => { say(esc(b.textContent), 'me'); pick(b.dataset.c); }));
  };
  const menu = () => setChips(C.chips);
  const links = (l) => (l?.length ? `<p class="chat-links">${l.map(([n, h]) => `<a href="${esc(h)}">${esc(n)} →</a>`).join(' ')}</p>` : '');
  const open = (adv) => {
    box.hidden = false;
    fab.hidden = true;
    if (!log.childElementCount) { say(esc(C.hello)); menu(); }
    if (adv) pick('advise');
    setTimeout(() => $('input', form).focus(), 50);
  };
  fab.addEventListener('click', () => open(false));
  $('.chat-x', box).addEventListener('click', () => { box.hidden = true; fab.hidden = false; });

  async function topic(id) {
    const k = await kb();
    const tp = k.topics.find((x) => x.id === id);
    if (tp) say(`${esc(tp.a)}${links(tp.l)}`);
    menu();
  }
  function trackStart() {
    const mine = store.get('rubiy-orders', []);
    if (mine.length) { say(esc(C.mine)); setChips([...mine.slice(0, 3).map((o) => [`order:${o.id}`, o.id]), ['order:new', C.other]]); mode = null; return; }
    say(esc(C.askOrder));
    mode = { kind: 'order' };
    chips.innerHTML = '';
  }
  async function trackShow(body) {
    const wait = say('<span class="dots"><i></i><i></i><i></i></span>');
    const r = await post('/api/track', body);
    wait.remove();
    if (!r.ok) { say(esc(r.status === 404 ? C.nf : C.err)); menu(); return; }
    const step = (s) => `<li class="${s.done ? 'done' : ''}"><i></i><b>${esc(UI.statuses?.[s.key] || s.key)}</b><span>${s.at ? esc(new Date(s.at).toLocaleDateString(LOC, { day: 'numeric', month: 'short' })) : ''}</span></li>`;
    const eta = r.eta ? `<p class="eta">${esc(C.eta)}: <b>${esc(new Date(r.eta[0]).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }))} – ${esc(new Date(r.eta[1]).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }))}</b></p>` : '';
    const parcels = r.shipments?.length ? r.shipments.map((s) => `<div class="parcel"><b>${esc((s.carrier || '').toUpperCase())}</b> <code>${esc(s.number)}</code>
<button type="button" class="copy" data-copy="${esc(s.number)}">${esc(C.copy)}</button>${s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(C.track)} ↗</a>` : ''}</div>`).join('') : `<p class="muted small">${esc(C.noTrack)}</p>`;
    const m = say(`<div class="track-card"><p class="eyebrow">${esc(r.id)}</p><p class="status-now">${esc(UI.statuses?.[r.status] || r.status)}</p>${eta}
<ol class="track">${r.steps.map(step).join('')}</ol>${parcels}<p><a class="btn ghost" href="${esc(r.url)}">${esc(C.open)} →</a></p></div>`);
    $$('[data-copy]', m).forEach((b) => b.addEventListener('click', () => copy(b)));
    menu();
  }
  // advisor
  let adv = {};
  function advise(step, val) {
    if (step === 'start') { adv = {}; say(esc(C.q1)); setChips(Object.entries(C.p).map(([k, v]) => [`a1:${k}`, v])); return; }
    if (step === 'a1') { adv.use = val; say(esc(C.q2)); setChips(Object.entries(C.m).map(([k, v]) => [`a2:${k}`, v])); return; }
    if (step === 'a2') {
      adv.mood = val;
      if (adv.use === 'wear') { say(esc(C.q3w)); kb().then((k) => setChips(k.lines.filter((l) => WEAR.includes(l.key)).map((l) => [`a3:${l.key}`, l.name]))); return; }
      say(esc(C.q3)); setChips(Object.entries(C.s).map(([k, v]) => [`a3:${k}`, v])); return;
    }
    if (step === 'a3') {
      adv.size = val;
      if (adv.use === 'wear') return advise('done');
      say(esc(C.q4)); setChips(Object.entries(C.b).map(([k, v]) => [`a4:${k}`, v])); return;
    }
    if (step === 'a4') { adv.budget = val; return advise('done'); }
    if (step === 'done') {
      kb().then((k) => {
        let lineKey = adv.use === 'wear' ? adv.size : BUDGET[adv.budget][0];
        if (adv.use !== 'wear' && adv.size === 'l' && adv.budget !== 'low') lineKey = 'leinwand-galerie';
        if (adv.use !== 'wear' && adv.size === 's' && adv.budget === 'low') lineKey = 'poster';
        const line = k.lines.find((l) => l.key === lineKey) || k.lines[0];
        const halls = MOODS[adv.mood] || [];
        const orient = adv.use === 'wear' || adv.size === 's' ? null : 'L';
        let pool = k.works.filter((w) => halls.includes(w.g));
        if (orient && pool.filter((w) => w.o === orient).length >= 3) pool = pool.filter((w) => w.o === orient);
        const picks = pool.sort(() => Math.random() - 0.5).slice(0, 3);
        say(`${esc(t(C.result, { line: line?.name || '' }))}<div class="chat-works">${picks.map((w) => `<a href="${P}/werk/${esc(w.id)}?linie=${esc(line?.key || '')}#kaufen"><img src="${THUMB(esc(w.id))}" alt="" loading="lazy"><span>${esc(w.t)}</span></a>`).join('')}</div>`);
        setChips([['advise', C.again], ['menu', C.more]]);
      });
    }
  }
  function pick(c) {
    if (c === 'menu') return menu();
    if (c === 'track') return trackStart();
    if (c === 'advise') return advise('start');
    if (c.startsWith('a') && c[2] === ':') return advise(c.slice(0, 2), c.slice(3));
    if (c === 'order:new') { say(esc(C.askOrder)); mode = { kind: 'order' }; chips.innerHTML = ''; return undefined; }
    if (c.startsWith('order:')) { const o = store.get('rubiy-orders', []).find((x) => x.id === c.slice(6)); return o ? trackShow({ id: o.id, k: o.k }) : trackStart(); }
    return topic(c);
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = form.q.value.trim();
    if (!q) return;
    form.q.value = '';
    say(esc(q), 'me');
    if (mode?.kind === 'order') {
      const id = orderNo(q);
      if (!id) { say(esc(C.badOrder)); return; }
      mode = { kind: 'email', id };
      say(esc(C.askEmail));
      return;
    }
    if (mode?.kind === 'email') { const id = mode.id; mode = null; await trackShow({ id, email: q }); return; }
    const id = orderNo(q);
    if (id) { const o = store.get('rubiy-orders', []).find((x) => x.id === id); if (o) { await trackShow({ id, k: o.k }); return; } mode = { kind: 'email', id }; say(esc(C.askEmail)); return; }
    const k = await kb();
    const best = match(k, q)[0];
    if (best && best.score >= 1.5) {
      if (best.t.flow === 'track') return trackStart();
      if (best.t.flow === 'advise') return advise('start');
      say(`${esc(best.t.a)}${links(best.t.l)}`);
      return menu();
    }
    const works = findWorks(k, q, 3);
    if (works.length && (!best || best.score < 1)) {
      say(`${esc(C.found)}<div class="chat-works">${works.map((w) => `<a href="${P}/werk/${esc(w.id)}"><img src="${THUMB(esc(w.id))}" alt="" loading="lazy"><span>${esc(w.t)}</span></a>`).join('')}</div>`);
      return menu();
    }
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(`rubiy-chat:${lang}:${q.toLowerCase()}`)); } catch { /* */ }
    const wait = cached ? null : say('<span class="dots"><i></i><i></i><i></i></span>');
    const r = cached || await post('/api/chat', { q, lang });
    wait?.remove();
    if (r.a) {
      try { sessionStorage.setItem(`rubiy-chat:${lang}:${q.toLowerCase()}`, JSON.stringify({ a: r.a, l: r.l, flow: r.flow })); } catch { /* */ }
      if (r.flow === 'track') return trackStart();
      if (r.flow === 'advise') return advise('start');
      say(`${esc(r.a)}${links(r.l)}`);
    } else if (best) say(`${esc(best.t.a)}${links(best.t.l)}`);
    else say(esc(C.err));
    return menu();
  });
  if (document.body.dataset.chatHint) {
    let seen = false;
    try { seen = sessionStorage.getItem('rubiy-hint') === '1'; } catch { /* */ }
    if (!seen) {
      setTimeout(() => {
        if (!box.hidden) return;
        const h = document.createElement('button');
        h.type = 'button';
        h.className = 'chat-hint';
        h.textContent = C.hint;
        h.addEventListener('click', () => { h.remove(); open(true); });
        document.body.append(h);
        try { sessionStorage.setItem('rubiy-hint', '1'); } catch { /* */ }
        setTimeout(() => h.remove(), 12000);
      }, document.getElementById('intro') && !document.documentElement.classList.contains('seen') ? 6500 : 3500);
    }
  }
}

// Home page: the print shop chosen there becomes the default on every work (it can be changed on each product).
function homePrinters() {
  const box = $('.printers.home');
  if (!box) return;
  const mark = () => { const cur = store.get('rubiy-printer', 'printify'); $$('[data-printer]', box).forEach((b) => { b.classList.toggle('on', b.dataset.printer === cur); b.setAttribute('aria-pressed', String(b.dataset.printer === cur)); }); };
  $$('[data-printer]', box).forEach((b) => b.addEventListener('click', () => { store.set('rubiy-printer', b.dataset.printer); mark(); }));
  mark();
}

intro();
chrome();
partnerLink();
homePrinters();
configurator();
cartPage();
forms();
chatUi();
