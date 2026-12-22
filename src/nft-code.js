// The gallery contract's creation code, version and Base fee helpers, shared by the Worker (src/nft.js) and the job that
// creates the contracts (scripts/nft-deploy.mjs), so both always mean the same contract.
import { GALLERY_BYTECODE } from './nft-artifact.js';
import { abi, bytes, call, concat, keccak, rpc, toHex } from './eth.js';

// The contract version (hash of its creation code): a deployment sent with other code – such as the old edition
// contract – is never recorded as a sale contract.
export const CODE = toHex(keccak(bytes(GALLERY_BYTECODE))).slice(0, 18);

// A recorded contract stays in use while it runs this code, or – when it is an older version – once a work has been
// sold on it (`keep`: a sold token can never move to another contract). An older contract without a sale is replaced
// by the deploy job (owner, 22 Dec 2026: „Royalty ubah jadi 2,5% aja“ – the royalty is fixed in the contract).
export const inUse = (c) => Boolean(c?.address && (c.code === CODE || c.keep));

// Constructor of contracts/src/RubiyGallery.sol: name, symbol, token uri base, contractURI, voucher signer, owner (also the
// royalty receiver), USDC token.
export function creationData(g, { signer, owner, usdc }) {
  const args = abi(['string', 'string', 'string', 'string', 'address', 'address', 'address'], [g.name, g.symbol, g.uri, g.contractURI, signer, owner, usdc]);
  return toHex(concat(bytes(GALLERY_BYTECODE), args));
}

const ORACLE = '0x420000000000000000000000000000000000000F'; // OP-stack GasPriceOracle on Base

export async function fees(chain) {
  const block = await rpc(chain, 'eth_getBlockByNumber', ['latest', false]);
  const baseFee = BigInt(block.baseFeePerGas || 0);
  const tip = BigInt(await rpc(chain, 'eth_maxPriorityFeePerGas').catch(() => '0xf4240'));
  const prio = tip > 1_000_000n ? tip : 1_000_000n; // at least 0.001 gwei
  return { maxPriorityFeePerGas: prio, maxFeePerGas: baseFee * 2n + prio };
}

// The L1 data fee a Base transaction of `size` bytes pays on top of its gas, upper bound.
export async function l1Fee(chain, size) {
  try {
    return BigInt(await rpc(chain, 'eth_call', [{ to: ORACLE, data: call('getL1FeeUpperBound(uint256)', ['uint256'], [size]) }, 'latest']));
  } catch {
    return 300_000_000_000_000n; // 0.0003 ETH ceiling when the oracle does not answer
  }
}
