// Tests a website before it may be offered for sale (owner, 1 Jan 2027: „semua website harus di uji dulu ya, pastiin 100% siap“).
// Reads the live site like a visitor: every page of its sitemap (or an even selection when there are very many), the links and
// pictures on those pages. Only reading; about a dozen requests at a time. By hand: node studio/uji-situs.mjs domain.de …
import { pathToFileURL } from 'node:url';

const AGENT = { 'user-agent': 'Mozilla/5.0 (compatible; Rubiy-Studio; site check)', accept: 'text/html,*/*' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function read(url, { body = true, tries = 3 } = {}) {
  for (let i = 1; ; i += 1) {
    const r = await fetch(url, { headers: AGENT, redirect: 'follow', signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r && (r.status < 500 && r.status !== 429 || i >= tries)) { const t = body ? await r.text().catch(() => '') : (await r.body?.cancel().catch(() => {}), ''); return { status: r.status, at: r.url, type: r.headers.get('content-type') || '', t }; }
    if (i >= tries) return { status: 0, at: url, type: '', t: '' };
    await sleep(1200 * i);
  }
}
async function each(list, width, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(width, list.length) }, async () => { while (i < list.length) await fn(list[i++]); })); }
const plain = (h) => h.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();
const un = (s) => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#39;/g, "'").trim();

// What is wrong with one page. Exported for the test.
export function faults(html, { app = false } = {}) {
  const out = [], text = plain(html), title = plain(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  if (!title) out.push('no title');
  if (!/<h1\b/i.test(html)) out.push('no main heading');
  if (!/<meta[^>]+name=["']?viewport/i.test(html)) out.push('not made for phones');
  if (text.split(' ').length < (app ? 12 : 60)) out.push('hardly any text');
  if (/\b(?:TODO|FIXME|TBD)\b(?=\s*:)|\[(?:TODO|FIXME|placeholder)\]|lorem ipsum|\{\{[^}]*\}\}|\bundefined<|>\s*(?:NaN|null|undefined)\s*</.test(html.replace(/<(script|style|code|pre|template|svg)\b[\s\S]*?<\/\1>/gi, ' '))) out.push('unfinished text');
  for (const m of html.matchAll(/<(h[1-3]|button|a)\b[^>]*>([\s\S]{0,200}?)<\/\1>/gi)) if (/^(?:coming soon|under construction|segera hadir|demnächst|próximamente)[.!…]*$/i.test(plain(m[2]))) { out.push('announces something unfinished'); break; }
  if (/<(?:img|script|iframe|link|source)\b[^>]+(?:src|href)=["']http:\/\//i.test(html.replace(/<link[^>]+rel=["']?(?:canonical|alternate|license|profile)[^>]*>/gi, ''))) out.push('insecure parts');
  return out;
}

export async function testSite(domain, { most = 400, width = 12, app = false, links = 500, images = 300 } = {}) {
  const start = Date.now(), home = `https://${domain}/`, bad = [], ok = (s) => s >= 200 && s < 400, mine = (u) => { try { return new URL(u).hostname.replace(/^www\./, '') === domain; } catch { return false; } };
  const fault = (what, url) => bad.push({ what, url });
  const maps = [`${home}sitemap.xml`], locs = [];
  for (let i = 0; i < maps.length && i < 40; i += 1) {
    const r = await read(maps[i]);
    if (!ok(r.status) || !/<(?:urlset|sitemapindex)/i.test(r.t)) { if (!i) fault('no sitemap', maps[i]); else fault('broken sitemap', maps[i]); continue; }
    const found = [...r.t.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => un(m[1]));
    if (/<sitemapindex/i.test(r.t)) maps.push(...found.filter((x) => !maps.includes(x))); else locs.push(...found);
  }
  const all = [...new Set([home, ...locs.filter(mine)])], step = all.length > most ? all.length / most : 1, pages = all.length > most ? [...new Set(Array.from({ length: most }, (_, i) => all[Math.floor(i * step)]))] : all;
  const link = new Map(), pic = new Map();
  let en = 0;
  await each(pages, width, async (u) => {
    const r = await read(u);
    if (!ok(r.status)) return fault(`page answers ${r.status || 'nothing'}`, u);
    if (!/html/i.test(r.type)) return undefined;
    if (/<html[^>]+lang=["']?en\b/i.test(r.t)) en += 1;
    for (const f of faults(r.t, { app })) fault(f, u);
    const h = r.t.replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, ' '), put = (map, v) => { try { const x = new URL(un(v), r.at); x.hash = ''; if (/^https?:$/.test(x.protocol) && !x.pathname.startsWith('/cdn-cgi/') && !map.has(x.href)) map.set(x.href, u); } catch { fault('broken link', u); } };
    for (const m of h.matchAll(/<a\b[^>]*?\shref=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) { const v = m[1] ?? m[2] ?? m[3]; if (v && !/^(?:mailto|tel|javascript|sms|whatsapp|data):|^#/i.test(v)) put(link, v); }
    for (const m of h.matchAll(/<img\b[^>]*?\ssrc=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) { const v = m[1] ?? m[2] ?? m[3]; if (v && !/^data:/i.test(v)) put(pic, v); }
    return undefined;
  });
  const seen = new Set(pages), inner = [...link].filter(([u]) => mine(u) && !seen.has(u)).slice(0, links), pics = [...pic].slice(0, images);
  // doors that ask for a sign-in (401, 403) are fine; anything missing or broken is not
  await each(inner, width, async ([u, from]) => { const s = (await read(u, { body: false })).status; if (!ok(s) && s !== 401 && s !== 403) fault(`link answers ${s || 'nothing'}`, `${u} ← ${from}`); });
  await each(pics, width, async ([u, from]) => { const r = await read(u, { body: false }); if (!ok(r.status)) fault(`picture answers ${r.status || 'nothing'}`, `${u} ← ${from}`); });
  return { at: new Date().toISOString(), ok: !bad.length && pages.length > 0, pages: all.length, tested: pages.length, links: inner.length, images: pics.length, en, n: bad.length, bad: bad.slice(0, 12), ms: Date.now() - start };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let worst = 0;
  for (const d of process.argv.slice(2)) {
    const r = await testSite(d.replace(/^\+/, ''), { app: d.startsWith('+') }); if (!r.ok) worst = 1;
    console.log(`${r.ok ? 'PASSED' : 'NOT YET'} ${d}: ${r.tested}/${r.pages} pages, ${r.links} links, ${r.images} pictures, ${r.en} in English, ${Math.round(r.ms / 1000)} s${r.ok ? '' : ` · ${r.n} faults`}`);
    for (const b of r.bad) console.log(`   ${b.what}: ${b.url}`);
  }
  process.exitCode = worst;
}
