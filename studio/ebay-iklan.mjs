// Prepares the owner's chosen goods for eBay.com as unpublished ads: pictures, words with the material, price in US dollars, and
// the fee eBay would take. Nothing goes online here: the owner does that in /admin/ebay, and only ads with a fee of $0 can go.
// Websites (w:<domain>) and Rubiy works on Printful products (k:<work>:pf<id>). Clothing and phone cases are left out.
// eBay takes only goods that lie in the seller's own country unless it has approved a warehouse abroad: a website is handed over
// from the owner's home country and can go at once; prints made in the United States wait for that approval, which is checked every hour.
// The log shows counts, category names and eBay's error numbers only: no prices, limits, names or keys.
import { createHash, randomBytes } from 'node:crypto';
import { ready, r2Get, r2GetJSON, r2Put, r2PutJSON, r2Delete } from './cf.mjs';
import { ebay, ebayToken } from './ebay-siap.mjs';
import { pfl } from './printful.mjs';
import { loadCatalog, loadRates, loadWork, offers } from '../src/catalog.js';
import { pfProducts, pfSettings } from '../src/printful-shop.js';
import { workTitle, workStory } from '../src/worktext.js';
import { loadChoice, forbidden } from '../src/ebay-shop.js';
import { siteText, siteTitle, advice, sellable, SITE_PROMO, WAY, FLOOR } from '../src/websites.js';
import { merge } from '../src/ebay-tayang.js';
import { ruled } from '../src/pricing.js';
import { US_KINDS, usSizes, firstSize, usTitle, usText, usPosition, frameMax, overLimit, awayOf, leftOf, shipKey, material, feeOf } from '../src/ebay-us.js';

const START = Date.now(), MINUTES = Number(process.env.MENIT || 45), MOST = Number(process.env.COBA || 1000), SAMPLE = 100;
const late = () => Date.now() - START > MINUTES * 60_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CDN = 'https://cdn.rubiy.de', BUCKET = 'rubiy-data', ADS = 'config/ebay-iklan.json', US = 'catalog/printful-us.json', CAT = 'catalog/ebay-kategori.json';
const DATA = { get: async (k) => { const b = await r2Get(BUCKET, k); return b ? { json: async () => JSON.parse(b.toString('utf8')), text: async () => b.toString('utf8') } : null; }, put: async (k, v) => r2Put(BUCKET, k, v, 'application/json; charset=utf-8') };
const env = { DATA, PRINTFUL_API_KEY: process.env.PRINTFUL_API_KEY };
let H = {}; // Printful's eBay store: its key must name the store it acts for
const count = {}, add = (k) => { count[k] = (count[k] || 0) + 1; };

// 1. Stock and shipping inside the US, read again every week.
async function usData(catalog) {
  const old = (await r2GetJSON(BUCKET, US).catch(() => null)) || {}, list = pfProducts(catalog).filter((p) => US_KINDS.includes(p.kind));
  if (old.v === 1 && Date.now() - Date.parse(old.at || 0) < 7 * 86_400_000 && list.every((p) => p.variants.some((v) => shipKey(p.id, v.size) in old.ship))) return old;
  const doc = { v: 1, at: new Date().toISOString(), ship: {}, out: [] };
  for (const p of list) {
    const d = await pfl(`/products/${p.id}`).catch(() => null);
    const here = new Set((d?.variants || []).filter((v) => (v.availability_status || []).some((a) => /^US(_|$)/.test(a.region) && a.status === 'in_stock')).map((v) => v.id));
    for (const v of p.variants) if (!here.has(v.id)) doc.out.push(v.id);
    for (const [size, v] of new Map(p.variants.filter((x) => here.has(x.id)).map((x) => [x.size || '', x]))) {
      const r = await pfl('/shipping/rates', { method: 'POST', headers: H, body: JSON.stringify({ recipient: { country_code: 'US', state_code: 'CA', zip: '90001' }, items: [{ variant_id: String(v.id), quantity: 1 }], currency: 'USD' }) }).catch(() => null);
      const std = (r || []).find((x) => x.id === 'STANDARD') || (r || [])[0];
      if (std) doc.ship[shipKey(p.id, size)] = Math.round(Number(std.rate) * 100);
      await sleep(520);
    }
  }
  await r2PutJSON(BUCKET, US, doc);
  return doc;
}

