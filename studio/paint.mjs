// Rubiy studio: paints the collection with the FREE Workers AI allocation of the account and writes every work to R2.
//
// Owner's rules: free services only; Workers AI only inside the free 10,000 neurons per day; the account's REAL usage
// is read (GraphQL) before every work and the run stops below BATAS_NEURON (default 9,000). Works already made are
// skipped, so the job simply continues the next day.
//
// Per work: title + story in DE/EN/FR (text model) → painting (FLUX.2 [klein] 4B, Apache-2.0) → 4× upscale on the
// runner's CPU (Real-ESRGAN, studio/upscale.py) → print master + web derivatives.
//   rubiy-art  (public, cdn.rubiy.de): w/<id>.webp 1600 px · t/<id>.webp 640 px · og/<id>.jpg 1200×630
//   rubiy-data (private):              works/<id>.json · master/<id>.jpg · master-sq/<id>.jpg · raw/<id>.png · index.json
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';
import { GALLERIES, SIZES, briefKey } from '../src/galleries.js';
import { ready, neuronsToday, aiImage, aiText, r2Put, r2PutJSON, r2GetJSON, ensureBucket } from './cf.mjs';

const BATAS = Math.min(Number(process.env.BATAS_NEURON || 9000), 9500);
const PER_WORK = 450; // ceiling for one work (image ≈160 + text ≈150 neurons at today's prices) – keeps a safe margin
const MAX_WORKS = Number(process.env.MAX_WORKS || 200); // storage cap: R2 free tier is 10 GB
const LIMIT = Number(process.env.LIMIT || 1000); // works per run
const IMAGE = '@cf/black-forest-labs/flux-2-klein-4b';
const TEXT = process.env.TEXT_MODEL || '@cf/mistralai/mistral-small-3.1-24b-instruct';
const TEXT_FALLBACK = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const WEIGHTS = process.env.ESRGAN_WEIGHTS || 'weights/realesr-general-x4v3.pth';
const TMP = process.env.RUNNER_TEMP ? join(process.env.RUNNER_TEMP, 'rubiy') : '/tmp/rubiy-studio';
mkdirSync(TMP, { recursive: true });

const seedOf = (key) => createHash('sha256').update(`rubiy:${key}`).digest().readUInt32BE(0) % 2_000_000_000;
const pad = (n) => String(n).padStart(2, '0');

function parseJSON(t) {
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s < 0 || e <= s) throw new Error('no JSON in answer');
  return JSON.parse(t.slice(s, e + 1));
}

const SYSTEM = `You are the curator and storyteller of Rubiy, an online art gallery in Germany. For a new painting you write
an evocative title and a short story that makes the viewer feel the moment the painting holds: who is there, what just
happened or is about to happen, what one can hear and smell, why the moment matters. Every story is fiction invented for
this painting: no real persons, no famous artists, no brands, no claim that the work is old or was painted by hand.
Write natural, elegant German, English and French (each language written natively, not translated word by word).`;

function ask(g, subject, orient) {
  const shape = { P: 'portrait format', L: 'landscape format', S: 'square format' }[orient];
  return `Gallery: "${g.name.en}" – ${g.line.en}
Painting (${shape}): ${subject}
Visual style: ${g.style}

Return ONLY a JSON object with these keys:
"title": {"de","en","fr"} – 2 to 6 words, poetic, no quotation marks, unique (not just the subject),
"story": {"de","en","fr"} – 110 to 150 words each, present tense, 2 short paragraphs separated by "\\n\\n",
"scene": a rich English visual description (60–90 words) of exactly what the painting shows: composition, light, colours,
         textures, details that tell the story. No text, letters, signatures or frames in the picture.`;
}

