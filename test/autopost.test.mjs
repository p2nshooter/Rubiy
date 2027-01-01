// Autopost: off by default, one post per tick within the daily limit, keys stored encrypted, admin page renders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopostTick, postNow, saveConfig, loadConfig, loadState, saveKeys, creds, compose, checkAll } from '../src/autopost.js';
import { autopostPage, autopostSave } from '../src/admin-autopost.js';

class R2 {
  m = new Map();
  async get(k) { const v = this.m.get(k); return v === undefined ? null : { etag: 'e', json: async () => JSON.parse(v), text: async () => v }; }
  async put(k, v) { this.m.set(k, v); return { etag: 'e' }; }
}
const env = { DATA: new R2(), SIGNING_KEY: 'k', SITE_URL: 'https://rubiy.de', THREADS_TOKEN: 'th-secret-token', IG_TOKEN: 'ig-secret-token', IG_USER_ID: '1', FB_PAGE_ID: '2' };
await env.DATA.put('index.json', JSON.stringify({ works: [{ id: 'abstraktion-21' }] }));
await env.DATA.put('works/abstraktion-21.json', JSON.stringify({ id: 'abstraktion-21', title: { en: 'Blue Hour', de: 'Blaue Stunde' }, story: { en: 'A long story. '.repeat(60) } }));
const calls = [];
const f = async (url, init) => {
  calls.push([String(url), init]);
  const u = String(url);
  const body = u.includes('refresh_access_token') ? { access_token: 'th-new' } : u.includes('status') ? { status: 'FINISHED', status_code: 'FINISHED' } : u.includes('permalink') ? { permalink: 'https://example.com/p/1' } : { id: '99' };
  return Response.json(body);
};
const at = (h) => new Date(`2027-01-02T${h}:00:00Z`);

test('off until the owner switches it on, and quiet at night', async () => {
  assert.equal(await autopostTick(env, { f, now: at('10') }), 'off');
  await saveConfig(env, { ...(await loadConfig(env)), on: true });
  assert.equal(await autopostTick(env, { f, now: at('02') }), 'night');
  assert.equal(calls.length, 0);
});

test('a tick posts once per channel, then waits for the next slot', async () => {
  assert.equal((await autopostTick(env, { f, now: at('10') })).ok, true);
  assert.equal((await autopostTick(env, { f, now: at('11') })).ok, true);
  assert.equal(await autopostTick(env, { f, now: at('12') }), 'nothing due');
  const st = await loadState(env);
  assert.deepEqual(st.log.map((l) => l.ch).sort(), ['instagram', 'threads']);
  assert.ok((await compose(env, 'threads', 'abstraktion-21', 'en')).text.length <= 500);
});

test('keys are encrypted and never shown', async () => {
  await saveKeys(env, { buffer: 'buf-secret-key' });
  assert.ok(!env.DATA.m.get('autopost/keys.json').includes('buf-secret-key'));
  assert.deepEqual((await creds(env)).buffer, ['buf-secret-key']);
  const page = await autopostPage(env, 'id', new URL('https://rubiy.de/admin/autopost'));
  assert.match(page, /Autopost aktif/);
  for (const s of ['buf-secret-key', 'th-secret-token', 'ig-secret-token', 'th-new']) assert.ok(!page.includes(s));
});

test('an error is logged and pauses only that channel', async () => {
  const r = await postNow(env, 'tiktok', { f: async () => Response.json({ data: {} }), now: at('13') });
  assert.equal(r.ok, false);
  assert.ok((await loadState(env)).ch.tiktok.wait > +at('13'));
  const form = new FormData(); form.set('action', 'settings'); form.set('lang', 'de'); form.set('day_threads', '99');
  assert.match(await autopostSave(env, form), /^\/admin\/autopost\?m=/);
  const c = await loadConfig(env);
  assert.deepEqual([c.on, c.lang, c.ch.threads.perDay], [false, 'de', 6]);
});

test('Facebook counts as connected through Buffer', async () => {
  const buf = async (url, init) => Response.json(String(init?.body || '').includes('organizations') ? { data: { account: { organizations: [{ id: 'o' }] } } } : { data: { channels: [{ service: 'facebook', name: 'Rubiy Official' }] } });
  assert.deepEqual((await checkAll(env, buf)).find(([n]) => n === 'Facebook'), ['Facebook', true, 'Rubiy Official (Buffer)']);
});

test('Pinterest takes one product board per post, in turn', async () => {
  const seen = [];
  const buf = async (url, init) => {
    const b = String(init?.body || '');
    if (String(url).includes('uploads')) return Response.json({ id: 'u' });
    if (b.includes('createPost')) { seen.push(JSON.parse(b).variables.input.metadata.pinterest.boardServiceId); return Response.json({ data: { createPost: { post: { id: 'p' } } } }); }
    if (b.includes('channels')) return Response.json({ data: { channels: [{ id: 'c', service: 'pinterest', metadata: { boards: [{ serviceId: '1', name: 'RUBIY MUGS' }, { serviceId: '2', name: 'Rubiy Canvas Prints' }] } }] } });
    return Response.json({ data: { account: { organizations: [{ id: 'o' }] } } });
  };
  for (const h of ['14', '15', '16']) assert.equal((await postNow(env, 'pinterest', { f: buf, now: at(h) })).ok, true);
  assert.deepEqual(seen, ['2', '1', '2']);
});