// 2. What eBay needs once per account: where the parcels start, how they are sent, no returns except damaged or wrong items.
// The country and town the owner registered at eBay: where a website is handed over from. Never written to the log.
async function homeOf(token) {
  const r = await fetch('https://api.ebay.com/ws/api.dll', { method: 'POST', headers: { 'content-type': 'text/xml', 'x-ebay-api-iaf-token': token, 'x-ebay-api-call-name': 'GetUser', 'x-ebay-api-siteid': '0', 'x-ebay-api-compatibility-level': '1355' }, body: '<?xml version="1.0" encoding="utf-8"?><GetUserRequest xmlns="urn:ebay:apis:eBLBaseComponents"><DetailLevel>ReturnAll</DetailLevel></GetUserRequest>', signal: AbortSignal.timeout(60_000) }).catch(() => null);
  const x = (await r?.text().catch(() => '') || '').match(/<RegistrationAddress>([\s\S]*?)<\/RegistrationAddress>/)?.[1] || '', get = (k) => (x.match(new RegExp(`<${k}>([^<]*)</${k}>`))?.[1] || '').replace(/&amp;/g, '&').trim();
  const a = { city: get('CityName'), stateOrProvince: get('StateOrProvince'), postalCode: get('PostalCode'), country: get('Country') };
  return a.country && a.country !== 'US' ? Object.fromEntries(Object.entries(a).filter(([, v]) => v)) : null;
}
async function rules(token) {
  const KEY = 'printful-us', made = [], site = 'marketplace_id=EBAY_US', all = { categoryTypes: [{ name: 'ALL_EXCLUDING_MOTORS_VEHICLES' }], marketplaceId: 'EBAY_US' };
  const l = await ebay(token, `/sell/inventory/v1/location/${KEY}`);
  if (!l.ok) { const r = await ebay(token, `/sell/inventory/v1/location/${KEY}`, { method: 'POST', body: { location: { address: { city: 'Charlotte', stateOrProvince: 'NC', postalCode: '28273', country: 'US' } }, name: 'Print centre', merchantLocationStatus: 'ENABLED', locationTypes: ['WAREHOUSE'] } }); made.push(`location ${r.ok ? 'made' : r.why}`); }
  const HOME = 'rubiy-home', h = await ebay(token, `/sell/inventory/v1/location/${HOME}`);
  let home = h.ok ? HOME : null;
  if (!home) {
    const address = await homeOf(token);
    const q = address && await ebay(token, `/sell/inventory/v1/location/${HOME}`, { method: 'POST', body: { location: { address }, name: 'Rubiy studio', merchantLocationStatus: 'ENABLED', locationTypes: ['WAREHOUSE'] } });
    if (q?.ok) home = HOME;
    made.push(`home location ${!address ? 'not known to eBay' : q.ok ? 'made' : q.why}`);
  }
  // A website is handed over online. From outside the United States eBay wants one of its "from outside US" services; it is free.
  const handOver = async (name) => {
    const have = (await ebay(token, `/sell/account/v1/fulfillment_policy?${site}`)).d?.fulfillmentPolicies?.find((x) => x.name === name);
    if (have) return have.fulfillmentPolicyId;
    const free = (code, optionType) => ({ optionType, costType: 'FLAT_RATE', shippingServices: [{ sortOrder: 1, shippingServiceCode: code, freeShipping: optionType === 'DOMESTIC', shippingCost: { value: '0.00', currency: 'USD' }, ...(optionType === 'DOMESTIC' ? {} : { shipToLocations: { regionIncluded: [{ regionName: 'Worldwide' }] } }) }] });
    const base = { ...all, name, handlingTime: { unit: 'DAY', value: 10 } };
    let last = '';
    for (const options of [[free('StandardShippingFromOutsideUS', 'DOMESTIC'), free('StandardInternational', 'INTERNATIONAL')], [free('StandardShippingFromOutsideUS', 'DOMESTIC')], [free('EconomyShippingFromOutsideUS', 'DOMESTIC')]]) {
      const r = await ebay(token, '/sell/account/v1/fulfillment_policy', { method: 'POST', body: { ...base, shippingOptions: options } });
      if (r.ok) { made.push(`hand-over rule made (${options.length > 1 ? 'worldwide' : 'United States'})`); return r.d?.fulfillmentPolicyId || null; }
      last = r.why;
    }
    made.push(`hand-over rule ${last}`);
    return null;
  };
  const ship = async (name, days) => {
    const have = (await ebay(token, `/sell/account/v1/fulfillment_policy?${site}`)).d?.fulfillmentPolicies?.find((x) => x.name === name);
    if (have) return have.fulfillmentPolicyId;
    const r = await ebay(token, '/sell/account/v1/fulfillment_policy', { method: 'POST', body: { ...all, name, handlingTime: { unit: 'DAY', value: days }, shippingOptions: [{ optionType: 'DOMESTIC', costType: 'FLAT_RATE', shippingServices: [{ sortOrder: 1, shippingCarrierCode: 'GENERIC', shippingServiceCode: 'ShippingMethodStandard', freeShipping: true, shippingCost: { value: '0.00', currency: 'USD' } }] }], shipToLocations: { regionIncluded: [{ regionName: 'US' }], regionExcluded: ['Alaska/Hawaii', 'US Protectorates', 'APO/FPO'].map((regionName) => ({ regionName })) } } });
    made.push(`shipping rule ${r.ok ? 'made' : r.why}`);
    return r.d?.fulfillmentPolicyId || null;
  };
  const prints = await ship('Rubiy made to order, free US shipping', 5), sites = home ? await handOver('Rubiy website, handed over online') : null;
  const pay = (await ebay(token, `/sell/account/v1/payment_policy?${site}`)).d?.paymentPolicies || [];
  const name = 'Rubiy made to order, no returns', backs = (await ebay(token, `/sell/account/v1/return_policy?${site}`)).d?.returnPolicies || [];
  let back = backs.find((x) => x.name === name)?.returnPolicyId;
  if (!back) { const r = await ebay(token, '/sell/account/v1/return_policy', { method: 'POST', body: { ...all, name, returnsAccepted: false } }); made.push(`return rule ${r.ok ? 'made' : r.why}`); back = r.d?.returnPolicyId || null; }
  console.log(`account rules: ${made.join(' · ') || 'all there'}`);
  return { key: KEY, home, prints, sites, pay: (pay.find((x) => x.immediatePay) || pay[0])?.paymentPolicyId || null, back };
}

