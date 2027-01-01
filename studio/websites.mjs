// Reads the facts of the owner's article websites into R2 rubiy-data/catalog/websites.json for the showcases (/admin/ebay,
// rubiy.de). Once a day, read only: the sites' own files (site.json, articles, tools) in their public repositories, and the
// live home page of each. A domain that does not show its own site (expired, parked) is marked `off` and never offered.
// Every site is tested like a visitor would use it (studio/uji-situs.mjs); only one without a fault may be sold (`test.ok`).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ready, r2GetJSON, r2PutJSON } from './cf.mjs';
import { testSite } from './uji-situs.mjs';

const REPOS = [['ulyah.com', 'sites'], ['th', 'artikel'], ['axto.us', 'sites']]; // repository, folder of the sites
// Sites with an engine of their own: what they are, in plain words (their own pages say the same). `app`: recommended price.
const OTHERS = {
  'oldco.in': { name: 'OldCo.in', lang: 'hi', expansion: 'The world of old Indian coins', tagline: 'History, honest values and grading of old Indian coins, in Hindi and English', description: 'OldCo.in explains old Indian coins to beginners and collectors: where they come from, how their condition is graded, what they are really worth and how to avoid fakes and false promises' },
  'profity.in': { name: 'Profity.in', lang: 'hi', expansion: 'Money matters, explained for India', tagline: 'Honest personal finance guides for India, in Hindi and English', description: 'Profity.in explains investing, saving, tax, insurance and digital money for readers in India, calmly and without promises of quick riches' },
  'xscan.es': { name: 'AI Content Analyzer', lang: 'id', app: 1490, expansion: 'AI writing detector and article grader', tagline: 'Detects AI writing in Indonesian and English and grades articles with jury rubrics', description: 'The analyzer shows the share of AI writing sentence by sentence, grades essays with ready-made rubrics, counts language mistakes, compares texts and prints a report with a QR code for checking it. A class or a contest can upload many texts at once and receives a ranking table' },
  'jenius.es': { name: 'jenius.es', lang: 'id', app: 2490, expansion: 'A free voiced reading library', tagline: 'Press Play once: the book is read aloud, the words light up and the pages turn by themselves', description: 'jenius.es is a reading library of openly licensed books for children, students, teachers and everyone else, sorted into reading lanes from first words to classics, with reading tools for home and school' },
  'luaja.com': { name: 'LUAJA', lang: 'id', app: 4900, expansion: 'Language course site for German, English and Japanese', tagline: 'Step-by-step courses, practice tests with answer keys, a reading library and a dictionary, with a member portal and payments', description: 'LUAJA teaches German, English and Japanese from zero: interactive lessons of ten steps each, hundreds of practice questions in the formats of Goethe, Cambridge, TOEFL, IELTS and JLPT with keys and explanations, a voiced reading library and a dictionary. The site is available in Indonesian, English and Japanese; the lessons are explained in Indonesian' },
};
// Not for sale for now (owner, 1 Jan 2027: „yg jgn d jual dulu axto.dev xaa.es yapida. Axto.io & axto.My.id“).
export const KEEP = ['axto.dev', 'xaa.es', 'yapida.sch.id', 'axto.io', 'axto.my.id'];
const WAIT = ['jai.lat', 'lie.skin']; // the owner's too, but the domains show someone else's page since December 2026
const sh = (cwd, ...a) => execFileSync('git', a, { cwd, maxBuffer: 1 << 28, encoding: 'utf8' });
const field = (md, k) => (md.match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1] || '').trim().replace(/^(["'])(.*)\1$/, '$2');
const topics = (list) => list.filter((c) => c?.name).map((c) => ({ name: String(c.name).replace(/^./, (x) => x.toUpperCase()), text: String(c.description || '') })).filter((c) => c.text);
const side = (s) => ({ expansion: s.expansion || '', tagline: s.tagline || '', description: s.description || '' });

// site.json + the list of files → the facts of one site. Exported for the test.
export function facts(s, files, tools = []) {
  const count = (p) => files.filter((f) => f.startsWith(p) && f.endsWith('.md')).length;
  const en = s.lang !== 'en' && s.en ? { ...side(s.en), topics: topics((s.categories || []).map((c) => s.en.categories?.[c.slug] || {})) } : null;
  return { domain: s.domain, name: s.name, lang: s.lang, engine: true, since: s.since || null, color: s.themeColor || null, n: count('content/articles/'), nEn: s.lang === 'en' ? 0 : count('content/en/articles/'), own: { ...side(s), topics: topics(s.categories || []) }, ...(en ? { en } : {}), tools };
}

function fromRepo(repo, dir) {
  const at = mkdtempSync(join(tmpdir(), 'situs-'));
  sh(tmpdir(), 'clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', `https://github.com/p2nshooter/${repo}.git`, at);
  sh(at, 'sparse-checkout', 'set', '--no-cone', `/${dir}/*/site.json`, `/${dir}/*/content/pages/`, `/${dir}/*/content/en/pages/`);
  sh(at, 'checkout', '-q');
  const all = sh(at, 'ls-tree', '-r', '--name-only', 'HEAD', `${dir}/`).split('\n');
  return readdirSync(join(at, dir)).filter((d) => existsSync(join(at, dir, d, 'site.json'))).map((d) => {
    const root = `${dir}/${d}/`, read = (p) => (existsSync(join(at, root, p)) ? readFileSync(join(at, root, p), 'utf8') : '');
    const files = all.filter((f) => f.startsWith(root)).map((f) => f.slice(root.length));
    const tools = files.filter((f) => /^content\/pages\/.+\.md$/.test(f)).map((f) => ({ f, md: read(f) })).filter((x) => field(x.md, 'tool'))
      .map(({ f, md }) => ({ own: field(md, 'title').split(/[:–|]/)[0].trim(), en: field(read(f.replace('content/', 'content/en/')), 'title').split(/[:–|]/)[0].trim() }));
    return facts(JSON.parse(read('site.json')), files, tools);
  });
}

// oldco.in and profity.in are built from their own code and keep no article files to count: their articles are the ones their
// sitemap lists, each with its Hindi and its English text. Read on every run, so a new article is counted by itself.
const BY_SITEMAP = ['oldco.in', 'profity.in'];
export const listed = (xml) => new Set(String(xml || '').match(/<loc>[^<]*\/articles\/[^<]+<\/loc>/g)).size;

async function look(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Rubiy-Studio)' }, redirect: 'follow', signal: AbortSignal.timeout(30_000) }).catch(() => null);
  return r?.ok ? { at: r.url, text: await r.text() } : null;
}
async function live(s) {
  const home = await look(`https://${s.domain}/`), map = await look(`https://${s.domain}/sitemap.xml`);
  const html = home?.text || '', title = html.match(/<title[^>]*>([^<]*)/i)?.[1] || '';
  const og = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1] || html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i)?.[1] || '';
  const mine = home && new URL(home.at).hostname.replace(/^www\./, '') === s.domain && (s.app || `${title} ${html.slice(0, 20000)}`.toLowerCase().includes(s.name.toLowerCase()));
  let img = null;
  try { img = og ? new URL(og, home.at).href : null; } catch { /* no picture */ }
  const posts = BY_SITEMAP.includes(s.domain) ? listed(map?.text) : 0;
  return { ...s, ...(posts ? { n: posts, nEn: posts } : {}), img: img?.startsWith('https://') ? img : null, pages: (map?.text.match(/<loc>/g) || []).length, ...(mine ? {} : { off: true }) };
}

