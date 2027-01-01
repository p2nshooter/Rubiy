import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../src/index.js';
import { ebayAdmin, ebayCallback } from '../src/ebay.js';

const env = { SITE_URL: 'https://rubiy.de', EBAY_VERIFICATION_TOKEN: 'test-token_0123456789-abcdefghij' };
const at = 'https://rubiy.de/api/ebay/account-deletion';

test('eBay account deletion: challenge answered, notice acknowledged', async () => {
  const r = await worker.fetch(new Request(`${at}?challenge_code=abc123`), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/json/);
  assert.equal((await r.json()).challengeResponse, createHash('sha256').update(`abc123${env.EBAY_VERIFICATION_TOKEN}${at}`).digest('hex'));
  const p = await worker.fetch(new Request(at, { method: 'POST', body: JSON.stringify({ metadata: { topic: 'MARKETPLACE_ACCOUNT_DELETION' }, notification: { notificationId: 'n1' } }) }), env);
  assert.equal(p.status, 200);
  assert.equal((await worker.fetch(new Request(at), env)).status, 400);
  assert.equal((await worker.fetch(new Request(`${at}?challenge_code=x`), { SITE_URL: env.SITE_URL })).status, 503);
});

test('eBay RuName addresses: privacy, accepted, declined', async () => {
  const get = (p) => worker.fetch(new Request(`https://rubiy.de${p}`), env);
  assert.equal((await get('/privacy-policy')).headers.get('location'), 'https://rubiy.de/en/datenschutz');
  const cb = await get('/api/ebay/callback?code=SECRETCODE&expires_in=299');
  assert.equal(cb.status, 400);
  assert.ok(!(await cb.text()).includes('SECRETCODE'));
  assert.equal((await get('/ebay/declined')).status, 200);
});

test('eBay OAuth: only a state from the admin is exchanged, once; the refresh token is stored', async () => {
  const mem = new Map();
  const DATA = {
    get: async (k) => (mem.has(k) ? { json: async () => JSON.parse(mem.get(k)), text: async () => mem.get(k) } : null),
    put: async (k, v) => void mem.set(k, v),
    delete: async (k) => void mem.delete(k),
  };
  const e = { DATA, EBAY_CLIENT_ID_SANDBOX: 'id', EBAY_CLIENT_SECRET_SANDBOX: 'sec', EBAY_RUNAME_SANDBOX: 'ru' };
  const to = new URL((await ebayAdmin(new URL('https://rubiy.de/admin/ebay?env=sandbox'), e)).headers.get('location'));
  assert.equal(to.host, 'auth.sandbox.ebay.com');
  const back = new URL(`https://rubiy.de/api/ebay/callback?code=c1&state=${to.searchParams.get('state')}`);
  const real = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ refresh_token: 'r1', refresh_token_expires_in: 100 });
  try { assert.equal((await ebayCallback(back, e)).status, 200); } finally { globalThis.fetch = real; }
  assert.equal(JSON.parse(mem.get('private/ebay-sandbox.json')).refresh_token, 'r1');
  assert.equal((await ebayCallback(back, e)).status, 200); // a reload: nothing is exchanged again
  assert.equal((await ebayCallback(new URL('https://rubiy.de/api/ebay/callback?code=c1'), e)).status, 400);
});

test('eBay orders: read with a fresh token, escaped, nothing stored', async () => {
  const mem = new Map([['private/ebay-sandbox.json', JSON.stringify({ refresh_token: 'r1', connected: '2027-01-01T00:00:00Z' })]]);
  const DATA = { get: async (k) => (mem.has(k) ? { json: async () => JSON.parse(mem.get(k)), text: async () => mem.get(k) } : null), put: async (k, v) => void mem.set(k, v) };
  const e = { DATA, EBAY_CLIENT_ID_SANDBOX: 'id', EBAY_CLIENT_SECRET_SANDBOX: 'sec', EBAY_RUNAME_SANDBOX: 'ru' };
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => Response.json(String(u).includes('/token') ? { access_token: 'a' } : { orders: [{ orderId: 'O-1', lineItems: [{ title: '<x>', quantity: 1 }] }] });
  try {
    const t = await (await ebayAdmin(new URL('https://rubiy.de/admin/ebay?orders=sandbox'), e)).text();
    assert.ok(t.includes('O-1') && t.includes('&lt;x&gt;'));
    assert.equal(mem.size, 1);
  } finally { globalThis.fetch = real; }
});