// 3. Category and the details eBay requires there, per kind of product.
const ASK = { canvas: 'canvas art print wall art', 'framed-canvas': 'framed canvas art print', poster: 'art print wall art', 'framed-poster': 'framed art print wall art', acrylic: 'acrylic art print wall art', tapestry: 'wall tapestry', pillow: 'decorative throw pillow', blanket: 'throw blanket', tote: 'canvas tote bag', mug: 'ceramic coffee mug', bottle: 'stainless steel water bottle', site: 'established website for sale domain' };
async function categories(token) {
  const doc = (await r2GetJSON(BUCKET, CAT).catch(() => null)) || {};
  for (const [kind, q] of Object.entries(ASK)) {
    if (doc[kind]?.v === 1 && Date.now() - Date.parse(doc[kind].at) < 30 * 86_400_000) continue;
    const s = await ebay(token, `/commerce/taxonomy/v1/category_tree/0/get_category_suggestions?q=${encodeURIComponent(q)}`);
    const c = s.d?.categorySuggestions?.[0]?.category, path = (s.d?.categorySuggestions?.[0]?.categoryTreeNodeAncestors || []).map((x) => x.categoryName).reverse();
    if (!c) { console.log(`category ${kind}: ${s.why || 'none'}`); continue; }
    const a = await ebay(token, `/commerce/taxonomy/v1/category_tree/0/get_item_aspects_for_category?category_id=${c.categoryId}`);
    const asp = (a.d?.aspects || []).map((x) => ({ name: x.localizedAspectName, must: Boolean(x.aspectConstraint?.aspectRequired), only: x.aspectConstraint?.aspectMode === 'SELECTION_ONLY', many: x.aspectConstraint?.itemToAspectCardinality === 'MULTI', max: x.aspectConstraint?.aspectMaxLength || 65, values: (x.aspectValues || []).slice(0, 400).map((v) => v.localizedValue) }));
    doc[kind] = { v: 1, at: new Date().toISOString(), id: c.categoryId, name: [...path, c.categoryName].join(' > '), aspects: asp };
    console.log(`category ${kind}: ${doc[kind].name} (${c.categoryId}) · required: ${asp.filter((x) => x.must).map((x) => `${x.name}${x.only ? ` [${x.values.slice(0, 12).join('|')}]` : ''}`).join(', ') || 'none'}`);
  }
  await r2PutJSON(BUCKET, CAT, doc);
  return doc;
}
const TYPE = { canvas: 'Print', 'framed-canvas': 'Print', poster: 'Print', 'framed-poster': 'Print', acrylic: 'Print', tapestry: 'Tapestry', pillow: 'Throw Pillow', blanket: 'Throw', tote: 'Tote', mug: 'Mug', bottle: 'Water Bottle' };
function details(cat, kind, p, v, work) {
  const text = material(p).join(' ').toLowerCase(), nums = (String(v.size).match(/\d+(?:\.\d+)?/g) || []).map(Number), two = nums.length > 1 && !/oz/i.test(v.size);
  const stuff = ['Canvas', 'Ceramic', 'Stainless Steel', 'Polyester', 'Cotton', 'Acrylic', 'Paper', 'Wood'].filter((m) => text.includes(m.toLowerCase())), wood = /frame/.test(kind);
  const main = { canvas: 'Canvas', 'framed-canvas': 'Canvas', poster: 'Paper', 'framed-poster': 'Paper', acrylic: 'Acrylic', mug: 'Ceramic' }[kind] || stuff[0];
  const all = {
    Brand: 'Rubiy', Artist: 'Rubiy Studio', 'Signed By': '', Type: TYPE[kind], Material: main, 'Outer Shell Material': main, 'Exterior Material': main, Fabric: main, 'Bag Style': 'Tote', Style: kind === 'tote' ? 'Tote' : 'Modern', Department: 'Unisex Adults',
    Size: kind === 'mug' || kind === 'bottle' ? v.size : two ? `${nums[0]} x ${nums[1]} in` : v.size, 'Item Width': two ? `${nums[0]} in` : '', 'Item Length': two ? `${nums[1]} in` : '', 'Item Height': two && /canvas|poster|acrylic/.test(kind) ? `${nums[1]} in` : '', Capacity: /oz/i.test(v.size) ? `${nums[0]} oz` : '',
    Color: v.color || 'Multicolor', 'Exterior Color': v.color || 'Multicolor', Shape: two ? (nums[0] === nums[1] ? 'Square' : 'Rectangular') : kind === 'mug' ? 'Round' : '', Framing: wood ? 'Framed' : 'Unframed', 'Original/Licensed Reprint': 'Original', 'Original/Licensed Reproduction': 'Original', 'Unit of Sale': 'Single Piece', 'Unit Type': 'Unit', 'Unit Quantity': '1',
    'Year of Production': String(work.created || work.date || '2026').slice(0, 4), 'Time Period Produced': '2020-Now', Originality: 'Original', Theme: 'Art', Subject: 'Art', Room: 'Living Room', Pattern: 'Graphic Print', Personalize: 'No', Handmade: 'No', Vintage: 'No', 'Number of Items in Set': '1', 'Number in Pack': '1', MPN: 'Does Not Apply', UPC: 'Does Not Apply',
  };
  const out = {}, lack = [];
  for (const a of cat?.aspects || []) {
    let x = all[a.name];
    if (x && a.only && a.values.length) x = a.values.find((y) => y.toLowerCase() === String(x).toLowerCase()) || a.values.find((y) => y.toLowerCase().includes(String(x).toLowerCase())) || '';
    if (!x && a.must) x = ['Does Not Apply', 'Does not apply', 'Unbranded', 'Other', 'Not Specified'].find((y) => a.values.includes(y)) || (a.only ? '' : 'Does not apply');
    if (x) out[a.name] = [String(x).slice(0, a.max)]; else if (a.must) lack.push(a.name);
  }
  return { out, lack };
}

