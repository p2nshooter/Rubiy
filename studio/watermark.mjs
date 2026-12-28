// Puts the centred RUBIY.DE watermark on the public images of every existing work (cdn.rubiy.de w/ t/ og/) and keeps a
// clean 1600 px copy for the NFT in the private bucket (rubiy-data nft/<id>.webp). Made from the private print master,
// so running it again never stacks watermarks. Repeatable: rubiy-data config/watermark.json lists the works done for the
// current WATERMARK_VERSION, and only the rest are processed. Afterwards the CDN cache of the changed images is purged.
// The works in studio/edges.mjs KNOWN (a wall or the edge of a canvas around the picture) are cropped here to the painted
// face first: the untouched original is kept as master-asli/<id>.jpg, and the crop always starts from it.
// Owner, 21 Dec 2026: "Kasih tanda air di tengah di setiap karya dengan tulisan nama website biar ga di download pengunjung".
import { ready, AUTH, r2Get, r2Put, r2GetJSON, r2PutJSON } from './cf.mjs';
import sharp from 'sharp';
import { derivedImages, WATERMARK_VERSION } from './derive.mjs';
import { KNOWN, cropEdges } from './edges.mjs';

const CDN = (process.env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
const API = 'https://api.cloudflare.com/client/v4';
const STATE = 'config/watermark.json';
const cache = { 'cache-control': 'public, max-age=31536000, immutable' };

async function purge(urls) {
  if (!urls.length) return;
  const host = new URL(CDN).hostname.split('.').slice(-2).join('.');
  const z = await (await fetch(`${API}/zones?name=${host}`, { headers: AUTH })).json().catch(() => null);
  const zone = z?.result?.[0]?.id;
  if (!zone) { console.log(`::warning::no zone for ${host}; CDN cache not purged (it expires by itself)`); return; }
  for (let i = 0; i < urls.length; i += 30) {
    const r = await fetch(`${API}/zones/${zone}/purge_cache`, { method: 'POST', headers: { ...AUTH, 'content-type': 'application/json' }, body: JSON.stringify({ files: urls.slice(i, i + 30) }) });
    const j = await r.json().catch(() => ({}));
    if (!j.success) { console.log(`::warning::purge failed (${r.status}): ${JSON.stringify(j.errors || '').slice(0, 200)}`); return; }
  }
  console.log(`CDN cache purged for ${urls.length} images`);
}

async function main() {
  if (!ready()) { console.log('Cloudflare secrets missing — nothing done'); return; }
  const index = await r2GetJSON('rubiy-data', 'index.json');
  const works = index?.works || [];
  const prev = await r2GetJSON('rubiy-data', STATE);
  const state = prev?.version === WATERMARK_VERSION ? prev : { version: WATERMARK_VERSION, done: [] };
  const todo = works.filter((w) => !state.done.includes(w.id));
  console.log(`${works.length} works, ${todo.length} to watermark (version ${WATERMARK_VERSION})`);
  const changed = [];
  const missing = [];
  const failed = [];
  let cropped = 0, saving = Promise.resolve();
  // state and index are written one after another, never by two works at once (R2 takes one write per second and key)
  const save = () => (saving = saving.then(async () => { await r2PutJSON('rubiy-data', STATE, { ...state, updated: new Date().toISOString() }); }));
  async function one(w) {
    let src = (await r2Get('rubiy-data', `master/${w.id}.jpg`)) || (await r2Get('rubiy-data', `raw/${w.id}.png`));
    if (!src) { missing.push(w.id); console.log(`::warning::${w.id}: no master in the private bucket — skipped`); return; }
    if (KNOWN[w.id]) {
      const keep = await r2Get('rubiy-data', `master-asli/${w.id}.jpg`);
      if (keep) src = keep; else await r2Put('rubiy-data', `master-asli/${w.id}.jpg`, src, 'image/jpeg');
      src = await (await cropEdges(src, KNOWN[w.id])).jpeg({ quality: 95, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
      const m = await sharp(src).metadata(), side = Math.min(m.width, m.height);
      const sq = await sharp(src).extract({ left: Math.floor((m.width - side) / 2), top: Math.floor((m.height - side) / 2), width: side, height: side }).jpeg({ quality: 95, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
      const doc = await r2GetJSON('rubiy-data', `works/${w.id}.json`);
      const lqip = `data:image/webp;base64,${(await sharp(src).resize(24, 24, { fit: 'inside' }).webp({ quality: 40 }).toBuffer()).toString('base64')}`;
      const size = { mw: m.width, mh: m.height, lqip };
      const web = await sharp(src).resize(1600, 1600, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
      Object.assign(size, { w: web.info.width, h: web.info.height });
      await r2Put('rubiy-data', `master/${w.id}.jpg`, src, 'image/jpeg');
      await r2Put('rubiy-data', `master-sq/${w.id}.jpg`, sq, 'image/jpeg');
      if (doc) await r2PutJSON('rubiy-data', `works/${w.id}.json`, { ...doc, ...size, cropped: KNOWN[w.id] });
      Object.assign(w, size);
      cropped += 1;
    }
    const d = await derivedImages(src);
    await r2Put('rubiy-data', `nft/${w.id}.webp`, d.nft, 'image/webp');
    await r2Put('rubiy-art', `w/${w.id}.webp`, d.web, 'image/webp', cache);
    await r2Put('rubiy-art', `t/${w.id}.webp`, d.thumb, 'image/webp', cache);
    await r2Put('rubiy-art', `og/${w.id}.jpg`, d.og, 'image/jpeg', cache);
    state.done.push(w.id);
    changed.push(`${CDN}/w/${w.id}.webp`, `${CDN}/t/${w.id}.webp`, `${CDN}/og/${w.id}.jpg`);
    if (state.done.length % 20 === 0) await save();
  }
  const queue = [...todo];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let w; (w = queue.shift());) await one(w).catch((e) => { failed.push(w.id); console.log(`::warning::${w.id}: ${e.message}`); });
  }));
  await saving;
  // only the size fields of the cropped works change; the studio (same workflow, after this step) reads the index again
  if (cropped) {
    const now = (await r2GetJSON('rubiy-data', 'index.json')) || index;
    const size = new Map(todo.filter((w) => KNOWN[w.id]).map((w) => [w.id, w]));
    for (const w of now.works) { const n = size.get(w.id); if (n) Object.assign(w, { w: n.w, h: n.h, mw: n.mw, mh: n.mh, lqip: n.lqip }); }
    await r2PutJSON('rubiy-data', 'index.json', { ...now, updated: new Date().toISOString() });
  }
  await r2PutJSON('rubiy-data', STATE, { ...state, updated: new Date().toISOString() });
  await purge(changed.flatMap((u) => [u, `${u}?wm=${WATERMARK_VERSION}`]));
  console.log(`done: ${changed.length / 3} watermarked, ${cropped} cropped to the painted face, ${missing.length} without master${missing.length ? ` (${missing.join(', ')})` : ''}, ${failed.length} failed${failed.length ? ` (${failed.join(', ')}) — the next run tries them again` : ''}`);
}

await main();
