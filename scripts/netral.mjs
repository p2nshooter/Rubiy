// Pictures for the partners' own shops (white label, src/brand.js): the same works with the watermark PREVIEW instead of the main
// shop's name, at cdn.rubiy.de/n/w/ t/ og/. Made from the private print master. Repeatable: rubiy-data
// config/netral.json lists the works done, only the rest are made. brand/pictures.json then tells the shops up to which work the
// pictures are complete (`until`, by the work's date) and which older ones are missing (`skip`), so no shop shows an empty frame.
// Kept apart from studio/ on purpose (.github/workflows/netral.yml): this job never paints a work and uses no AI.
import sharp from 'sharp';
import { ready, r2Get, r2Put, r2GetJSON, r2PutJSON } from '../studio/cf.mjs';

export const NEUTRAL = 'PREVIEW';
/** The watermark for a picture of w×h pixels: the look of the main shop's (studio/derive.mjs) with a neutral word and no address. */
export function neutralSvg(w, h) {
  const fs = Math.round(Math.min(w * 0.088, h * 0.2)), ls = Math.round(fs * 0.2), cx = Math.round(w / 2 + ls / 2), base = Math.round(h / 2 + fs * 0.36);
  const half = Math.round(fs * 3.4), gap = Math.round(fs * 0.98), hw = Math.max(1, Math.round(fs * 0.045)), x = Math.round(w / 2) - half;
  const text = (extra, dy = 0) => `<text x="${cx}" y="${base + dy}" text-anchor="middle" font-family="DejaVu Serif, Liberation Serif, Georgia, serif" font-weight="bold" font-size="${fs}" letter-spacing="${ls}" ${extra}>${NEUTRAL}</text>`;
  const rule = (y) => `<rect x="${x}" y="${y + 1}" width="${half * 2}" height="${hw}" fill="#000" fill-opacity="0.35"/><rect x="${x}" y="${y}" width="${half * 2}" height="${hw}" fill="#f4dfa8" fill-opacity="0.85"/>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><filter id="s" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="${(fs * 0.09).toFixed(1)}"/></filter></defs><g opacity="0.8">
${text('fill="#000" fill-opacity="0.6" filter="url(#s)"', Math.round(fs * 0.05))}${text(`fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="${Math.max(2, Math.round(fs * 0.085))}" stroke-linejoin="round"`)}${text('fill="#fff" fill-opacity="0.92"')}
${rule(Math.round(h / 2 - gap))}${rule(Math.round(h / 2 + gap - hw))}</g></svg>`);
}
async function marked(buf) {
  const { width, height } = await sharp(buf).metadata();
  return sharp(buf).composite([{ input: neutralSvg(width, height), top: 0, left: 0 }]);
}
/** The three public pictures of a work (1600 px, 640 px, 1200×630) from its clean picture. */
export async function neutralImages(clean) {
  const web = await (await marked(clean)).webp({ quality: 84, effort: 5 }).toBuffer();
  const thumb = await (await marked(await sharp(clean).resize(640, 640, { fit: 'inside' }).toBuffer())).webp({ quality: 78, effort: 5 }).toBuffer();
  const bg = await sharp(clean).resize(1200, 630, { fit: 'cover' }).blur(28).modulate({ brightness: 0.55 }).toBuffer();
  const fg = await (await marked(await sharp(clean).resize(1100, 590, { fit: 'inside' }).toBuffer())).png().toBuffer();
  return { web, thumb, og: await sharp(bg).composite([{ input: fg, gravity: 'center' }]).jpeg({ quality: 84 }).toBuffer() };
}

const VERSION = `1-${NEUTRAL}`; // changes with the look of the neutral pictures: every work is then made again
const STATE = 'config/netral.json';
const cache = { 'cache-control': 'public, max-age=31536000, immutable' };

/** What the shops may show: every work up to the newest one that is done, except those listed. */
export function reach(works, done) {
  const have = new Set(done), date = (w) => String(w.created || '');
  const ready = works.filter((w) => have.has(w.id)).map(date).sort();
  const until = ready.at(-1) ?? '';
  return { until, skip: ready.length ? works.filter((w) => !have.has(w.id) && date(w) <= until).map((w) => w.id) : [] };
}

async function main() {
  if (!ready()) { console.log('Cloudflare secrets missing — nothing done'); return; }
  const works = (await r2GetJSON('rubiy-data', 'index.json'))?.works || [];
  const prev = await r2GetJSON('rubiy-data', STATE);
  const state = prev?.version === VERSION ? prev : { version: VERSION, done: [] };
  const todo = works.filter((w) => !state.done.includes(w.id));
  console.log(`${works.length} works, ${todo.length} neutral pictures to make`);
  let saving = Promise.resolve(), failed = 0;
  const save = () => (saving = saving.then(async () => {
    await r2PutJSON('rubiy-data', STATE, { ...state, updated: new Date().toISOString() });
    await r2PutJSON('rubiy-data', 'brand/pictures.json', { v: VERSION, ...reach(works, state.done) });
  }));
  async function one(w) {
    const master = (await r2Get('rubiy-data', `master/${w.id}.jpg`)) || (await r2Get('rubiy-data', `raw/${w.id}.png`));
    if (!master) throw new Error('no print master');
    const clean = await sharp(master).resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84, effort: 5 }).toBuffer();
    const d = await neutralImages(clean);
    await r2Put('rubiy-art', `n/w/${w.id}.webp`, d.web, 'image/webp', cache);
    await r2Put('rubiy-art', `n/t/${w.id}.webp`, d.thumb, 'image/webp', cache);
    await r2Put('rubiy-art', `n/og/${w.id}.jpg`, d.og, 'image/jpeg', cache);
    state.done.push(w.id);
    if (state.done.length % 40 === 0) await save();
  }
  const queue = [...todo];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let w; (w = queue.shift());) await one(w).catch((e) => { failed += 1; console.log(`::warning::${w.id}: ${e.message}`); });
  }));
  if (todo.length) await save();
  console.log(`done: ${state.done.length} of ${works.length} works have neutral pictures${failed ? `, ${failed} failed (the next run tries them again)` : ''}`);
}

if (process.argv[1]?.endsWith('netral.mjs')) await main();
