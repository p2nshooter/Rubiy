// Rubiy NFTs on Base: one ERC-1155 contract per gallery (contracts/src/RubiyGallery.sol), token id = the number of the
// work in its gallery, 10 % royalty (ERC-2981) to the owner, fixed in the contract. Every work is one NFT (1/1), sold
// separately from the print (owner, 22 Dec 2026: no free NFT any more); the edition contract here is not deployed until
// the 1/1 sale contract replaces it.
//
// Keys live only as Worker secrets, created by the deploy workflow (nobody types them anywhere):
//   NFT_SIGNER_KEY   signs claim vouchers after a paid order
//   NFT_DEPLOYER_KEY a gas wallet that deploys the 10 contracts – it does so by itself once it holds enough ETH on Base
// NFT_OWNER (the owner's wallet: contract owner + royalty receiver) is a Worker secret or saved by the owner on /admin;
// without it nothing deploys.
import { getJSON, putJSON } from './store.js';
import { workTitle, workStory } from './worktext.js';
import { GALLERIES, gallery } from './galleries.js';
import { GALLERY_BYTECODE } from './nft-artifact.js';
import { abi, addressOf, bytes, call, checksum, claimDigest, concat, createAddress, isAddress, keccak, rpc, signDigest, signTx, toHex, CHAINS } from './eth.js';
import { json, readJSON, verify, log } from './util.js';
import { loadIndex, loadWork } from './catalog.js';

