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
