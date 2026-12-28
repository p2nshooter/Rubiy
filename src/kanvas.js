// The free canvas that comes with an NFT from the admin's minimum price. Owner, 28 Dec 2026: „tetep di cetak dr printify atau
// printfull dengan canvas dan ukuran besar terbaik“ · „Nanti portal admin menerima pesanan dr member, dan langsung memesan ke
// perusahaan itu dengan detil yg di isi member“ · „Klo admin menghidupkan otomatis, seluruh alurnya sampe pembayaran otomatis
// tp klo manual berarti nunggu admin menerima pesanan, ini berlaku di semua prosesnya“.
// The member portal recommends the best unframed canvas in the largest size that fits the work; the member takes it or picks
// another one and enters the address. The claim becomes an order (RB-…) in the same pipeline as every sale, so the owner's one
// switch (automatic/manual, config/fulfil.json) decides how it goes to Printify or Printful. With a wish it waits for the owner.
import { createJSON, getJSON, update } from './store.js';
import { log, orderId } from './util.js';
import { saleConfig, listPrice, tokenOf } from './nft-config.js';
import { call, checksum, isAddress, rpc } from './eth.js';
import { chainOf, nftState } from './nft.js';
import { loadCatalog, loadRates, loadWork, offers, bpFor } from './catalog.js';
import { line } from './lines.js';
import { kindWord } from './printful-shop.js';
import { workTitle } from './worktext.js';
import { EU } from './pricing.js';
import { META } from './langs.js';
import { saleOf } from './nft-sale.js';
import { paidNext } from './orders.js';

// Every country the print shops send to (Printful and Printify do not serve Belarus, Cuba, Iran, North Korea, Russia, Syria).
const LANDS = 'AD AE AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BZ CA CD CG CH CI CL CM CN CO CR CV CY CZ DE DJ DK DM DO DZ EC EE EG ES ET FI FJ FO FR GA GB GD GE GG GH GI GL GM GN GP GQ GR GT GW GY HK HN HR HT HU ID IE IL IM IN IQ IS IT JE JM JO JP KE KG KH KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MN MO MQ MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NZ OM PA PE PF PG PH PK PL PR PS PT PY QA RE RO RS RW SA SC SE SG SI SK SL SM SN SO SR ST SV SZ TC TD TG TH TJ TL TM TN TO TR TT TW TZ UA UG US UY UZ VA VC VE VG VN VU WS YE ZA ZM ZW'.split(' ');
export function countries(lang) {
  const names = new Intl.DisplayNames([META[lang]?.intl || lang, 'en'], { type: 'region' });
  return LANDS.map((c) => [c, names.of(c) || c]).sort((a, b) => a[1].localeCompare(b[1], META[lang]?.intl || lang));
}
// The print shops ask for the state as a code in these three countries; the member may write the name or the code.
const STATES = {
  US: 'Alabama:AL,Alaska:AK,Arizona:AZ,Arkansas:AR,California:CA,Colorado:CO,Connecticut:CT,Delaware:DE,District of Columbia:DC,Florida:FL,Georgia:GA,Hawaii:HI,Idaho:ID,Illinois:IL,Indiana:IN,Iowa:IA,Kansas:KS,Kentucky:KY,Louisiana:LA,Maine:ME,Maryland:MD,Massachusetts:MA,Michigan:MI,Minnesota:MN,Mississippi:MS,Missouri:MO,Montana:MT,Nebraska:NE,Nevada:NV,New Hampshire:NH,New Jersey:NJ,New Mexico:NM,New York:NY,North Carolina:NC,North Dakota:ND,Ohio:OH,Oklahoma:OK,Oregon:OR,Pennsylvania:PA,Rhode Island:RI,South Carolina:SC,South Dakota:SD,Tennessee:TN,Texas:TX,Utah:UT,Vermont:VT,Virginia:VA,Washington:WA,West Virginia:WV,Wisconsin:WI,Wyoming:WY',
  CA: 'Alberta:AB,British Columbia:BC,Manitoba:MB,New Brunswick:NB,Newfoundland and Labrador:NL,Northwest Territories:NT,Nova Scotia:NS,Nunavut:NU,Ontario:ON,Prince Edward Island:PE,Quebec:QC,Saskatchewan:SK,Yukon:YT',
  AU: 'Australian Capital Territory:ACT,New South Wales:NSW,Northern Territory:NT,Queensland:QLD,South Australia:SA,Tasmania:TAS,Victoria:VIC,Western Australia:WA',
};
export const NEEDS_STATE = Object.keys(STATES);
export function stateOf(country, region) {
  const list = STATES[country]?.split(',').map((x) => x.split(':'));
  if (!list) return String(region || '');
  const q = String(region || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return list.find(([n, c]) => n.toLowerCase() === q || c.toLowerCase() === q)?.[1] || null;
}

const clip = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
export function cleanAddress(b) {
  const a = { name: clip(b.name, 80), street: clip(b.street, 120), extra: clip(b.extra, 120), zip: clip(b.zip, 20), city: clip(b.city, 80), region: clip(b.region, 80), country: clip(b.country, 2).toUpperCase(), phone: clip(b.phone, 30), email: clip(b.email, 120).toLowerCase() };
  const state = stateOf(a.country, a.region);
  const ok = LANDS.includes(a.country) && state !== null && a.name.length >= 2 && a.street.length >= 3 && a.zip.length >= 2 && a.city.length >= 2 && /^[+\d][\d\s()/-]{4,}$/.test(a.phone) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email);
  return ok ? { ...a, region: state } : null;
}
// The same address the way both print shops take it (src/printify.js addressTo).
function shipTo(a) {
  const parts = a.name.split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : '-';
  return { first_name: parts.join(' '), last_name: last, email: a.email, phone: a.phone, country: a.country, region: a.region, address1: a.street, address2: a.extra, city: a.city, zip: a.zip };
}

