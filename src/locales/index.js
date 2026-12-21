// All hand-written locale files. Each file has the shape of src/locales/_source.en.json (generated from the English
// texts by scripts/locale-source.mjs); work titles and stories live in src/locales/works/<lang>.js.
import id from './id.js';
import ar from './ar.js';
import hi from './hi.js';
import ja from './ja.js';
import zh from './zh.js';
import ko from './ko.js';
import es from './es.js';
import pt from './pt.js';
import wde from './works/de.js';
import wen from './works/en.js';
import wfr from './works/fr.js';
import wid from './works/id.js';
import war from './works/ar.js';
import whi from './works/hi.js';
import wja from './works/ja.js';
import wzh from './works/zh.js';
import wko from './works/ko.js';
import wes from './works/es.js';
import wpt from './works/pt.js';

export const LOC = { id, ar, hi, ja, zh, ko, es, pt };
export const WORKS = { de: wde, en: wen, fr: wfr, id: wid, ar: war, hi: whi, ja: wja, zh: wzh, ko: wko, es: wes, pt: wpt };

const plain = (v) => v && typeof v === 'object' && !Array.isArray(v) && typeof v !== 'function';
// English base, overlaid by the locale; arrays and strings are taken whole from the locale when present.
export function merge(base, over) {
  if (!plain(base) || !plain(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = plain(base[k]) ? merge(base[k], v) : v;
  return out;
}
