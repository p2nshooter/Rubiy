// The NFT shop of rubiy.de. Every work exists once (1/1) and is sold on its own, like on axto.io (owner, 21–22 Dec
// 2026: „NFT memang di jual terpisah … di jual seperti biasa seperti axto.io“, „Pake lazy mint ya, gas di bayar pembeli,
// jaringan base eth & usdc“). Lazy mint: nothing is minted in advance; this Worker signs a voucher with the price for one
// wallet (valid 20 minutes) and the buyer's own transaction pays it in ETH or USDC on Base and mints the work
// (RubiyGallery.buy). The buyer pays the gas. Who owns what is read back from the chain (Transfer events).
//
// Set in /admin (src/nft-config.js): the price of every work (default: src/nft-prices.js, $10 – $10 million) and the price
// from which the owner of an NFT may claim a free unframed artist canvas, printed and sent from Indonesia (owner: „untuk NFT harga $100k ke atas member bisa claim
// gratis cetak Canvas … Cetak canvas NFT tanpa frame di kirim langsung dari indonesia“).
import { cached, createJSON, getJSON, putJSON, remember, update } from './store.js';
import { CANVAS_MIN, SALE_KEY, defaultPrice, listPrice, saleConfig, tokenOf, workOf } from './nft-config.js';
import { CHAINS, call, checksum, isAddress, keccak, rpc, saleDigest, signDigest, toHex } from './eth.js';
import { chainOf, nftState, saleContract } from './nft.js';
import { json, readJSON, log } from './util.js';
import { loadCatalog, loadRates, loadWork, offers } from './catalog.js';

const ZERO = `0x${'0'.repeat(40)}`;
const hits = new Map();
function limited(key, max) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 10 * 60_000);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

export function chainInfo(env) {
  const id = chainOf(env);
  const c = CHAINS[id];
  return { chainId: id, chainHex: `0x${id.toString(16)}`, chainName: c.name, rpc: c.rpc[0], explorer: c.explorer, usdc: c.usdc, opensea: c.opensea };
}

// ETH price in US dollars ×1e8 from the Chainlink feed on Base; null when it does not answer or is older than 6 hours.
const feedMemo = new Map();
export async function ethUsd(chain) {
  const hit = feedMemo.get(chain);
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const r = await rpc(chain, 'eth_call', [{ to: CHAINS[chain].feed, data: '0xfeaf968c' }, 'latest']).catch(() => null);
  if (!r || r.length < 2 + 64 * 5) return null;
  const w = (i) => BigInt(`0x${r.slice(2 + 64 * i, 66 + 64 * i)}`);
  const answer = w(1);
  const fresh = Date.now() / 1000 - Number(w(3)) < 6 * 3600;
  const v = answer > 0n && answer < 2n ** 255n && fresh ? answer : null;
  feedMemo.set(chain, { v, at: Date.now() });
  return v;
}

// ---------- who owns which work (read from the contracts' events) ----------
const OWNERS = (env) => `nft/owners-${chainOf(env)}.json`;
export const owners = async (env) => (await cached(env.DATA, OWNERS(env), 20_000)) || { works: {} };
// The works whose NFT exists (a 1/1 is minted only when it is bought).
export const soldSet = async (env) => new Set(Object.keys((await owners(env)).works || {}));
const T_SINGLE = toHex(keccak('TransferSingle(address,address,address,uint256,uint256)'));
const T_BATCH = toHex(keccak('TransferBatch(address,address,address,uint256[],uint256[])'));
const T_SOLD = toHex(keccak('Sold(address,uint256,address,uint256)'));
const addrOf = (topic) => checksum(`0x${topic.slice(26)}`);
const words = (data) => { const h = data.slice(2); const out = []; for (let i = 0; i + 64 <= h.length; i += 64) out.push(BigInt(`0x${h.slice(i, i + 64)}`)); return out; };

function applyLogs(doc, logs, bySlug) {
  const sales = [];
  const order = [...logs].sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber) || Number(a.logIndex) - Number(b.logIndex));
  for (const lg of order) {
    const slug = bySlug[String(lg.address).toLowerCase()];
    if (!slug || !lg.topics?.length) continue;
    const block = Number(lg.blockNumber);
    const li = Number(lg.logIndex);
    const put = (n, from, to) => {
      const id = workOf(slug, n);
      const cur = doc.works[id] || {};
      if (cur.block > block || (cur.block === block && cur.li >= li)) return; // already known
      doc.works[id] = { ...cur, owner: to, block, li, ...(BigInt(from) === 0n ? { mintTx: lg.transactionHash, mintBlock: block } : {}) };
    };
    if (lg.topics[0] === T_SINGLE) put(Number(words(lg.data)[0]), addrOf(lg.topics[2]), addrOf(lg.topics[3]));
    else if (lg.topics[0] === T_BATCH) {
      const w = words(lg.data);
      const at = Number(w[0]) / 32;
      for (const id of w.slice(at + 1, at + 1 + Number(w[at]))) put(Number(id), addrOf(lg.topics[2]), addrOf(lg.topics[3]));
    } else if (lg.topics[0] === T_SOLD) {
      const [currency, price] = words(lg.data);
      sales.push({ id: workOf(slug, Number(BigInt(lg.topics[2]))), to: addrOf(lg.topics[1]), currency: currency === 0n ? 'eth' : 'usdc', amount: price.toString(), tx: lg.transactionHash });
    }
  }
  return sales;
}

