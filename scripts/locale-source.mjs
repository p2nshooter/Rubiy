// Writes src/locales/_source.en.json: every English text of rubiy.de that a hand-written locale file (src/locales/<lang>.js)
// may translate, in the exact shape the site reads. Translators keep keys, array lengths, HTML tags and {placeholders}.
// Run after changing English texts: node scripts/locale-source.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { T } from '../src/i18n.js';
import { GALLERIES } from '../src/galleries.js';
import { GROUPS, LINES } from '../src/lines.js';
import { HOW } from '../src/content.js';
import { SORRY } from '../src/chat.js';
import { TX } from '../src/member.js';

const plain = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'function' ? undefined : v)));
const t = plain(T.en);
delete t.htmlLang; delete t.native;
t.productionDays = 'about {d} working days to make, then shipping';

// Page bodies are written as template literals in src/content.js; their English text becomes a {placeholder} template.
const content = readFileSync(new URL('../src/content.js', import.meta.url), 'utf8');
function enBlock(fn, swaps) {
  const i = content.indexOf(`export function ${fn}(`);
  const j = content.indexOf('    en: `', i);
  const k = content.indexOf('`,\n    fr: `', j);
  let s = content.slice(j + '    en: `'.length, k);
  for (const [a, b] of swaps) s = s.split(a).join(b);
  if (/\$\{/.test(s)) throw new Error(`${fn}: unreplaced expression in ${s.match(/\$\{[^}]*\}/)[0]}`);
  return s;
}
const pages = {
  about: enBlock('aboutPage', [["${n || 'a hundred'}", '{n}'], ['${pre(lang)}', '{p}'], ['${halls}', '{halls}']]),
  nft: enBlock('nftPage', []),
  versand: enBlock('versandPage', [['${esc(cc)}', '{cc}']]),
};
const wi = content.indexOf('export function withdrawPage(');
const wEn = content.slice(content.indexOf('    en: {', wi) + '    en: '.length, content.indexOf('},\n    fr: {', wi) + 1);
const withdrawForm = Function(`return (${wEn});`)();

const WORD_KEYS = ['black', 'white', 'natural', 'walnut', 'espresso', 'gold', 'silver', 'navy', 'ash', 'sport grey', 'sand', 'dark heather', 'matte', 'glossy', 'black base', 'white base'];
const src = {
  t,
  galleries: Object.fromEntries(GALLERIES.map((g) => [g.slug, [g.name.en, g.line.en]])),
  groups: Object.fromEntries(Object.entries(GROUPS).map(([k, g]) => [k, g.en])),
  lines: Object.fromEntries(LINES.map((l) => [l.key, l.name.en])),
  words: Object.fromEntries(WORD_KEYS.map((w) => [w, w.replace(/\b\w/g, (c) => c.toUpperCase())])),
  how: plain(HOW.en),
  pages,
  withdrawForm,
  sorry: SORRY.en,
  account: plain(TX.en),
};
writeFileSync(new URL('../src/locales/_source.en.json', import.meta.url), `${JSON.stringify(src, null, 2)}\n`);
const count = (o) => (typeof o === 'string' ? 1 : Object.values(o).reduce((n, v) => n + count(v), 0));
console.log(`src/locales/_source.en.json: ${count(src)} texts`);