async function story(g, subject, orient) {
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: ask(g, subject, orient) }];
  let last;
  for (const [model, extra] of [[TEXT, {}], [TEXT, { temperature: 0.6 }], [TEXT_FALLBACK, { response_format: { type: 'json_object' } }]]) {
    try {
      const j = parseJSON(await aiText(model, messages, extra));
      for (const k of ['de', 'en', 'fr']) {
        if (!j.title?.[k] || !j.story?.[k] || j.story[k].split(/\s+/).length < 60) throw new Error(`incomplete ${k}`);
        j.title[k] = j.title[k].replace(/^["'„“«\s]+|["'“”»\s]+$/g, '');
      }
      if (!j.scene || j.scene.length < 80) throw new Error('scene missing');
      return { ...j, textModel: model };
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

async function paint(g, subject, orient, scene, seed) {
  const [w, h] = SIZES[orient];
  const prompt = `${g.style}. ${scene} Subject: ${subject}. Museum-quality fine art painting, the whole canvas filled edge to edge with paint, visible brushwork and canvas texture, masterful composition, harmonious colour, no text, no letters, no signature, no watermark, no frame, no border.`;
  try {
    return { png: await aiImage(IMAGE, prompt, w, h, seed), prompt };
  } catch (e) {
    if (e.status === 400 && /seed/i.test(e.message)) return { png: await aiImage(IMAGE, prompt, w, h), prompt };
    throw e;
  }
}

function upscale(src, dst) {
  execFileSync('python3', ['studio/upscale.py', '--weights', WEIGHTS, '--arch', 'compact', '--tile', '512', src, dst], { stdio: 'inherit' });
}

async function palette(buf) {
  const { data } = await sharp(buf).resize(4, 4, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = [];
  for (let i = 0; i < data.length; i += 3) out.push(`#${[data[i], data[i + 1], data[i + 2]].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
  return [...new Set(out)].slice(0, 6);
}

async function derive(id, rawPng) {
  const raw = join(TMP, `${id}.png`), up = join(TMP, `${id}-x4.jpg`);
  writeFileSync(raw, rawPng);
  upscale(raw, up);
  const master = readFileSync(up);
  const meta = await sharp(master).metadata();
  const side = Math.min(meta.width, meta.height);
  const sq = await sharp(master).extract({ left: Math.floor((meta.width - side) / 2), top: Math.floor((meta.height - side) / 2), width: side, height: side }).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
  const web = await sharp(master).resize(1600, 1600, { fit: 'inside' }).webp({ quality: 84, effort: 5 }).toBuffer();
  const thumb = await sharp(master).resize(640, 640, { fit: 'inside' }).webp({ quality: 78, effort: 5 }).toBuffer();
  const bg = await sharp(master).resize(1200, 630, { fit: 'cover' }).blur(28).modulate({ brightness: 0.55 }).toBuffer();
  const fg = await sharp(master).resize(1100, 590, { fit: 'inside' }).toBuffer();
  const og = await sharp(bg).composite([{ input: fg, gravity: 'center' }]).jpeg({ quality: 84 }).toBuffer();
  const lqip = `data:image/webp;base64,${(await sharp(master).resize(24, 24, { fit: 'inside' }).webp({ quality: 40 }).toBuffer()).toString('base64')}`;
  const web1600 = await sharp(web).metadata();
  return { master, sq, web, thumb, og, lqip, mw: meta.width, mh: meta.height, w: web1600.width, h: web1600.height, colors: await palette(master) };
}

async function main() {
  if (!ready()) { console.log('Cloudflare secrets missing — nothing painted'); return; }
  if (!existsSync(WEIGHTS)) throw new Error(`upscaler weights missing: ${WEIGHTS}`);
  for (const b of ['rubiy-art', 'rubiy-data']) console.log(`bucket ${b}: ${await ensureBucket(b)}`);
  const index = (await r2GetJSON('rubiy-data', 'index.json')) || { works: [] };
  const have = new Set(index.works.map((w) => w.key));

  // Curated briefs first (10 galleries × 10), in hall order, one per gallery per round so every hall grows evenly.
  const todo = [];
  for (let n = 1; n <= 10; n += 1) for (const g of GALLERIES) {
    const key = briefKey(g.slug, n);
    if (!have.has(key)) todo.push({ g, n, key, orient: g.briefs[n - 1][0], subject: g.briefs[n - 1][1] });
  }
  console.log(`works in index: ${index.works.length} · curated briefs left: ${todo.length} · storage cap: ${MAX_WORKS}`);
  if (!todo.length) { console.log('all curated works exist'); return; }

  const start = await neuronsToday();
  console.log(`REAL neurons used today before start: ${start} · stop line: ${BATAS}`);
  let made = 0;
  for (const t of todo) {
    if (made >= LIMIT || index.works.length >= MAX_WORKS) break;
    const used = await neuronsToday();
    if (used + PER_WORK > BATAS) { console.log(`stop: real usage ${used} + one work ${PER_WORK} would pass ${BATAS} — continues tomorrow`); break; }
    const id = `${t.g.slug}-${pad(t.n)}`;
    try {
      const s = await story(t.g, t.subject, t.orient);
      const seed = seedOf(t.key);
      const { png, prompt } = await paint(t.g, t.subject, t.orient, s.scene, seed);
      const d = await derive(id, png);
      const doc = {
        id, key: t.key, gallery: t.g.slug, token: t.n, orient: t.orient, subject: t.subject,
        title: s.title, story: s.story, scene: s.scene, prompt, seed,
        w: d.w, h: d.h, mw: d.mw, mh: d.mh, colors: d.colors, lqip: d.lqip,
        models: { image: IMAGE, text: s.textModel, upscale: 'Real-ESRGAN realesr-general-x4v3' },
        created: new Date().toISOString(),
      };
      await r2Put('rubiy-data', `raw/${id}.png`, png, 'image/png');
      await r2Put('rubiy-data', `master/${id}.jpg`, d.master, 'image/jpeg');
      await r2Put('rubiy-data', `master-sq/${id}.jpg`, d.sq, 'image/jpeg');
      const cache = { 'cache-control': 'public, max-age=31536000, immutable' };
      await r2Put('rubiy-art', `w/${id}.webp`, d.web, 'image/webp', cache);
      await r2Put('rubiy-art', `t/${id}.webp`, d.thumb, 'image/webp', cache);
      await r2Put('rubiy-art', `og/${id}.jpg`, d.og, 'image/jpeg', cache);
      await r2PutJSON('rubiy-data', `works/${id}.json`, doc);
      index.works = index.works.filter((w) => w.id !== id);
      index.works.push({ id, key: t.key, gallery: t.g.slug, token: t.n, orient: t.orient, title: s.title, w: d.w, h: d.h, mw: d.mw, mh: d.mh, colors: d.colors, lqip: d.lqip, created: doc.created });
      index.updated = new Date().toISOString();
      await r2PutJSON('rubiy-data', 'index.json', index);
      made += 1;
      console.log(`✓ ${id} · ${s.title.de} · ${d.mw}×${d.mh}`);
    } catch (e) {
      console.log(`✗ ${id}: ${e.message}`);
      if (/limit|quota|exceeded|4006|daily/i.test(e.message)) break;
    }
  }
  const end = await neuronsToday().catch(() => null);
  console.log(`made ${made} work(s) · REAL neurons today: ${end} (this run ≈ ${end === null ? '?' : end - start})`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
