// Edges of a work (owner, 28 Dec 2026: the site must be professional through and through). The image model sometimes paints
// a picture OF a canvas: hanging on a wall, with its stretcher edge and shadow around it. Printed, that wall would be on
// the buyer's canvas. So such pictures are cropped to the painted face, and new ones are painted again first.
//   KNOWN      the works painted before 28 Dec 2026, checked by eye; share cut from the left, top, right and bottom
//   findEdges  the same for a new picture: a flat strip along at least two sides that ends in a hard, straight line
import sharp from 'sharp';

export const KNOWN = {
  'abstraktion-02': { l: 0.03, t: 0.035, r: 0.03, b: 0.042 },
  'abstraktion-03': { l: 0.085, t: 0.063, r: 0.075, b: 0.07 },
  'abstraktion-06': { l: 0.085, t: 0.055, r: 0.082, b: 0.072 },
  'abstraktion-08': { l: 0.025, t: 0.033, r: 0.018, b: 0.033 },
  'abstraktion-09': { l: 0.045, t: 0.03, r: 0.045, b: 0.038 },
  'abstraktion-10': { l: 0.078, t: 0.038, r: 0.073, b: 0.04 },
  'abstraktion-11': { l: 0.109, t: 0.045, r: 0.118, b: 0.057 },
  'abstraktion-12': { l: 0.022, t: 0.012, r: 0.024, b: 0.015 },
  'abstraktion-13': { l: 0.07, t: 0.053, r: 0.07, b: 0.064 },
  'abstraktion-14': { l: 0.08, t: 0.033, r: 0.076, b: 0.035 },
  'abstraktion-17': { l: 0.028, t: 0.033, r: 0.027, b: 0.038 },
  'abstraktion-18': { l: 0.022, t: 0.024, r: 0.024, b: 0.026 },
  'abstraktion-19': { l: 0.048, t: 0.038, r: 0.065, b: 0.047 },
  'abstraktion-20': { l: 0.116, t: 0.055, r: 0.109, b: 0.063 },
  'abstraktion-22': { l: 0.072, t: 0.055, r: 0.075, b: 0.063 },
  'abstraktion-24': { l: 0.025, t: 0.049, r: 0.025, b: 0.069 },
  'abstraktion-26': { l: 0.078, t: 0.07, r: 0.077, b: 0.06 },
  'abstraktion-27': { l: 0.097, t: 0.075, r: 0.088, b: 0.087 },
  'abstraktion-28': { l: 0.053, t: 0.042, r: 0.052, b: 0.045 },
  'alte-meister-16': { l: 0.022, t: 0.018, r: 0.022, b: 0.018 },
  'moderne-04': { l: 0.03, t: 0.022, r: 0.025, b: 0.025 },
  'moderne-17': { l: 0.056, t: 0.035, r: 0.053, b: 0.045 },
  'portraets-05': { l: 0.018, t: 0.012, r: 0.018, b: 0.012 },
  'portraets-06': { l: 0.018, t: 0.018, r: 0.018, b: 0.018 },
  'traumwelten-20': { l: 0.02, t: 0.022, r: 0.02, b: 0.02 },
};

const SIDES = ['l', 't', 'r', 'b'];

export async function findEdges(buf) {
  const { data, info } = await sharp(buf).resize(600, 600, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const px = (s, k, i) => { const [x, y] = s === 'l' ? [k, i] : s === 'r' ? [W - 1 - k, i] : s === 't' ? [i, k] : [i, H - 1 - k]; const o = (y * W + x) * 3; return [data[o], data[o + 1], data[o + 2]]; };
  const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const cut = {}; let walls = 0;
  for (const s of SIDES) {
    const upright = s === 'l' || s === 'r', dim = upright ? W : H, n = upright ? H : W, a = Math.round(n * 0.12), b = n - a;
    const flat = (k) => { let m = [0, 0, 0], q = 0; for (let i = a; i < b; i += 1) { const p = px(s, k, i); for (const c of [0, 1, 2]) { m[c] += p[c]; q += p[c] ** 2; } } const N = b - a; m = m.map((x) => x / N); return { m, sd: Math.sqrt(Math.max(0, q / N - m[0] ** 2 - m[1] ** 2 - m[2] ** 2) / 3) }; };
    const share = (k) => { let c = 0; for (let i = a; i < b; i += 1) if (far(px(s, k + 1, i), px(s, Math.max(0, k - 2), i)) > 42) c += 1; return c / (b - a); };
    const first = flat(0);
    let run = 0; while (run < dim * 0.2 && flat(run).sd < 13) run += 1;
    let line = 0; for (let k = 2; k < dim * 0.14; k += 1) if (share(k) > 0.62) line = k; // the innermost straight line: the painted face
    if (run >= dim * 0.008 && run < dim * 0.2 && line && first.sd < 13) walls += 1;
    cut[s] = line ? Math.round(((line + 3) / dim) * 1000) / 1000 : 0;
  }
  return walls >= 2 ? Object.fromEntries(SIDES.map((s) => [s, Math.max(0.012, cut[s])])) : null;
}

// The picture without the given shares of its sides, in the same format it came in.
export async function cropEdges(buf, c) {
  const { width, height } = await sharp(buf).metadata();
  const left = Math.round(width * c.l), top = Math.round(height * c.t);
  return sharp(buf).extract({ left, top, width: Math.round(width * (1 - c.r)) - left, height: Math.round(height * (1 - c.b)) - top });
}
