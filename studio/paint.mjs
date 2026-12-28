// Rubiy studio: paints the collection with the FREE Workers AI allocation of the account and writes every work to R2.
//
// Owner's rules: free services only; Workers AI only inside the free 10,000 neurons per day (reset 00:00 UTC). The
// studio counts what it spends from the token counts and image tiles Workers AI bills, in studio/day-<date>.json (R2),
// shared by every run of the day, and also reads the account's usage (GraphQL, which lags by hours). It stops at the
// higher of the two before BATAS_NEURON (default 8,700; the rest stays for the site's chat). A 4006 answer ("daily free
// allocation used up") ends the day for every later run. Several runs a day continue until DAILY works are made.
//
// Texts come from free services outside Workers AI (studio/teks.mjs); only when all of them are used up does Workers AI
// (Gemma 4 26B A4B, thinking off) write. Per work: title + story in DE/EN/FR and the English scene → the
// same title and story written natively in the site's eight other languages (id, ar, hi, ja, zh, ko, es, pt; same model)
// → painting 768×1024 / 1024×768 / 1024×1024 (FLUX.2 [klein] 4B, 104 neurons;
// squares FLUX.1 [schnell], 58 neurons) → stored as a small original; print
// files are enlarged by the Worker only when they are fetched (src/print.js, Cloudflare Images) + web derivatives.
// After the 100 curated briefs the engine invents one new subject per hall and round (key "<slug>+<n>").
// Works that still lack one of the eight languages are completed first, before anything new is painted.
// Storage: R2's free 10 GB are per account – no new work once the account stores STORAGE_CAP_GB (default 9).
//   rubiy-art  (public, cdn.rubiy.de): w/<id>.webp 1600 px · t/<id>.webp 640 px · og/<id>.jpg 1200×630 – all with the
//                                      centred RUBIY.DE watermark (studio/derive.mjs)
//   rubiy-data (private):              works/<id>.json · master/<id>.jpg · master-sq/<id>.jpg · index.json ·
//                                      nft/<id>.webp (1600 px, no watermark: shown only once the work's NFT is claimed) ·
//                                      studio/day-<date>.json (the day's count)
import { mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';
import { GALLERIES, SIZES, briefKey } from '../src/galleries.js';
import { ready, neuronsToday, storageBytes, aiImage, aiSquare, aiText, r2Put, r2PutJSON, r2GetJSON, ensureBucket } from './cf.mjs';
import { derivedImages } from './derive.mjs';
import { findEdges, cropEdges } from './edges.mjs';
import { freeText, used } from './teks.mjs';

const BATAS = Math.min(Number(process.env.BATAS_NEURON || 8700), 9500);
const DAILY = Number(process.env.DAILY || 100); // works per UTC day, over every run of the day
const LIMIT = Number(process.env.LIMIT || DAILY); // works per run
const CAP = Number(process.env.STORAGE_CAP_GB || 9) * 1e9;
const PER_WORK = 215; // ceiling for one work: the painting (≈ 58 square, ≈ 104 otherwise) and one repainting
const PER_TEXT = 150; // ceiling for a work's texts when Workers AI has to write them
const WORK_BYTES = 2e6; // room kept for one work's files before painting it (small original + web copies ≈ 1.5 MB)
const EXTRA = ['id', 'ar', 'hi', 'ja', 'zh', 'ko', 'es', 'pt'];
const LANG_NAMES = { id: 'Indonesian (Bahasa Indonesia)', ar: 'Modern Standard Arabic', hi: 'Hindi (Devanagari)', ja: 'Japanese', zh: 'Simplified Chinese', ko: 'Korean', es: 'Spanish', pt: 'European Portuguese' };
const CJK = new Set(['ja', 'zh', 'ko']);
const IMAGE = '@cf/black-forest-labs/flux-2-klein-4b';
const SQUARE = '@cf/black-forest-labs/flux-1-schnell'; // square works: 1024×1024 at little more than half the price
const TEXT = process.env.TEXT_MODEL || '@cf/google/gemma-4-26b-a4b-it';
// Workers AI prices in neurons (Cloudflare's pricing page, 22 Dec 2026), used to count what each call costs.
const RATE = { '@cf/google/gemma-4-26b-a4b-it': [9091, 27273] }; // per million input / output tokens
const TILE = 26.05; // FLUX.2 [klein] 4B, per 512×512 output tile
const STEPS = 4;
const SQUARE_COST = 4 * 4.8 + STEPS * 9.6; // FLUX.1 [schnell]: 4.80 per 512² tile + 9.60 per step (Cloudflare's price list)
const TMP = process.env.RUNNER_TEMP ? join(process.env.RUNNER_TEMP, 'rubiy') : '/tmp/rubiy-studio';
mkdirSync(TMP, { recursive: true });

const seedOf = (key) => createHash('sha256').update(`rubiy:${key}`).digest().readUInt32BE(0) % 2_000_000_000;
const pad = (n) => String(n).padStart(2, '0');

function parseJSON(t) {
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s < 0 || e <= s) throw new Error('no JSON in answer');
  return JSON.parse(t.slice(s, e + 1));
}