// ---------- the canvases to choose from ----------
// Every unframed canvas of both print shops that fits the work, in its large sizes (from 50 cm), our recommendation first: the
// largest one that shows the work uncut, and of two equal ones Printful's canvas, then the gallery canvas, then pure cotton.
const RANK = ['pf', 'leinwand-galerie', 'leinwand-baumwolle'];
const rank = (c) => { const i = RANK.indexOf(c.provider === 'printful' ? 'pf' : c.line); return i < 0 ? 9 : i; };
export async function canvasChoices(env, work, lang = 'de', country = 'DE') {
  const [catalog, rates] = await Promise.all([loadCatalog(env), loadRates(env)]);
  const land = EU.includes(country) ? country : 'DE';
  const ratio = (work.w || 1) / (work.h || 1);
  const out = [], seen = new Set();
  for (const o of offers(env, work, catalog, rates, land, lang)) {
    const pf = o.provider === 'printful';
    if (!o.canvas || o.framed || o.key === 'leinwand-klassik' || (pf && (o.kind !== 'canvas' || /thin/i.test(o.maker?.title || '')))) continue;
    const bp = pf ? o.bp : bpFor(line(o.key), work);
    for (const v of o.variants) {
      if (!v.size || Math.max(...v.size) < 50) continue;
      const id = `${pf ? 'printful' : 'printify'}:${o.key}:${bp}:${v.id}`, twin = `${o.key}:${v.size}`;
      if (seen.has(twin)) continue;
      seen.add(twin);
      const r = v.size[0] / v.size[1];
      out.push({ id, provider: pf ? 'printful' : 'printify', line: o.key, bp, variant: v.id, name: `${pf ? kindWord('canvas', lang) : o.name} · ${pf ? 'Printful' : 'Printify'}`,
        cm: v.size, label: `${v.size[0]} × ${v.size[1]} cm`, cut: 1 - Math.min(r / ratio, ratio / r) > 0.035, days: { make: Number(o.handling?.value) || null, ship: Array.isArray(o.delivery) ? o.delivery : null } });
    }
  }
  const area = (c) => c.cm[0] * c.cm[1];
  out.sort((a, b) => Number(a.cut) - Number(b.cut) || area(b) - area(a) || rank(a) - rank(b));
  return out.map((c, i) => (i ? c : { ...c, best: true }));
}

// ---------- the claim ----------
// The wallet (of these) that holds the NFT of this work right now, read on the contract, not only from our records.
export async function holderOf(env, wallets, id) {
  const tk = tokenOf(id);
  const contract = tk && (await nftState(env))?.contracts?.[tk.slug]?.address;
  if (!contract) return null;
  for (const w of wallets || []) {
    if (!isAddress(w)) continue;
    const r = await rpc(chainOf(env), 'eth_call', [{ to: contract, data: call('balanceOf(address,uint256)', ['address', 'uint256'], [w, tk.n]) }, 'latest']).catch(() => null);
    if (/^0x[0-9a-f]+$/i.test(String(r || '')) && BigInt(r) > 0n) return checksum(w);
  }
  return null;
}
const KEY = (id) => `canvas/${id}.json`;

