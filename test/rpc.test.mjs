// rpc(): public Base endpoints in turn – rate limits, HTML error pages, network errors and answers without a result move
// on to the next endpoint; a revert is final; the endpoint that answered is asked first next time; none answering is an
// RpcError (the quote turns that into CHAIN, "try again in a minute").
import test from 'node:test';
import assert from 'node:assert/strict';
import { rpc, CHAINS } from '../src/eth.js';

const urls = CHAINS[8453].rpc;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

async function withFetch(answer, fn) {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => { asked.push(url); return answer(url, JSON.parse(init.body), asked.length); };
  try { return await fn(asked); } finally { globalThis.fetch = real; }
}

test('moves past rate limits, error pages and empty answers, then asks the good endpoint first', async () => {
  const good = urls[3];
  await withFetch((url) => {
    if (url === urls[0]) return new Response('error code: 1015', { status: 429 });
    if (url === urls[1]) return json({ jsonrpc: '2.0', id: 1, error: { code: -32016, message: 'over rate limit' } }, 429);
    if (url === urls[2]) return json({ jsonrpc: '2.0', id: 1 });
    return json({ jsonrpc: '2.0', id: 1, result: '0x2105' });
  }, async (asked) => {
    assert.equal(await rpc(8453, 'eth_chainId'), '0x2105');
    assert.deepEqual(asked, urls.slice(0, 4));
    asked.length = 0;
    assert.equal(await rpc(8453, 'eth_chainId'), '0x2105');
    assert.deepEqual(asked, [good], 'the endpoint that answered is asked first');
  });
});

test('a null result is an answer (unknown receipt), not a failure', async () => {
  await withFetch(() => json({ jsonrpc: '2.0', id: 1, result: null }), async (asked) => {
    assert.equal(await rpc(8453, 'eth_getTransactionReceipt', ['0x' + '1'.repeat(64)]), null);
    assert.equal(asked.length, 1);
  });
});

test('a revert is final: no other endpoint is asked', async () => {
  await withFetch(() => json({ jsonrpc: '2.0', id: 1, error: { code: 3, message: 'execution reverted' } }), async (asked) => {
    await assert.rejects(rpc(8453, 'eth_call', [{}, 'latest']), (e) => e.name === 'Error' && /execution reverted/.test(e.message));
    assert.equal(asked.length, 1);
  });
});

test('no endpoint answering is an RpcError after every endpoint was tried once', async () => {
  await withFetch((url, body, n) => {
    if (n % 3 === 0) throw new TypeError('Network connection lost');
    if (n % 3 === 1) return new Response('<html>blocked</html>', { status: 403 });
    return json({ jsonrpc: '2.0', id: 1, error: 'This endpoint has been discontinued.' });
  }, async (asked) => {
    await assert.rejects(rpc(8453, 'eth_blockNumber'), (e) => e.name === 'RpcError' && /no endpoint answered/.test(e.message));
    assert.equal(asked.length, urls.length);
    assert.equal(new Set(asked).size, urls.length);
  });
});
