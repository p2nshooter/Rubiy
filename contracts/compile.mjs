// Compiles contracts/src/RubiyGallery.sol with solc-js (same settings as foundry.toml: 0.8.28, optimizer 200, cancun,
// no metadata hash) into contracts/out/, so CI and the Worker artifact need no Foundry install. Then: node contracts/build.mjs
import solc from 'solc';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const src = readFileSync(join(root, 'contracts/src/RubiyGallery.sol'), 'utf8');
const input = { language: 'Solidity', sources: { 'RubiyGallery.sol': { content: src } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun', metadata: { bytecodeHash: 'none', appendCBOR: false },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } } };
const find = (p) => { const f = p.startsWith('@openzeppelin/') ? join(root, 'node_modules', p) : null; return f && existsSync(f) ? { contents: readFileSync(f, 'utf8') } : { error: 'not found ' + p }; };
const out = JSON.parse(solc.compile(JSON.stringify(input), { import: find }));
const errs = (out.errors || []).filter((e) => e.severity === 'error'); if (errs.length) { console.error(errs.map((e) => e.formattedMessage).join('\n')); process.exit(1); }
const c = out.contracts['RubiyGallery.sol'].RubiyGallery;
const dir = join(root, 'contracts/out/RubiyGallery.sol'); mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'RubiyGallery.json'), JSON.stringify({ abi: c.abi, bytecode: { object: '0x' + c.evm.bytecode.object }, deployedBytecode: { object: '0x' + c.evm.deployedBytecode.object } }));
console.log('compiled', c.evm.bytecode.object.length / 2, 'bytes; runtime', c.evm.deployedBytecode.object.length / 2);
