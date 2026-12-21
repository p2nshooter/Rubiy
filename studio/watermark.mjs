// Puts the centred RUBIY.DE watermark on the public images of every existing work (cdn.rubiy.de w/ t/ og/) and keeps a
// clean 1600 px copy for the NFT in the private bucket (rubiy-data nft/<id>.webp). Made from the private print master,
// so running it again never stacks watermarks. Repeatable: rubiy-data config/watermark.json lists the works done for the
// current WATERMARK_VERSION, and only the rest are processed. Afterwards the CDN cache of the changed images is purged.
// Owner, 21 Dec 2026: "Kasih tanda air di tengah di setiap karya dengan tulisan nama website biar ga di download pengunjung".
import { ready, AUTH, r2Get, r2Put, r2GetJSON, r2PutJSON } from './cf.mjs';
import { derivedImages, WATERMARK_VERSION } from './derive.mjs';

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
  for (const w of todo) {
    const src = (await r2Get('rubiy-data', `master/${w.id}.jpg`)) || (await r2Get('rubiy-data', `raw/${w.id}.png`));
    if (!src) { missing.push(w.id); console.log(`::warning::${w.id}: no master in the private bucket — skipped`); continue; }
    const d = await derivedImages(src);
    await r2Put('rubiy-data', `nft/${w.id}.webp`, d.nft, 'image/webp');
    await r2Put('rubiy-art', `w/${w.id}.webp`, d.web, 'image/webp', cache);
    await r2Put('rubiy-art', `t/${w.id}.webp`, d.thumb, 'image/webp', cache);
    await r2Put('rubiy-art', `og/${w.id}.jpg`, d.og, 'image/jpeg', cache);
    state.done.push(w.id);
    changed.push(`${CDN}/w/${w.id}.webp`, `${CDN}/t/${w.id}.webp`, `${CDN}/og/${w.id}.jpg`);
    if (state.done.length % 10 === 0) await r2PutJSON('rubiy-data', STATE, { ...state, updated: new Date().toISOString() });
    console.log(`✓ ${w.id}`);
  }
  await r2PutJSON('rubiy-data', STATE, { ...state, updated: new Date().toISOString() });
  await purge(changed);
  console.log(`done: ${changed.length / 3} watermarked, ${missing.length} without master${missing.length ? ` (${missing.join(', ')})` : ''}`);
}

await main();
