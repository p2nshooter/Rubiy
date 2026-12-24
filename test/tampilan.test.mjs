// Owner, 24 Dec 2026: "banyak yg blm ada tanda rubiy.de nya, dan tombol masukan ke kranjangnya masih terlalu besar".
// The public pictures are cached by browsers as immutable, so their addresses carry the watermark version: a visitor who
// kept a copy from before the RUBIY.DE watermark loads the watermarked one. The cart button keeps a normal height.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { img } from '../src/pages.js';

test('picture addresses carry the watermark version', () => {
  const h = img({ CDN_URL: 'https://cdn.rubiy.de' }, { id: 'moderne-05', w: 1200, h: 1600, title: { de: 'A', en: 'A', fr: 'A' } }, 'w', '', false, 'en');
  assert.match(h, /src="https:\/\/cdn\.rubiy\.de\/w\/moderne-05\.webp\?wm=1"/);
  assert.match(h, /\/t\/moderne-05\.webp\?wm=1 640w/);
});

test('a wide button is not padded like a page section', () => {
  const css = readFileSync(new URL('../public/rubiy.css', import.meta.url), 'utf8');
  const rule = css.match(/\.btn\.wide \{([^}]*)\}/)[1];
  assert.match(rule, /padding: 16px 24px/);
  assert.match(css, /^\.wide \{[^}]*padding: 140px 0 80px/m, 'the section class still exists, so the button rule must override it');
});

test('the home page shows the whole collection and grows with every new work, the halls show their own count', async () => {
  const { home } = await import('../src/pages.js');
  const dnes = new Date().toISOString();
  const w = (id, gallery, created) => ({ id, gallery, created, w: 1000, h: 1000, title: { de: id, en: id, fr: id } });
  const works = [w('alte-meister-01', 'alte-meister', '2026-12-20T10:00:00Z'), w('moderne-01', 'moderne', dnes), w('moderne-02', 'moderne', dnes)];
  const res = home({ CDN_URL: 'https://cdn.rubiy.de' }, 'id', { works }, {});
  const h = typeof res === 'string' ? res : await res.text();
  assert.match(h, /<span class="tally-num" data-count="3">3<\/span><span class="tally-label">karya di galeri<\/span>/);
  assert.match(h, /<b>\+2<\/b> baru hari ini/);
  assert.match(h, /<b>10<\/b> aula/);
  assert.match(h, /class="hall-count">2 /, 'a hall counts its own works');
  const h2 = home({ CDN_URL: 'https://cdn.rubiy.de' }, 'id', { works: [...works, w('moderne-03', 'moderne', dnes)] }, {});
  assert.match(typeof h2 === 'string' ? h2 : await h2.text(), /data-count="4"/, 'one more work, one more in the count');
});
