// Rubiy NFTs on Base: one ERC-1155 contract per gallery (contracts/src/RubiyGallery.sol), token id = the number of the
// work in its gallery, every work exists once (1/1), 2.5 % royalty (ERC-2981) to the owner, fixed in the contract (owner, 22 Dec 2026: „Royalty ubah jadi 2,5% aja“).
// Sold on its own by lazy mint (src/nft-sale.js), separately from the print; there is no free NFT (owner, 22 Dec 2026).
//
// Keys live only as secrets (nobody types them anywhere):
//   NFT_SIGNER_KEY   Worker secret, made by the deploy workflow: signs sale vouchers (price, buyer wallet, 20 minutes)
//   NFT_DEPLOYER_KEY the gas wallet (GitHub secret RUBIY_NFT_DEPLOYER_KEY) that pays for creating the 10 contracts; the job
//                    scripts/nft-deploy.mjs does that from GitHub Actions once the wallet holds enough ETH on Base
// NFT_OWNER (the owner's wallet: contract owner + royalty receiver) is a Worker secret or saved by the owner on /admin;
// without it nothing deploys.
import { getJSON, putJSON } from './store.js';
import { workTitle, workStory } from './worktext.js';
import { GALLERIES, gallery } from './galleries.js';
import { CODE, creationData, fees, inUse, l1Fee } from './nft-code.js';
import { addressOf, call, checksum, isAddress, rpc, CHAINS } from './eth.js';
import { loadIndex, loadWork } from './catalog.js';

export const chainOf = (env) => Number(env.NFT_CHAIN_ID || 8453);
const site = (env) => (env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
const cdn = (env) => (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
const KEY = (env) => `config/nft-${chainOf(env)}.json`;
export const nftState = (env) => getJSON(env.DATA, KEY(env));
// The contract that sells a gallery's works: only one in use (see inUse) – never an older one that is being replaced.
export const saleContract = (st, slug) => (inUse(st?.contracts?.[slug]) ? st.contracts[slug].address : null);
export { inUse };

// The owner's wallet: what the owner saved on /admin (R2 config/nft-owner.json) – it can be changed there until the
// first contract exists – otherwise the Worker secret NFT_OWNER.
export async function ownerOf(env) {
  const o = String((await getJSON(env.DATA, 'config/nft-owner.json'))?.address || env.NFT_OWNER || '').trim();
  return isAddress(o) ? checksum(o) : null;
}

// The constructor values of one gallery contract.
const galleryArgs = (env, g) => ({ slug: g.slug, name: `Rubiy · ${g.name.de}`, symbol: g.symbol, uri: `${site(env)}/nft/${g.slug}/`, contractURI: `${site(env)}/nft/${g.slug}/contract.json` });
const deployData = (env, g, owner) => creationData(galleryArgs(env, g), { signer: addressOf(env.NFT_SIGNER_KEY), owner, usdc: CHAINS[chainOf(env)].usdc });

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

// Creating the contracts (owner, 22 Dec 2026: „Langsung bikin aja smart contract, tarik biaya gas nya“) runs in GitHub
// Actions (scripts/nft-deploy.mjs), because signing a deployment costs more CPU than the Worker's free 10 ms. The Worker
// only writes what to create – owner wallet, voucher signer, names – to config/nft-plan-<chain>.json; the job sends the
// contracts, checks them on chain and records them in config/nft-<chain>.json, the file every page reads.
const PLAN = (env) => `config/nft-plan-${chainOf(env)}.json`;
export async function planStep(env) {
  if (!env.NFT_DEPLOYER_KEY || !env.NFT_SIGNER_KEY) return { state: 'keys-missing' };
  const owner = await ownerOf(env);
  if (!owner) return { state: 'owner-missing' };
  const [st, have] = await Promise.all([nftState(env), getJSON(env.DATA, PLAN(env))]);
  if (GALLERIES.every((g) => inUse(st?.contracts?.[g.slug]))) return { state: 'ready' };
  // The signer address costs a key derivation (several ms of CPU): done once a day, or when the owner wallet changes.
  if (have?.code === CODE && have.owner === owner && Date.now() - Date.parse(have.at) < 86400_000) return { state: 'planned' };
  const plan = { chain: chainOf(env), code: CODE, owner, signer: addressOf(env.NFT_SIGNER_KEY), usdc: CHAINS[chainOf(env)].usdc, galleries: GALLERIES.map((g) => galleryArgs(env, g)), at: new Date().toISOString() };
  await putJSON(env.DATA, PLAN(env), plan);
  return { state: 'planned' };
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
      image: `${site(env)}/nft/${slug}/cover.svg`, external_link: `${site(env)}/galerie/${slug}`, seller_fee_basis_points: 250,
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

// Has token <n> been minted (bought or claimed)? Read from the gallery contract (totalSupply), so nobody can unlock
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

// GET /nft/<gallery>/img/<n>.webp — the NFT picture. Once the work has been minted: the painting without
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

// The state of the contracts without any address or balance (public /api/status).
export async function deployState(env) {
  const st = await nftState(env);
  const all = st?.contracts || {};
  const contracts = GALLERIES.filter((g) => inUse(all[g.slug])).length, pending = Object.keys(st?.pending || {}).length;
  const older = GALLERIES.filter((g) => all[g.slug]?.address && !inUse(all[g.slug])).length;
  const keys = Boolean(env.NFT_DEPLOYER_KEY && env.NFT_SIGNER_KEY), owner = Boolean(await ownerOf(env));
  const state = contracts >= GALLERIES.length ? 'ready' : !keys ? 'keys-missing' : !owner ? 'owner-missing' : pending ? 'deploying' : older ? 'renewing' : st?.need ? 'waiting-gas' : 'starting';
  return { chain: chainOf(env), contracts, left: Math.max(0, GALLERIES.length - contracts), pending, state };
}

export async function status(env) {
  const st = await nftState(env);
  const index = await loadIndex(env);
  return {
    chain: CHAINS[chainOf(env)].name, owner: await ownerOf(env), keys: Boolean(env.NFT_DEPLOYER_KEY && env.NFT_SIGNER_KEY),
    gasWallet: st?.deployer || (env.NFT_DEPLOYER_KEY ? addressOf(env.NFT_DEPLOYER_KEY) : null), need: st?.need || null,
    contracts: Object.fromEntries(GALLERIES.map((g) => [g.slug, saleContract(st, g.slug)])),
    pending: Object.keys(st?.pending || {}), works: index?.works?.length || 0,
  };
}