// One canvas per work, for whoever holds the NFT when claiming.
export async function claimCanvas(env, wallets, b, lang = 'de') {
  const cfg = await saleConfig(env);
  const id = String(b.work || '');
  const tk = tokenOf(id);
  const work = tk && (await loadWork(env, id));
  if (!work) return { error: 'WORK', status: 404 };
  const holder = await holderOf(env, wallets, id);
  if (!holder) return { error: 'NOT_OWNER', status: 403 };
  const usd = (await saleOf(env, id))?.usd ?? listPrice(cfg, id);
  if (usd < cfg.canvasMin) return { error: 'BELOW_MIN', status: 409 };
  const address = cleanAddress(b);
  if (!address) return { error: 'INPUT', status: 400 };
  const choices = await canvasChoices(env, work, lang, address.country);
  const c = choices.find((x) => x.id === String(b.choice || '')) || choices[0];
  const at = new Date().toISOString(), wish = clip(b.wish, 300);
  const order = c ? orderId() : null; // no canvas in the catalogue: the claim waits for the owner without an order
  const doc = { work: id, wallet: holder, usd, order, canvas: c ? { provider: c.provider, line: c.line, bp: c.bp, variant: c.variant, name: c.name } : null, size: c ? { cm: c.cm, label: c.label, ...(c.best ? { best: true } : {}) } : null, wish, address, lang, status: 'requested', at, history: [{ status: 'requested', at }] };
  if (!(await createJSON(env.DATA, KEY(id), doc))) return { error: 'TAKEN', status: 409 };
  await log(env, 'canvas-claim', { work: id, order });
  if (order) {
    const title = workTitle(work, lang);
    await createJSON(env.DATA, `orders/${order}.json`, {
      id: order, gift: 'canvas', status: 'paid', created: at, updated: at, lang, country: address.country, total: 0, vatRate: null, wish, wallet: holder,
      items: [{ work: id, gallery: work.gallery, token: tk.n, title, line: c.line, bp: c.bp, variant: c.variant, ...(c.provider === 'printful' ? { provider: 'printful' } : {}), qty: 1, unit: 0, ship: 0, name: `${title} – ${c.name} (NFT)`, detail: c.label, days: c.days,
        image: `${String(env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '')}/t/${id}.webp`, url: `${String(env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '')}/nft/${id}` }],
      payer: { email: address.email, name: address.name }, address: shipTo(address), history: [{ at, status: 'paid' }],
    });
    await createJSON(env.DATA, `open/${order}`, { at });
    await paidNext(env, order, { hold: Boolean(wish) }).catch((e) => log(env, 'fulfil-error', { id: order, error: e.message }));
  }
  return { ok: true, doc };
}

// ---------- status: taken from the order, or entered by the owner when a canvas is sent another way ----------
const STATE = { paid: 'requested', submitting: 'requested', submitted: 'requested', in_production: 'production', shipped: 'shipped', delivered: 'delivered', cancelled: 'cancelled', refunded: 'cancelled' };
export const CANVAS_STATES = ['requested', 'production', 'shipped', 'delivered', 'cancelled'];
async function withOrder(env, c) {
  if (!c?.order || c.own) return c;
  const o = await getJSON(env.DATA, `orders/${c.order}.json`);
  if (!o) return c;
  const parcel = [...(o.printful?.shipments || []), ...(o.printify?.shipments || [])].filter((s) => s.number).at(-1) || {};
  const steps = (o.history || []).map((h) => ({ at: h.at, status: STATE[h.status] })).filter((h, i, l) => h.status && h.status !== l[i - 1]?.status);
  return { ...c, status: STATE[o.status] || c.status, history: steps, carrier: parcel.carrier || '', number: parcel.number || '', url: parcel.url || '', orderDoc: o };
}
export const canvasOf = async (env, id) => withOrder(env, await getJSON(env.DATA, KEY(id)));
export async function canvasList(env) {
  const l = await env.DATA.list({ prefix: 'canvas/', limit: 1000 });
  const docs = (await Promise.all(l.objects.map((o) => getJSON(env.DATA, o.key)))).filter(Boolean);
  return Promise.all(docs.sort((a, b) => b.at.localeCompare(a.at)).map((c) => withOrder(env, c)));
}

// The owner sends this canvas another way (a special wish): status and tracking are entered by hand, and an order that has not
// gone to the print shop yet is closed so nothing is printed twice.
export async function canvasSet(env, id, f) {
  const status = CANVAS_STATES.includes(f.status) ? f.status : null;
  if (!status || !tokenOf(id)) return null;
  const url = /^https:\/\/\S+$/.test(String(f.url || '').trim()) ? String(f.url).trim().slice(0, 300) : '';
  const at = new Date().toISOString();
  const doc = await update(env.DATA, KEY(id), (d) => ({
    ...d, own: true, status, carrier: clip(f.carrier, 60), number: clip(f.number, 80), url,
    history: d.status === status ? d.history : [...(d.history || []), { status, at }],
  }));
  if (doc?.order) {
    const o = await update(env.DATA, `orders/${doc.order}.json`, (x) => (x.status === 'paid' ? { ...x, status: 'cancelled', history: [...(x.history || []), { at, status: 'cancelled', note: 'sent by the owner' }] } : null));
    if (o?.status === 'cancelled') { await env.DATA.delete(`await/${doc.order}`); await env.DATA.delete(`open/${doc.order}`); }
  }
  return doc;
}
