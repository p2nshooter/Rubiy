// Rubiy – partner programme: application, sign-in, the partner's area (sections, links, profile, password).
// The password never leaves the browser: it is turned into a key here (PBKDF2) and only that key is sent.
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(b || {}) }).then(async (r) => ({ status: r.status, ...(await r.json().catch(() => ({}))) })).catch(() => ({ error: 'SERVER' }));
const enc = new TextEncoder();
async function keyOf(email, password) {
  const k = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 310_000, salt: enc.encode(`rubiy-partner|${email.trim().toLowerCase()}`) }, k, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const on = (sel, fn) => $$(sel).forEach((f) => f.addEventListener('submit', async (e) => {
  e.preventDefault();
  let t = {};
  try { t = JSON.parse(f.dataset.e || '{}'); } catch { t = {}; }
  const msg = f.querySelector('[data-msg]'), btn = f.querySelector('button:not([data-copy])');
  const say = (text, ok = false) => { msg.textContent = text || ''; msg.className = `${ok ? 'okay' : 'bad'} small`; };
  say('');
  btn.disabled = true;
  try { await fn(f, (r, extra = {}) => { if (r.ok) return true; say(extra[r.error] || t[r.error] || t.SERVER); return false; }, say); } catch { say(t.SERVER); }
  btn.disabled = false;
}));
const val = (f, k) => String(f.elements[k]?.value || '').trim();

on('[data-partner-apply]', async (f, ok) => {
  const email = val(f, 'email'), pw = f.elements.pw.value;
  if (pw.length < 10) { ok({ error: 'PW' }); return; }
  const r = await post('/api/partner/daftar', {
    ...Object.fromEntries(['name', 'company', 'country', 'web', 'about', 'paypal', 'code', 'fax'].map((k) => [k, val(f, k)])),
    email, key: await keyOf(email, pw), agree: f.elements.agree.checked, lang: f.dataset.lang,
  });
  if (ok(r)) location.href = f.dataset.to;
});

// ---------- a partner's own shop (white label): application, fee, look, prices ----------
on('[data-shop-apply]', async (f, ok) => {
  const known = f.dataset.known === '1', email = val(f, 'email'), pw = f.elements.pw?.value || '';
  if (!known && pw.length < 10) { ok({ error: 'PW' }); return; }
  const r = await post('/api/partner/toko/daftar', {
    ...Object.fromEntries(['brand', 'slug', 'street', 'zip', 'city', 'vat', 'name', 'company', 'country', 'web', 'about', 'paypal', 'fax'].map((k) => [k, val(f, k)])),
    pkg: f.elements.pkg.value, ...(known ? {} : { email, key: await keyOf(email, pw) }), agree: f.elements.agree.checked, lang: f.dataset.lang,
  });
  if (ok(r)) location.href = f.dataset.to;
});
$$('[data-pick]').forEach((a) => a.addEventListener('click', () => { const r = document.querySelector(`[data-shop-apply] [value="${a.dataset.pick}"]`); if (r) r.checked = true; }));
$$('[data-shop-apply]').forEach((f) => {
  // a first idea for the address from the brand's name, until the person types their own
  let own = false;
  const slug = f.elements.slug, plain = (s) => s.normalize('NFKD').replace(/ß/g, 'ss').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30).replace(/^-|-$/g, '');
  slug.addEventListener('input', () => { own = true; slug.value = slug.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); });
  f.elements.brand.addEventListener('input', (e) => { if (!own) slug.value = plain(e.target.value); });
});
on('[data-shop-pay]', async (f, ok) => {
  const r = await post('/api/partner/toko/bayar', { lang: f.dataset.lang });
  if (ok(r) && /^https:\/\/www\.(sandbox\.)?paypal\.com\//.test(r.url)) location.href = r.url;
});
on('[data-shop-price]', async (f, ok) => {
  if (ok(await post('/api/partner/toko', { markup: Number(f.elements.markup.value), on: f.elements.on.checked }))) location.reload(); // the table shows the new prices and profits
});
on('[data-shop-look]', async (f, ok, say) => {
  const r = await post('/api/partner/toko', Object.fromEntries(['tagline', 'about', 'color', 'logo'].map((k) => [k, val(f, k)])));
  if (ok(r)) say(r.wait ? f.dataset.saved : f.dataset.same, true);
});
// The logo is made small here (at most 640 × 240, a transparent background stays) and sent as WebP or PNG.
async function small(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 640 / img.width, 240 / img.height), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const as = (t) => new Promise((r) => { c.toBlob(r, t, .92); }), webp = await as('image/webp');
  return webp?.type === 'image/webp' ? webp : as('image/png');
}
$$('[data-shop-look]').forEach((f) => {
  const pick = f.querySelector('[data-logo]'), view = f.querySelector('[data-logo-view]'), msg = f.querySelector('[data-msg]'), t = JSON.parse(f.dataset.e || '{}');
  pick.addEventListener('change', async () => {
    if (!pick.files[0]) return;
    msg.textContent = '';
    try {
      const blob = await small(pick.files[0]);
      const r = await fetch('/api/partner/toko/logo', { method: 'POST', headers: { 'content-type': blob.type }, credentials: 'same-origin', body: blob }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error);
      f.elements.logo.value = r.logo;
      view.querySelector('img').src = URL.createObjectURL(blob);
      view.hidden = false;
    } catch (e) { msg.className = 'bad small'; msg.textContent = t[e.message] || t.LOGO; }
  });
  f.querySelector('[data-logo-del]').addEventListener('click', () => { f.elements.logo.value = ''; pick.value = ''; view.hidden = true; });
});
if (new URLSearchParams(location.search).has('bayar')) history.replaceState(null, '', `${location.pathname}#toko`); // back from PayPal

