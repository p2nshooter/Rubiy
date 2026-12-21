// Daily exchange and VAT rates for the price formula (src/pricing.js), fetched by the Worker's own cron – free public
// sources, no key: the ECB euro reference rates and the EU Commission's VAT rates (via api.vatcomply.com).
import { EU, VAT_FALLBACK } from './pricing.js';
import { getJSON, putJSON } from './store.js';
import { log } from './util.js';

const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const VAT = 'https://api.vatcomply.com/vat_rates';

export async function ecbUsd() {
  const r = await fetch(ECB, { headers: { 'User-Agent': 'Rubiy-Worker' } });
  if (!r.ok) throw new Error(`ecb ${r.status}`);
  const xml = await r.text();
  const date = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  const usd = Number(xml.match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
  if (!date || !(usd > 0.5 && usd < 2)) throw new Error('ecb: no USD rate');
  return { date, usd };
}

export async function euVat() {
  const r = await fetch(VAT, { headers: { 'User-Agent': 'Rubiy-Worker' } });
  if (!r.ok) throw new Error(`vat ${r.status}`);
  const text = await r.text();
  const vat = {};
  for (const m of text.matchAll(/"country_code"\s*:\s*"([A-Z]{2})"[^{}]*?"standard_rate"\s*:\s*([\d.]+)/g)) {
    const cc = m[1] === 'EL' ? 'GR' : m[1];
    const rate = Number(m[2]) / 100;
    if (EU.includes(cc) && rate > 0.1 && rate < 0.35) vat[cc] = rate;
  }
  if (Object.keys(vat).length < 20) throw new Error('vat: incomplete');
  return vat;
}

// rates/current.json = { date, usd, vat: { CC: 0.19 }, fetched, sources }; history kept per day.
export async function refreshRates(env) {
  const old = await getJSON(env.DATA, 'rates/current.json');
  let fx = null, vat = null;
  try { fx = await ecbUsd(); } catch (e) { await log(env, 'rates-ecb-failed', { error: e.message }); }
  try { vat = await euVat(); } catch (e) { await log(env, 'rates-vat-failed', { error: e.message }); }
  if (!fx && !old) return null;
  const doc = {
    date: fx?.date || old.date, usd: fx?.usd || old.usd,
    vat: { ...VAT_FALLBACK, ...(old?.vat || {}), ...(vat || {}) },
    fetched: new Date().toISOString(), sources: { fx: fx ? 'ECB' : 'previous', vat: vat ? 'EU Commission via vatcomply' : 'previous' },
  };
  await putJSON(env.DATA, 'rates/current.json', doc);
  await putJSON(env.DATA, `rates/history/${doc.date}.json`, doc);
  return doc;
}
