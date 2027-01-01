import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { printFile } from '../studio/ebay-printful.mjs';

const art = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#a04020' } }).jpeg().toBuffer();
test('print file: cut to the print area where the work fills it, on a clear ground where it does not', async () => {
  const a = await printFile(await art(3000, 4000), { position: { area_width: 1600, area_height: 2400, width: 1800, height: 2400, left: -100, top: 0 } }), m = await sharp(a.body).metadata();
  assert.equal(a.type, 'image/jpeg'); assert.ok(Math.abs(m.width / m.height - 1600 / 2400) < 0.003, `${m.width}x${m.height}`); assert.ok(m.height >= 3990);
  const b = await printFile(await art(1000, 1000), { position: { area_width: 2700, area_height: 1050, width: 987, height: 987, left: 857, top: 32 } }), n = await sharp(b.body).metadata();
  assert.equal(b.type, 'image/png'); assert.ok(Math.abs(n.width / n.height - 2700 / 1050) < 0.01); assert.equal(n.channels, 4);
});
