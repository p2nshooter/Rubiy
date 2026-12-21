// Rubiy studio: paints the collection with the FREE Workers AI allocation of the account and writes every work to R2.
//
// Owner's rules: free services only; Workers AI only inside the free 10,000 neurons per day; the account's REAL usage
// is read (GraphQL) before every work and the run stops below BATAS_NEURON (default 9,000). Works already made are
// skipped, so the job simply continues the next day.
//
// Per work: title + story in DE/EN/FR (text model) → the same title and story written in the site's other eight
// languages (id, ar, hi, ja, zh, ko, es, pt) from the English text → painting (FLUX.2 [klein] 4B, Apache-2.0) → 4×
// upscale on the runner's CPU (Real-ESRGAN, studio/upscale.py) → print master + web derivatives.
// After the 100 curated briefs the engine invents one new subject per hall and round (key "<slug>+<n>"), up to MAX_WORKS.
// Works that still lack one of the eight languages are completed first, before anything new is painted.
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
const PER_WORK = 700; // ceiling for one work (image + three-language story + eight more languages) – keeps a safe margin
const PER_LANGS = 320; // ceiling for completing the eight extra languages of one existing work
const EXTRA = ['id', 'ar', 'hi', 'ja', 'zh', 'ko', 'es', 'pt'];
const LANG_NAMES = { id: 'Indonesian (Bahasa Indonesia)', ar: 'Modern Standard Arabic', hi: 'Hindi (Devanagari)', ja: 'Japanese', zh: 'Simplified Chinese', ko: 'Korean', es: 'Spanish', pt: 'European Portuguese' };
const CJK = new Set(['ja', 'zh', 'ko']);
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

