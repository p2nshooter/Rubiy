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