// A full test every week, and again after six hours when something was wrong. Each run has so many minutes; the rest waits for the
// next hour. What was known about a site stays until its next test.
export const due = (t, now = Date.now()) => !t || now - Date.parse(t.at) > (t.ok ? 7 * 86_400_000 : 6 * 3_600_000);
async function test(sites, old, minutes) {
  const start = Date.now(), before = new Map((old?.sites || []).map((s) => [s.domain, s.test]));
  for (const s of sites) s.test = before.get(s.domain) || null;
  const list = sites.filter((s) => !s.off && due(s.test)).sort((a, b) => Number(Boolean(a.test)) - Number(Boolean(b.test)));
  for (const s of list) {
    if (Date.now() - start > minutes * 60_000) { console.log('time is up, the other tests follow next hour'); break; }
    s.test = await testSite(s.domain, { app: Boolean(s.app) });
    console.log(`  test ${s.domain}: ${s.test.ok ? 'passed' : `${s.test.n} faults`} · ${s.test.tested} pages, ${s.test.links} links, ${s.test.images} pictures`);
    for (const b of s.test.bad.slice(0, 4)) console.log(`     ${b.what}: ${b.url}`);
  }
}

async function main() {
  const list = REPOS.flatMap(([r, d]) => { try { return fromRepo(r, d); } catch (e) { console.log(`${r}: not read (${String(e.message).split('\n')[0].slice(0, 80)})`); return []; } });
  for (const [domain, o] of Object.entries(OTHERS)) { const { name, lang, app, ...text } = o; list.push({ domain, name, lang, ...(app ? { app } : {}), n: 0, nEn: 0, own: { ...text, topics: [] }, en: { ...text, topics: [] }, tools: [] }); }
  for (let i = list.length - 1; i >= 0; i -= 1) if (KEEP.includes(list[i].domain)) list.splice(i, 1);
  const sites = [];
  for (let i = 0; i < list.length; i += 6) sites.push(...await Promise.all(list.slice(i, i + 6).map(live)));
  sites.sort((a, b) => (b.n + b.nEn || b.pages) - (a.n + a.nEn || a.pages));
  console.log(`${sites.length} websites read, ${sites.filter((s) => !s.off).length} live, ${sites.filter((s) => s.off).length} off (${sites.filter((s) => s.off).map((s) => s.domain).join(', ') || 'none'}), waiting for their domain: ${WAIT.join(', ')}`);
  for (const s of sites) console.log(`  ${s.domain}: ${s.n} articles + ${s.nEn} English, ${s.own.topics.length} topics, ${s.tools.length} tools, ${s.pages} pages${s.img ? '' : ', no picture'}`);
  if (sites.length < 20) throw new Error('too few sites read: the file in R2 stays as it was');
  if (!ready()) { console.log('no storage access here: nothing written'); return; }
  await test(sites, await r2GetJSON('rubiy-data', 'catalog/websites.json').catch(() => null), Number(process.env.MENIT || 10));
  console.log(`${sites.filter((s) => s.test?.ok && !s.off).length} websites passed the test and may be sold`);
  await r2PutJSON('rubiy-data', 'catalog/websites.json', { at: new Date().toISOString(), sites, wait: WAIT });
  console.log('catalog/websites.json written');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
