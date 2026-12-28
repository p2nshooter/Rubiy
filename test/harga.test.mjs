// Starting prices of the NFTs (studio/harga.mjs): $50,000 – $100,000,000 by rarity, set once per work, and read by the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { firstTable, measure, pixels, priceAt, priceNew } from '../studio/harga.mjs';
import { defaultPrice, listPrice, saleConfig, traitsOf, NFT_MIN } from '../src/nft-config.js';
import { PRICES } from '../src/nft-prices.js';

// plain colour fields with some noise: enough to give every picture its own measures
const picture = (seed) => {
  const w = 60, h = 80, d = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i += 1) for (let c = 0; c < 3; c += 1) d[i * 3 + c] = (Math.imul(i + 1, 2654435761 ^ (seed * 7919 + c * 131)) >>> 24) * (0.2 + ((seed * (c + 3)) % 10) / 12);
  return sharp(d, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
};
const many = async (n, from = 1) => Object.fromEntries(await Promise.all(Array.from({ length: n }, async (_, i) => [`moderne-${100 + from + i}`, measure(await pixels(await picture(from + i)))])));

test('the scale runs from $50,000 to $100,000,000', () => {
  assert.equal(priceAt(0), 50_000);
  assert.equal(priceAt(1), 100_000_000);
  assert.ok(priceAt(0.5) >= 100_000 && priceAt(0.5) <= 200_000);
});

test('a price is set once: new works are ranked among all, the others keep theirs', async () => {
  const old = await many(12);
  const table = firstTable(old);
  const list = Object.values(table).map((r) => r[0]);
  assert.equal(Math.min(...list), 50_000);
  assert.equal(Math.max(...list), 100_000_000);
  const all = { ...old, ...(await many(3, 40)) };
  const rows = priceNew(all, table);
  assert.deepEqual(Object.keys(rows).sort(), ['moderne-140', 'moderne-141', 'moderne-142']);
  for (const r of Object.values(rows)) {
    assert.ok(r[0] >= 50_000 && r[0] <= 100_000_000 && r[1] >= 0 && r[1] <= 1 && r.length === 7 && r.slice(2).every((v) => v >= 0 && v <= 100), JSON.stringify(r));
  }
  assert.deepEqual(priceNew(all, { ...table, ...rows }), {}, 'nothing left to price');
});

test('the shop reads the first table and the prices the studio adds; the owner has the last word, never below $50,000', async () => {
  const put = { 'config/nft-table.json': { 'moderne-777': [2_500_000, 0.8, 90, 80, 70, 60, 50], 'abstraktion-01': [1, 0, 0, 0, 0, 0, 0] }, 'config/nft-sale.json': { prices: { 'moderne-778': 75_000 } } };
  const env = { DATA: { get: async (k) => (put[k] ? { json: async () => put[k], text: async () => JSON.stringify(put[k]) } : null) } };
  const cfg = await saleConfig(env);
  assert.equal(listPrice(cfg, 'moderne-777'), 2_500_000);
  assert.deepEqual(traitsOf(cfg, 'moderne-777').slice(2), [90, 80, 70, 60, 50]);
  assert.equal(listPrice(cfg, 'moderne-778'), 75_000);
  assert.equal(listPrice(cfg, 'abstraktion-01'), PRICES['abstraktion-01'][0], 'a work of the first table keeps its first price');
  assert.ok(defaultPrice(cfg, 'moderne-999') > NFT_MIN && traitsOf(cfg, 'moderne-999') === null, 'not measured yet: the median');
  assert.ok(Object.values(PRICES).every((r) => r[0] >= NFT_MIN && r[0] <= 100_000_000));
});
