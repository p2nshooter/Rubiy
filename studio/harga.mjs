// Starting price of every work's 1/1 NFT, $50,000 – $100,000,000, measured from the picture itself (owner, 21 Dec 2026:
// "harga tergantung ke unikan, keindahan kualiatas dll"; 22 Dec: "minimal US$50.000 sampai US$100.000.000"; 27 Dec: "harga
// NFT di rubiy.de minimal harga $50k, harga yg lain di sesuaikan dengan keunikan dan kelangkaanya").
//
// Runs in the studio after painting, so every new work gets its price by itself. A price is set ONCE, when the work first
// appears, and never moves on its own afterwards; the owner may set another one in /admin (never below $50,000).
//   src/nft-prices.js          the works priced on 28 Dec 2026 (written by `node studio/harga.mjs --dasar`, public pictures)
//   config/nft-table.json      every work since then (R2, read by src/nft-config.js)
//   studio/nft-measures.json   the raw measures of all works, so that only new pictures are read
//
// Five measures, each turned into a rank among all works (0 = lowest, 1 = highest), then weighted:
//   uniqueness 30 %  distance to the most similar other work (colour layout, tone and structure) – its rarity
//   colour     20 %  colourfulness (Hasler & Süsstrunk)
//   detail     20 %  fine structure (mean gradient strength)
//   contrast   15 %  spread of light and dark
//   tonality   15 %  richness of tones (entropy of the brightness histogram)
// r = the share of all works with a lower score, price = 50,000 · 2,000^(r³), rounded to two significant digits: half of
// the works stay below about $130,000 and the rarest climb steeply towards $100,000,000. The middle band of every public
// picture (the rubiy.de watermark) is left out of the measures.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ready, r2Get, r2GetJSON, r2PutJSON } from './cf.mjs';
import { PRICES } from '../src/nft-prices.js';

const W = 600;
const MIN = 50_000;
const MAX = 100_000_000;
const KEYS = ['unique', 'colour', 'detail', 'contrast', 'tonality'];
const WEIGHT = [0.3, 0.2, 0.2, 0.15, 0.15];
const TABLE = 'config/nft-table.json';
const MEASURES = 'studio/nft-measures.json';

export async function pixels(file) {
  const { data, info } = await sharp(file).resize({ width: W }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const keep = (y) => y < info.height * 0.4 || y >= info.height * 0.6; // skip the watermark band
  return { data, w: info.width, h: info.height, keep };
}

export function measure({ data, w, h, keep }) {
  const lum = new Float64Array(w * h);
  for (let i = 0; i < w * h; i += 1) lum[i] = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
  let n = 0, sum = 0, sq = 0, grad = 0, rg = 0, rg2 = 0, yb = 0, yb2 = 0;
  const hist = new Float64Array(64), hue = new Float64Array(12), tone = new Float64Array(8);
  for (let y = 1; y < h - 1; y += 1) {
    if (!keep(y)) continue;
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x, L = lum[i];
      const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
      n += 1; sum += L; sq += L * L;
      grad += Math.hypot(lum[i + 1] - lum[i - 1], lum[i + w] - lum[i - w]);
      const a = r - g, c = 0.5 * (r + g) - b;
      rg += a; rg2 += a * a; yb += c; yb2 += c * c;
      hist[Math.min(63, L >> 2)] += 1;
      tone[Math.min(7, L >> 5)] += 1;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
      if (mx > mn) {
        let hh = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn);
        hh = ((hh * 60) + 360) % 360;
        hue[Math.floor(hh / 30) % 12] += s;
      }
    }
  }
  const sd = (s1, s2) => Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2));
  const colour = Math.hypot(sd(rg, rg2), sd(yb, yb2)) + 0.3 * Math.hypot(rg / n, yb / n);
  let entropy = 0;
  for (const c of hist) if (c) entropy -= (c / n) * Math.log2(c / n);
  const hs = hue.reduce((a, b) => a + b, 0) || 1;
  const layout = []; // the average colour of each cell of a 6 × 8 grid, without the watermark band
  for (let gy = 0; gy < 8; gy += 1) {
    for (let gx = 0; gx < 6; gx += 1) {
      let k = 0, R = 0, G = 0, B = 0;
      for (let y = Math.floor(gy * h / 8); y < Math.floor((gy + 1) * h / 8); y += 2) {
        if (!keep(y)) continue;
        for (let x = Math.floor(gx * w / 6); x < Math.floor((gx + 1) * w / 6); x += 2) {
          const i = (y * w + x) * 3;
          R += data[i]; G += data[i + 1]; B += data[i + 2]; k += 1;
        }
      }
      if (k) layout.push(R / k / 255, G / k / 255, B / k / 255);
    }
  }
  // the fingerprint for the uniqueness, one byte per value (0–2 → 0–255) so that the file of all works stays small
  const vec = [...layout, ...[...hue].map((v) => (2 * v) / hs), ...[...tone].map((v) => (2 * v) / n)];
  return {
    detail: grad / n, contrast: sd(sum, sq) / 255, tonality: entropy, colour,
    vec: Buffer.from(vec.map((v) => Math.min(255, Math.round(v * 127.5)))).toString('base64'),
  };
}

