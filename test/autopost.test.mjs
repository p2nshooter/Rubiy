// Autopost: off by default, one post per tick within the daily limit, keys stored encrypted, admin page renders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopostTick, postNow, saveConfig, loadConfig, loadState, saveKeys, creds, compose, checkAll, pinConnect, pinCallback } from '../src/autopost.js';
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

// Pinterest has two roads: the owner's developer app first, Buffer as the spare.
const pinEnv = async (road) => {
  const e = { ...env, DATA: new R2(), PINTEREST_ACCESS_TOKEN: 'pin-secret-token', PINTEREST_APP_ID: '77', PINTEREST_APP_SECRET: 'pin-app-secret', BUFFER_API_KEY: 'buf-env' };
  for (const k of ['index.json', 'works/abstraktion-21.json']) await e.DATA.put(k, env.DATA.m.get(k));
  if (road) await saveConfig(e, { ...(await loadConfig(e)), road });
  return e;
};
const BOARD = [{ id: '11', name: 'RUBIY CANVAS PRINTS' }, { id: '12', name: 'RUBIY MUGS' }];
const roads = (log, answer) => async (url, init) => {
  const u = String(url), b = String(init?.body || '');
  if (u.includes('api.pinterest.com')) {
    if (u.includes('/boards')) return Response.json({ items: BOARD });
    if (u.endsWith('/pins')) { log.push(['developer', JSON.parse(b), init.headers.authorization]); return answer(); }
  }
  if (u.includes('uploads')) return Response.json({ id: 'u' });
  if (b.includes('createPost')) { log.push(['buffer', JSON.parse(b).variables.input]); return Response.json({ data: { createPost: { post: { id: 'p' } } } }); }
  if (b.includes('channels')) return Response.json({ data: { channels: [{ id: 'c', service: 'pinterest', metadata: { boards: [{ serviceId: '1', name: 'RUBIY CANVAS PRINTS' }, { serviceId: '2', name: 'RUBIY MUGS' }] } }] } });
  return Response.json({ data: { account: { organizations: [{ id: 'o' }] } } });
};

test('Pinterest goes through the developer app when it may publish', async () => {
  const e = await pinEnv(), log = [], f = roads(log, () => Response.json({ id: '900' }));
  const r = await postNow(e, 'pinterest', { f, now: at('10') });
  assert.deepEqual([r.ok, r.msg, log.length, log[0][0], log[0][1].board_id, log[0][2]], [true, 'https://www.pinterest.com/pin/900/', 1, 'developer', '11', 'Bearer pin-secret-token']);
  assert.match(log[0][1].link, /^https:\/\/rubiy\.de\/en\/werk\/abstraktion-21$/);
  assert.equal(log[0][1].media_source.url, 'https://rubiy.de/social/abstraktion-21.jpg');
  assert.equal((await loadState(e)).log[0].msg, 'Developer · RUBIY CANVAS PRINTS');
});

test('a refused developer app: the same pin once through Buffer, then a day of Buffer only', async () => {
  const t0 = Date.now(), e = await pinEnv(), log = [], f = roads(log, () => Response.json({ code: 29, message: 'Apps with Trial access may not create Pins in production' }, { status: 403 }));
  assert.equal((await postNow(e, 'pinterest', { f, now: new Date(t0) })).ok, true);
  assert.equal((await postNow(e, 'pinterest', { f, now: new Date(t0 + 5 * 3600_000) })).ok, true);
  assert.deepEqual(log.map((x) => x[0]), ['developer', 'buffer', 'buffer']);
  assert.deepEqual(log.filter((x) => x[0] === 'buffer').map((x) => x[1].metadata.pinterest.boardServiceId), ['1', '2']);
  assert.match(await autopostPage(e, 'id', new URL('https://rubiy.de/admin/autopost')), /sementara lewat Buffer sampai \d{4}-\d\d-\d\d/);
  assert.equal((await postNow(e, 'pinterest', { f, now: new Date(t0 + 25 * 3600_000) })).ok, true);
  assert.equal(log.at(-2)[0], 'developer');
});

test('an unclear answer from Pinterest never makes a second pin, and one road can be chosen alone', async () => {
  const e = await pinEnv(), log = [];
  assert.equal((await postNow(e, 'pinterest', { f: roads(log, () => Response.json({ message: 'oops' }, { status: 500 })), now: at('10') })).ok, false);
  assert.deepEqual(log.map((x) => x[0]), ['developer']);
  const b = await pinEnv('buffer'), only = [];
  assert.equal((await postNow(b, 'pinterest', { f: roads(only, () => Response.json({ id: '1' })), now: at('10') })).ok, true);
  assert.deepEqual(only.map((x) => x[0]), ['buffer']);
  const a = await pinEnv('api'), own = [];
  assert.equal((await postNow(a, 'pinterest', { f: roads(own, () => Response.json({ message: 'no' }, { status: 403 })), now: at('10') })).ok, false);
  assert.deepEqual(own.map((x) => x[0]), ['developer']);
});

test('the Pinterest button: a state used once, tokens kept encrypted, renewed by itself', async () => {
  const e = await pinEnv(), sent = [], now = +at('10');
  const f = async (url, init) => { if (!String(url).includes('api.pinterest.com')) return Response.json({}); sent.push([String(url), init]); return Response.json({ access_token: `pin-fresh-${sent.length}`, refresh_token: 'pin-refresh-1', expires_in: 2592000 }); };
  const go = new URL(await pinConnect(e, now));
  assert.deepEqual([go.host, go.searchParams.get('client_id'), go.searchParams.get('redirect_uri')], ['www.pinterest.com', '77', 'https://rubiy.de/pinterest/callback']);
  const cb = (s) => new URL(`https://rubiy.de/pinterest/callback?code=abc&state=${s}`);
  assert.doesNotMatch(await pinCallback(e, cb('f'.repeat(48)), f, now), /✓/);
  assert.equal(sent.length, 0);
  assert.equal(await pinCallback(e, cb(go.searchParams.get('state')), f, now), 'Pinterest ✓');
  assert.doesNotMatch(await pinCallback(e, cb(go.searchParams.get('state')), f, now), /✓/);
  assert.equal(sent[0][1].headers.authorization, `Basic ${btoa('77:pin-app-secret')}`);
  assert.equal((await creds(e)).pin, 'pin-fresh-1');
  const raw = e.DATA.m.get('autopost/keys.json'), page = await autopostPage(e, 'en', new URL('https://rubiy.de/admin/autopost'));
  for (const s of ['pin-fresh-1', 'pin-refresh-1', 'pin-app-secret', 'pin-secret-token']) { assert.ok(!raw.includes(s)); assert.ok(!page.includes(s)); }
  await saveConfig(e, { ...(await loadConfig(e)), on: true, ch: Object.fromEntries(['threads', 'instagram', 'facebook', 'pinterest', 'tiktok'].map((k) => [k, { on: false, perDay: 1 }])) });
  await autopostTick(e, { f, now: new Date(now + 20 * 86400_000) });
  assert.equal(sent.length, 1);
  await autopostTick(e, { f, now: new Date(now + 26 * 86400_000) });
  assert.equal((await creds(e)).pin, 'pin-fresh-2');
});