// 4. Real product pictures from Printful's own mockup generator (free); the art is lent to it for a few minutes only.
async function pictures(work, p, v) {
  const base = `eb/${work.id}-${p.id}-${v.id}`, done = [];
  for (let i = 1; i <= 4; i += 1) { const r = await fetch(`${CDN}/${base}-${i}.jpg`, { method: 'HEAD' }).catch(() => null); if (r?.ok) done.push(`${CDN}/${base}-${i}.jpg`); else break; }
  if (done.length) return done;
  const art = (await r2Get(BUCKET, `master/${work.id}.jpg`)), pos = usPosition(p, v, work);
  if (!art || !pos) return [];
  const lent = `eb/tmp/${randomBytes(12).toString('hex')}.jpg`;
  await r2Put('rubiy-art', lent, art, 'image/jpeg', { 'cache-control': 'no-store' });
  try {
    const t = await pfl(`/mockup-generator/create-task/${p.id}`, { method: 'POST', headers: H, body: JSON.stringify({ variant_ids: [v.id], format: 'jpg', width: 1600, files: [{ placement: pos.placement, image_url: `${CDN}/${lent}`, position: pos.position }] }) });
    for (let i = 0; i < 40; i += 1) {
      await sleep(4000);
      const r = await pfl(`/mockup-generator/task?task_key=${encodeURIComponent(t.task_key)}`, { headers: H });
      if (r.status === 'failed') throw new Error('mockup failed');
      if (r.status !== 'completed') continue;
      const urls = (r.mockups || []).flatMap((m) => [m.mockup_url, ...(m.extra || []).map((x) => x.url)]).filter(Boolean).slice(0, 4);
      for (const [n, u] of urls.entries()) {
        const b = await fetch(u).then((x) => (x.ok ? x.arrayBuffer() : null)).catch(() => null);
        if (b) { await r2Put('rubiy-art', `${base}-${n + 1}.jpg`, Buffer.from(b), 'image/jpeg', { 'cache-control': 'public, max-age=31536000, immutable' }); done.push(`${CDN}/${base}-${n + 1}.jpg`); }
      }
      break;
    }
  } finally { await r2Delete('rubiy-art', lent).catch(() => {}); }
  return done;
}

