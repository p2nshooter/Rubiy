// Print files: the private bucket keeps a small original of every work, and the file is enlarged only when it is
// fetched – by Printify for an order, or by the owner from /admin (owner, 22 Dec 2026: „pastikan di portal admin bisa
// download karya NFT untuk di cetak, saat download otomatis di Resize biar filenya jadi sangat besar dan tajam, tp saat
// download aja, klo file aslinya kecil aja“). Cloudflare Images enlarges it with its AI upscaler: free plan, 5,000
// unique transformations a month (one work in one size counts once a month), never billed – past the limit a new
// enlargement is refused and the original is served instead.
import { getJSON, putJSON } from './store.js';

export const PRINT_LONG = 6144; // Printify print files: long edge in px (100 dpi on a 46 × 61 in canvas)
export const DOWNLOAD_LONG = 9600; // /admin download: long edge in px – within Images' 12,000 px and 100 MP
const CHECK = 'stats/print-check.json';

// Pixel size of a print file: long edge `long`, aspect of the work (square lines print the centre square).
export function printSize(w, h, long = PRINT_LONG, square = false) {
  if (square || !(w > 0 && h > 0)) return [long, long];
  return w >= h ? [long, Math.round((long * h) / w)] : [Math.round((long * w) / h), long];
}

// The binding's option for AI enlargement is written two ways (docs: nested in fit; types: next to fit); the daily
// check (printCheck) finds the one this account takes, `basic` (bicubic) is the last resort.
const FORMS = {
  nested: (box, fit) => ({ width: box, height: box, fit: { mode: fit, upscale: 'generate' } }),
  flat: (box, fit) => ({ width: box, height: box, fit, upscale: 'generate' }),
  basic: (box, fit) => ({ width: box, height: box, fit }),
};
const ORDER = ['nested', 'flat', 'basic'];

async function enlarge(env, body, long, fit, mode) {
  const out = await env.IMAGES.input(body).transform(FORMS[mode](long, fit)).output({ format: 'image/jpeg', quality: 92 });
  return out.response();
}

// GET a print file of work `id`: enlarged to `long` px on its long edge; `square` = the centre square (master-sq).
export async function printFile(env, id, { square = false, long = PRINT_LONG } = {}) {
  let src = square ? `master-sq/${id}.jpg` : `master/${id}.jpg`;
  let o = await env.DATA.get(src);
  if (!o && square) { src = `master/${id}.jpg`; o = await env.DATA.get(src); }
  if (!o) return null;
  const fit = square && src.startsWith('master/') ? 'cover' : 'contain';
  if (env.IMAGES) {
    const known = (await getJSON(env.DATA, CHECK).catch(() => null))?.mode;
    const modes = known === 'basic' ? ['basic'] : FORMS[known] ? [known, 'basic'] : ORDER;
    for (const mode of modes) {
      try {
        if (!o) o = await env.DATA.get(src);
        const body = o.body;
        o = null; // a body is read once
        const res = await enlarge(env, body, long, fit, mode);
        if (res.ok && res.body) return new Response(res.body, { headers: { 'content-type': 'image/jpeg', 'x-print': mode } });
      } catch (e) {
        console.log(`print ${id} ${mode}: ${String(e?.message || e).slice(0, 160)}`);
      }
    }
  }
  if (!o) o = await env.DATA.get(src);
  return new Response(o.body, { headers: { 'content-type': 'image/jpeg', 'x-print': 'original' } });
}

// Once a day (cron): does enlarging work on this account, and does the AI form really differ from plain bicubic (an
// option the service ignored would give the very same bytes)? Tried on a small public thumbnail: one transformation a
// month per form. Shown on /api/status as print.mode: nested | flat (AI), basic (bicubic only), off (no enlargement).
export async function printCheck(env, now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  const have = await getJSON(env.DATA, CHECK).catch(() => null);
  if (have?.date === date) return have;
  const doc = { date, mode: 'off', at: now.toISOString() };
  const id = (await getJSON(env.DATA, 'index.json').catch(() => null))?.works?.[0]?.id;
  const errors = [];
  const run = async (mode) => {
    const o = await env.ART.get(`t/${id}.webp`);
    if (!o) throw new Error('no thumbnail');
    const buf = new Uint8Array(await (await enlarge(env, o.body, 1280, 'contain', mode)).arrayBuffer());
    const info = await env.IMAGES.info(new Response(buf).body);
    if (Math.max(info.width, info.height) !== 1280) throw new Error(`${info.width}x${info.height}`);
    return buf;
  };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (env.IMAGES && env.ART && id) {
    let basic = null;
    try { basic = await run('basic'); doc.mode = 'basic'; } catch (e) { errors.push(`basic: ${String(e?.message || e).slice(0, 100)}`); }
    for (const mode of ['nested', 'flat']) {
      try {
        const ai = await run(mode);
        if (basic && same(ai, basic)) { errors.push(`${mode}: same as bicubic`); continue; }
        doc.mode = mode;
        doc.bytes = ai.length;
        break;
      } catch (e) {
        errors.push(`${mode}: ${String(e?.message || e).slice(0, 100)}`);
      }
    }
  } else errors.push(env.IMAGES ? 'no work yet' : 'no Images binding');
  if (errors.length && (doc.mode === 'off' || doc.mode === 'basic')) doc.errors = errors;
  await putJSON(env.DATA, CHECK, doc);
  return doc;
}