// ---------- the day's count (one studio run at a time: the workflow's concurrency group) ----------
const today = () => new Date().toISOString().slice(0, 10);
let day;
async function loadDay() {
  const d = today();
  day = (await r2GetJSON('rubiy-data', `studio/day-${d}.json`)) || { date: d, neurons: 0, works: 0, runs: 0 };
}
const saveDay = () => r2PutJSON('rubiy-data', `studio/day-${day.date}.json`, { ...day, updated: new Date().toISOString() });
const spend = (n) => { day.neurons = Math.round((day.neurons + n) * 100) / 100; };
const QUOTA = /4006|daily free allocation|used up your daily/i;
const tiles = (w, h) => Math.ceil(w / 512) * Math.ceil(h / 512);

// Room left before the stop line? The higher of our own count and the account's reading decides (owner's rule: never past
// the free daily allocation).
async function budget(need, what) {
  if (today() !== day.date) { await saveDay(); await loadDay(); console.log(`new UTC day ${day.date}`); }
  if (day.exhausted) { console.log(`stop before ${what}: the free daily allocation is used up`); return false; }
  const g = await neuronsToday().catch(() => 0);
  const used = Math.max(day.neurons, g);
  if (used + need > BATAS) { console.log(`stop before ${what}: ${Math.round(used)} neurons used today + ${need} would pass ${BATAS} — continues after 00:00 UTC`); return false; }
  return true;
}