// The eight other languages, written from the English title and story in one call (falls back to a second model).
// Each language must be native, elegant gallery prose – not word-for-word – and keep every fact of the English text.
async function languages(enTitle, enStory) {
  const list = EXTRA.map((l) => `"${l}" = ${LANG_NAMES[l]}`).join(', ');
  const messages = [
    { role: 'system', content: 'You are the multilingual voice of Rubiy, an art gallery. You write the title and story of a painting in other languages as a native, professional gallery copywriter would: elegant, calm, warm, idiomatic, never word-for-word, never adding or dropping a fact. Keep paragraph breaks ("\\n\\n"). Formal address where a language has one.' },
    { role: 'user', content: `English title: ${enTitle}\nEnglish story:\n${enStory}\n\nWrite the title and the story in these languages: ${list}.\nReturn ONLY a JSON object: {"title": {${EXTRA.map((l) => `"${l}"`).join(',')}}, "story": {${EXTRA.map((l) => `"${l}"`).join(',')}}}` },
  ];
  let last;
  for (const [model, extra] of [[TEXT, { max_tokens: 6000, temperature: 0.5 }], [TEXT_FALLBACK, { max_tokens: 6000, temperature: 0.4, response_format: { type: 'json_object' } }]]) {
    try {
      const j = parseJSON(await aiText(model, messages, extra));
      for (const l of EXTRA) {
        const t = String(j.title?.[l] || '').replace(/^["'„“«「『\s]+|["'“”»」』\s]+$/g, '');
        const st = String(j.story?.[l] || '').trim();
        const long = CJK.has(l) ? st.replace(/\s/g, '').length >= 120 : st.split(/\s+/).length >= 50;
        if (!t || !long) throw new Error(`incomplete ${l}`);
        if (['ar', 'hi', 'ja', 'zh', 'ko'].includes(l) && (st.match(/[A-Za-z]/g) || []).length > st.length * 0.2) throw new Error(`${l} looks untranslated`);
        j.title[l] = t; j.story[l] = st;
      }
      return { title: j.title, story: j.story, model };
    } catch (e) { last = e; }
  }
  throw last;
}

// A new subject for a hall once its ten curated briefs are painted: original, in the hall's spirit, unlike its others.
async function invent(g, taken, n) {
  const orient = ['P', 'L', 'S'][seedOf(`${g.slug}+${n}`) % 3];
  const shape = { P: 'portrait', L: 'landscape', S: 'square' }[orient];
  const messages = [
    { role: 'system', content: 'You invent subjects for original paintings in a gallery. No real persons, no famous artists, no brands, no copies of existing paintings, no text in the picture.' },
    { role: 'user', content: `Gallery hall: "${g.name.en}" – ${g.line.en}\nStyle: ${g.style}\nSubjects already in this hall:\n- ${taken.join('\n- ')}\n\nInvent ONE new subject for a ${shape} painting that fits this hall and differs clearly from every subject above (place, time of day, figures, mood). Return ONLY JSON: {"subject": "one sentence, 12 to 28 words, in English"}` },
  ];
  const j = parseJSON(await aiText(TEXT, messages, { max_tokens: 200, temperature: 0.95 }));
  const subject = String(j.subject || '').trim();
  if (subject.split(/\s+/).length < 8) throw new Error('no subject');
  return { orient, subject };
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
  const start = await neuronsToday();
  console.log(`REAL neurons used today before start: ${start} · stop line: ${BATAS}`);
  const budget = async (need, what) => {
    const used = await neuronsToday();
    if (used + need > BATAS) { console.log(`stop before ${what}: real usage ${used} + ${need} would pass ${BATAS} — continues tomorrow`); return false; }
    return true;
  };
  const saveIndex = async () => { index.updated = new Date().toISOString(); await r2PutJSON('rubiy-data', 'index.json', index); };

  // 1. New works whose language call failed (marked langs: 3) get their eight languages first. Works painted before
  //    this studio wrote eleven languages are translated by hand in the repository (src/locales/works), not here.
  let completed = 0;
  for (const w of index.works) {
    if (w.langs !== 3) continue;
    if (!(await budget(PER_LANGS, `languages of ${w.id}`))) break;
    try {
      const doc = await r2GetJSON('rubiy-data', `works/${w.id}.json`);
      if (!doc?.story?.en) continue;
      const x = await languages(doc.title.en, doc.story.en);
      doc.title = { ...x.title, ...doc.title };
      doc.story = { ...x.story, ...doc.story };
      doc.models = { ...(doc.models || {}), languages: x.model };
      await r2PutJSON('rubiy-data', `works/${w.id}.json`, doc);
      w.title = { ...x.title, ...w.title };
      delete w.langs;
      await saveIndex();
      completed += 1;
      console.log(`✓ languages ${w.id}`);
    } catch (e) {
      console.log(`✗ languages ${w.id}: ${e.message}`);
      if (/limit|quota|exceeded|4006|daily/i.test(e.message)) return;
    }
  }
  if (completed) console.log(`completed languages for ${completed} work(s)`);

  // 2. New works: curated briefs first (10 halls × 10, one per hall per round so every hall grows evenly), then one
  //    invented subject per hall per round.
  const todo = [];
  for (let n = 1; n <= 10; n += 1) for (const g of GALLERIES) {
    const key = briefKey(g.slug, n);
    if (!have.has(key)) todo.push({ g, n, key, orient: g.briefs[n - 1][0], subject: g.briefs[n - 1][1] });
  }
  const per = Object.fromEntries(GALLERIES.map((g) => [g.slug, index.works.filter((w) => w.gallery === g.slug).length]));
  const room = MAX_WORKS - index.works.length;
  for (let round = 0; todo.length < room; round += 1) {
    const before = todo.length;
    for (const g of GALLERIES) {
      const n = Math.max(10, per[g.slug]) + 1 + round;
      if (n > 99 || todo.length >= room) continue;
      const key = `${g.slug}+${n}`;
      if (!have.has(key)) todo.push({ g, n, key, invent: true });
    }
    if (todo.length === before) break;
  }
  console.log(`works in index: ${index.works.length} · to paint (storage cap ${MAX_WORKS}): ${todo.length}`);

  let made = 0;
  for (const t of todo) {
    if (made >= LIMIT || index.works.length >= MAX_WORKS) break;
    if (!(await budget(PER_WORK, 'the next work'))) break;
    const id = `${t.g.slug}-${pad(t.n)}`;
    try {
      if (t.invent) {
        const taken = [...t.g.briefs.map((b) => b[1]), ...index.works.filter((w) => w.gallery === t.g.slug && w.subject).map((w) => w.subject)];
        Object.assign(t, await invent(t.g, taken, t.n));
      }
      const s = await story(t.g, t.subject, t.orient);
      let x = null;
      try { x = await languages(s.title.en, s.story.en); } catch (e) { console.log(`  languages for ${id} later: ${e.message}`); }
      const seed = seedOf(t.key);
      const { png, prompt } = await paint(t.g, t.subject, t.orient, s.scene, seed);
      const d = await derive(id, png);
      const title = { ...(x?.title || {}), ...s.title };
      const doc = {
        id, key: t.key, gallery: t.g.slug, token: t.n, orient: t.orient, subject: t.subject,
        title, story: { ...(x?.story || {}), ...s.story }, scene: s.scene, prompt, seed,
        w: d.w, h: d.h, mw: d.mw, mh: d.mh, colors: d.colors, lqip: d.lqip,
        models: { image: IMAGE, text: s.textModel, languages: x?.model || null, upscale: 'Real-ESRGAN realesr-general-x4v3' },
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
      index.works.push({ id, key: t.key, gallery: t.g.slug, token: t.n, orient: t.orient, subject: t.subject, title, w: d.w, h: d.h, mw: d.mw, mh: d.mh, colors: d.colors, lqip: d.lqip, created: doc.created, ...(x ? {} : { langs: 3 }) });
      await saveIndex();
      made += 1;
      console.log(`✓ ${id} · ${s.title.de} · ${d.mw}×${d.mh} · ${x ? 11 : 3} languages`);
    } catch (e) {
      console.log(`✗ ${id}: ${e.message}`);
      if (/limit|quota|exceeded|4006|daily/i.test(e.message)) break;
    }
  }
  const end = await neuronsToday().catch(() => null);
  console.log(`made ${made} work(s) · REAL neurons today: ${end} (this run ≈ ${end === null ? '?' : end - start})`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