function dist(a, b) {
  let s = 0;
  const l = Math.min(a.length, b.length);
  for (let i = 0; i < l; i += 1) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s) / 127.5;
}
const nice = (x) => { const p = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
export const priceAt = (r) => Math.max(MIN, Math.min(MAX, nice(MIN * (MAX / MIN) ** (r ** 3))));
// Share of the values below v (ties count half).
function share(vals, v) {
  let lo = 0, eq = 0;
  for (const x of vals) { if (x < v) lo += 1; else if (x === v) eq += 1; }
  return vals.length ? (lo + eq / 2) / vals.length : 0.5;
}
const row = (r, score, ranks) => [priceAt(r), Math.round(score * 1000) / 1000, ...ranks.map((x) => Math.round(x * 100))];
const total = (ranks) => ranks.reduce((s, r, k) => s + WEIGHT[k] * r, 0);

/** All works at once (the first table): ranks 0–1, the highest work at the top price. */
export function firstTable(m) {
  const ids = Object.keys(m).sort();
  const vec = ids.map((id) => Buffer.from(m[id].vec, 'base64'));
  const val = [vec.map((v, i) => Math.min(...vec.map((o, k) => (k === i ? Infinity : dist(v, o)))))];
  for (const k of KEYS.slice(1)) val.push(ids.map((id) => m[id][k]));
  const rank = (vals) => {
    const out = [];
    vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).forEach(([, i], k) => { out[i] = vals.length > 1 ? k / (vals.length - 1) : 1; });
    return out;
  };
  const R = val.map(rank);
  const score = ids.map((_, i) => total(R.map((x) => x[i])));
  const r = rank(score);
  return Object.fromEntries(ids.map((id, i) => [id, row(r[i], score[i], R.map((x) => x[i]))]));
}

/** Rows for the works that have no price yet, ranked among all works; the prices in `table` stay as they are. */
export function priceNew(m, table) {
  const ids = Object.keys(m).sort();
  const fresh = ids.filter((id) => !table[id]);
  if (!fresh.length) return {};
  const vec = Object.fromEntries(ids.map((id) => [id, Buffer.from(m[id].vec, 'base64')]));
  const unique = Object.fromEntries(ids.map((id) => [id, Math.min(...ids.filter((o) => o !== id).map((o) => dist(vec[id], vec[o])))]));
  const cols = [ids.map((id) => unique[id]), ...KEYS.slice(1).map((k) => ids.map((id) => m[id][k]))];
  const ranks = Object.fromEntries(fresh.map((id) => [id, [unique[id], ...KEYS.slice(1).map((k) => m[id][k])].map((v, k) => share(cols[k], v))]));
  const scores = [...ids.filter((id) => table[id]).map((id) => table[id][1]), ...fresh.map((id) => total(ranks[id]))];
  return Object.fromEntries(fresh.map((id) => [id, row(share(scores, total(ranks[id])), total(ranks[id]), ranks[id])]));
}

async function readAll(ids, picture, have = {}) {
  const todo = ids.filter((id) => !have[id]);
  const out = { ...have };
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let id = todo.shift(); id; id = todo.shift()) {
      try {
        const file = await picture(id);
        if (!file) throw new Error('no picture yet');
        out[id] = measure(await pixels(file));
      } catch (e) { console.log(`${id}: ${String(e.message).slice(0, 120)} (next run)`); }
    }
  }));
  return out;
}
function report(table, what) {
  const l = Object.values(table).map((v) => v[0]).sort((a, b) => a - b);
  const at = (q) => l[Math.floor((l.length - 1) * q)].toLocaleString('en-US');
  if (l.length) console.log(`${l.length} ${what} · min $${at(0)} · quarter $${at(0.25)} · median $${at(0.5)} · three quarters $${at(0.75)} · max $${at(1)}`);
}

async function firstRun() {
  const xml = await (await fetch('https://rubiy.de/sitemap.xml')).text();
  const ids = [...new Set([...xml.matchAll(/\/werk\/([a-z-]+-\d{2,4})</g)].map((x) => x[1]))].sort();
  const measures = await readAll(ids, async (id) => {
    const r = await fetch(`https://cdn.rubiy.de/w/${id}.webp`);
    if (!r.ok) throw new Error(String(r.status));
    return Buffer.from(await r.arrayBuffer());
  });
  const table = firstTable(measures);
  const lines = Object.entries(table).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)},`);
  writeFileSync(new URL('../src/nft-prices.js', import.meta.url), [
    `// Written by node studio/harga.mjs --dasar on ${new Date().toISOString().slice(0, 10)} from the public pictures of ${lines.length} works. Do not edit:`,
    '// the owner changes prices in /admin, and works painted later are priced by the studio (config/nft-table.json in R2).',
    '// Per work: [starting price USD, score 0–1, rank % for uniqueness, colour, detail, contrast, tonality].',
    'export const PRICES = {', ...lines, '};', '',
  ].join('\n'));
  report(table, 'works in the first table');
}

async function main() {
  if (process.argv.includes('--dasar')) return firstRun();
  if (!ready()) throw new Error('Cloudflare secrets missing');
  const index = await r2GetJSON('rubiy-data', 'index.json');
  const ids = (index?.works || []).map((w) => w.id);
  if (!ids.length) throw new Error('no works in the index');
  const table = (await r2GetJSON('rubiy-data', TABLE)) || {};
  if (ids.every((id) => table[id] || PRICES[id])) return console.log(`${ids.length} works, all priced`);
  const measures = await readAll(ids, (id) => r2Get('rubiy-art', `w/${id}.webp`), (await r2GetJSON('rubiy-data', MEASURES)) || {});
  const rows = priceNew(measures, { ...PRICES, ...table });
  await r2PutJSON('rubiy-data', MEASURES, measures);
  await r2PutJSON('rubiy-data', TABLE, { ...table, ...rows });
  return report(rows, 'new works priced');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
