import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../src/index.js';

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
  for (const u of ['/api/ebay/callback?code=SECRETCODE&expires_in=299', '/ebay/declined']) {
    const r = await get(u);
    assert.equal(r.status, 200);
    assert.ok(!(await r.text()).includes('SECRETCODE'));
  }
});
