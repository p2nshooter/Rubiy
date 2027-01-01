// Cloudflare REST helpers for the studio jobs (GitHub Actions). Auth: the repository's existing secrets
// CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_EMAIL + CLOUDFLARE_API_KEY (Global API Key) or CLOUDFLARE_API_TOKEN.
// No value is ever printed.

const clean = (v) => String(v || '').replace(/\s+/g, '');
export const ACC = clean(process.env.CLOUDFLARE_ACCOUNT_ID);
const KEY = clean(process.env.CLOUDFLARE_API_KEY);
const EMAIL = clean(process.env.CLOUDFLARE_EMAIL);
const TOKEN = clean(process.env.CLOUDFLARE_API_TOKEN);
for (const s of [KEY, TOKEN]) if (s && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${s}`);

export const ready = () => Boolean(ACC && ((KEY && EMAIL) || TOKEN));
export const AUTH = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : { 'X-Auth-Email': EMAIL, 'X-Auth-Key': KEY };
const API = 'https://api.cloudflare.com/client/v4';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(path, init = {}, tries = 4) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    const r = await fetch(API + path, { ...init, headers: { ...AUTH, ...(init.headers || {}) }, signal: AbortSignal.timeout(init.timeout || 120_000) }).catch((e) => ({ ok: false, status: 0, e }));
    if (r.ok || (r.status && r.status < 500 && r.status !== 429)) return r;
    last = r;
    await sleep(1500 * (i + 1));
  }
  return last;
}

// R2 objects through the Cloudflare API (the same endpoints wrangler uses).
export async function r2Put(bucket, key, body, type = 'application/octet-stream', extra = {}) {
  const r = await call(`/accounts/${ACC}/r2/buckets/${bucket}/objects/${encodeURI(key)}`, { method: 'PUT', body, headers: { 'content-type': type, ...extra } });
  if (!r?.ok) throw new Error(`r2 put ${bucket}/${key}: ${r?.status} ${(await r?.text?.().catch(() => ''))?.slice(0, 200)}`);
}
export const r2Delete = (bucket, key) => call(`/accounts/${ACC}/r2/buckets/${bucket}/objects/${encodeURI(key)}`, { method: 'DELETE' });
export async function r2Get(bucket, key) {
  const r = await call(`/accounts/${ACC}/r2/buckets/${bucket}/objects/${encodeURI(key)}`);
  if (r?.status === 404) return null;
  if (!r?.ok) throw new Error(`r2 get ${bucket}/${key}: ${r?.status}`);
  return Buffer.from(await r.arrayBuffer());
}
export async function r2GetJSON(bucket, key) {
  const b = await r2Get(bucket, key);
  return b ? JSON.parse(b.toString('utf8')) : null;
}
export const r2PutJSON = (bucket, key, doc) => r2Put(bucket, key, JSON.stringify(doc), 'application/json; charset=utf-8');

export async function ensureBucket(name) {
  const r = await call(`/accounts/${ACC}/r2/buckets/${name}`);
  if (r?.ok) return 'exists';
  const c = await call(`/accounts/${ACC}/r2/buckets`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, locationHint: 'weur' }) });
  return c?.ok ? 'created' : `failed ${c?.status}`;
}

// Workers AI through REST. Images: FLUX.2 [klein] takes multipart form data and returns { result: { image: base64 } }.
export async function aiImage(model, prompt, width, height, seed) {
  const f = new FormData();
  f.append('prompt', prompt);
  f.append('width', String(width));
  f.append('height', String(height));
  if (seed !== undefined) f.append('seed', String(seed));
  const r = await call(`/accounts/${ACC}/ai/run/${model}`, { method: 'POST', body: f, timeout: 180_000 }, 2);
  const j = await r?.json?.().catch(() => ({}));
  if (!j?.result?.image) throw Object.assign(new Error(`image: ${JSON.stringify(j?.errors ?? j ?? {}).slice(0, 240)}`), { status: r?.status });
  return Buffer.from(j.result.image, 'base64');
}

// FLUX.1 [schnell] takes JSON and always paints 1024×1024; same answer shape.
export async function aiSquare(model, prompt, steps) {
  const r = await call(`/accounts/${ACC}/ai/run/${model}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, steps }), timeout: 180_000 }, 2);
  const j = await r?.json?.().catch(() => ({}));
  if (!j?.result?.image) throw Object.assign(new Error(`image: ${JSON.stringify(j?.errors ?? j ?? {}).slice(0, 240)}`), { status: r?.status });
  return Buffer.from(j.result.image, 'base64');
}

// A chat model's answer and the token counts Workers AI bills ({ prompt_tokens, completion_tokens }, or null). Older
// models answer in result.response, newer ones (Gemma 4, GLM, …) in the OpenAI shape result.choices[0].message.content.
export async function aiText(model, messages, opts = {}) {
  const r = await call(`/accounts/${ACC}/ai/run/${model}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages, max_tokens: 2200, temperature: 0.8, ...opts }), timeout: 180_000 }, 2);
  const j = await r?.json?.().catch(() => ({}));
  const res = j?.result;
  const out = res?.response ?? res?.choices?.[0]?.message?.content;
  if (out === undefined || out === null || out === '') throw Object.assign(new Error(`text: ${JSON.stringify(j?.errors ?? j ?? {}).slice(0, 240)}`), { status: r?.status });
  return { text: typeof out === 'string' ? out : JSON.stringify(out), usage: res?.usage || null };
}

// The account's REAL Workers AI usage today (UTC), in neurons. Never an estimate (owner's rule).
export async function neuronsToday() {
  const q = 'query($a:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){aiInferenceAdaptiveGroups(limit:1000,filter:{date:$d}){sum{totalNeurons}}}}}';
  const r = await call('/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, variables: { a: ACC, d: new Date().toISOString().slice(0, 10) } }) });
  const j = await r?.json?.().catch(() => ({}));
  if (!j?.data) throw new Error(`usage query failed: ${JSON.stringify(j?.errors ?? {}).slice(0, 200)}`);
  return (j.data.viewer.accounts[0]?.aiInferenceAdaptiveGroups ?? []).reduce((n, x) => n + Number(x.sum?.totalNeurons ?? 0), 0);
}

// Bytes stored in R2 on the whole account (every bucket: the free 10 GB are per account), from the newest storage
// reading of each bucket in the last two days (GraphQL r2StorageAdaptiveGroups).
export async function storageBytes() {
  const q = 'query($a:String!,$s:Time!){viewer{accounts(filter:{accountTag:$a}){r2StorageAdaptiveGroups(limit:10000,filter:{datetime_geq:$s},orderBy:[datetime_DESC]){max{payloadSize metadataSize} dimensions{bucketName datetime}}}}}';
  const r = await call('/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, variables: { a: ACC, s: new Date(Date.now() - 2 * 86400_000).toISOString() } }) });
  const j = await r?.json?.().catch(() => ({}));
  if (!j?.data) throw new Error(`storage query failed: ${JSON.stringify(j?.errors ?? {}).slice(0, 200)}`);
  const seen = new Set();
  let bytes = 0;
  for (const g of j.data.viewer.accounts[0]?.r2StorageAdaptiveGroups ?? []) {
    if (seen.has(g.dimensions.bucketName)) continue; // rows come newest first: the first row of a bucket is its latest
    seen.add(g.dimensions.bucketName);
    bytes += Number(g.max?.payloadSize ?? 0) + Number(g.max?.metadataSize ?? 0);
  }
  return bytes;
}
