// Owner, 24 Dec 2026: "banyak yg blm ada tanda rubiy.de nya, dan tombol masukan ke kranjangnya masih terlalu besar".
// The public pictures are cached by browsers as immutable, so their addresses carry the watermark version: a visitor who
// kept a copy from before the RUBIY.DE watermark loads the watermarked one. The cart button keeps a normal height.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { img } from '../src/pages.js';

test('picture addresses carry the watermark version', () => {
  const h = img({ CDN_URL: 'https://cdn.rubiy.de' }, { id: 'moderne-05', w: 1200, h: 1600, title: { de: 'A', en: 'A', fr: 'A' } }, 'w', '', false, 'en');
  assert.match(h, /src="https:\/\/cdn\.rubiy\.de\/w\/moderne-05\.webp\?wm=2"/);
  assert.match(h, /\/t\/moderne-05\.webp\?wm=2 640w/);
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

test('lists are cut into pages of 48: newest first, one hall at a time, the address of the page in the canonical link', async () => {
  const { worksPage, hallPage, pageNo, PER } = await import('../src/pages.js');
  const { GALLERIES, gallery } = await import('../src/galleries.js');
  const works = Array.from({ length: 130 }, (_, i) => { const g = GALLERIES[i % 2].slug; return { id: `${g}-${String(i + 1).padStart(3, '0')}`, gallery: g, created: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), w: 1000, h: 1000, title: { de: `Werk ${i + 1}`, en: `Work ${i + 1}`, fr: 'x' } }; });
  const env = { CDN_URL: 'https://cdn.rubiy.de', SITE_URL: 'https://rubiy.de' };
  const url = (q) => new URL(`https://rubiy.de/werke${q}`);
  const cards = (h) => [...h.matchAll(/<a class="card reveal"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  const one = worksPage(env, 'de', { works }, url(''));
  assert.equal(PER, 48);
  assert.equal(cards(one).length, 48);
  assert.match(cards(one)[0], /-130$/, 'the newest work first');
  assert.match(one, /<nav class="pager"[^>]*><b aria-current="page">1<\/b><a href="\/werke\?seite=2">2<\/a>/);
  const three = worksPage(env, 'de', { works }, url('?seite=3'));
  assert.equal(cards(three).length, 130 - 96);
  assert.match(three, /<link rel="canonical" href="https:\/\/rubiy\.de\/werke\?seite=3">/);
  assert.equal(new Set([...cards(one), ...cards(worksPage(env, 'de', { works }, url('?seite=2'))), ...cards(three)]).size, 130, 'every work once');
  const hall = worksPage(env, 'en', { works }, url(`?g=${GALLERIES[1].slug}&seite=2`));
  assert.equal(cards(hall).length, 65 - 48);
  assert.ok(cards(hall).every((h) => h.startsWith(`/en/werk/${GALLERIES[1].slug}-`)));
  assert.equal(cards(worksPage(env, 'de', { works }, url('?seite=99'))).length, 34, 'beyond the end: the last page');
  assert.equal(cards(worksPage(env, 'de', { works }, url('?seite=-4&g=nichts'))).length, 48);
  assert.equal(pageNo(url('?seite=abc')), 1);
  const g = gallery(GALLERIES[0].slug);
  assert.equal(cards(hallPage(env, 'de', g, works.filter((w) => w.gallery === g.slug), 2)).length, 17);
});
