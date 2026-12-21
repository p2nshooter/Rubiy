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
document.querySelector('[data-konto-logout]')?.addEventListener('click', async () => { await post('/api/konto/logout'); location.reload(); });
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
