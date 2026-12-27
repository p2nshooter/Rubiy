// Starting price of every work's 1/1 NFT, from $50,000 to $10,000,000, measured from the picture itself (owner, 21 Dec 2026:
// "harga tergantung ke unikan, keindahan kualiatas dll"; 27 Dec 2026: "harga NFT di rubiy.de minimal harga $50k, harga yg
// lain di sesuaikan dengan keunikan dan kelangkaanya"). The owner can change any price in /admin (never below $50,000);
// this only sets where each work starts. Writes src/nft-prices.js. Run: node scripts/nft-prices.mjs [site]
//
// Five measures, each turned into a rank among all works (0 = lowest, 1 = highest), then weighted:
//   uniqueness 30 %  distance to the most similar other work (colour layout, tone and structure) – its rarity
//   colour     20 %  colourfulness (Hasler & Süsstrunk)
//   detail     20 %  fine structure (mean gradient strength)
//   contrast   15 %  spread of light and dark
//   tonality   15 %  richness of tones (entropy of the brightness histogram)
// The works are ranked by that score, r = rank / (n − 1), and price = 50,000 · 200^(r^1.5), rounded to two significant
// digits: the lowest work starts at $50,000, the highest at $10,000,000, and the rarest works climb steeply. The middle band
// of every public picture (the rubiy.de watermark) is left out of the measures.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const SITE = (process.argv[2] || 'https://rubiy.de').replace(/\/$/, '');
const CDN = SITE.replace('://', '://cdn.');
const W = 600;
const MIN = 50_000;
const MAX = 10_000_000;

async function pixels(id) {
  const res = await fetch(`${CDN}/w/${id}.webp`);
  if (!res.ok) throw new Error(`${id}: ${res.status}`);
  const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: W }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const keep = (y) => y < info.height * 0.4 || y >= info.height * 0.6; // skip the watermark band
  return { data, w: info.width, h: info.height, keep };
}

function measure({ data, w, h, keep }) {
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
  const mean = sum / n;
  const sd = (s1, s2) => Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2));
  const colour = Math.hypot(sd(rg, rg2), sd(yb, yb2)) + 0.3 * Math.hypot(rg / n, yb / n);
  let entropy = 0;
  for (const c of hist) if (c) entropy -= (c / n) * Math.log2(c / n);
  const hs = hue.reduce((a, b) => a + b, 0) || 1;
  // layout: mean colour of a 6 × 8 grid (watermark band included in neither half)
  const layout = [];
  for (let gy = 0; gy < 8; gy += 1) for (let gx = 0; gx < 6; gx += 1) {
    let k = 0, R = 0, G = 0, B = 0;
    for (let y = Math.floor(gy * h / 8); y < Math.floor((gy + 1) * h / 8); y += 2) {
      if (!keep(y)) continue;
      for (let x = Math.floor(gx * w / 6); x < Math.floor((gx + 1) * w / 6); x += 2) { const i = (y * w + x) * 3; R += data[i]; G += data[i + 1]; B += data[i + 2]; k += 1; }
    }
    if (k) layout.push(R / k / 255, G / k / 255, B / k / 255);
  }
  return {
    detail: grad / n, contrast: sd(sum, sq) / 255, tonality: entropy, colour,
    vec: [...layout, ...[...hue].map((v) => (2 * v) / hs), ...[...tone].map((v) => (2 * v) / n)], mean,
  };
}

const rank = (vals) => {
  const order = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(vals.length);
  order.forEach(([, i], k) => { out[i] = vals.length > 1 ? k / (vals.length - 1) : 1; });
  return out;
};
const nice = (x) => { if (x <= 10) return 10; const p = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };

const xml = await (await fetch(`${SITE}/sitemap.xml`)).text();
const ids = [...new Set([...xml.matchAll(/\/werk\/([a-z-]+-\d{2,3})</g)].map((m) => m[1]))].sort();
if (!ids.length) throw new Error('no works in sitemap');
const m = [];
for (const id of ids) { m.push({ id, ...measure(await pixels(id)) }); process.stdout.write('.'); }
console.log();
const dist = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));
for (const a of m) a.unique = Math.min(...m.filter((b) => b !== a).map((b) => dist(a.vec, b.vec)));
const R = Object.fromEntries(['unique', 'colour', 'detail', 'contrast', 'tonality'].map((k) => [k, rank(m.map((x) => x[k]))]));
const score = m.map((_, i) => 0.3 * R.unique[i] + 0.2 * R.colour[i] + 0.2 * R.detail[i] + 0.15 * R.contrast[i] + 0.15 * R.tonality[i]);
const r = rank(score);
const out = {};
m.forEach((x, i) => {
  const usd = r[i] >= 1 ? MAX : Math.max(MIN, Math.min(MAX, nice(MIN * (MAX / MIN) ** (r[i] ** 1.5))));
  out[x.id] = [usd, Math.round(score[i] * 1000) / 1000, ...['unique', 'colour', 'detail', 'contrast', 'tonality'].map((k) => Math.round(R[k][i] * 100))];
});
writeFileSync(new URL('../src/nft-prices.js', import.meta.url), `// Generated by scripts/nft-prices.mjs on ${new Date().toISOString().slice(0, 10)} from the public pictures of ${ids.length} works. Do not edit:
// the owner changes prices in /admin. Per work: [starting price USD, score 0–1, rank % for uniqueness, colour, detail,
// contrast, tonality].
export const PRICES = ${JSON.stringify(out, null, 0).replace(/\],"/g, '],\n  "').replace(/^\{/, '{\n  ').replace(/\}$/, ',\n}')};
`);
const list = Object.values(out).map((v) => v[0]).sort((a, b) => a - b);
console.log(`${ids.length} works · min $${list[0]} · median $${list[Math.floor(list.length / 2)]} · max $${list.at(-1)}`);
