// The Worker's part of creating the NFT contracts: it writes the plan (owner, voucher signer, names) that the GitHub
// Actions job scripts/nft-deploy.mjs deploys from, and reports the state that job records. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { planStep, deployState, saleContract, status } from '../src/nft.js';
import { CODE, creationData } from '../src/nft-code.js';
import { GALLERY_BYTECODE } from '../src/nft-artifact.js';
import { GALLERIES } from '../src/galleries.js';
import { addressOf, CHAINS } from '../src/eth.js';

class R2 {
  constructor() { this.m = new Map(); this.puts = 0; }
  async get(k) { const v = this.m.get(k); return v ? { etag: 'e', json: async () => JSON.parse(v), text: async () => v } : null; }
  async put(k, body) { this.puts += 1; this.m.set(k, typeof body === 'string' ? body : new TextDecoder().decode(body)); return { etag: 'e' }; }
  async delete(k) { for (const x of [].concat(k)) this.m.delete(x); }
  async list() { return { objects: [], truncated: false, delimitedPrefixes: [] }; }
}

const OWNER = addressOf(`0x${'a1'.repeat(32)}`);
const make = (extra = {}) => ({ DATA: new R2(), BACKUP: new R2(), SITE_URL: 'https://rubiy.de', NFT_SALES: 'on', NFT_DEPLOYER_KEY: `0x${'c3'.repeat(32)}`, NFT_SIGNER_KEY: `0x${'d4'.repeat(32)}`, ...extra });
const plan = async (env) => JSON.parse(env.DATA.m.get('config/nft-plan-8453.json') || 'null');
const putState = (env, st) => env.DATA.put('config/nft-8453.json', JSON.stringify(st));

test('without keys or owner wallet no plan is written', async () => {
  const a = make({ NFT_DEPLOYER_KEY: '' });
  assert.equal((await planStep(a)).state, 'keys-missing');
  const b = make();
  assert.equal((await planStep(b)).state, 'owner-missing');
  assert.equal(await plan(a), null);
  assert.equal(await plan(b), null);
  assert.equal((await deployState(b)).state, 'owner-missing');
});

test('the plan names the owner wallet, the voucher signer and all ten galleries', async () => {
  const env = make();
  await env.DATA.put('config/nft-owner.json', JSON.stringify({ address: OWNER.toLowerCase() }));
  assert.equal((await planStep(env)).state, 'planned');
  const p = await plan(env);
  assert.equal(p.chain, 8453);
  assert.equal(p.code, CODE);
  assert.equal(p.owner, OWNER);
  assert.equal(p.signer, addressOf(env.NFT_SIGNER_KEY));
  assert.equal(p.usdc, CHAINS[8453].usdc);
  assert.deepEqual(p.galleries.map((g) => g.slug), GALLERIES.map((g) => g.slug));
  for (const g of p.galleries) {
    assert.match(g.name, /^Rubiy · /);
    assert.equal(g.uri, `https://rubiy.de/nft/${g.slug}/`);
    assert.equal(g.contractURI, `https://rubiy.de/nft/${g.slug}/contract.json`);
    assert.ok(g.symbol);
  }
  // the deploy job builds the creation code from the plan: the bytecode followed by the constructor values
  const data = creationData(p.galleries[0], p);
  assert.ok(data.startsWith(GALLERY_BYTECODE.toLowerCase().startsWith('0x') ? GALLERY_BYTECODE.toLowerCase() : `0x${GALLERY_BYTECODE.toLowerCase()}`));
  assert.ok(data.toLowerCase().includes(OWNER.slice(2).toLowerCase()));
  // the next cron does not derive the signer again nor write the plan again
  const puts = env.DATA.puts;
  await planStep(env);
  assert.equal(env.DATA.puts, puts);
  assert.equal((await deployState(env)).state, 'starting');
});

test('the state the deploy job records is reported to admin and /api/status', async () => {
  const env = make({ NFT_OWNER: OWNER });
  await putState(env, { contracts: {}, pending: {}, need: { eth: 0.00003 } });
  assert.deepEqual(await deployState(env), { chain: 8453, contracts: 0, left: 10, pending: 0, state: 'waiting-gas' });
  await putState(env, { contracts: { 'alte-meister': { address: OWNER, block: 1, code: CODE } }, pending: { impressionen: { tx: '0x1' } } });
  assert.equal((await deployState(env)).state, 'deploying');
  assert.equal((await deployState(env)).left, 9);
  await putState(env, { contracts: Object.fromEntries(GALLERIES.map((g) => [g.slug, { address: OWNER, block: 1, code: CODE }])), pending: {} });
  assert.equal((await deployState(env)).state, 'ready');
  assert.equal((await planStep(env)).state, 'ready');
});

test('a new contract version (royalty 2.5 %) replaces older contracts that sold nothing; a sold one stays', async () => {
  const env = make({ NFT_OWNER: OWNER });
  const older = Object.fromEntries(GALLERIES.map((g) => [g.slug, { address: OWNER, block: 1, code: '0x0ld' }]));
  older.moderne.keep = true; // a work was sold on it: kept for good
  await putState(env, { contracts: older, pending: {} });
  const d = await deployState(env);
  assert.equal(d.state, 'renewing');
  assert.equal(d.contracts, 1);
  assert.equal(d.left, 9);
  const st = JSON.parse(env.DATA.m.get('config/nft-8453.json'));
  assert.equal(saleContract(st, 'abstraktion'), null, 'no voucher for an older contract');
  assert.equal(saleContract(st, 'moderne'), OWNER);
  assert.equal((await planStep(env)).state, 'planned');
  assert.equal((await plan(env)).code, CODE, 'the job is told the new version');
  const s = await status(env);
  assert.equal(Object.values(s.contracts).filter(Boolean).length, 1);
});

test('the cron writes the plan before anything else and survives a failing order sync', async () => {
  const env = make({ NFT_OWNER: OWNER, ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } });
  await env.DATA.put('rates/current.json', JSON.stringify({ usd: 1.1, date: '2026-12-22', vat: {} }));
  const jobs = [];
  await worker.scheduled({ scheduledTime: Date.parse('2026-12-22T10:07:00Z'), cron: '*/15 * * * *' }, env, { waitUntil: (p) => jobs.push(p) });
  await Promise.all(jobs);
  const p = await plan(env);
  assert.equal(p?.owner, OWNER);
  assert.equal(p.galleries.length, GALLERIES.length);
});
