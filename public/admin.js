// Rubiy admin: show/hide password, confirm dangerous buttons, CSV export link keeps the current filters.
document.querySelectorAll('[data-eye]').forEach((b) => {
  b.addEventListener('click', () => {
    const i = b.parentElement.querySelector('input');
    const show = i.type === 'password';
    i.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
    b.textContent = show ? (b.dataset.hide || 'Hide') : (b.dataset.show || 'Show');
    i.focus();
  });
});
document.querySelectorAll('[data-confirm]').forEach((el) => el.addEventListener('click', (e) => { if (!confirm(el.dataset.confirm)) e.preventDefault(); }));
document.querySelectorAll('form[data-autosubmit] select, form[data-autosubmit] input[type=date]').forEach((el) => el.addEventListener('change', () => el.form.submit()));
// Control panel: one section of /admin at a time, chosen in the left menu (#hash); without script every section shows.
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
// Price factor: the slider and the number field move together.
document.querySelectorAll('[data-sync]').forEach((el) => el.addEventListener('input', () => {
  document.querySelectorAll(`[data-sync="${el.dataset.sync}"]`).forEach((x) => { if (x !== el) x.value = el.value; });
}));
// Orders: search and status filter, in the page (no reload).
document.querySelectorAll('[data-filter]').forEach((bar) => {
  const table = document.querySelector(`[data-filter-table="${bar.dataset.filter}"]`);
  if (!table) return;
  const q = bar.querySelector('[data-filter-q]');
  const st = bar.querySelector('[data-filter-status]');
  const none = bar.parentElement.querySelector('[data-filter-none]');
  const run = () => {
    const words = (q.value || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    table.querySelectorAll('tbody tr[data-status]').forEach((tr) => {
      const ok = (!st.value || tr.dataset.status === st.value) && words.every((w) => tr.dataset.text.includes(w));
      tr.hidden = !ok;
      if (ok) shown += 1;
    });
    if (none) none.hidden = shown > 0;
  };
  q.addEventListener('input', run);
  st.addEventListener('change', run);
});
// eBay ads go online a few at a time; after one press the page goes on by itself until the ready ones are done.
const ebGo = document.querySelector('form[data-eb-go]');
if (ebGo) {
  const n = document.createElement('input');
  n.type = 'hidden'; n.name = 'sudah'; n.value = new URLSearchParams(location.search).get('n') || '0';
  ebGo.append(n);
  setTimeout(() => ebGo.submit(), 900);
}
