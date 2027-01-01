// Is the owner's eBay account ready, and what may still be listed without paying? Read only. The full answer goes to the
// private bucket (catalog/ebay-akun.json) for /admin/ebay; the log shows yes, no and counts of designs only.
import { pathToFileURL } from 'node:url';
import { ready, r2GetJSON, r2PutJSON } from './cf.mjs';

const clean = (v) => String(v || '').replace(/\s+/g, '');
const ID = clean(process.env.EBAY_CLIENT_ID_PRODUCTION), SEC = clean(process.env.EBAY_CLIENT_SECRET_PRODUCTION), PF = clean(process.env.PRINTFUL_API_KEY);
for (const s of [ID, SEC, PF]) if (s && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${s}`);
const SCOPES = ['', '/sell.inventory', '/sell.account', '/sell.fulfillment'].map((s) => `https://api.ebay.com/oauth/api_scope${s}`).join(' ');

export async function ebayToken() {
  const saved = await r2GetJSON('rubiy-data', 'private/ebay-production.json');
  if (!saved?.refresh_token || !ID || !SEC) throw new Error('eBay is not connected');
  const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${ID}:${SEC}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved.refresh_token, scope: SCOPES }) });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(`eBay sign-in: ${clean(d.error) || r.status}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${d.access_token}`);
  return d.access_token;
}
export async function ebay(token, path, { method = 'GET', body, lang = 'en-US' } = {}) {
  const r = await fetch(`https://api.ebay.com${path}`, { method, headers: { authorization: `Bearer ${token}`, 'accept-language': lang, 'content-language': lang, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) }).catch((e) => ({ ok: false, status: 0, text: async () => e.name }));
  const t = await r.text();
  let d = null; try { d = t ? JSON.parse(t) : {}; } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, d, why: r.ok ? '' : (d?.errors || []).map((e) => `${e.errorId}`).join(',') || String(r.status) };
}
const pf = async (path, store) => { const r = await fetch(`https://api.printful.com${path}`, { headers: { Authorization: `Bearer ${PF}`, 'User-Agent': 'Rubiy-Studio', ...(store ? { 'X-PF-Store-Id': String(store) } : {}) } }).catch(() => null); return { ok: Boolean(r?.ok), status: r?.status || 0, d: await r?.json?.().catch(() => null) }; };

async function main() {
  if (!ready()) throw new Error('Cloudflare secrets missing');
  const out = { at: new Date().toISOString(), markets: {} }, yes = (x) => (x ? 'yes' : 'no');
  const token = await ebayToken();
  const p = await ebay(token, '/sell/account/v1/privilege');
  out.seller = Boolean(p.d?.sellerRegistrationCompleted); out.limit = p.d?.sellingLimit || null; out.privilege = p.why;
  const prog = await ebay(token, '/sell/account/v1/program/get_opted_in_programs');
  out.programs = (prog.d?.programs || []).map((x) => x.programType);
  for (const m of ['EBAY_US', 'EBAY_DE']) {
    const [s, y, b] = await Promise.all(['fulfillment', 'payment', 'return'].map((x) => ebay(token, `/sell/account/v1/${x}_policy?marketplace_id=${m}`)));
    out.markets[m] = { ship: (s.d?.fulfillmentPolicies || []).map((x) => [x.fulfillmentPolicyId, x.name]), pay: (y.d?.paymentPolicies || []).map((x) => [x.paymentPolicyId, x.name]), back: (b.d?.returnPolicies || []).map((x) => [x.returnPolicyId, x.name]), why: [s.why, y.why, b.why] };
  }
  const loc = await ebay(token, '/sell/inventory/v1/location?limit=100');
  out.locations = (loc.d?.locations || []).map((x) => ({ key: x.merchantLocationKey, country: x.location?.address?.country, on: x.merchantLocationStatus }));
  const inv = await ebay(token, '/sell/inventory/v1/inventory_item?limit=1');
  out.items = inv.d?.total ?? null; out.inventory = inv.why;
  const q = out.limit?.quantity, a = Number(out.limit?.amount?.value);
  console.log(`eBay seller registration finished: ${yes(out.seller)}${p.why ? ` (${p.why})` : ''} · a selling limit is set: ${yes(out.limit)} · 100 items fit: ${out.limit ? yes(q >= 100) : 'not stated'} · 100 items of $20 fit: ${out.limit && a ? yes(a >= 2000) : 'not stated'}`);
  console.log(`business policies switched on: ${yes(out.programs.includes('SELLING_POLICY_MANAGEMENT'))} · ${Object.entries(out.markets).map(([m, x]) => `${m} ship/pay/return ${x.ship.length}/${x.pay.length}/${x.back.length}${x.why.some(Boolean) ? ` (${x.why.join('|')})` : ''}`).join(' · ')} · locations ${out.locations.length}${loc.why ? ` (${loc.why})` : ''} · inventory ${inv.why || 'ok'}`);
  // designs the owner already made at Printful: templates, library files, synced products
  out.printful = [];
  for (const s of (await pf('/stores')).d?.result || []) {
    const t = await pf('/product-templates?limit=100', s.id), f = await pf('/files?limit=1', s.id), y = await pf(`/${/native|api|manual/i.test(s.type || '') ? 'store' : 'sync'}/products?limit=1`, s.id);
    out.printful.push({ id: s.id, type: s.type, templates: t.d?.paging?.total ?? null, files: f.d?.paging?.total ?? null, products: y.d?.paging?.total ?? null, ids: (t.d?.result?.items || []).map((x) => [x.id, x.product_id, x.title]) });
    console.log(`Printful ${s.type}: templates ${t.ok ? t.d?.paging?.total ?? (t.d?.result?.items || []).length : `no (${t.status})`} · files ${f.ok ? f.d?.paging?.total : `no (${f.status})`} · products ${y.ok ? y.d?.paging?.total : `no (${y.status})`}`);
  }
  await r2PutJSON('rubiy-data', 'catalog/ebay-akun.json', out);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });
