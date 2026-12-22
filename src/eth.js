// Minimal Ethereum toolkit for the Worker: keccak, ABI encoding, EIP-712 sale vouchers, wallet signatures
// (personal_sign), EIP-1559 transactions and JSON-RPC on Base. secp256k1 signing via @noble/curves (audited, pure JS).
import { secp256k1 } from '@noble/curves/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';

// Small precompute window: the Free plan gives a Worker 10 ms CPU, the default table (window 8) costs ~20 ms once.
secp256k1.ProjectivePoint.BASE.precompute(4, true);

const te = new TextEncoder();
export const bytes = (hex) => {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (h.length % 2) throw new Error('odd hex');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
};
export const toHex = (u8) => `0x${[...u8].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
export const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
export const keccak = (data) => keccak_256(typeof data === 'string' ? te.encode(data) : data);
export const selector = (sig) => keccak(sig).slice(0, 4);

const word = (n) => {
  let v = BigInt(n);
  if (v < 0n) throw new Error('negative');
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0 && v > 0n; i -= 1) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
};
const padRight = (u8) => concat(u8, new Uint8Array((32 - (u8.length % 32)) % 32));

export function isAddress(a) { return /^0x[0-9a-fA-F]{40}$/.test(String(a || '')); }

export function checksum(addr) {
  const a = addr.toLowerCase().replace(/^0x/, '');
  const h = toHex(keccak(a)).slice(2);
  return `0x${[...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('')}`;
}

// ABI encoding for the types this shop needs: address, uint256, bytes32, bool, string, bytes.
export function abi(types, values) {
  const heads = [], tails = [];
  let dyn = 32 * types.length;
  types.forEach((t, i) => {
    const v = values[i];
    if (t === 'string' || t === 'bytes') {
      const b = t === 'string' ? te.encode(v) : (typeof v === 'string' ? bytes(v) : v);
      heads.push(word(dyn));
      const tail = concat(word(b.length), padRight(b));
      tails.push(tail);
      dyn += tail.length;
    } else if (t === 'address') heads.push(concat(new Uint8Array(12), bytes(v)));
    else if (t === 'bytes32') heads.push(typeof v === 'string' ? bytes(v) : v);
    else if (t === 'bool') heads.push(word(v ? 1 : 0));
    else heads.push(word(v));
  });
  return concat(...heads, ...tails);
}
export const call = (sig, types, values) => toHex(concat(selector(sig), abi(types, values)));

export function addressOf(privHex) {
  const pub = secp256k1.getPublicKey(bytes(privHex), false);
  return checksum(toHex(keccak(pub.slice(1)).slice(12)));
}

// ---------- EIP-712 sale voucher (must match contracts/src/RubiyGallery.sol) ----------
// Lazy mint (RubiyGallery.buy): the buyer pays `price` of `currency` (0 = ETH, else USDC) and receives `id`.
const DOMAIN_TYPE = keccak('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)');
const SALE_TYPE = keccak('Sale(address to,uint256 id,address currency,uint256 price,uint256 deadline)');
const pad = (a) => concat(new Uint8Array(12), bytes(a));

export function saleDigest({ chainId, contract, to, id, currency, price, deadline }) {
  const domain = keccak(concat(DOMAIN_TYPE, keccak('Rubiy Gallery'), keccak('1'), word(chainId), pad(contract)));
  const struct = keccak(concat(SALE_TYPE, pad(to), word(id), pad(currency), word(price), word(deadline)));
  return keccak(concat(new Uint8Array([0x19, 0x01]), domain, struct));
}

// personal_sign (EIP-191): the hash a wallet signs for a text message, and the address that signed it.
export function personalHash(message) {
  const m = te.encode(message);
  return keccak(concat(te.encode(`\x19Ethereum Signed Message:\n${m.length}`), m));
}
export function recoverAddress(hash, sigHex) {
  try {
    const s = bytes(sigHex);
    if (s.length !== 65) return null;
    const v = s[64] >= 27 ? s[64] - 27 : s[64];
    if (v > 1) return null;
    const pub = secp256k1.Signature.fromCompact(s.slice(0, 64)).addRecoveryBit(v).recoverPublicKey(hash).toRawBytes(false);
    return checksum(toHex(keccak(pub.slice(1)).slice(12)));
  } catch {
    return null;
  }
}

export function signDigest(digest, privHex) {
  const s = secp256k1.sign(digest, bytes(privHex), { lowS: true });
  return toHex(concat(word(s.r), word(s.s), new Uint8Array([27 + s.recovery])));
}

// ---------- RLP + EIP-1559 transactions ----------
const rlpLen = (len, off) => {
  if (len < 56) return new Uint8Array([off + len]);
  const b = bytes(len.toString(16).padStart(len.toString(16).length + (len.toString(16).length % 2), '0'));
  return concat(new Uint8Array([off + 55 + b.length]), b);
};
function rlp(x) {
  if (Array.isArray(x)) {
    const body = concat(...x.map(rlp));
    return concat(rlpLen(body.length, 0xc0), body);
  }
  const b = x;
  if (b.length === 1 && b[0] < 0x80) return b;
  return concat(rlpLen(b.length, 0x80), b);
}
const num = (n) => {
  const v = BigInt(n);
  if (v === 0n) return new Uint8Array(0);
  const h = v.toString(16);
  return bytes(h.length % 2 ? `0${h}` : h);
};

export function signTx(tx, privHex) {
  const fields = [num(tx.chainId), num(tx.nonce), num(tx.maxPriorityFeePerGas), num(tx.maxFeePerGas), num(tx.gas), tx.to ? bytes(tx.to) : new Uint8Array(0), num(tx.value || 0), bytes(tx.data || '0x'), []];
  const hash = keccak(concat(new Uint8Array([2]), rlp(fields)));
  const s = secp256k1.sign(hash, bytes(privHex), { lowS: true });
  return toHex(concat(new Uint8Array([2]), rlp([...fields, num(s.recovery), num(s.r), num(s.s)])));
}

// Address of a contract created by `sender` with `nonce` (CREATE).
export function createAddress(sender, nonce) {
  return checksum(toHex(keccak(rlp([bytes(sender), num(nonce)])).slice(12)));
}

// ---------- JSON-RPC ----------
export const CHAINS = {
  // usdc: Circle's USDC; feed: Chainlink ETH / USD (8 decimals). Both read on-chain before use (22 Dec 2026).
  8453: { name: 'Base', rpc: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com', 'https://base.llamarpc.com'], explorer: 'https://basescan.org', usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', feed: '0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70', opensea: 'https://opensea.io/assets/base' },
  84532: { name: 'Base Sepolia', rpc: ['https://sepolia.base.org', 'https://base-sepolia-rpc.publicnode.com'], explorer: 'https://sepolia.basescan.org', usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', feed: '0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1', opensea: 'https://testnets.opensea.io/assets/base_sepolia' },
};

export async function rpc(chainId, method, params = []) {
  let last;
  for (const url of CHAINS[chainId].rpc) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12_000) });
      const j = await r.json();
      if (j.error) { last = new Error(`${method}: ${j.error.message}`); if (/execution reverted|nonce|insufficient|already known|underpriced/i.test(j.error.message)) throw last; continue; }
      return j.result;
    } catch (e) {
      last = e;
      if (/execution reverted|nonce|insufficient|already known|underpriced/i.test(e.message)) throw e;
    }
  }
  throw last;
}
