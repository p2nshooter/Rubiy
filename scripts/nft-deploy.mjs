#!/usr/bin/env node
// Creates the ten gallery sale contracts on Base (owner, 22 Dec 2026: „Langsung bikin aja smart contract, tarik biaya gas
// nya“). It runs in GitHub Actions (.github/workflows/nft-deploy.yml) because signing a deployment costs more CPU than the
// Worker's free 10 ms. The Worker writes what to create – owner wallet, voucher signer, names – to R2
// config/nft-plan-<chain>.json; this job sends one contract at a time from the gas wallet (secret RUBIY_NFT_DEPLOYER_KEY),
// waits for its block, checks it on chain – code, owner(), signer(), usdc() – and records it in config/nft-<chain>.json,
// the file the Worker reads. The repository is public: the log names galleries and counts only, never a wallet, a
// contract address, a transaction hash or an amount.
import { r2GetJSON, r2PutJSON, ready } from '../studio/cf.mjs';
import { CODE, creationData, fees, inUse, l1Fee } from '../src/nft-code.js';
import { addressOf, bytes, call, checksum, createAddress, isAddress, keccak, rpc, signTx, toHex, CHAINS } from '../src/eth.js';

const BUCKET = process.env.R2_DATA_BUCKET || 'rubiy-data';
const CHAIN = Number(process.env.NFT_CHAIN_ID || 8453);
const STATE = `config/nft-${CHAIN}.json`;
const PLAN = `config/nft-plan-${CHAIN}.json`;
const MAX_FEE = BigInt(process.env.NFT_MAX_FEE_WEI || 500_000_000); // 0.5 gwei: Base usually asks about 0.01
const RUN_CAP = BigInt(process.env.NFT_RUN_CAP_WEI || 3_000_000_000_000_000); // at most 0.003 ETH per run
const WAIT_PLAN = Number(process.env.WAIT_PLAN || 0); // seconds to wait for the Worker's plan right after a deploy
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(m);
// A node's error text can carry the wallet or amounts: hex values and long numbers are cut before anything is printed.
const clean = (m) => String(m || '').replace(/0x[0-9a-fA-F]{6,}/g, '0x…').replace(/\d{6,}/g, '…').slice(0, 300);
const toAddr = (word) => (typeof word === 'string' && /^0x[0-9a-fA-F]{40,64}$/.test(word) ? checksum(`0x${word.slice(-40)}`) : null);

let key, me, plan, st;

async function read(method, params) {
  let last;
  for (let i = 0; i < 4; i += 1) {
    try { return await rpc(CHAIN, method, params); } catch (e) { last = e; if (/execution reverted/i.test(e.message)) throw e; await sleep(2000 * (i + 1)); }
  }
  throw last;
}
const hasCode = async (address) => { const c = await read('eth_getCode', [address, 'latest']).catch(() => '0x'); return Boolean(c && c !== '0x'); };
const left = () => plan.galleries.filter((g) => !inUse(st.contracts[g.slug])).length;
const done = () => `${plan.galleries.length - left()}/${plan.galleries.length}`;
async function save() {
  st.updated = new Date().toISOString();
  st.left = left();
  await r2PutJSON(BUCKET, STATE, st);
}

