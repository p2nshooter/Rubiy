// R2 store (owner's rule: every record in R2, never D1). One JSON object per document, create-once writes for unique
// keys, compare-and-swap updates with etags, no hot keys.

export async function getJSON(bucket, key) {
  const o = await bucket.get(key);
  return o ? o.json() : null;
}

export async function getDoc(bucket, key) {
  const o = await bucket.get(key);
  return o ? { doc: await o.json(), etag: o.etag } : { doc: null, etag: null };
}

const meta = { httpMetadata: { contentType: 'application/json; charset=utf-8' } };

export const putJSON = (bucket, key, doc) => bucket.put(key, JSON.stringify(doc), meta);

// Create-once: null when the key already exists.
export const createJSON = (bucket, key, doc) => bucket.put(key, JSON.stringify(doc), { ...meta, onlyIf: { etagDoesNotMatch: '*' } });

// Compare-and-swap update: fn(doc) returns the new doc (or null to leave it). Retries on a concurrent write.
export async function update(bucket, key, fn, tries = 5) {
  for (let i = 0; i < tries; i += 1) {
    const { doc, etag } = await getDoc(bucket, key);
    if (!doc) return null;
    const next = await fn(structuredClone(doc));
    if (!next) return doc;
    next.updated = new Date().toISOString();
    const ok = await bucket.put(key, JSON.stringify(next), { ...meta, onlyIf: { etagMatches: etag } });
    if (ok) return next;
    await new Promise((r) => setTimeout(r, 120 * (i + 1)));
  }
  throw new Error(`busy: ${key}`);
}

// Small per-isolate cache for documents that change rarely (index, catalog, rates).
const memo = new Map();
// After this isolate wrote a cached document, its readers see the new version at once.
export const remember = (key, v) => memo.set(key, { t: Date.now(), v });
export async function cached(bucket, key, ttlMs = 60_000) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  const v = await getJSON(bucket, key);
  if (v != null) memo.set(key, { t: Date.now(), v }); // a missing object is never cached: it may appear any moment (rates after a deploy)
  return v;
}