export const chainOf = (env) => Number(env.NFT_CHAIN_ID || 8453);
const site = (env) => (env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
const cdn = (env) => (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
const KEY = (env) => `config/nft-${chainOf(env)}.json`;
export const nftState = (env) => getJSON(env.DATA, KEY(env));

// The owner's wallet: what the owner saved on /admin (R2 config/nft-owner.json) – it can be changed there until the
// first contract exists – otherwise the Worker secret NFT_OWNER.
export async function ownerOf(env) {
  const o = String((await getJSON(env.DATA, 'config/nft-owner.json'))?.address || env.NFT_OWNER || '').trim();
  return isAddress(o) ? checksum(o) : null;
}

const ORACLE = '0x420000000000000000000000000000000000000F'; // OP-stack GasPriceOracle on Base

async function fees(chain) {
  const block = await rpc(chain, 'eth_getBlockByNumber', ['latest', false]);
  const baseFee = BigInt(block.baseFeePerGas || 0);
  const tip = BigInt(await rpc(chain, 'eth_maxPriorityFeePerGas').catch(() => '0xf4240'));
  const prio = tip > 1_000_000n ? tip : 1_000_000n; // at least 0.001 gwei
  return { maxPriorityFeePerGas: prio, maxFeePerGas: baseFee * 2n + prio };
}

async function l1Fee(chain, size) {
  try {
    return BigInt(await rpc(chain, 'eth_call', [{ to: ORACLE, data: call('getL1FeeUpperBound(uint256)', ['uint256'], [size]) }, 'latest']));
  } catch {
    return 300_000_000_000_000n; // 0.0003 ETH ceiling when the oracle does not answer
  }
}

function deployData(env, g, owner) {
  const signer = addressOf(env.NFT_SIGNER_KEY);
  const args = abi(['string', 'string', 'string', 'string', 'address', 'address'], [
    `Rubiy · ${g.name.de}`, g.symbol, `${site(env)}/nft/${g.slug}/`, `${site(env)}/nft/${g.slug}/contract.json`, signer, owner,
  ]);
  return toHex(concat(bytes(GALLERY_BYTECODE), args));
}

// One cron step: confirm pending deployments, then deploy the next gallery contracts while the gas wallet can pay.
// Read-only cost estimate for creating the contracts, shown in /admin BEFORE the owner saves the owner wallet. Nothing is
// signed or sent: eth_estimateGas with the gas wallet as a stand-in owner, the current fees and the gas wallet's balance.
export async function estimate(env) {
  if (!env.NFT_DEPLOYER_KEY) return null;
  const key = `config/nft-estimate-${chainOf(env)}.json`;
  const have = await getJSON(env.DATA, key);
  if (have && Date.now() - Date.parse(have.at) < 3600_000) return have;
  const chain = chainOf(env);
  const me = addressOf(env.NFT_DEPLOYER_KEY);
  const data = deployData(env, GALLERIES[0], me);
  const [gasHex, balHex, f] = await Promise.all([rpc(chain, 'eth_estimateGas', [{ from: me, data }]), rpc(chain, 'eth_getBalance', [me, 'latest']), fees(chain)]);
  const gas = (BigInt(gasHex) * 12n) / 10n;
  const per = gas * f.maxFeePerGas + (await l1Fee(chain, (data.length - 2) / 2 + 120));
  const doc = { per: Number(per) / 1e18, all: (Number(per) * GALLERIES.length) / 1e18, balance: Number(BigInt(balHex)) / 1e18, at: new Date().toISOString() };
  await putJSON(env.DATA, key, doc);
  return doc;
}

export async function deployStep(env, max = 3) {
  const chain = chainOf(env);
  if (!env.NFT_DEPLOYER_KEY || !env.NFT_SIGNER_KEY) return { state: 'keys-missing' };
  const owner = await ownerOf(env);
  if (!owner) return { state: 'owner-missing' };
  const me = addressOf(env.NFT_DEPLOYER_KEY);
  const st = (await nftState(env)) || { chain, deployer: me, contracts: {}, pending: {} };
  st.deployer = me;
  for (const [slug, p] of Object.entries(st.pending || {})) {
    const rc = await rpc(chain, 'eth_getTransactionReceipt', [p.tx]).catch(() => null);
    if (rc?.status === '0x1') { st.contracts[slug] = { address: checksum(rc.contractAddress), tx: p.tx, block: Number(rc.blockNumber), at: new Date().toISOString() }; delete st.pending[slug]; }
    else if (rc?.status === '0x0' || Date.now() - Date.parse(p.at) > 3600_000) { await log(env, 'nft-deploy-dropped', { slug, tx: p.tx }); delete st.pending[slug]; }
  }
  const todo = GALLERIES.filter((g) => !st.contracts[g.slug] && !st.pending[g.slug]);
  let sent = 0;
  if (todo.length && !Object.keys(st.pending).length) {
    let nonce = BigInt(await rpc(chain, 'eth_getTransactionCount', [me, 'pending']));
    let balance = BigInt(await rpc(chain, 'eth_getBalance', [me, 'latest']));
    const f = await fees(chain);
    for (const g of todo.slice(0, max)) {
      const data = deployData(env, g, owner);
      const gas = (BigInt(await rpc(chain, 'eth_estimateGas', [{ from: me, data }])) * 12n) / 10n;
      const need = gas * f.maxFeePerGas + (await l1Fee(chain, (data.length - 2) / 2 + 120));
      st.need = { wei: need.toString(), eth: Number(need) / 1e18, perContract: true, at: new Date().toISOString() };
      if (balance < need) break;
      const raw = signTx({ chainId: chain, nonce, gas, data, ...f }, env.NFT_DEPLOYER_KEY);
      const tx = await rpc(chain, 'eth_sendRawTransaction', [raw]);
      st.pending[g.slug] = { tx, nonce: Number(nonce), address: createAddress(me, nonce), at: new Date().toISOString() };
      await log(env, 'nft-deploy-sent', { slug: g.slug, tx });
      nonce += 1n;
      balance -= need;
      sent += 1;
    }
  }
  st.updated = new Date().toISOString();
  st.left = GALLERIES.filter((g) => !st.contracts[g.slug]).length;
  await putJSON(env.DATA, KEY(env), st);
  return { state: st.left ? (sent || Object.keys(st.pending).length ? 'deploying' : 'waiting-gas') : 'ready', left: st.left, sent };
}

// Claim rights of a paid order: one per unit of every item. order id for the contract = keccak("<order>/<item>/<unit>").
export function rights(order) {
  const out = [];
  order.items.forEach((it, i) => {
    for (let u = 0; u < it.qty; u += 1) out.push({ item: i, unit: u, gallery: it.gallery, token: it.token, work: it.work, title: it.title, ref: toHex(keccak(`${order.id}/${i}/${u}`)) });
  });
  return out;
}

const PAID = ['paid', 'submitting', 'submitted', 'in_production', 'shipped', 'delivered'];

// POST /api/nft/voucher { order, k, item, unit, to } → { chainId, contract, data } (the buyer's wallet sends it and pays gas)
export async function voucher(request, env) {
  const b = await readJSON(request);
  const id = String(b.order || '');
  if (!(await verify(env, 'order', id, b.k))) return json({ error: 'TOKEN' }, 403);
  const order = await getJSON(env.DATA, `orders/${id}.json`);
  if (!order || !PAID.includes(order.status)) return json({ error: 'NOT_PAID' }, 409);
  const r = rights(order).find((x) => x.item === Number(b.item) && x.unit === Number(b.unit));
  if (!r) return json({ error: 'RIGHT' }, 404);
  if (!isAddress(b.to)) return json({ error: 'ADDRESS' }, 400);
  const st = await nftState(env);
  const contract = st?.contracts?.[r.gallery]?.address;
  if (!contract) return json({ error: 'NOT_DEPLOYED' }, 409);
  const chain = chainOf(env);
  const deadline = Math.floor(Date.now() / 1000) + 7 * 86400;
  const to = checksum(b.to);
  const sig = signDigest(claimDigest({ chainId: chain, contract, to, id: r.token, order: r.ref, deadline }), env.NFT_SIGNER_KEY);
  await log(env, 'nft-voucher', { order: id, item: r.item, unit: r.unit, gallery: r.gallery, token: r.token });
  return json({
    chainId: chain, chainHex: `0x${chain.toString(16)}`, chainName: CHAINS[chain].name, rpc: CHAINS[chain].rpc[0], explorer: CHAINS[chain].explorer,
    contract, ref: r.ref, data: call('claim(address,uint256,bytes32,uint256,bytes)', ['address', 'uint256', 'bytes32', 'uint256', 'bytes'], [to, r.token, r.ref, deadline, sig]),
  });
}

// Which rights of an order are already minted (read from the contracts).
export async function claimedMap(env, order) {
  const st = await nftState(env);
  const out = {};
  await Promise.all(rights(order).map(async (r) => {
    const c = st?.contracts?.[r.gallery]?.address;
    if (!c) return;
    const res = await rpc(chainOf(env), 'eth_call', [{ to: c, data: call('claimed(bytes32)', ['bytes32'], [r.ref]) }, 'latest']).catch(() => null);
    out[`${r.item}/${r.unit}`] = res ? BigInt(res) === 1n : null;
  }));
  return out;
}

// Token metadata (ERC-1155 uri) and collection metadata (contractURI).
export async function metadata(env, slug, file) {
  const g = gallery(slug);
  if (!g) return null;
  const st = await nftState(env);
  if (file === 'contract.json') {
    return {
      name: `Rubiy · ${g.name.de}`, symbol: g.symbol,
      description: `${g.line.de}\n\n${g.line.en}\n\nHalle ${g.hall} der Online-Galerie rubiy.de: jedes Werk ist ein einzelnes NFT (1/1), getrennt vom Druck verkauft. Hall ${g.hall} of the online gallery rubiy.de: every work is a single NFT (1/1), sold separately from the print.`,
      image: `${site(env)}/nft/${slug}/cover.svg`, external_link: `${site(env)}/galerie/${slug}`, seller_fee_basis_points: 1000,
    };
  }
  const n = Number(String(file).replace(/\.json$/, ''));
  if (!Number.isInteger(n) || n < 1) return null;
  const work = await loadWork(env, `${slug}-${String(n).padStart(2, '0')}`);
  if (!work) return null;
  return {
    name: workTitle(work, 'de'), description: `${workStory(work, 'en').split('\n\n')[0]}\n\n— Rubiy · ${g.name.en}, hall ${g.hall}. A single NFT (1/1), sold separately from the print.`,
    image: `${site(env)}/nft/${slug}/img/${n}.webp`, external_url: `${site(env)}/werk/${work.id}`,
    attributes: [
      { trait_type: 'Gallery', value: g.name.en }, { trait_type: 'Hall', value: g.hall },
      { trait_type: 'Format', value: { P: 'Portrait', L: 'Landscape', S: 'Square' }[work.orient] }, { trait_type: 'Edition', value: '1/1' }, { trait_type: 'Max supply', value: 1, display_type: 'number' },
    ],
    properties: { titles: { de: workTitle(work, 'de'), en: workTitle(work, 'en'), fr: workTitle(work, 'fr') }, contract: st?.contracts?.[slug]?.address || null },
  };
}

// Has at least one edition of token <n> been claimed? Read from the gallery contract (totalSupply), so nobody can unlock
// the clean picture without a real claim. A positive answer never changes again and is kept; a negative one for 5 min.
const supply = new Map();
export async function minted(env, slug, n) {
  const c = (await nftState(env))?.contracts?.[slug]?.address;
  if (!c) return false;
  const k = `${chainOf(env)}:${c}:${n}`;
  const hit = supply.get(k);
  if (hit && (hit.v || Date.now() - hit.at < 300_000)) return hit.v;
  const res = await rpc(chainOf(env), 'eth_call', [{ to: c, data: call('totalSupply(uint256)', ['uint256'], [n]) }, 'latest']).catch(() => null);
  const v = Boolean(res && /^0x[0-9a-f]+$/i.test(res) && BigInt(res) > 0n);
  supply.set(k, { v, at: Date.now() });
  return v;
}

// GET /nft/<gallery>/img/<n>.webp — the NFT picture. Once an edition of the work has been claimed: the painting without
// watermark (1600 px web copy, never the print master). Before that: the public, watermarked image.
// Owner, 21 Dec 2026: "tanda air hilang ... saat buyer claim bonus NFT nya, buyer sendiri ga bisa download file master nya".
export async function nftImage(env, slug, n) {
  if (!gallery(slug) || !Number.isInteger(n) || n < 1) return null;
  const id = `${slug}-${String(n).padStart(2, '0')}`;
  if (await minted(env, slug, n)) {
    const o = await env.DATA.get(`nft/${id}.webp`);
    if (o) return new Response(o.body, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }
  return new Response(null, { status: 302, headers: { location: `${cdn(env)}/w/${id}.webp`, 'cache-control': 'public, max-age=300' } });
}

export async function status(env) {
  const st = await nftState(env);
  const index = await loadIndex(env);
  return {
    chain: CHAINS[chainOf(env)].name, owner: await ownerOf(env), keys: Boolean(env.NFT_DEPLOYER_KEY && env.NFT_SIGNER_KEY),
    gasWallet: st?.deployer || (env.NFT_DEPLOYER_KEY ? addressOf(env.NFT_DEPLOYER_KEY) : null), need: st?.need || null,
    contracts: Object.fromEntries(GALLERIES.map((g) => [g.slug, st?.contracts?.[g.slug]?.address || null])),
    pending: Object.keys(st?.pending || {}), works: index?.works?.length || 0,
  };
}