async function saveOwners(env, logs, bySlug, block) {
  let sales = [];
  const fn = (d) => { const doc = d || { works: {} }; sales = applyLogs(doc, logs, bySlug); if (block) doc.block = Math.max(doc.block || 0, block); return doc; };
  let next = await update(env.DATA, OWNERS(env), fn);
  if (!next) {
    const fresh = { ...fn(null), updated: new Date().toISOString() };
    next = (await createJSON(env.DATA, OWNERS(env), fresh)) ? fresh : await update(env.DATA, OWNERS(env), fn);
  }
  if (next) remember(OWNERS(env), next);
  return sales;
}

// Sale record (create-once): what the buyer paid, and its value in US dollars = the price the voucher was signed for.
async function recordSales(env, sales) {
  if (!sales.length) return;
  const cfg = await saleConfig(env);
  for (const s of sales) {
    const doc = { ...s, usd: listPrice(cfg, s.id), at: new Date().toISOString() };
    if (await createJSON(env.DATA, `nft/sales/${s.id}.json`, doc)) await log(env, 'nft-sold', { work: s.id, currency: s.currency, usd: doc.usd, tx: s.tx });
  }
}
export const saleOf = (env, id) => getJSON(env.DATA, `nft/sales/${id}.json`);

function contractsOf(st) {
  const list = Object.entries(st?.contracts || {}).filter(([, c]) => c?.address);
  return { list, bySlug: Object.fromEntries(list.map(([slug, c]) => [c.address.toLowerCase(), slug])) };
}