// A text call, counted from the tokens Workers AI reports; without counts, the most the call could have cost.
let jsonMode = true;
async function text(messages, { maxTokens, temperature }) {
  const opts = { max_tokens: maxTokens, temperature, chat_template_kwargs: { enable_thinking: false }, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) };
  let out;
  try {
    out = await aiText(TEXT, messages, opts);
  } catch (e) {
    if (!jsonMode || QUOTA.test(e.message) || !/response_format|json/i.test(e.message)) throw e;
    jsonMode = false; // the model refused JSON mode: ask without it (the prompt asks for JSON anyway)
    delete opts.response_format;
    out = await aiText(TEXT, messages, opts);
  }
  const [rin, rout] = RATE[TEXT] || [31876, 50488];
  const u = out.usage;
  const n = Number.isFinite(Number(u?.prompt_tokens)) && Number.isFinite(Number(u?.completion_tokens))
    ? (Number(u.prompt_tokens) * rin + Number(u.completion_tokens) * rout) / 1e6
    : (4000 * rin + maxTokens * rout) / 1e6;
  spend(n);
  return out.text;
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
"story": {"de","en","fr"} – 80 to 110 words each, present tense, 2 short paragraphs separated by "\\n\\n",
"scene": a rich English visual description (50–80 words) of exactly what the painting shows: composition, light, colours,
         textures, details that tell the story. No text, letters, signatures or frames in the picture.`;
}

async function story(g, subject, orient) {
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: ask(g, subject, orient) }];
  const check = (t) => {
    const j = parseJSON(t);
    for (const k of ['de', 'en', 'fr']) {
      if (!j.title?.[k] || !j.story?.[k] || j.story[k].split(/\s+/).length < 55) throw new Error(`incomplete ${k}`);
      j.title[k] = j.title[k].replace(/^["'„“«\s]+|["'“”»\s]+$/g, '');
    }
    if (!j.scene || j.scene.length < 80) throw new Error('scene missing');
    return j;
  };
  const free = await freeText(messages, { maxTokens: 1800, temperature: 0.8, check });
  if (free) return { ...free.value, textModel: free.from };
  if (!(await budget(PER_TEXT, 'writing with Workers AI'))) throw new Error('4006 no free text source left today');
  let last;
  for (const temperature of [0.8, 0.6]) {
    try {
      return { ...check(await text(messages, { maxTokens: 1500, temperature })), textModel: TEXT };
    } catch (e) {
      if (QUOTA.test(e.message)) throw e;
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
  const check = (raw) => {
    const j = parseJSON(raw);
    for (const l of EXTRA) {
      const t = String(j.title?.[l] || '').replace(/^["'„“«「『\s]+|["'“”»」』\s]+$/g, '');
      const st = String(j.story?.[l] || '').trim();
      const long = CJK.has(l) ? st.replace(/\s/g, '').length >= 80 : st.split(/\s+/).length >= 40;
      if (!t || !long) throw new Error(`incomplete ${l}`);
      if (['ar', 'hi', 'ja', 'zh', 'ko'].includes(l) && (st.match(/[A-Za-z]/g) || []).length > st.length * 0.2) throw new Error(`${l} looks untranslated`);
      j.title[l] = t; j.story[l] = st;
    }
    return j;
  };
  const free = await freeText(messages, { maxTokens: 6000, temperature: 0.5, check });
  if (free) return { title: free.value.title, story: free.value.story, model: free.from };
  if (!(await budget(PER_TEXT, 'the other languages with Workers AI'))) throw new Error('no free text source left today');
  let last;
  for (const temperature of [0.5, 0.35]) {
    try {
      const j = check(await text(messages, { maxTokens: 4000, temperature }));
      return { title: j.title, story: j.story, model: TEXT };
    } catch (e) {
      if (QUOTA.test(e.message)) throw e;
      last = e;
    }
  }
  throw last;
}

// A new subject for a hall once its ten curated briefs are painted: original, in the hall's spirit, unlike its others.
async function invent(g, taken, n) {
  const orient = ['P', 'S', 'L', 'S'][seedOf(`${g.slug}+${n}`) % 4]; // every second work a square: it costs half the neurons
  const shape = { P: 'portrait', L: 'landscape', S: 'square' }[orient];
  const messages = [
    { role: 'system', content: 'You invent subjects for original paintings in a gallery. No real persons, no famous artists, no brands, no copies of existing paintings, no text in the picture.' },
    { role: 'user', content: `Gallery hall: "${g.name.en}" – ${g.line.en}\nStyle: ${g.style}\nSubjects already in this hall:\n- ${taken.join('\n- ')}\n\nInvent ONE new subject for a ${shape} painting that fits this hall and differs clearly from every subject above (place, time of day, figures, mood). Return ONLY JSON: {"subject": "one sentence, 12 to 28 words, in English"}` },
  ];
  const check = (t) => {
    const subject = String(parseJSON(t).subject || '').trim();
    if (subject.split(/\s+/).length < 8) throw new Error('no subject');
    return subject;
  };
  const free = await freeText(messages, { maxTokens: 300, temperature: 0.95, check });
  if (free) return { orient, subject: free.value };
  if (!(await budget(PER_TEXT, 'a new subject with Workers AI'))) throw new Error('4006 no free text source left today');
  return { orient, subject: check(await text(messages, { maxTokens: 220, temperature: 0.95 })) };
}

// The picture itself, never a picture of a canvas on a wall: the words "canvas", "frame" and "border" stay out of the prompt
// (the model paints what it reads), and the result is checked for a wall around it (studio/edges.mjs).
async function paintOnce(g, subject, orient, scene, seed) {
  const [w, h] = SIZES[orient];
  const style = g.style.replace(/ on canvas/g, '');
  const prompt = `${scene} Subject: ${subject}. Rendered as ${style}. The scene fills the whole image and runs off all four sides, seen straight on at close range, visible brushwork, museum-quality fine art, masterful composition, harmonious colour, free of any lettering.`;
  if (orient === 'S') {
    const png = await aiSquare(SQUARE, prompt.slice(0, 2000), STEPS);
    spend(SQUARE_COST);
    return { png, prompt, model: SQUARE };
  }
  let png;
  try {
    png = await aiImage(IMAGE, prompt, w, h, seed);
  } catch (e) {
    if (!(e.status === 400 && /seed/i.test(e.message))) throw e;
    png = await aiImage(IMAGE, prompt, w, h);
  }
  spend(tiles(w, h) * TILE);
  return { png, prompt, model: IMAGE };
}
async function paint(g, subject, orient, scene, seed) {
  const first = await paintOnce(g, subject, orient, scene, seed);
  if (!(await findEdges(first.png))) return first;
  const second = await paintOnce(g, subject, orient, scene, (seed + 7919) % 2_000_000_000);
  const e = await findEdges(second.png);
  if (!e) return second;
  return { ...second, png: await (await cropEdges(second.png, e)).png().toBuffer() };
}

async function palette(buf) {
  const { data } = await sharp(buf).resize(4, 4, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = [];
  for (let i = 0; i < data.length; i += 3) out.push(`#${[data[i], data[i + 1], data[i + 2]].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
  return [...new Set(out)].slice(0, 6);
}