on('[data-partner-login]', async (f, ok) => {
  const email = val(f, 'email');
  if (ok(await post('/api/partner/masuk', { email, key: await keyOf(email, f.elements.pw.value) }))) location.reload();
});
on('[data-partner-reset]', async (f, ok) => {
  const d = f.dataset;
  if (ok(await post('/api/partner/sandi', { p: d.p, e: d.exp, s: d.s, next: await keyOf(d.email, f.elements.next.value) }), { LINK: d.bad })) location.href = d.to;
});
on('[data-partner-password]', async (f, ok, say) => {
  const d = f.dataset;
  if (ok(await post('/api/partner/sandi', { key: await keyOf(d.email, f.elements.pw.value), next: await keyOf(d.email, f.elements.next.value) }))) { f.reset(); say(d.saved, true); }
});
const moved = (f) => val(f, 'paypal').toLowerCase() !== f.dataset.paypal;
on('[data-partner-profile]', async (f, ok, say) => {
  const key = moved(f) && f.elements.pw.value ? await keyOf(f.dataset.email, f.elements.pw.value) : '';
  const r = await post('/api/partner/profil', { ...Object.fromEntries(['name', 'company', 'web', 'paypal'].map((k) => [k, val(f, k)])), key });
  if (ok(r)) { f.dataset.paypal = val(f, 'paypal').toLowerCase(); f.elements.pw.value = ''; f.querySelector('[data-need-pw]').hidden = true; say(f.dataset.saved, true); }
});
$$('[data-partner-profile]').forEach((f) => f.elements.paypal.addEventListener('input', () => { f.querySelector('[data-need-pw]').hidden = !moved(f); }));
on('[data-partner-link]', async (f, ok, say) => {
  const out = f.querySelector('[data-out]'), site = new URL(f.dataset.site);
  let u;
  try { u = new URL(val(f, 'url'), site); } catch { u = null; }
  if (!u || u.host.replace(/^www\./, '') !== site.host || /^\/(admin|api|konto|partner)(\/|$)/.test(u.pathname)) { out.hidden = true; say(f.dataset.bad); return; }
  u.protocol = site.protocol; u.host = site.host; u.searchParams.set('ref', f.dataset.code);
  out.querySelector('input').value = u.href;
  out.querySelector('[data-copy]').dataset.copy = u.href;
  out.hidden = false;
});
$$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const label = b.dataset.label || (b.dataset.label = b.textContent);
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = b.dataset.done; setTimeout(() => { b.textContent = label; }, 1800); } catch { b.parentElement.querySelector('input')?.select(); }
}));
$$('a[href="#abmelden"]').forEach((a) => a.addEventListener('click', async (e) => { e.preventDefault(); await post('/api/partner/keluar'); location.href = location.pathname; }));
document.querySelector('[data-cp-lang]')?.addEventListener('change', (e) => { location.href = e.target.value; });
const secs = $$('[data-cp-section]');
if (secs.length) {
  const title = document.querySelector('[data-cp-title]');
  const show = () => {
    const cur = secs.find((s) => `#${s.id}` === location.hash) || secs[0];
    secs.forEach((s) => { s.hidden = s !== cur; });
    $$('.cp-nav a[data-cp-link]').forEach((a) => a.classList.toggle('on', a.hash === `#${cur.id}`));
    if (title && cur.dataset.title) title.textContent = cur.dataset.title;
    const m = document.getElementById('cp-menu');
    if (m) m.checked = false;
  };
  addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
  show();
}
