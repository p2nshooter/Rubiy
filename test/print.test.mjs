// Print files are enlarged only when fetched (owner, 22 Dec 2026): src/print.js with a stand-in Images binding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { printFile, printCheck, printSize, PRINT_LONG, DOWNLOAD_LONG } from '../src/print.js';

class R2 {
  constructor() { this.m = new Map(); }
  async get(k) { const v = this.m.get(k); return v === undefined ? null : { body: new Response(v).body, json: async () => JSON.parse(v), text: async () => String(v) }; }
  async put(k, v) { this.m.set(k, typeof v === 'string' ? v : Buffer.from(v)); return { etag: 'e' }; }
}
// The stand-in binding answers with JSON bytes {width,height} so that info() can read the size back.
function images(answer) {
  const calls = [];
  return {
    calls,
    input(body) {
      const call = { body };
      calls.push(call);
      return {
        transform(o) { call.opts = o; return this; },
        async output(f) {
          call.format = f;
          const a = answer(call.opts);
          if (a instanceof Error) throw a;
          return { response: () => new Response(JSON.stringify(a), { headers: { 'content-type': 'image/jpeg' } }) };
        },
      };
    },
    async info(stream) { return JSON.parse(await new Response(stream).text()); },
  };
}
const env = (IMAGES) => {
  const e = { DATA: new R2(), ART: new R2(), IMAGES };
  e.DATA.m.set('master/moderne-07.jpg', 'small original');
  e.DATA.m.set('master-sq/moderne-07.jpg', 'small square');
  e.DATA.m.set('master/moderne-08.jpg', 'no square stored');
  e.DATA.m.set('index.json', JSON.stringify({ works: [{ id: 'moderne-07' }] }));
  e.ART.m.set('t/moderne-07.webp', 'thumb');
  return e;
};

test('print sizes keep the work’s aspect and stay inside the Images limits', () => {
  assert.deepEqual(printSize(768, 1024), [4608, 6144]);
  assert.deepEqual(printSize(1024, 768, DOWNLOAD_LONG), [9600, 7200]);
  assert.deepEqual(printSize(1024, 1024, DOWNLOAD_LONG), [9600, 9600]);
  assert.ok(9600 * 9600 <= 100e6, 'square download within 100 MP');
  assert.deepEqual(printSize(768, 1024, PRINT_LONG, true), [6144, 6144]);
});

test('a print file is enlarged with AI when fetched; the square one uses the stored centre square', async () => {
  const I = images((o) => ({ width: o.width, height: o.height }));
  const e = env(I);
  let r = await printFile(e, 'moderne-07', { long: DOWNLOAD_LONG });
  assert.equal(r.headers.get('x-print'), 'nested');
  assert.deepEqual(I.calls[0].opts, { width: 9600, height: 9600, fit: { mode: 'contain', upscale: 'generate' } });
  assert.deepEqual(I.calls[0].format, { format: 'image/jpeg', quality: 92 });
  r = await printFile(e, 'moderne-07', { square: true });
  assert.equal(await new Response(I.calls[1].body).text(), 'small square');
  assert.equal(I.calls[1].opts.fit.mode, 'contain');
  await printFile(e, 'moderne-08', { square: true });
  assert.equal(I.calls[2].opts.fit.mode, 'cover', 'no stored square: the centre square is cut while enlarging');
  assert.equal(await printFile(e, 'moderne-99'), null);
});

test('if one way of asking fails the next is tried, and without Images the small original is served', async () => {
  const I = images((o) => (typeof o.fit === 'object' ? new Error('bad option') : { width: o.width, height: o.height }));
  let r = await printFile(env(I), 'moderne-07');
  assert.equal(r.headers.get('x-print'), 'flat');
  assert.equal(I.calls[1].opts.upscale, 'generate');
  const none = images(() => new Error('limit reached (9422)'));
  r = await printFile(env(none), 'moderne-07');
  assert.equal(r.headers.get('x-print'), 'original');
  assert.equal(await r.text(), 'small original');
  r = await printFile(env(undefined), 'moderne-07');
  assert.equal(r.headers.get('x-print'), 'original');
});

test('the daily check records the AI form only when it differs from bicubic, once a day; the print file then uses it', async () => {
  // the stand-in returns {width,height,ai}: the bytes differ when the AI option was taken
  const I = images((o) => ({ width: 960, height: 1280, ai: Boolean(o.upscale || o.fit?.upscale) }));
  const e = env(I);
  const day = new Date('2026-12-23T01:00:00Z');
  const c = await printCheck(e, day);
  assert.equal(c.mode, 'nested');
  assert.equal(c.date, '2026-12-23');
  const n = I.calls.length;
  await printCheck(e, day);
  assert.equal(I.calls.length, n, 'not repeated the same day');
  let r = await printFile(e, 'moderne-07');
  assert.equal(r.headers.get('x-print'), 'nested');
  assert.equal(I.calls.length, n + 1, 'the known form is used straight away');
  // an AI option the service ignores gives the same bytes as bicubic: recorded as basic, never as AI
  const ignored = images((o) => ({ width: 960, height: 1280 }));
  const e2 = env(ignored);
  const c2 = await printCheck(e2, day);
  assert.equal(c2.mode, 'basic');
  assert.match(c2.errors.join(' '), /same as bicubic/);
  // a known AI form that fails later falls back to bicubic before the small original
  const flaky = images((o) => (o.upscale || o.fit?.upscale ? new Error('limit') : { width: o.width, height: o.height }));
  const e3 = env(flaky);
  e3.DATA.m.set('stats/print-check.json', JSON.stringify({ date: '2026-12-23', mode: 'flat' }));
  r = await printFile(e3, 'moderne-07');
  assert.equal(r.headers.get('x-print'), 'basic');
  assert.equal((await printCheck(env(undefined), day)).mode, 'off');
});
