// The languages of rubiy.de. German lives at the root, every other language under /<code>/.
// de, en and fr are written in the modules themselves; the others come from hand-written files in src/locales/
// (translated by hand, never by a machine at run time). A key a locale file leaves out falls back to English.
export const BASE = ['de', 'en', 'fr'];
export const EXTRA = ['id', 'ar', 'hi', 'ja', 'zh', 'ko', 'es', 'pt'];
export const LANGS = [...BASE, ...EXTRA];

// native: name in the switcher · html: <html lang> and hreflang · intl: locale for numbers and dates ·
// pp: PayPal locale (only where PayPal documents one) · dir: writing direction
export const META = {
  de: { native: 'Deutsch', html: 'de', intl: 'de-DE', pp: 'de_DE' },
  en: { native: 'English', html: 'en', intl: 'en-IE', pp: 'en_GB' },
  fr: { native: 'Français', html: 'fr', intl: 'fr-FR', pp: 'fr_FR' },
  id: { native: 'Bahasa Indonesia', html: 'id', intl: 'id-ID', pp: 'id_ID' },
  ar: { native: 'العربية', html: 'ar', intl: 'ar', pp: 'en_GB', dir: 'rtl' },
  hi: { native: 'हिन्दी', html: 'hi', intl: 'hi-IN', pp: 'en_GB' },
  ja: { native: '日本語', html: 'ja', intl: 'ja-JP', pp: 'ja_JP' },
  zh: { native: '简体中文', html: 'zh-Hans', intl: 'zh-CN', pp: 'zh_CN' },
  ko: { native: '한국어', html: 'ko', intl: 'ko-KR', pp: 'ko_KR' },
  es: { native: 'Español', html: 'es', intl: 'es-ES', pp: 'es_ES' },
  pt: { native: 'Português', html: 'pt', intl: 'pt-PT', pp: 'pt_PT' },
};
export const dirOf = (lang) => META[lang]?.dir || 'ltr';

// Default language by the visitor's country (Cloudflare's IP country). A country whose language is not offered gets
// its second official language where we have it (Belgium → French, Switzerland → German, Canada → English …),
// otherwise English.
const BY_COUNTRY = {
  de: 'DE AT CH LI',
  fr: 'FR BE LU MC SN CI CM ML BF NE TD GA CG CD BJ TG GN MG HT',
  id: 'ID',
  ar: 'SA AE EG QA KW BH OM JO LB IQ SY YE MA DZ TN LY SD PS MR SO DJ KM',
  hi: 'IN',
  ja: 'JP',
  zh: 'CN TW HK MO',
  ko: 'KR',
  es: 'ES MX AR CO CL PE VE EC GT CU BO DO HN PY SV NI CR PA UY PR GQ AD',
  pt: 'PT BR AO MZ CV GW ST TL',
};
const COUNTRY_LANG = Object.fromEntries(Object.entries(BY_COUNTRY).flatMap(([l, cs]) => cs.split(' ').map((c) => [c, l])));
export const langForCountry = (cc) => COUNTRY_LANG[String(cc || '').toUpperCase()] || 'en';

export const pick = (obj, lang) => obj?.[lang] ?? obj?.en;
export const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
