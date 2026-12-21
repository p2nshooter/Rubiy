// Rubiy – behaviour of the static pages: intro, menu, reveal, configurator with true-to-scale wall preview, cart and
// PayPal checkout, order tracking, NFT claims, the withdrawal form and the chat (customer service + advisor).
import { match, findWorks, orderNo } from '/match.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const lang = document.body.dataset.lang || 'de';
const P = lang === 'de' ? '' : `/${lang}`;
const CDN = document.body.dataset.cdn || 'https://cdn.rubiy.de';
const UI = JSON.parse($('#i18n')?.textContent || '{}');
const LOC = { de: 'de-DE', en: 'en-IE', fr: 'fr-FR' }[lang];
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
  if (mark) {
    let taps = 0, timer = null;
    mark.addEventListener('click', (e) => {
      e.preventDefault();
      taps += 1;
      clearTimeout(timer);
      if (taps >= 5) { taps = 0; location.href = '/admin'; return; }
      timer = setTimeout(() => { if (taps === 1) location.href = mark.getAttribute('href'); taps = 0; }, 420);
    });
  }
  $$('.filters button').forEach((b) => b.addEventListener('click', () => {
    $$('.filters button').forEach((x) => x.classList.toggle('on', x === b));
    const f = b.dataset.filter;
    $$('[data-filterable] .card').forEach((c) => c.classList.toggle('hide', f !== '*' && c.dataset.hall !== f));
  }));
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
  if (!tables.has(cc)) tables.set(cc, fetch(`/p/${cc}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  return tables.get(cc);
}

// ---------- cart ----------
const cart = () => store.get('rubiy-cart', []);
function badge() {
  const n = cart().reduce((s, i) => s + i.qty, 0);
  $$('[data-cart-count]').forEach((b) => { b.textContent = n; b.hidden = !n; });
}

// ---------- work page: configurator & wall preview ----------
const TONE = { black: '#141210', white: '#f3f1ec', natural: '#c9a878', walnut: '#5b3b27', espresso: '#3b2a20', gold: '#b8954a', silver: '#bfc2c4' };
const ART = (id) => `${CDN}/w/${id}.webp`;
function goodsSvg(key, img) {
  const pic = (x, y, w, h, r = 0) => `<clipPath id="c-${key}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath><image href="${img}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#c-${key})"/>`;
  const S = {
    tshirt: `<path d="M70 30l40-18h40l40 18 40 40-34 26-16-14v160H80V82L64 96 30 70z" fill="#efebe4" stroke="#bbb"/>${pic(102, 70, 76, 96, 2)}`,
    hoodie: `<path d="M70 34l38-20c8 22 56 22 64 0l38 20 40 46-32 24-18-16v152H80V88L62 104 30 80z" fill="#2b2a2e" stroke="#555"/>${pic(104, 80, 72, 90, 2)}`,
    sweatshirt: `<path d="M70 32l40-18c10 14 50 14 60 0l40 18 40 44-32 24-18-16v150H80V84L62 100 30 76z" fill="#d9d3c8" stroke="#aaa"/>${pic(104, 76, 72, 92, 2)}`,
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
async function configurator() {
  const bootEl = $('#boot');
  if (!bootEl) return;
  const boot = JSON.parse(bootEl.textContent);
  const { work, offers } = boot;
  const el = {
    country: $('[data-country]'), groups: $('[data-groups]'), products: $('[data-products]'), variant: $('[data-variant]'), qty: $('[data-qty]'),
    price: $('[data-price]'), add: $('[data-add]'), eta: $('[data-eta]'), material: $('[data-material]'), empty: $('[data-empty]'),
    room: $('[data-room]'), art: $('[data-room-art]'), furn: $('[data-furniture]'), goods: $('[data-goods]'), note: $('[data-preview-note]'),
  };
  const want = new URLSearchParams(location.search).get('linie');
  const st = { cc: await country(), table: {}, offer: null, v: null, furn: 'sofa' };
  el.country.value = st.cc;
  const avail = (o) => o.variants.filter((v) => st.table[`${o.key}:${o.bp}`]?.[v.id] != null);
  const priceOf = (o, v) => st.table[`${o.key}:${o.bp}`]?.[v.id];

  function groups() {
    const live = offers.filter((o) => avail(o).length);
    el.empty.hidden = live.length > 0;
    el.add.disabled = !live.length;
    const gs = [...new Map(live.map((o) => [o.group, o.groupName])).entries()];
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
    if (!st.v || !vs.includes(st.v)) st.v = vs[Math.min(1, vs.length - 1)] || vs[0];
    el.variant.innerHTML = vs.map((v) => `<option value="${v.id}" ${v === st.v ? 'selected' : ''}>${esc(v.label)} – ${eur(priceOf(o, v))}</option>`).join('');
    show();
  }
  function show() {
    const o = st.offer, v = st.v;
    if (!o || !v) return;
    el.price.textContent = eur(priceOf(o, v) * Number(el.qty.value || 1));
    const d = o.delivery?.[st.cc];
    const make = Number(o.handling?.value) || 0;
    el.eta.textContent = [make ? t(UI.makeDays, { d: make }) : '', d ? t(UI.shipDays, { a: d[0], b: d[1] }) : '', t(UI.deliveryTo, { c: el.country.selectedOptions[0]?.textContent || st.cc })].filter(Boolean).join(' · ');
    const m = o.maker || {};
    el.material.innerHTML = `<h3 class="eyebrow">${esc(UI.material)}</h3><p>${esc(o.facts)}</p>
<details><summary>${esc(UI.makerText)}</summary><p class="small">${esc(m.text || '')}</p></details>
<p class="small muted">${esc(UI.madeBy)} ${esc(m.provider || '')}${m.city ? ` ${esc(UI.in)} ${esc(m.city)}` : ''}${m.country ? `, ${esc(m.country)}` : ''}</p>`;
    preview();
  }
  function preview() {
    const o = st.offer, v = st.v;
    const wall = o.wall && v.size;
    el.room.hidden = !wall;
    el.goods.hidden = wall;
    if (!wall) {
      el.goods.innerHTML = goodsSvg(o.key, ART(work.id));
      el.note.textContent = UI.previewGoods;
      return;
    }
    el.note.textContent = UI.previewNote;
    const W = el.room.clientWidth || 600;
    const k = W / 400; // the wall shown is 400 cm wide, 250 cm high
    const [wc, hc] = v.size;
    const a = el.art;
    a.className = `room-art ${o.canvas ? 'canvas' : 'paper'} ${o.framed ? 'framed' : ''} ${o.key === 'wanduhr' ? 'round' : ''}`;
    a.style.width = `${wc * k}px`;
    a.style.height = `${hc * k}px`;
    a.style.left = `${(W - wc * k) / 2}px`;
    const floor = W * (250 / 400) * 0.07;
    const furnH = { sofa: 85, sideboard: 80, bed: 100 }[st.furn];
    a.style.bottom = `${floor + (furnH + 22) * k}px`;
    a.style.backgroundImage = `url('${ART(work.id)}')`;
    a.style.setProperty('--depth', `${Math.max(2, (o.depthIn || (o.canvas ? 0.75 : 0.1)) * 2.54 * k)}px`);
    a.style.setProperty('--fc', TONE[v.tone] || '#141210');
    a.style.setProperty('--fw', o.framed ? `${Math.max(3, 2.5 * k)}px` : '0px');
    el.furn.className = `room-furniture ${st.furn}`;
    el.furn.style.width = `${{ sofa: 210, sideboard: 160, bed: 180 }[st.furn] * k}px`;
    el.furn.style.height = `${furnH * k}px`;
    el.furn.style.bottom = `${floor}px`;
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
    const items = cart();
    const qty = Number(el.qty.value) || 1;
    const same = items.find((i) => i.work === work.id && i.line === o.key && i.variant === v.id);
    if (same) same.qty = Math.min(5, same.qty + qty);
    else if (items.length < 10) items.push({ work: work.id, title: work.title, line: o.key, name: o.name, variant: v.id, label: v.label, qty });
    store.set('rubiy-cart', items);
    badge();
    el.add.textContent = UI.added;
    setTimeout(() => { el.add.textContent = el.add.dataset.label || el.add.textContent; }, 2400);
    toast(`${esc(UI.added)} · <a href="${P}/warenkorb">${esc(UI.toCart)} →</a>`);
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
  async function render() {
    const items = cart();
    if (!items.length) { list.innerHTML = `<p class="muted">${esc(UI.cartEmpty)}</p>`; $('[data-cart-total]').hidden = true; $('#paypal-buttons').hidden = true; return; }
    list.innerHTML = `<p class="muted">${esc(UI.loading)}</p>`;
    quote = await post('/api/quote', { cart: items.map(({ work, line, variant, qty }) => ({ work, line, variant, qty })), country: sel.value, lang });
    if (!quote.ok) { list.innerHTML = `<p class="bad">${esc(quote.error === 'COUNTRY' ? UI.countryError : UI.error)}</p>`; return; }
    list.innerHTML = items.map((i, n) => {
      const q = quote.items[n] || {};
      return `<div class="cart-item ${q.ok ? '' : 'bad'}"><img src="${CDN}/t/${esc(i.work)}.webp" alt="" width="88" height="88" loading="lazy">
<div><b>${esc(q.name || `${i.title} – ${i.name}`)}</b><span>${esc(q.detail || i.label)}</span>${q.ok ? '' : `<span class="bad">${esc(UI.unavailable)}</span>`}
<label class="qty">${esc(UI.qty)} <select data-q="${n}">${[1, 2, 3, 4, 5].map((x) => `<option ${x === i.qty ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
<div class="right">${q.ok ? `<b>${eur(q.unit * q.qty)}</b><small>${eur(q.unit)} ${esc(UI.perPiece)}</small>` : ''}<button type="button" class="link" data-rm="${n}">${esc(UI.remove)}</button></div></div>`;
    }).join('');
    $$('[data-rm]', list).forEach((b) => b.addEventListener('click', () => { const it = cart(); it.splice(Number(b.dataset.rm), 1); store.set('rubiy-cart', it); badge(); render(); }));
    $$('[data-q]', list).forEach((s) => s.addEventListener('change', () => { const it = cart(); it[Number(s.dataset.q)].qty = Number(s.value); store.set('rubiy-cart', it); badge(); render(); }));
    const tot = $('[data-cart-total]');
    tot.hidden = false;
    tot.textContent = `${UI.total}: ${eur(quote.total)}`;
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
    const locale = { de: 'de_DE', en: 'en_GB', fr: 'fr_FR' }[lang];
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg.clientId)}&currency=EUR&intent=capture&commit=true&components=buttons&locale=${locale}`;
    s.onload = () => window.paypal.Buttons({
      style: { layout: 'vertical', shape: 'rect', color: 'gold', label: 'pay' },
      createOrder: async () => {
        msg.textContent = '';
        const r = await post('/api/checkout', { cart: cart().map(({ work, line, variant, qty }) => ({ work, line, variant, qty })), country: sel.value, lang });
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

// ---------- order status lookup, withdrawal, NFT claims ----------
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
  const claims = $('[data-claims]');
  if (claims) {
    const id = claims.dataset.order, k = claims.dataset.k;
    if (id && k) store.set('rubiy-orders', [{ id, k, at: new Date().toISOString() }, ...store.get('rubiy-orders', []).filter((o) => o.id !== id)].slice(0, 10));
    $$('[data-claim]', claims).forEach((b) => b.addEventListener('click', () => claim(b, id, k)));
  }
}
async function claim(btn, order, k) {
  const eth = window.ethereum;
  if (!eth) return toast(esc(UI.noWallet), 6000);
  const box = btn.closest('.claim');
  try {
    btn.disabled = true;
    btn.textContent = UI.loading;
    const [to] = await eth.request({ method: 'eth_requestAccounts' });
    const v = await post('/api/nft/voucher', { order, k, item: Number(box.dataset.item), unit: Number(box.dataset.unit), to });
    if (!v.ok) throw new Error(v.error);
    try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: v.chainHex }] }); } catch (e) {
      if (e.code !== 4902) throw e;
      await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: v.chainHex, chainName: v.chainName, rpcUrls: [v.rpc], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, blockExplorerUrls: [v.explorer] }] });
    }
    const hash = await eth.request({ method: 'eth_sendTransaction', params: [{ from: to, to: v.contract, data: v.data }] });
    btn.textContent = UI.claimSent;
    for (let i = 0; i < 60; i += 1) {
      await new Promise((r) => setTimeout(r, 3000));
      const rc = await eth.request({ method: 'eth_getTransactionReceipt', params: [hash] }).catch(() => null);
      if (rc) {
        if (rc.status !== '0x1') throw new Error('reverted');
        btn.textContent = UI.claimed;
        toast(`<a href="${esc(v.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">${esc(UI.claimed)} ↗</a>`, 8000);
        return undefined;
      }
    }
  } catch (e) {
    btn.disabled = false;
    btn.textContent = UI.claim;
    toast(`${esc(UI.claimFail)}${e?.message ? ` (${esc(String(e.message).slice(0, 80))})` : ''}`, 6000);
  }
  return undefined;
}

// ---------- chat: customer service (tracking like a marketplace) + advisor ----------
const C = {
  de: { title: 'Rubiy Kundenservice', hello: 'Hallo! Ich bin der Rubiy-Assistent. Wobei darf ich helfen?', ph: 'Ihre Frage …', send: 'Senden', close: 'Schließen',
    chips: [['track', 'Bestellung verfolgen'], ['advise', 'Welches Bild passt zu mir?'], ['versand', 'Versand & Lieferzeit'], ['widerruf', 'Rückgabe & Widerruf'], ['leinwand', 'Leinwand & Material'], ['zahlung', 'Zahlung'], ['nft', 'NFT-Edition'], ['kontakt', 'Kontakt']],
    askOrder: 'Wie lautet Ihre Bestellnummer? (z. B. RB-261221-ABC234)', askEmail: 'Und die E-Mail-Adresse Ihres PayPal-Kontos?', badOrder: 'Das sieht nicht wie eine Bestellnummer aus – sie beginnt mit „RB-“.',
    mine: 'Ihre Bestellungen auf diesem Gerät:', other: 'Andere Bestellung', open: 'Bestellung öffnen', eta: 'Voraussichtliche Zustellung', track: 'Sendung verfolgen', copy: 'Kopieren',
    noTrack: 'Sobald das Paket unterwegs ist, erscheinen hier Versanddienst und Sendungsnummer.', hint: 'Unsicher, welches Bild passt? Ich berate Sie gern.', more: 'Weitere Themen',
    q1: 'Wofür suchen Sie etwas?', p: { living: 'Wohnzimmer', bed: 'Schlafzimmer', office: 'Büro & Arbeitszimmer', gift: 'Ein Geschenk', wear: 'Zum Tragen & Benutzen' },
    q2: 'Welche Stimmung mögen Sie?', m: { classic: 'Klassisch & edel', light: 'Hell & lichtdurchflutet', modern: 'Modern & kräftig', calm: 'Ruhig & natürlich', fun: 'Heiter & verspielt', dream: 'Träumerisch & fantastisch' },
    q3: 'Wie breit ist das Möbel unter dem Bild?', s: { s: 'unter 1 m', m: '1 – 1,8 m', l: 'über 1,8 m' }, q3w: 'Was möchten Sie gestalten?',
    q4: 'Welches Budget pro Stück?', b: { low: 'bis 60 €', mid: '60 – 150 €', high: 'über 150 €', any: 'Egal – das Schönste' },
    result: 'Meine Empfehlung: {line}. Diese Werke passen zu Ihnen:', again: 'Noch einmal beraten', nf: 'Keine Bestellung gefunden. Bitte Nummer und E-Mail prüfen.', err: 'Gerade keine Verbindung – bitte gleich noch einmal versuchen.',
    found: 'Dazu habe ich passende Werke gefunden:' },
  en: { title: 'Rubiy customer service', hello: 'Hello! I am the Rubiy assistant. How can I help?', ph: 'Your question …', send: 'Send', close: 'Close',
    chips: [['track', 'Track my order'], ['advise', 'Which picture suits me?'], ['versand', 'Shipping & delivery'], ['widerruf', 'Returns & withdrawal'], ['leinwand', 'Canvas & material'], ['zahlung', 'Payment'], ['nft', 'NFT edition'], ['kontakt', 'Contact']],
    askOrder: 'What is your order number? (e.g. RB-261221-ABC234)', askEmail: 'And the e-mail address of your PayPal account?', badOrder: 'That does not look like an order number – it starts with “RB-”.',
    mine: 'Your orders on this device:', other: 'Another order', open: 'Open order', eta: 'Estimated delivery', track: 'Track parcel', copy: 'Copy',
    noTrack: 'As soon as the parcel is on its way, the carrier and tracking number appear here.', hint: 'Not sure which picture fits? I am happy to advise.', more: 'More topics',
    q1: 'What are you looking for?', p: { living: 'Living room', bed: 'Bedroom', office: 'Office & study', gift: 'A gift', wear: 'Something to wear & use' },
    q2: 'Which mood do you like?', m: { classic: 'Classic & noble', light: 'Bright & full of light', modern: 'Modern & bold', calm: 'Calm & natural', fun: 'Cheerful & playful', dream: 'Dreamy & fantastic' },
    q3: 'How wide is the furniture below the picture?', s: { s: 'under 1 m', m: '1 – 1.8 m', l: 'over 1.8 m' }, q3w: 'What would you like to design?',
    q4: 'Budget per piece?', b: { low: 'up to €60', mid: '€60 – 150', high: 'over €150', any: 'Any – the finest' },
    result: 'My recommendation: {line}. These works suit you:', again: 'Advise me again', nf: 'No order found. Please check the number and e-mail.', err: 'No connection right now – please try again in a moment.',
    found: 'I found matching works:' },
  fr: { title: 'Service client Rubiy', hello: 'Bonjour ! Je suis l’assistant Rubiy. Comment puis-je vous aider ?', ph: 'Votre question …', send: 'Envoyer', close: 'Fermer',
    chips: [['track', 'Suivre ma commande'], ['advise', 'Quelle œuvre me va ?'], ['versand', 'Livraison & délais'], ['widerruf', 'Retours & rétractation'], ['leinwand', 'Toile & matériaux'], ['zahlung', 'Paiement'], ['nft', 'Édition NFT'], ['kontakt', 'Contact']],
    askOrder: 'Quel est votre numéro de commande ? (p. ex. RB-261221-ABC234)', askEmail: 'Et l’adresse e-mail de votre compte PayPal ?', badOrder: 'Cela ne ressemble pas à un numéro de commande – il commence par « RB- ».',
    mine: 'Vos commandes sur cet appareil :', other: 'Autre commande', open: 'Ouvrir la commande', eta: 'Livraison estimée', track: 'Suivre le colis', copy: 'Copier',
    noTrack: 'Dès que le colis est en route, le transporteur et le numéro de suivi apparaissent ici.', hint: 'Vous hésitez ? Je vous conseille volontiers.', more: 'Autres sujets',
    q1: 'Que cherchez-vous ?', p: { living: 'Salon', bed: 'Chambre', office: 'Bureau', gift: 'Un cadeau', wear: 'À porter & à utiliser' },
    q2: 'Quelle ambiance aimez-vous ?', m: { classic: 'Classique & noble', light: 'Lumineux', modern: 'Moderne & fort', calm: 'Calme & naturel', fun: 'Joyeux & ludique', dream: 'Rêveur & fantastique' },
    q3: 'Quelle est la largeur du meuble sous l’image ?', s: { s: 'moins d’1 m', m: '1 – 1,8 m', l: 'plus d’1,8 m' }, q3w: 'Que souhaitez-vous créer ?',
    q4: 'Quel budget par pièce ?', b: { low: 'jusqu’à 60 €', mid: '60 – 150 €', high: 'plus de 150 €', any: 'Peu importe – le plus beau' },
    result: 'Ma recommandation : {line}. Ces œuvres vous correspondent :', again: 'Me conseiller à nouveau', nf: 'Aucune commande trouvée. Vérifiez le numéro et l’e-mail.', err: 'Pas de connexion pour le moment – réessayez dans un instant.',
    found: 'J’ai trouvé des œuvres qui correspondent :' },
}[lang];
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
        say(`${esc(t(C.result, { line: line?.name || '' }))}<div class="chat-works">${picks.map((w) => `<a href="${P}/werk/${esc(w.id)}?linie=${esc(line?.key || '')}#kaufen"><img src="${CDN}/t/${esc(w.id)}.webp" alt="" loading="lazy"><span>${esc(w.t)}</span></a>`).join('')}</div>`);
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
      say(`${esc(C.found)}<div class="chat-works">${works.map((w) => `<a href="${P}/werk/${esc(w.id)}"><img src="${CDN}/t/${esc(w.id)}.webp" alt="" loading="lazy"><span>${esc(w.t)}</span></a>`).join('')}</div>`);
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

intro();
chrome();
configurator();
cartPage();
forms();
chatUi();
