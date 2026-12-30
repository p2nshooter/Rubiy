// Public and private images of a work, made from its print master (owner, 21 Dec 2026: "Kasih tanda air di tengah di
// setiap karya dengan tulisan nama website biar ga di download pengunjung, tanda air hilang klo di beli dan dikirim untuk
// di cetak ke printify dan saat buyer claim bonus NFT nya, buyer sendiri ga bisa download file master nya").
//   rubiy-art  (public, cdn.rubiy.de): w/ 1600 px · t/ 640 px · og/ 1200×630, all with the centred RUBIY.DE watermark
//   rubiy-data (private):              nft/<id>.webp 1600 px without watermark, served only for claimed NFTs
// The print master itself (rubiy-data master/, master-sq/) never leaves the private bucket except to Printify, through a
// signed, expiring link (src/orders.js).
import sharp from 'sharp';

export const MARK = 'RUBIY.DE';
export const WATERMARK_VERSION = 2; // raise when the watermark changes: studio/watermark.mjs then redoes every work

// The watermark for an image of w×h pixels (version 2, owner, 28 Dec 2026: „tanda air yg masih blm muncul“ – version 1 was
// too thin to notice on a phone): RUBIY.DE across two thirds of the width, white with a dark outline and a soft shadow so it
// reads on light and dark paintings alike, two gold hairlines framing it, and the address small in the lower corner.
export function markSvg(w, h) {
  const fs = Math.round(Math.min(w * 0.088, h * 0.2));
  const ls = Math.round(fs * 0.2);
  const cx = Math.round(w / 2 + ls / 2), base = Math.round(h / 2 + fs * 0.36);
  const half = Math.round(fs * 3.75), gap = Math.round(fs * 0.98), hw = Math.max(1, Math.round(fs * 0.045));
  const font = 'font-family="DejaVu Serif, Liberation Serif, Georgia, serif" font-weight="bold"';
  const text = (extra, dy = 0) => `<text x="${cx}" y="${base + dy}" text-anchor="middle" ${font} font-size="${fs}" letter-spacing="${ls}" ${extra}>${MARK}</text>`;
  const rule = (y) => `<rect x="${Math.round(w / 2) - half}" y="${y + 1}" width="${half * 2}" height="${hw}" fill="#000" fill-opacity="0.35"/><rect x="${Math.round(w / 2) - half}" y="${y}" width="${half * 2}" height="${hw}" fill="#f4dfa8" fill-opacity="0.85"/>`;
  const cs = Math.max(9, Math.round(w * 0.021)), pad = Math.round(cs * 0.9);
  const corner = (extra) => `<text x="${w - pad}" y="${h - pad}" text-anchor="end" ${font} font-size="${cs}" letter-spacing="${Math.round(cs * 0.12)}" ${extra}>© ${MARK}</text>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><filter id="s" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="${(fs * 0.09).toFixed(1)}"/></filter></defs>
<g opacity="0.8">
${text('fill="#000" fill-opacity="0.6" filter="url(#s)"', Math.round(fs * 0.05))}
${text(`fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="${Math.max(2, Math.round(fs * 0.085))}" stroke-linejoin="round"`)}
${text('fill="#fff" fill-opacity="0.92"')}
${rule(Math.round(h / 2 - gap))}${rule(Math.round(h / 2 + gap - hw))}
${corner(`fill="none" stroke="#000" stroke-opacity="0.55" stroke-width="${Math.max(2, Math.round(cs * 0.16))}" stroke-linejoin="round"`)}${corner('fill="#fff" fill-opacity="0.92"')}
</g></svg>`);
}

// Puts the watermark on an image buffer (any format sharp reads) and returns raw pixels in a new sharp pipeline.
export async function watermark(buf) {
  const { width, height } = await sharp(buf).metadata();
  return sharp(buf).composite([{ input: markSvg(width, height), top: 0, left: 0 }]);
}

// Every derived image of a work from its master: public (watermarked) and the clean NFT picture.
export async function derivedImages(master) {
  const nft = await sharp(master).resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84, effort: 5 }).toBuffer();
  const web = await (await watermark(nft)).webp({ quality: 84, effort: 5 }).toBuffer();
  const small = await sharp(master).resize(640, 640, { fit: 'inside' }).toBuffer();
  const thumb = await (await watermark(small)).webp({ quality: 78, effort: 5 }).toBuffer();
  const bg = await sharp(master).resize(1200, 630, { fit: 'cover' }).blur(28).modulate({ brightness: 0.55 }).toBuffer();
  const fg = await (await watermark(await sharp(master).resize(1100, 590, { fit: 'inside' }).toBuffer())).png().toBuffer();
  const og = await sharp(bg).composite([{ input: fg, gravity: 'center' }]).jpeg({ quality: 84 }).toBuffer();
  return { nft, web, thumb, og };
}
