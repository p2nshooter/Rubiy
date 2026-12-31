// /admin/email: the owner adds, changes and removes the shop's e-mail addresses (src/mails.js).
import { esc } from './util.js';
import { getJSON } from './store.js';
import { USES, loadMails, mailFor } from './mails.js';

const WORDS = {
  id: { title: 'Email', note: 'Alamat email rubiy.de dan dipakai untuk apa. Satu fungsi dipegang satu alamat.', address: 'Alamat email', use: 'Dipakai untuk', contact: 'Kontak pelanggan', seller: 'Penjual di faktur', partner: 'Program mitra', none: 'Disimpan saja', add: 'Tambah alamat', save: 'Simpan', del: 'Hapus', sure: 'Hapus {a}?', saved: 'Tersimpan.', invalid: 'Alamat email tidak sah.', dup: 'Alamat itu sudah ada.', gone: 'Alamat itu sudah tidak ada. Muat ulang halaman.', imp: 'Formulir Impressum berisi {a}, jadi pelanggan melihat alamat itu, bukan kontak di sini.', open: 'Buka Impressum' },
  en: { title: 'E-mail', note: 'The addresses of rubiy.de and what each is for. One job is held by one address.', address: 'E-mail address', use: 'Used for', contact: 'Customer contact', seller: 'Seller on invoices', partner: 'Partner programme', none: 'Kept on file', add: 'Add address', save: 'Save', del: 'Delete', sure: 'Delete {a}?', saved: 'Saved.', invalid: 'That e-mail address is not valid.', dup: 'That address is already listed.', gone: 'That address is gone. Reload the page.', imp: 'The legal notice form says {a}, so customers see that address instead of the contact set here.', open: 'Open legal notice' },
  de: { title: 'E-Mail', note: 'Die Adressen von rubiy.de und wofür sie gelten. Jede Aufgabe hat genau eine Adresse.', address: 'E-Mail-Adresse', use: 'Verwendung', contact: 'Kundenkontakt', seller: 'Verkäufer auf Rechnungen', partner: 'Partnerprogramm', none: 'Nur abgelegt', add: 'Adresse hinzufügen', save: 'Speichern', del: 'Löschen', sure: '{a} löschen?', saved: 'Gespeichert.', invalid: 'Diese E-Mail-Adresse ist ungültig.', dup: 'Diese Adresse steht schon in der Liste.', gone: 'Diese Adresse gibt es nicht mehr. Bitte Seite neu laden.', imp: 'Im Impressum-Formular steht {a}; Kunden sehen diese Adresse statt des Kontakts hier.', open: 'Impressum öffnen' },
};
const words = (lang) => WORDS[lang] || WORDS.en;
export const mailWord = (lang) => words(lang).title;

export async function mailsPage(env, lang, { saved = false, error = '' } = {}) {
  const w = words(lang);
  const [list, imp] = await Promise.all([loadMails(env), getJSON(env.DATA, 'config/impressum.json')]);
  const field = (address, use) => `<div class="fields"><label class="field"><span>${esc(w.address)}</span><input type="email" name="address" value="${esc(address)}" maxlength="120" required></label>
<label class="field"><span>${esc(w.use)}</span><select name="use">${USES.map((u) => `<option value="${u}"${u === use ? ' selected' : ''}>${esc(w[u])}</option>`).join('')}</select></label></div>`;
  const form = '<form class="admin-card" method="post" action="/admin/email">';
  const note = error ? `<p class="warn" role="alert">${esc(w[error] || w.invalid)}</p>` : saved ? `<p class="admin-notice" role="status">${esc(w.saved)}</p>` : '';
  const other = imp?.email && imp.email.toLowerCase() !== mailFor(list, 'contact') ? `<p class="warn">${esc(w.imp.replace('{a}', imp.email))} <a href="/admin#impressum">${esc(w.open)}</a></p>` : '';
  return `${note}<p class="small muted">${esc(w.note)}</p>${other}
${list.map((m) => `${form}<input type="hidden" name="id" value="${esc(m.id)}">${field(m.address, m.use)}
<button class="btn gold" name="action" value="save">${esc(w.save)}</button> <button class="btn ghost" name="action" value="delete" formnovalidate data-confirm="${esc(w.sure.replace('{a}', m.address))}">${esc(w.del)}</button></form>`).join('')}
${form}<h2>${esc(w.add)}</h2>${field('', 'none')}<button class="btn gold" name="action" value="add">${esc(w.add)}</button></form>`;
}