// Cron step: read new Transfer/Sold events of the ten contracts (≤ 5 × 2,000 blocks per run, Base makes one every 2 s).
export async function syncOwners(env) {
  const { list, bySlug } = contractsOf(await nftState(env));
  if (!list.length) return { state: 'no-contracts' };
  const chain = chainOf(env);
  const latest = Number(BigInt(await rpc(chain, 'eth_blockNumber')));
  const have = await getJSON(env.DATA, OWNERS(env));
  let from = have?.block ? have.block + 1 : Math.min(...list.map(([, c]) => c.block || latest));
  let n = 0;
  for (let i = 0; i < 5 && from <= latest; i += 1) {
    const to = Math.min(latest, from + 1999);
    const logs = await rpc(chain, 'eth_getLogs', [{ fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}`, address: list.map(([, c]) => c.address), topics: [[T_SINGLE, T_BATCH, T_SOLD]] }]);
    await recordSales(env, await saveOwners(env, logs, bySlug, to));
    n += logs.length;
    from = to + 1;
  }
  return { state: from > latest ? 'up-to-date' : 'catching-up', logs: n };
}

// ---------- buying ----------
// POST /api/nft/quote { work, currency: 'eth'|'usdc', to } → the transaction the buyer's wallet sends (value for ETH;
// for USDC the page first asks the wallet to allow the amount).
export async function quote(request, env) {
  if (limited(`q:${request.headers.get('cf-connecting-ip') || 'x'}`, 30)) return json({ error: 'SLOW' }, 429, { 'retry-after': '60' });
  const b = await readJSON(request, 2000);
  let step = 'work';
  try {
    const cfg = await saleConfig(env);
    const id = String(b.work || '');
    const tk = tokenOf(id);
    if (!tk || !(await loadWork(env, id))) return json({ error: 'WORK' }, 404);
    if (!isAddress(b.to)) return json({ error: 'ADDRESS' }, 400);
    step = 'state';
    if ((await soldSet(env)).has(id)) return json({ error: 'SOLD' }, 410);
    if (!env.NFT_SIGNER_KEY) return json({ error: 'NOT_DEPLOYED' }, 409);
    const st = await nftState(env);
    const contract = saleContract(st, tk.slug);
    // An older contract that is being replaced (new royalty, 22 Dec 2026) signs nothing more: its vouchers run out first.
    if (!contract) return st?.contracts?.[tk.slug]?.address ? json({ error: 'UPDATING' }, 503, { 'retry-after': '600' }) : json({ error: 'NOT_DEPLOYED' }, 409);
    const chain = chainOf(env);
    step = 'supply';
    const supply = await rpc(chain, 'eth_call', [{ to: contract, data: call('totalSupply(uint256)', ['uint256'], [tk.n]) }, 'latest']);
    if (BigInt(supply) > 0n) return json({ error: 'SOLD' }, 410);
    step = 'price';
    const usd = listPrice(cfg, id);
    const cents = BigInt(Math.round(usd * 100));
    const c = chainInfo(env);
    const currency = b.currency === 'usdc' ? 'usdc' : 'eth';
    let price;
    if (currency === 'usdc') price = cents * 10_000n; // USDC has 6 decimals
    else {
      const p = await ethUsd(chain);
      if (!p) return json({ error: 'PRICE_FEED' }, 503);
      price = (cents * 10n ** 24n + p - 1n) / p; // wei = USD / (ETH/USD); feed has 8 decimals, cents 2
    }
    step = 'sign';
    const token = currency === 'usdc' ? c.usdc : ZERO;
    const deadline = Math.floor(Date.now() / 1000) + 20 * 60;
    const to = checksum(b.to);
    const sig = signDigest(saleDigest({ chainId: chain, contract, to, id: tk.n, currency: token, price, deadline }), env.NFT_SIGNER_KEY);
    return json({
      ...c, contract, token: tk.n, currency, usd, amount: price.toString(), value: currency === 'eth' ? `0x${price.toString(16)}` : '0x0', deadline,
      data: call('buy(address,uint256,address,uint256,uint256,bytes)', ['address', 'uint256', 'address', 'uint256', 'uint256', 'bytes'], [to, tk.n, token, price, deadline, sig]),
    }, 200, { 'cache-control': 'no-store' });
  } catch (e) {
    // The Worker log (private) gets the reason; the buyer gets a code. An unreachable chain is worth a retry.
    console.log(`nft quote ${step}: ${e?.name}: ${String(e?.message).replace(/0x[0-9a-fA-F]{6,}/g, '0x…').slice(0, 200)}`);
    if (e?.name === 'RpcError') return json({ error: 'CHAIN' }, 503, { 'retry-after': '30' });
    return json({ error: 'SERVER', step }, 500);
  }
}

// POST /api/nft/confirm { tx } — after the buyer's transaction: read its receipt and note the new owner at once (the
// cron would find it within 15 minutes anyway).
export async function confirm(request, env) {
  if (limited(`c:${request.headers.get('cf-connecting-ip') || 'x'}`, 60)) return json({ error: 'SLOW' }, 429, { 'retry-after': '60' });
  const b = await readJSON(request, 1000);
  const tx = String(b.tx || '');
  if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return json({ error: 'INPUT' }, 400);
  const rc = await rpc(chainOf(env), 'eth_getTransactionReceipt', [tx]).catch(() => null);
  if (!rc) return json({ error: 'PENDING' }, 202);
  if (rc.status !== '0x1') return json({ error: 'REVERTED' }, 409);
  const { bySlug } = contractsOf(await nftState(env));
  const logs = (rc.logs || []).filter((l) => bySlug[String(l.address).toLowerCase()]).map((l) => ({ ...l, blockNumber: l.blockNumber || rc.blockNumber }));
  if (!logs.length) return json({ error: 'NOT_OURS' }, 404);
  const sales = await saveOwners(env, logs, bySlug, 0);
  await recordSales(env, sales);
  return json({ ok: true, works: sales.map((s) => s.id) }, 200, { 'cache-control': 'no-store' });
}

// The rubiy.de NFTs held by these wallets (member portal shows only these – owner: „hanya menampilkan … NFT milik
// rubiy.de yg di beli member“).
export async function holdings(env, wallets) {
  const set = new Set(wallets.map((w) => String(w).toLowerCase()));
  if (!set.size) return [];
  const doc = await getJSON(env.DATA, OWNERS(env));
  return Object.entries(doc?.works || {}).filter(([, w]) => w.owner && set.has(w.owner.toLowerCase())).map(([id, w]) => ({ id, ...w }));
}

// ---------- free canvas for NFTs from the admin's minimum price ----------
// The unframed artist canvas sizes (cotton) that fit the work, largest first; the largest is our recommendation. The member
// takes it, picks another size or writes a wish (owner, 28 Dec 2026: „rekomendasi canvas terbaik dan ukuran terbaik atau
// sesuai keinginan anda dengan rekomendasi kami yg muncul di portal anda“).
export async function canvasSizes(env, work, lang = 'de') {
  const [catalog, rates] = await Promise.all([loadCatalog(env), loadRates(env)]);
  const line = offers(env, work, catalog, rates, 'DE', lang).find((o) => o.key === 'leinwand-baumwolle');
  const seen = new Set();
  return (line?.variants || []).filter((x) => x.size).sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])
    .map((v) => ({ cm: v.size, label: `${v.size[0]} × ${v.size[1]} cm` }))
    .filter((x) => !seen.has(x.label) && seen.add(x.label))
    .map((x, i) => (i ? x : { ...x, best: true }));
}
export const pickSize = (sizes, want) => sizes.find((x) => x.label === String(want || '')) || sizes[0] || null;

const clip = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
export function cleanAddress(b) {
  const a = { name: clip(b.name, 80), street: clip(b.street, 120), extra: clip(b.extra, 120), zip: clip(b.zip, 20), city: clip(b.city, 80), region: clip(b.region, 80), country: clip(b.country, 60), phone: clip(b.phone, 30), email: clip(b.email, 120).toLowerCase() };
  const ok = a.name.length >= 2 && a.street.length >= 3 && a.zip.length >= 2 && a.city.length >= 2 && a.country.length >= 2 && /^[+\d][\d\s()/-]{4,}$/.test(a.phone) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email);
  return ok ? a : null;
}

// One canvas per work, for whoever holds the NFT when claiming (checked on the contract, not only in our records).
export async function claimCanvas(env, wallets, b, lang = 'de') {
  const cfg = await saleConfig(env);
  const id = String(b.work || '');
  const tk = tokenOf(id);
  const work = tk && (await loadWork(env, id));
  if (!work) return { error: 'WORK', status: 404 };
  const contract = (await nftState(env))?.contracts?.[tk.slug]?.address;
  if (!contract) return { error: 'NOT_OWNER', status: 403 };
  let holder = null;
  for (const w of wallets) {
    const r = await rpc(chainOf(env), 'eth_call', [{ to: contract, data: call('balanceOf(address,uint256)', ['address', 'uint256'], [w, tk.n]) }, 'latest']).catch(() => null);
    if (r && BigInt(r) > 0n) { holder = checksum(w); break; }
  }
  if (!holder) return { error: 'NOT_OWNER', status: 403 };
  const usd = (await saleOf(env, id))?.usd ?? listPrice(cfg, id);
  if (usd < cfg.canvasMin) return { error: 'BELOW_MIN', status: 409 };
  const address = cleanAddress(b);
  if (!address) return { error: 'INPUT', status: 400 };
  const at = new Date().toISOString();
  const doc = { work: id, wallet: holder, usd, size: pickSize(await canvasSizes(env, work, 'de'), b.size), wish: clip(b.wish, 300), address, lang, status: 'requested', at, history: [{ status: 'requested', at }] };
  if (!(await createJSON(env.DATA, `canvas/${id}.json`, doc))) return { error: 'TAKEN', status: 409 };
  await log(env, 'canvas-claim', { work: id });
  return { ok: true, doc };
}
export const canvasOf = (env, id) => getJSON(env.DATA, `canvas/${id}.json`);

export async function canvasList(env) {
  const l = await env.DATA.list({ prefix: 'canvas/', limit: 1000 });
  const docs = (await Promise.all(l.objects.map((o) => getJSON(env.DATA, o.key)))).filter(Boolean);
  return docs.sort((a, b) => b.at.localeCompare(a.at));
}

export const CANVAS_STATES = ['requested', 'production', 'shipped', 'delivered', 'cancelled'];
export function canvasSet(env, id, f) {
  const status = CANVAS_STATES.includes(f.status) ? f.status : null;
  if (!status || !tokenOf(id)) return null;
  const url = /^https:\/\/\S+$/.test(String(f.url || '').trim()) ? String(f.url).trim().slice(0, 300) : '';
  return update(env.DATA, `canvas/${id}.json`, (d) => ({
    ...d, status, carrier: clip(f.carrier, 60), number: clip(f.number, 80), url,
    history: d.status === status ? d.history : [...(d.history || []), { status, at: new Date().toISOString() }],
  }));
}

// Admin: save the canvas minimum and the prices (only what differs from the table is stored).
export async function saveSale(env, form) {
  const cur = (await getJSON(env.DATA, SALE_KEY)) || {};
  const next = { ...cur, updated: new Date().toISOString() };
  if (form.canvasMin !== undefined) next.canvasMin = Math.max(1, Math.round(Number(form.canvasMin) || CANVAS_MIN));
  if (form.prices) {
    const prices = { ...(cur.prices || {}) };
    for (const [id, raw] of Object.entries(form.prices)) {
      if (!tokenOf(id)) continue;
      const v = Number(String(raw).replace(/[^\d.]/g, ''));
      if (!raw || !v || v === defaultPrice(id)) delete prices[id];
      else prices[id] = Math.min(1e9, Math.max(1, Math.round(v * 100) / 100));
    }
    next.prices = prices;
  }
  await putJSON(env.DATA, SALE_KEY, next);
  return next;
}
