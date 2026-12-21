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
