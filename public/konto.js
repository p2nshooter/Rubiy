// Rubiy – "Mein Konto": sign-in with order number + e-mail, complaint form, basket mirror, sign-out.
const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(b || {}) }).then(async (r) => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
const form = document.querySelector('[data-konto-login]');
if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('[data-konto-msg]');
    const btn = form.querySelector('button');
    btn.disabled = true;
    const r = await post('/api/konto/login', { id: form.id.value.trim().toUpperCase(), email: form.email.value.trim() });
    btn.disabled = false;
    if (r.ok) { location.reload(); return; }
    msg.textContent = r.status === 404 ? form.dataset.msgWrong : form.dataset.msgError;
  });
}
document.querySelectorAll('[data-complaint]').forEach((f) => f.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = f.querySelector('[data-complaint-msg]');
  const btn = f.querySelector('button');
  btn.disabled = true;
  const r = await post('/api/reklamation', { id: f.dataset.id, kind: f.kind.value, text: f.text.value });
  msg.textContent = r.ok ? f.dataset.sent : r.status === 409 ? f.dataset.dup : f.dataset.error;
  msg.className = r.ok ? 'okay small' : 'bad small';
  if (r.ok) f.querySelectorAll('select, textarea, button').forEach((x) => { x.disabled = true; }); else btn.disabled = false;
}));
document.querySelectorAll('[data-konto-logout], a[href="#abmelden"]').forEach((b) => b.addEventListener('click', async (e) => { e.preventDefault(); await post('/api/konto/logout'); location.href = location.pathname; }));
// Control panel: one section at a time (left menu, #hash), language menu at the top right.
const secs = [...document.querySelectorAll('[data-cp-section]')];
if (secs.length) {
  const title = document.querySelector('[data-cp-title]');
  const show = () => {
    const cur = secs.find((s) => `#${s.id}` === location.hash) || secs[0];
    secs.forEach((s) => { s.hidden = s !== cur; });
    document.querySelectorAll('.cp-nav a[data-cp-link]').forEach((a) => a.classList.toggle('on', a.hash === `#${cur.id}`));
    if (title && cur.dataset.title) title.textContent = cur.dataset.title;
    const m = document.getElementById('cp-menu');
    if (m) m.checked = false;
  };
  addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
  show();
}
document.querySelector('[data-cp-lang]')?.addEventListener('change', (e) => { location.href = e.target.value; });
// Mirror the browser basket to the account, or restore it on a new device.
if (document.querySelector('[data-konto-basket][data-signed-in]')) {
  let local = [];
  try { local = JSON.parse(localStorage.getItem('rubiy-cart') || '[]'); } catch { local = []; }
  (async () => {
    if (local.length) await post('/api/konto/warenkorb', { cart: local });
    else {
      const r = await post('/api/konto/warenkorb', {});
      if (r.ok && r.cart?.length) { try { localStorage.setItem('rubiy-cart', JSON.stringify(r.cart)); } catch { /* */ } }
    }
  })();
}
// Wallet: sign in with it, or link it to the account. The wallet signs a short text from the Worker (personal_sign) –
// free, no transaction, nothing leaves the wallet but the signature.
const hexOf = (s) => `0x${[...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
document.querySelectorAll('[data-wallet-sign]').forEach((btn) => btn.addEventListener('click', async () => {
  const msg = btn.parentElement.querySelector('[data-wallet-msg]');
  const say = (text) => { if (msg) { msg.textContent = text || ''; msg.className = 'bad small'; } };
  const eth = window.ethereum;
  if (!eth) { say(btn.dataset.noWallet); return; }
  btn.disabled = true;
  try {
    const [address] = await eth.request({ method: 'eth_requestAccounts' });
    const c = await post('/api/konto/dompet/pesan', { address, link: btn.dataset.link === '1', lang: btn.dataset.lang });
    if (!c.message) throw new Error('nonce');
    const signature = await eth.request({ method: 'personal_sign', params: [hexOf(c.message), address] });
    const r = await post('/api/konto/dompet', { message: c.message, exp: c.exp, token: c.token, signature });
    if (r.ok) { location.reload(); return; }
    say(r.status === 409 ? btn.dataset.taken : btn.dataset.fail);
  } catch {
    say(btn.dataset.fail);
  }
  btn.disabled = false;
}));
// The free canvas: the address entered here is where the canvas is sent; tracking appears here once it ships.
document.querySelectorAll('[data-canvas-claim]').forEach((f) => f.addEventListener('submit', async (e) => {
  e.preventDefault();
  let t = {};
  try { t = JSON.parse(f.dataset.t || '{}'); } catch { t = {}; }
  const msg = f.querySelector('[data-canvas-msg]');
  const btn = f.querySelector('button');
  btn.disabled = true;
  const r = await post('/api/konto/kanvas', { ...Object.fromEntries(new FormData(f)), work: f.dataset.work, lang: f.dataset.lang });
  msg.textContent = r.ok ? t.done : (t[r.error] || t.fail || '');
  msg.className = r.ok ? 'okay small' : 'bad small';
  if (r.ok) setTimeout(() => location.reload(), 1500); else btn.disabled = false;
}));
// The three countries whose print orders need a state: the region field becomes required.
document.querySelectorAll('select[data-states]').forEach((sel) => {
  const region = sel.form?.elements.region;
  const need = () => { if (region) region.required = sel.dataset.states.split(' ').includes(sel.value); };
  sel.addEventListener('change', need); need();
});
// Another canvas: the picture on the wall changes with it (centimetres, src/nft-pages.js canvasScene).
document.querySelectorAll('[data-canvas-size]').forEach((sel) => sel.addEventListener('change', () => {
  const svg = sel.closest('details')?.querySelector('.canvas-scene');
  const [w, h] = String(sel.selectedOptions[0]?.dataset.cm || '').split(',').map(Number);
  if (!svg || !w || !h) return;
  const x = Number(svg.dataset.cx) - w / 2, y = Number(svg.dataset.by) - h;
  for (const [el, d] of [[svg.querySelector('image'), 0], [svg.querySelector('.shade'), 3]]) {
    for (const [k, v] of Object.entries({ x: x + (d ? 2 : 0), y: y + d, width: w, height: h })) el.setAttribute(k, v);
  }
}));
