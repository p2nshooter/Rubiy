// Reads the account's real free-tier usage from Cloudflare's GraphQL analytics and writes it to rubiy-data
// (stats/usage.json) for the /admin page: Workers requests today, Workers AI neurons today, R2 storage, R2 class A and
// class B operations this month. A figure that cannot be read is left out (the page then says so), never estimated.
import { ACC, AUTH, ready, r2PutJSON } from './cf.mjs';

if (!ready()) { console.log('no Cloudflare credentials – skipped'); process.exit(0); }
const now = new Date();
const day = now.toISOString().slice(0, 10);
const month = `${day.slice(0, 7)}-01`;
const startOfDay = `${day}T00:00:00Z`;
const startOfMonth = `${month}T00:00:00Z`;
const end = now.toISOString();

async function gql(query, variables) {
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { ...AUTH, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { a: ACC, ...variables } }) });
  const j = await r.json().catch(() => ({}));
  if (!j?.data || j.errors?.length) throw new Error(JSON.stringify(j?.errors ?? {}).slice(0, 200));
  return j.data.viewer.accounts[0] || {};
}
const tryRead = async (name, fn) => { try { return await fn(); } catch (e) { console.log(`${name}: not readable (${e.message})`); return undefined; } };

// R2 operation classes (Cloudflare pricing page): deletes and aborts are free, these are class B, everything else class A.
const CLASS_B = new Set(['HeadBucket', 'HeadObject', 'GetObject', 'UsageSummary', 'GetBucketEncryption', 'GetBucketLocation', 'GetBucketCors', 'GetBucketLifecycleConfiguration']);
const FREE = new Set(['DeleteObject', 'DeleteBucket', 'AbortMultipartUpload', 'DeleteObjects']);

const doc = { at: end };
doc.workersRequests = await tryRead('workers', async () => {
  const a = await gql('query($a:String!,$s:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){workersInvocationsAdaptive(limit:10000,filter:{datetime_geq:$s,datetime_leq:$e}){sum{requests}}}}}', { s: startOfDay, e: end });
  return (a.workersInvocationsAdaptive || []).reduce((n, x) => n + Number(x.sum?.requests || 0), 0);
});
doc.neurons = await tryRead('ai', async () => {
  const a = await gql('query($a:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){aiInferenceAdaptiveGroups(limit:1000,filter:{date:$d}){sum{totalNeurons}}}}}', { d: day });
  return (a.aiInferenceAdaptiveGroups || []).reduce((n, x) => n + Number(x.sum?.totalNeurons || 0), 0);
});
const ops = await tryRead('r2 ops', async () => {
  const a = await gql('query($a:String!,$s:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){r2OperationsAdaptiveGroups(limit:10000,filter:{datetime_geq:$s,datetime_leq:$e}){sum{requests} dimensions{actionType}}}}}', { s: startOfMonth, e: end });
  let A = 0, B = 0;
  for (const g of a.r2OperationsAdaptiveGroups || []) {
    const t = g.dimensions?.actionType; const n = Number(g.sum?.requests || 0);
    if (FREE.has(t)) continue;
    if (CLASS_B.has(t)) B += n; else A += n;
  }
  return { A, B };
});
if (ops) { doc.r2ClassA = ops.A; doc.r2ClassB = ops.B; }
doc.r2Bytes = await tryRead('r2 storage', async () => {
  const a = await gql('query($a:String!,$s:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){r2StorageAdaptiveGroups(limit:1000,filter:{datetime_geq:$s,datetime_leq:$e}){max{payloadSize metadataSize} dimensions{bucketName}}}}}', { s: new Date(now - 2 * 86400_000).toISOString(), e: end });
  const per = new Map();
  for (const g of a.r2StorageAdaptiveGroups || []) per.set(g.dimensions?.bucketName, Math.max(per.get(g.dimensions?.bucketName) || 0, Number(g.max?.payloadSize || 0) + Number(g.max?.metadataSize || 0)));
  return [...per.values()].reduce((n, v) => n + v, 0);
});
for (const k of Object.keys(doc)) if (doc[k] === undefined) delete doc[k];
await r2PutJSON('rubiy-data', 'stats/usage.json', doc);
console.log(`stats/usage.json: ${JSON.stringify(doc)}`);