function planOk(p) {
  const slugs = new Set((p?.galleries || []).map((g) => g?.slug));
  return p?.chain === CHAIN && isAddress(p.owner) && isAddress(p.signer) && String(p.usdc).toLowerCase() === CHAINS[CHAIN].usdc.toLowerCase()
    && Array.isArray(p.galleries) && p.galleries.length > 0 && slugs.size === p.galleries.length
    && p.galleries.every((g) => /^[a-z0-9-]+$/.test(g.slug) && g.name && g.symbol && /^https:\/\//.test(g.uri) && /^https:\/\//.test(g.contractURI));
}

// owner(), signer() and usdc() of a new contract, read again until the node behind the public RPC has the block.
async function words(address) {
  for (let i = 0; i < 8; i += 1) {
    if (await hasCode(address)) {
      const w = await Promise.all(['owner()', 'signer()', 'usdc()'].map((f) => read('eth_call', [{ to: address, data: call(f, [], []) }, 'latest']).catch(() => null)));
      if (w.every(toAddr)) return w.map(toAddr);
    }
    await sleep(4000);
  }
  return null;
}

async function record(slug, p, rc) {
  const address = checksum(rc?.contractAddress || p.address);
  const w = await words(address);
  if (!w) { say(`${slug}: created; the check could not be read yet – it is checked again next run.`); await save(); return false; }
  if (w[0] !== checksum(plan.owner) || w[1] !== checksum(plan.signer) || w[2] !== checksum(plan.usdc)) {
    delete st.pending[slug];
    st.halt = { slug, code: CODE, owner: plan.owner, signer: plan.signer, at: new Date().toISOString() };
    await save();
    throw new Error(`${slug}: the new contract does not match the plan – it is not recorded, and nothing more is sent until someone looks at it.`);
  }
  const block = rc ? Number(BigInt(rc.blockNumber)) : Math.max(0, Number(BigInt(await read('eth_blockNumber', []))) - 300);
  st.contracts[slug] = { address, tx: p.tx, block, code: CODE, at: new Date().toISOString() };
  delete st.pending[slug];
  await save();
  say(`${slug}: created and checked on chain (${done()}).`);
  return true;
}

// A deployment from an earlier run that had not been confirmed when that run ended.
async function settle(slug, p) {
  if (p.code !== CODE) { delete st.pending[slug]; return say(`${slug}: an older deployment is no longer tracked.`); }
  const rc = await read('eth_getTransactionReceipt', [p.tx]).catch(() => null);
  if (rc?.status === '0x1') return record(slug, p, rc);
  // A CREATE address depends only on the sender and the nonce: code there means this deployment went through.
  if (await hasCode(p.address)) return record(slug, p, null);
  const latest = Number(BigInt(await read('eth_getTransactionCount', [me, 'latest'])));
  const known = rc || (await read('eth_getTransactionByHash', [p.tx]).catch(() => null));
  if (rc?.status === '0x0' || latest > p.nonce || (!known && Date.now() - Date.parse(p.at) > 600_000)) {
    delete st.pending[slug];
    say(`${slug}: the earlier attempt did not create the contract – it is sent again.`);
  }
  return false;
}

async function receipt(tx, seconds) {
  for (let t = 0; t < seconds; t += 3) {
    const rc = await rpc(CHAIN, 'eth_getTransactionReceipt', [tx]).catch(() => null);
    if (rc) return rc;
    await sleep(3000);
  }
  return null;
}

// A new contract version (owner, 22 Dec 2026: „Royalty ubah jadi 2,5% aja“ – the royalty is fixed in the contract)
// replaces a gallery's older contract only while no work of that gallery has been sold on it; a sold token can never
// move, so such a contract is kept for good. The Worker of the new version signs no voucher for an older contract and
// writes this plan; a voucher runs 20 minutes, so an older contract is retired only 21 minutes after the plan. Retired
// contracts stay listed in the state file (`retired`), the new one is created by the loop below.
const VOUCHER_MS = 21 * 60_000;
async function renew() {
  const old = plan.galleries.filter((g) => st.contracts[g.slug] && !inUse(st.contracts[g.slug]));
  if (!old.length) return;
  const wait = Date.parse(plan.at) + VOUCHER_MS - Date.now();
  if (wait > 0) {
    say(`${old.length} older contract(s) are replaced once their last vouchers have run out (about ${Math.ceil(wait / 60_000)} min) …`);
    await sleep(wait);
  }
  const index = await r2GetJSON(BUCKET, 'index.json');
  if (!Array.isArray(index?.works)) throw new Error('The list of works cannot be read – no older contract is replaced.');
  for (const g of old) {
    const c = st.contracts[g.slug];
    const ids = index.works.map((w) => String(w?.id || '').match(/^([a-z-]+)-(\d{2,3})$/)).filter((m) => m && m[1] === g.slug).map((m) => Number(m[2]));
    let sold = false;
    for (const n of ids) {
      const r = await read('eth_call', [{ to: c.address, data: call('totalSupply(uint256)', ['uint256'], [n]) }, 'latest']);
      if (!/^0x[0-9a-f]*$/i.test(r || '')) throw new Error(`${g.slug}: the older contract gave no clear answer – it is not replaced.`);
      if (r !== '0x' && BigInt(r) > 0n) { sold = true; break; }
    }
    if (sold) {
      st.contracts[g.slug] = { ...c, keep: true };
      say(`${g.slug}: a work is already sold on its contract – that contract stays.`);
      continue;
    }
    st.retired = { ...(st.retired || {}), [g.slug]: [...(st.retired?.[g.slug] || []), { ...c, retired: new Date().toISOString() }] };
    delete st.contracts[g.slug];
    say(`${g.slug}: older contract retired (${ids.length} works checked, none sold).`);
  }
  await save();
}

async function main() {
  if (!ready()) return say('The Cloudflare secrets are missing – nothing to do.');
  key = String(process.env.NFT_DEPLOYER_KEY || '').trim();
  if (!key) return say('The gas wallet secret RUBIY_NFT_DEPLOYER_KEY is missing – nothing to do.');
  try { me = addressOf(key); } catch { throw new Error('The gas wallet secret cannot be read as a private key.'); }

  plan = await r2GetJSON(BUCKET, PLAN);
  for (let waited = 0; (!plan || plan.code !== CODE) && waited < WAIT_PLAN; waited += 30) {
    if (!waited) say('Waiting for the Worker to write the plan (it does so every 15 minutes) …');
    await sleep(30_000);
    plan = await r2GetJSON(BUCKET, PLAN);
  }
  if (!plan) return say('No plan yet: the owner wallet is not saved, or the Worker has not run since it was deployed.');
  if (plan.code !== CODE) return say('The Worker still runs another contract version – tried again after its next deploy.');
  if (!planOk(plan)) throw new Error('The plan in R2 is incomplete – nothing is sent.');

  st = (await r2GetJSON(BUCKET, STATE)) || {};
  st = { chain: CHAIN, ...st, contracts: st.contracts || {}, pending: st.pending || {} };
  st.deployer = me;
  if (!left()) return say(`All ${plan.galleries.length} contracts exist.`);
  if (st.halt && st.halt.code === CODE && st.halt.owner === plan.owner && st.halt.signer === plan.signer) {
    throw new Error(`Stopped: the contract for ${st.halt.slug} did not match its plan. Nothing more is sent until someone looks at it.`);
  }
  say(`${done()} contracts exist.`);

  for (const [slug, p] of Object.entries(st.pending)) await settle(slug, p);
  if (Object.keys(st.pending).length) { await save(); return say(`${Object.keys(st.pending).length} contract(s) still on the way – checked again next run.`); }
  await renew();

  let spent = 0n;
  for (const g of plan.galleries.filter((x) => !st.contracts[x.slug])) {
    const [pendingNonce, latestNonce, balance, f] = await Promise.all([
      read('eth_getTransactionCount', [me, 'pending']), read('eth_getTransactionCount', [me, 'latest']), read('eth_getBalance', [me, 'latest']), fees(CHAIN),
    ]);
    // The gas wallet is shared with other jobs of the owner: never send next to one of their transactions.
    if (BigInt(pendingNonce) !== BigInt(latestNonce)) { say('The gas wallet has another transaction waiting – tried again next run.'); break; }
    if (f.maxFeePerGas > MAX_FEE) { say('Gas on Base is unusually expensive right now – tried again next run.'); break; }
    const data = creationData(g, plan);
    const gas = (BigInt(await read('eth_estimateGas', [{ from: me, data }])) * 12n) / 10n;
    const need = gas * f.maxFeePerGas + (await l1Fee(CHAIN, (data.length - 2) / 2 + 120));
    if (BigInt(balance) < need) {
      st.need = { wei: need.toString(), eth: Number(need) / 1e18, perContract: true, at: new Date().toISOString() };
      await save();
      say(`Not enough ETH on the gas wallet for the next contract (${g.slug}) – it is created once the wallet is topped up.`);
      break;
    }
    if (spent + need > RUN_CAP) { say('The spending cap of this run is reached – the rest follows next run.'); break; }
    const nonce = BigInt(latestNonce);
    const raw = signTx({ chainId: CHAIN, nonce, gas, data, ...f }, key);
    const tx = toHex(keccak(bytes(raw)));
    st.pending[g.slug] = { tx, nonce: Number(nonce), address: createAddress(me, nonce), code: CODE, at: new Date().toISOString() };
    delete st.need;
    await save(); // recorded before sending: a run that stops right after sending is picked up by the next one
    try {
      await rpc(CHAIN, 'eth_sendRawTransaction', [raw]);
    } catch (e) {
      await sleep(5000);
      const there = (await read('eth_getTransactionByHash', [tx]).catch(() => null)) || (await hasCode(st.pending[g.slug].address));
      if (!there) { delete st.pending[g.slug]; await save(); throw new Error(`${g.slug}: sending failed – ${clean(e.message)}`); }
    }
    spent += need;
    say(`${g.slug}: sent, waiting for its block …`);
    const rc = await receipt(tx, 240);
    if (!rc) { say(`${g.slug}: not in a block yet – checked again next run.`); break; }
    if (rc.status !== '0x1') { delete st.pending[g.slug]; await save(); throw new Error(`${g.slug}: the deployment failed on chain.`); }
    if (!(await record(g.slug, st.pending[g.slug], rc))) break;
  }
  await save();
  say(`${done()} contracts exist.`);
}

main().catch((e) => { console.log(`::error::${clean(e.message)}`); process.exitCode = 1; });
