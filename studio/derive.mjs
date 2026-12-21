// Public and private images of a work, made from its print master (owner, 21 Dec 2026: "Kasih tanda air di tengah di
// setiap karya dengan tulisan nama website biar ga di download pengunjung, tanda air hilang klo di beli dan dikirim untuk
// di cetak ke printify dan saat buyer claim bonus NFT nya, buyer sendiri ga bisa download file master nya").
//   rubiy-art  (public, cdn.rubiy.de): w/ 1600 px · t/ 640 px · og/ 1200×630, all with the centred RUBIY.DE watermark
//   rubiy-data (private):              nft/<id>.webp 1600 px without watermark, served only for claimed NFTs
// The print master itself (rubiy-data master/, master-sq/) never leaves the private bucket except to Printify, through a
// signed, expiring link (src/orders.js).
import sharp from 'sharp';

export const MARK = 'RUBIY.DE';
export const WATERMARK_VERSION = 1; // raise when the watermark changes: studio/watermark.mjs then redoes every work

// The watermark for an image of w×h pixels: wide-spaced capitals across the middle, white with a soft dark outline so it
// reads on light and dark paintings alike, two hairlines framing it.
export function markSvg(w, h) {
  const fs = Math.round(Math.min(w * 0.072, h * 0.16));
  const ls = Math.round(fs * 0.2);
  const cx = Math.round(w / 2), base = Math.round(h / 2 + fs * 0.36);
  const half = Math.round(fs * 3.9), gap = Math.round(fs * 0.95), hw = Math.max(1, Math.round(fs * 0.035));
  const text = (extra) => `<text x="${cx}" y="${base}" text-anchor="middle" font-family="DejaVu Serif, Liberation Serif, Georgia, serif" font-weight="bold" font-size="${fs}" letter-spacing="${ls}" ${extra}>${MARK}</text>`;
  const rule = (y) => `<rect x="${cx - half}" y="${y}" width="${half * 2}" height="${hw}" fill="#fff" fill-opacity="0.55"/>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<g opacity="0.62">
${text(`fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="${Math.max(2, Math.round(fs * 0.07))}" stroke-linejoin="round"`)}
${text('fill="#fff" fill-opacity="0.82"')}
${rule(Math.round(h / 2 - gap))}${rule(Math.round(h / 2 + gap - hw))}
</g></svg>`);
}

// Puts the watermark on an image buffer (any format sharp reads) and returns raw pixels in a new sharp pipeline.
export async function watermark(buf) {
  const { width, height } = await sharp(buf).metadata();
  return sharp(buf).composite([{ input: markSvg(width, height), top: 0, left: 0 }]);
}

// Every derived image of a work from its master: public (watermarked) and the clean NFT picture.
export async function derivedImages(master) {
  const nft = await sharp(master).resize(1600, 1600, { fit: 'inside' }).webp({ quality: 84, effort: 5 }).toBuffer();
  const web = await (await watermark(nft)).webp({ quality: 84, effort: 5 }).toBuffer();
  const small = await sharp(master).resize(640, 640, { fit: 'inside' }).toBuffer();
  const thumb = await (await watermark(small)).webp({ quality: 78, effort: 5 }).toBuffer();
  const bg = await sharp(master).resize(1200, 630, { fit: 'cover' }).blur(28).modulate({ brightness: 0.55 }).toBuffer();
  const fg = await (await watermark(await sharp(master).resize(1100, 590, { fit: 'inside' }).toBuffer())).png().toBuffer();
  const og = await sharp(bg).composite([{ input: fg, gravity: 'center' }]).jpeg({ quality: 84 }).toBuffer();
  return { nft, web, thumb, og };
}