// The first hundred (owner, 1 Jan 2027): every website, the rest works on Printful products, from all halls and all kinds.
function sample(choice, sites, index, catalog) {
  const at = new Date().toISOString(), ids = (sites?.sites || []).filter(sellable).map((s) => `w:${s.domain}`);
  const kinds = US_KINDS.map((k) => pfProducts(catalog).filter((p) => p.kind === k)[0]).filter(Boolean), halls = {};
  for (const w of [...(index?.works || [])].reverse()) (halls[w.gallery] ||= []).push(w);
  const rows = Object.values(halls), works = [];
  for (let i = 0; works.length < SAMPLE && rows.some((r) => r[i]); i += 1) for (const r of rows) if (r[i]) works.push(r[i]);
  for (let i = 0; ids.length < SAMPLE && i < works.length && kinds.length; i += 1) ids.push(`k:${works[i].id}:pf${kinds[i % kinds.length].id}`);
  for (const id of ids.slice(0, SAMPLE)) choice.items[id] ||= { at, contoh: 1 };
  choice.contoh = at;
}

async function main() {
  if (!ready()) throw new Error('Cloudflare secrets missing');
  const shops = (await pfl('/stores').catch(() => null)) || [], mine = shops.find((x) => /ebay/i.test(x.type || '')) || shops[0];
  if (mine) H = { 'X-PF-Store-Id': String(mine.id) };
  const token = await ebayToken(), [catalog, rates, sites, index, acc] = await Promise.all([loadCatalog(env), loadRates(env), r2GetJSON(BUCKET, 'catalog/websites.json'), r2GetJSON(BUCKET, 'index.json'), r2GetJSON(BUCKET, 'catalog/ebay-akun.json')]);
  // one price for rubiy.de and eBay.com (owner, 1 Jan 2027): the rule is written once, from the main branch; later changes are the owner's
  const pricing = (await r2GetJSON(BUCKET, 'config/pricing.json').catch(() => null)) || null, s = pfSettings(env, { pricing: ruled(pricing) });
  if (!(pricing?.v >= 2) && process.env.GITHUB_REF === 'refs/heads/main') { await r2PutJSON(BUCKET, 'config/pricing.json', { ...ruled(pricing), updated: new Date().toISOString() }); console.log('price rule written: rubiy.de and eBay.com the same'); }
  const us = await usData(catalog), pol = await rules(token), cat = await categories(token);
  const raw = (await r2GetJSON(BUCKET, 'config/ebay-jual.json').catch(() => null)) || {};
  if (!raw.contoh) { raw.items ||= {}; sample(raw, sites, index, catalog); raw.v = 2; await r2PutJSON(BUCKET, 'config/ebay-jual.json', { ...raw, updated: new Date().toISOString() }); console.log('the first hundred: chosen'); }
  // a website that is new in the list is chosen once by itself; what the owner takes out again stays out
  const known = new Set(raw.situs || Object.keys(raw.items || {}).filter((x) => x.startsWith('w:')).map((x) => x.slice(2))), fresh = (sites?.sites || []).filter((x) => sellable(x) && !known.has(x.domain)).map((x) => x.domain);
  if (!raw.situs || fresh.length) {
    for (const x of fresh) raw.items[`w:${x}`] ||= { at: new Date().toISOString() };
    await r2PutJSON(BUCKET, 'config/ebay-jual.json', { ...raw, situs: [...known, ...fresh], updated: new Date().toISOString() });
    if (fresh.length) console.log(`new websites chosen: ${fresh.length}`);
  }
  const c = await loadChoice(env), doc = (await r2GetJSON(BUCKET, ADS).catch(() => null)) || { ads: {} }, ads = doc.ads;
  const online = async () => (await r2GetJSON(BUCKET, 'config/ebay-tayang.json').catch(() => null)) || { ads: {} };
  let now = await online();
  const save = async () => { now = await online(); doc.at = new Date().toISOString(); await r2PutJSON(BUCKET, ADS, doc); };
  const fail = (id, why, x = {}) => { ads[id] = { ...ads[id], ...x, state: 'gagal', why: String(why).slice(0, 160) }; add(`failed: ${String(why).replace(/[^\w ,:-]/g, '').slice(0, 60)}`); };
  let made = 0;
  delete doc.left;
  // what eBay would charge for this draft; above the account's monthly limit it says instead how much may still be listed
  const shown = new Set(), asks = async (offer, kind) => {
    const a = await ebay(token, '/sell/inventory/v1/offer/get_listing_fees', { method: 'POST', body: { offers: [{ offerId: offer }] } }), over = overLimit(a.d) ? 1 : undefined, away = awayOf(a.d) ? 1 : undefined, fee = over || away ? null : feeOf(a.d);
    if (over && leftOf(a.d) !== null) doc.left = leftOf(a.d);
    if (!over && !away && fee === null && !shown.has(`${kind} ${a.why}`)) { shown.add(`${kind} ${a.why}`); console.log(`fee answer for ${kind}: ${a.status} ${a.why || 'ok'} · ${(a.d?.errors || []).map((x) => String(x.message).replace(/<[^>]+>/g, ' ').replace(/\S+@\S+|https?:\S+|\d[\d.,]*/g, '#').slice(0, 300)).join(' // ')}${a.ok ? ` · keys ${Object.keys(a.d || {}).join(',')}` : ` · ${(a.d?.errors || []).flatMap((x) => (x.parameters || []).map((y) => String(y.value).replace(/<[^>]+>/g, ' ').replace(/\S+@\S+|https?:\S+|\d[\d.,]*/g, '#').slice(0, 400))).join(' | ')}`}`); }
    return { fee, over, away };
  };
  // the cheapest prepared prints are asked about first (above the selling limit eBay does not get as far as the country): as long as
  // eBay has not approved the American print centre, no time goes into the others
  let shut = Boolean(doc.away);
  for (const x of Object.keys(ads).filter((y) => !y.startsWith('w:') && ads[y].offer && !(now.ads[y] && !now.ads[y].off)).sort((a, b) => ads[a].price - ads[b].price).slice(0, 3)) {
    const a = await asks(ads[x].offer, ads[x].kind);
    if (a.away || typeof a.fee === 'number') { shut = Boolean(a.away); break; }
  }
  for (const [id, a] of Object.entries(ads)) if (!id.startsWith('w:')) { if (shut) a.away = 1; else if (a.away) delete a.away; }
  doc.away = shut ? 1 : 0;
  console.log(`prints from the United States: ${shut ? 'wait for the approval of eBay' : 'may be listed'}`);
  const every = Object.keys(c.items), webs = every.filter((x) => x.startsWith('w:')), prints = shut ? [] : every.filter((x) => !x.startsWith('w:'));
  for (const id of Array.from({ length: Math.max(webs.length, prints.length) }, (_, i) => [webs[i], prints[i]]).flat().filter(Boolean)) {
    if (late() || made >= MOST) break;
    const e = c.edit[id] || {}, old = ads[id], k = /^k:([a-z-]+-\d{2,4}):pf(\d+)$/.exec(id), d = /^w:(.+)$/.exec(id)?.[1];
    if (!k && !d) continue;
    try {
      let ad;
      if (d) {
        const s = sites?.sites?.find((x) => x.domain === d);
        if (!s) { delete c.items[id]; continue; } // no longer for sale: its draft is taken away below
        if (!sellable(s)) { fail(id, s.off ? 'website not online' : s.test ? `test: ${s.test.bad?.[0]?.what || 'faults'}` : 'waits for its test'); continue; }
        if (!pol.home || !pol.sites) { fail(id, 'no home location at eBay'); continue; }
        ad = { site: 1, kind: 'site', auction: (e.c || WAY) === 'lelang' ? 1 : 0, sku: `RB-WEB-${d.replace(/[^a-z0-9]/gi, '-')}`.slice(0, 50), title: e.t || siteTitle(s, 'en'), body: siteText(s, 'en', { promo: SITE_PROMO.en, extra: e.d }), price: e.h || advice(s), img: [s.img].filter(Boolean), offerTerms: (e.c || WAY) === 'tawar' ? { bestOfferEnabled: true, autoDeclinePrice: { value: ((e.h || advice(s)) * (e.m ?? FLOOR) / 100).toFixed(2), currency: 'USD' } } : null };
        ad.details = Object.fromEntries((cat.site?.aspects || []).filter((a) => a.must).map((a) => [a.name, [a.values.find((v) => /website|other|established/i.test(v)) || a.values[0] || 'Website']]));
      } else {
        const w = await loadWork(env, k[1]), p = pfProducts(catalog).find((x) => x.id === Number(k[2]));
        if (!w || !p) { fail(id, 'work or product not found'); continue; }
        if (!US_KINDS.includes(p.kind)) { fail(id, 'needs a choice of sizes'); continue; }
        const o = offers(env, w, catalog, rates, 'DE', 'en', `pf${p.id}`)[0], list = o ? usSizes(catalog, us, p.id, o.variants, { s, fee: c.fee, plus: e.p || 0 }) : [], v = list.find((x) => x.id === e.s) || firstSize(p.kind, list, w.id);
        if (!v) { fail(id, 'no size that fits'); continue; }
        const f = details(cat[p.kind], p.kind, p, v, w);
        if (f.lack.length) { fail(id, `eBay asks for ${f.lack.join(', ')}`); continue; }
        ad = { kind: p.kind, sku: `RB-${w.id}-${p.id}-${v.id}`.slice(0, 50), title: e.t || usTitle(workTitle(w, 'en') || w.id, p.kind, v), body: usText({ title: workTitle(w, 'en') || w.id, story: workStory(w, 'en'), p, v, promo: c.promo.en, extra: e.d, max: frameMax(catalog) }), price: v.price, size: v.label, variant: v.id, details: f.out };
        const hash0 = old?.sku === ad.sku ? old.img : null;
        ad.img = hash0?.length ? hash0 : await pictures(w, p, v);
      }
      const cg = cat[ad.kind], plain = d ? ad.body.split(d).join(' ') : ad.body;
      if (!cg?.id) { fail(id, 'no category'); continue; }
      if (!ad.img.length) { fail(id, 'no picture yet'); continue; }
      if (forbidden(plain)) { fail(id, 'forbidden words'); continue; }
      const hash = createHash('sha1').update(JSON.stringify([ad, pol, cg.id])).digest('hex');
      if (old?.hash === hash && old.offer && old.state !== 'gagal') {
        // nothing changed: only an ad without a known fee is asked about again (the limit may have risen, or a new month begun)
        if (typeof old.fee === 'number' && !old.over) { add('unchanged'); continue; }
        Object.assign(old, await asks(old.offer, old.kind), { at: new Date().toISOString() }); add(old.away ? 'not from this country' : old.over ? 'above the selling limit' : old.fee === null ? 'fee unknown' : old.fee > 0 ? 'costs money, refused' : 'free'); continue;
      }
      made += 1;
      const i = await ebay(token, `/sell/inventory/v1/inventory_item/${encodeURIComponent(ad.sku)}`, { method: 'PUT', body: { condition: 'NEW', availability: { shipToLocationAvailability: { quantity: 1 } }, product: { title: ad.title, description: ad.body.replace(/<\/(h\d|li|p)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').slice(0, 3900), imageUrls: ad.img, aspects: ad.details } } });
      if (!i.ok) { fail(id, `eBay ${i.why}`, { title: ad.title, price: ad.price, img: ad.img }); continue; }
      const body = { sku: ad.sku, marketplaceId: 'EBAY_US', ...(ad.auction ? { format: 'AUCTION', listingDuration: 'DAYS_10', pricingSummary: { auctionStartPrice: { value: ad.price.toFixed(2), currency: 'USD' } } } : { format: 'FIXED_PRICE', availableQuantity: 1, listingDuration: 'GTC', pricingSummary: { price: { value: ad.price.toFixed(2), currency: 'USD' } } }), categoryId: cg.id, listingDescription: ad.body, merchantLocationKey: d ? pol.home : pol.key, listingPolicies: { fulfillmentPolicyId: d ? pol.sites : pol.prints, paymentPolicyId: pol.pay, returnPolicyId: pol.back, ...(ad.offerTerms ? { bestOfferTerms: ad.offerTerms } : {}) } };
      let offer = old?.sku === ad.sku ? old.offer : null;
      if (!offer) offer = (await ebay(token, `/sell/inventory/v1/offer?sku=${encodeURIComponent(ad.sku)}&marketplace_id=EBAY_US`)).d?.offers?.[0]?.offerId || null;
      const r = offer ? await ebay(token, `/sell/inventory/v1/offer/${offer}`, { method: 'PUT', body }) : await ebay(token, '/sell/inventory/v1/offer', { method: 'POST', body });
      if (!r.ok) { fail(id, `eBay ${r.why}`, { title: ad.title, price: ad.price, img: ad.img }); continue; }
      offer ||= r.d?.offerId;
      const live = Boolean(now.ads[id] && !now.ads[id].off && now.ads[id].offer === offer);
      const { fee, over, away } = live ? { fee: 0 } : await asks(offer, ad.kind);
      ads[id] = { sku: ad.sku, ...(ad.site ? { site: 1 } : {}), kind: ad.kind, title: ad.title, price: ad.price, size: ad.size || '', img: ad.img, offer, fee, ...(over ? { over: 1 } : {}), ...(away ? { away: 1 } : {}), hash, state: 'cek', why: '', at: new Date().toISOString() };
      add(away ? 'not from this country' : over ? 'above the selling limit' : fee === null ? 'fee unknown' : fee > 0 ? 'costs money, refused' : 'free');
      if (made % 10 === 0) await save();
    } catch (x) { fail(id, x.message.replace(/Bearer \S+/g, '')); }
  }
  for (const id of Object.keys(ads)) if (!c.items[id] && !(now.ads[id] && !now.ads[id].off)) { if (ads[id].offer) await ebay(token, `/sell/inventory/v1/offer/${ads[id].offer}`, { method: 'DELETE' }); delete ads[id]; }
  await save();
  const by = {}; for (const a of Object.values(merge(doc, now, acc?.limit))) by[a.state] = (by[a.state] || 0) + 1;
  console.log(`ads: ${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · ')} · this run: ${Object.entries(count).map(([k, n]) => `${k} ${n}`).join(' · ') || 'nothing'}`);
}
main().catch((e) => { console.error(String(e.message).replace(/Bearer \S+/g, '')); process.exit(1); });