async function derive(id, rawPng) {
  // The stored original stays small (owner, 22 Dec 2026: „saat download otomatis di Resize ... klo file aslinya kecil
  // aja“): the Worker enlarges a print file only when Printify or the owner fetches it (src/print.js).
  const meta = await sharp(rawPng).metadata();
  const master = await sharp(rawPng).jpeg({ quality: 95, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
  const side = Math.min(meta.width, meta.height);
  const sq = await sharp(rawPng).extract({ left: Math.floor((meta.width - side) / 2), top: Math.floor((meta.height - side) / 2), width: side, height: side }).jpeg({ quality: 95, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
  const { nft, web, thumb, og } = await derivedImages(rawPng);
  const lqip = `data:image/webp;base64,${(await sharp(rawPng).resize(24, 24, { fit: 'inside' }).webp({ quality: 40 }).toBuffer()).toString('base64')}`;
  const webMeta = await sharp(web).metadata();
  return { master, sq, nft, web, thumb, og, lqip, mw: meta.width, mh: meta.height, w: webMeta.width, h: webMeta.height, colors: await palette(rawPng) };
}

async function main() {
  if (!ready()) { console.log('Cloudflare secrets missing — nothing painted'); return; }
  for (const b of ['rubiy-art', 'rubiy-data']) console.log(`bucket ${b}: ${await ensureBucket(b)}`);
  await loadDay();
  day.runs += 1;
  const index = (await r2GetJSON('rubiy-data', 'index.json')) || { works: [] };
  const have = new Set(index.works.map((w) => w.key));
  const graph = await neuronsToday().catch(() => null);
  let stored = await storageBytes().catch((e) => { console.log(e.message); return null; });
  console.log(`today ${day.date}: ${day.works} of ${DAILY} works made · counted ${day.neurons} neurons · account usage (GraphQL, lags) ${graph === null ? '?' : Math.round(graph)} · stop line ${BATAS}`);
  console.log(`R2 on the account: ${stored === null ? '?' : `${(stored / 1e9).toFixed(2)} GB`} of the ${CAP / 1e9} GB cap · works in index: ${index.works.length}`);
  const done = async (why) => { console.log(why); await saveDay(); };
  if (day.exhausted) return done('the free daily allocation is used up today — the studio continues after 00:00 UTC');
  if (day.works >= DAILY) return done(`today's ${DAILY} works are made — the studio continues tomorrow`);

  const quota = async (e) => {
    if (!QUOTA.test(e.message)) return false;
    day.exhausted = new Date().toISOString();
    await saveDay();
    console.log('the free daily allocation is used up — every later run today stops at once');
    return true;
  };
  const saveIndex = async () => { index.updated = new Date().toISOString(); await r2PutJSON('rubiy-data', 'index.json', index); };

  // 1. New works whose language call failed (marked langs: 3) get their eight languages first. Works painted before
  //    this studio wrote eleven languages are translated by hand in the repository (src/locales/works), not here.
  let completed = 0;
  for (const w of index.works) {
    if (w.langs !== 3) continue;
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
      await saveDay();
      completed += 1;
      console.log(`✓ languages ${w.id}`);
    } catch (e) {
      console.log(`✗ languages ${w.id}: ${e.message}`);
      if (/no free text source/.test(e.message)) break;
      if (await quota(e)) return;
    }
  }
  if (completed) console.log(`completed languages for ${completed} work(s)`);

  // 2. New works: curated briefs first (10 halls × 10, one per hall per round so every hall grows evenly), then one
  //    invented subject per hall per round (up to 999 per hall: the token id of the hall's NFT contract).
  const todo = [];
  for (let n = 1; n <= 10; n += 1) for (const g of GALLERIES) {
    const key = briefKey(g.slug, n);
    if (!have.has(key)) todo.push({ g, n, key, orient: g.briefs[n - 1][0], subject: g.briefs[n - 1][1] });
  }
  const want = Math.min(LIMIT, DAILY - day.works);
  const per = Object.fromEntries(GALLERIES.map((g) => [g.slug, index.works.filter((w) => w.gallery === g.slug).length]));
  for (let round = 0; todo.length < want + 20; round += 1) {
    const before = todo.length;
    for (const g of GALLERIES) {
      const n = Math.max(10, per[g.slug]) + 1 + round;
      if (n > 999) continue;
      const key = `${g.slug}+${n}`;
      if (!have.has(key)) todo.push({ g, n, key, invent: true });
    }
    if (todo.length === before) break;
  }
  console.log(`to paint in this run: up to ${want}`);

  let made = 0;
  for (const t of todo) {
    if (made >= want) break;
    if (stored !== null && stored + WORK_BYTES > CAP) { console.log(`stop: R2 holds ${(stored / 1e9).toFixed(2)} GB, the cap is ${CAP / 1e9} GB (free tier 10 GB per account)`); break; }
    if (!(await budget(PER_WORK, 'the next work'))) break;
    const id = `${t.g.slug}-${pad(t.n)}`;
    const before = day.neurons;
    try {
      if (t.invent) {
        const taken = [...t.g.briefs.map((b) => b[1]), ...index.works.filter((w) => w.gallery === t.g.slug && w.subject).map((w) => w.subject)];
        Object.assign(t, await invent(t.g, taken, t.n));
      }
      const s = await story(t.g, t.subject, t.orient);
      let x = null;
      try { x = await languages(s.title.en, s.story.en); } catch (e) { if (QUOTA.test(e.message)) throw e; console.log(`  languages for ${id} later: ${e.message}`); }
      const seed = seedOf(t.key);
      const { png, prompt, model } = await paint(t.g, t.subject, t.orient, s.scene, seed);
      const d = await derive(id, png);
      const title = { ...(x?.title || {}), ...s.title };
      const doc = {
        id, key: t.key, gallery: t.g.slug, token: t.n, orient: t.orient, subject: t.subject,
        title, story: { ...(x?.story || {}), ...s.story }, scene: s.scene, prompt, seed,
        w: d.w, h: d.h, mw: d.mw, mh: d.mh, colors: d.colors, lqip: d.lqip,
        models: { image: model, text: s.textModel, languages: x?.model || null, upscale: 'on fetch (Cloudflare Images)' },
        created: new Date().toISOString(),
      };
      const files = [
        ['rubiy-data', `master/${id}.jpg`, d.master, 'image/jpeg'],
        ['rubiy-data', `master-sq/${id}.jpg`, d.sq, 'image/jpeg'],
        ['rubiy-data', `nft/${id}.webp`, d.nft, 'image/webp'],
        ['rubiy-art', `w/${id}.webp`, d.web, 'image/webp'],
        ['rubiy-art', `t/${id}.webp`, d.thumb, 'image/webp'],
        ['rubiy-art', `og/${id}.jpg`, d.og, 'image/jpeg'],
      ];
      const cache = { 'cache-control': 'public, max-age=31536000, immutable' };
      for (const [bucket, key, body, type] of files) await r2Put(bucket, key, body, type, bucket === 'rubiy-art' ? cache : {});
      await r2PutJSON('rubiy-data', `works/${id}.json`, doc);
      const bytes = files.reduce((n, f) => n + f[2].length, 0);
      if (stored !== null) stored += bytes;
      index.works = index.works.filter((w) => w.id !== id);
      index.works.push({ id, key: t.key, gallery: t.g.slug, token: t.n, orient: t.orient, subject: t.subject, title, w: d.w, h: d.h, mw: d.mw, mh: d.mh, colors: d.colors, lqip: d.lqip, created: doc.created, ...(x ? {} : { langs: 3 }) });
      await saveIndex();
      made += 1;
      day.works += 1;
      await saveDay();
      console.log(`✓ ${id} · ${s.title.de} · ${d.mw}×${d.mh} · ${x ? 11 : 3} languages · ${Math.round(day.neurons - before)} neurons · ${(bytes / 1e6).toFixed(1)} MB`);
    } catch (e) {
      console.log(`✗ ${id}: ${e.message}`);
      await saveDay();
      if (await quota(e)) break;
    }
  }
  console.log(`texts written by: ${Object.entries(used).map(([k, n]) => `${k} ${n}×`).join(' · ') || 'Workers AI only'}`);
  const end = await neuronsToday().catch(() => null);
  console.log(`made ${made} work(s) in this run · today ${day.works} of ${DAILY} · counted ${day.neurons} neurons today · account usage (GraphQL, lags) ${end === null ? '?' : Math.round(end)}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
