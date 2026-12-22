// Proof that a visitor controls a wallet: the Worker writes a short text (wallet, random nonce, 10-minute expiry, an
// HMAC so the text cannot be altered), the wallet signs it with personal_sign – free, no transaction – and the Worker
// recovers the signer. Smart-contract wallets answer through EIP-1271 (isValidSignature) instead.
import { call, checksum, isAddress, personalHash, recoverAddress, rpc, toHex } from './eth.js';
import { chainOf } from './nft.js';
import { hex, sign, verify } from './util.js';

export async function challenge(env, address, line) {
  if (!isAddress(address)) return null;
  const wallet = checksum(address);
  const exp = Math.floor(Date.now() / 1000) + 600;
  const nonce = hex(crypto.getRandomValues(new Uint8Array(12)));
  const message = `rubiy.de\n\n${line}\n\nWallet: ${wallet}\nNonce: ${nonce}\nValid until: ${new Date(exp * 1000).toISOString()}`;
  return { message, exp, token: await sign(env, 'wallet', message, exp) };
}

// → the checksummed wallet address, or null.
export async function proven(env, b) {
  const message = String(b?.message || '').slice(0, 2000);
  const exp = Number(b?.exp) || 0;
  if (!exp || !(await verify(env, 'wallet', message, String(b?.token || ''), exp))) return null;
  const wallet = (message.match(/\nWallet: (0x[0-9a-fA-F]{40})\n/) || [])[1];
  const sig = String(b?.signature || '');
  if (!wallet || !/^0x[0-9a-fA-F]+$/.test(sig) || sig.length > 4000) return null;
  const hash = personalHash(message);
  const got = recoverAddress(hash, sig);
  if (got && got.toLowerCase() === wallet.toLowerCase()) return checksum(wallet);
  const chain = chainOf(env);
  const code = await rpc(chain, 'eth_getCode', [wallet, 'latest']).catch(() => '0x');
  if (!code || code === '0x') return null;
  const r = await rpc(chain, 'eth_call', [{ to: wallet, data: call('isValidSignature(bytes32,bytes)', ['bytes32', 'bytes'], [toHex(hash), sig]) }, 'latest']).catch(() => null);
  return r && r.slice(0, 10).toLowerCase() === '0x1626ba7e' ? checksum(wallet) : null;
}
