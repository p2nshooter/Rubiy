// The fields every new partner fills in, for the affiliate application (/partner) and the brand shop's (/partner/white-label), and
// the script and style both pages share. V changes with every change of public/partner.js or public/partner.css.
import { esc } from './util.js';
import { countries } from './countries.js';
import { pt } from './partner-text.js';

const V = '20261229b';
export const SCRIPT = `<script type="module" src="/partner.js?v=${V}"></script>`;
export const STYLE = `<link rel="stylesheet" href="/partner.css?v=${V}">`;
const landOptions = (lang, cur) => countries(lang).map(([c, n]) => `<option value="${c}"${c === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');

export function applyFields(lang, request, { about = '', code = true } = {}) {
  const f = pt(lang).f, cc = String(request.cf?.country || request.headers.get('cf-ipcountry') || '').toUpperCase();
  const field = (name, label, attrs = '', hint = '') => `<label class="field"><span>${esc(label)}${hint ? ` <small>(${esc(hint)})</small>` : ''}</span><input name="${name}" ${attrs}></label>`;
  return `<div class="fields">${field('name', f.name, 'required maxlength="100" autocomplete="name"')}${field('company', f.company, 'maxlength="120" autocomplete="organization"', f.optional)}
<label class="field"><span>${esc(f.country)}</span><select name="country" required autocomplete="country">${cc ? '' : '<option value=""></option>'}${landOptions(lang, cc)}</select></label>${field('web', f.web, 'maxlength="200" inputmode="url" autocomplete="url"', f.optional)}</div>
<label class="field"><span>${esc(about || f.about)}</span><textarea name="about" rows="4" required maxlength="1200"></textarea></label>
<div class="fields">${field('paypal', f.paypal, 'type="email" required maxlength="160" autocomplete="off"')}${code ? field('code', f.code, 'pattern="[A-Za-z0-9]{4,16}" maxlength="16" autocomplete="off" autocapitalize="characters"', `${f.optional}, ${f.codeHint}`) : ''}
${field('email', f.email, 'type="email" required maxlength="160" autocomplete="username"')}${field('pw', f.pw, 'type="password" required minlength="10" maxlength="200" autocomplete="new-password"', f.pwHint)}</div>`;
}
