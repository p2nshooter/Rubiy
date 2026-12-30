// Text for the studio from free services outside Workers AI, so the day's free neurons go into pictures (owner, 28 Dec 2026:
// at least 100 works a day, everything free). A work's texts used to cost more neurons than its painting.
//   1. the writing desk of the owner's engines (api.ulyah.com/pusat/tulis): many free keys, used in turn there. It opens
//      with a token made from the shared Cloudflare key; on another account the answer is 404 and it is not asked again.
//   (GitHub Models was retired on 30 Jul 2026.)
//   2. null: the caller writes with Workers AI, inside its daily count.
import { createHmac } from 'node:crypto';

const clean = (v) => String(v || '').replace(/\s+/g, '');
const DESK = 'https://api.ulyah.com/pusat/tulis';
const deskKey = clean(process.env.CLOUDFLARE_API_KEY);
const token = deskKey ? createHmac('sha256', deskKey).update('pusat-v1').digest('hex') : '';
if (token && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${token}`);

const off = new Set(); // sources that said no for the rest of this run
export const used = {}; // source → answers
const ok = (name, t) => { used[name] = (used[name] || 0) + 1; return { text: t, from: name }; };

async function desk(messages, maxTokens, temperature) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const prompt = messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n');
  const r = await fetch(DESK, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ system, prompt, maxTokens, temperature }), signal: AbortSignal.timeout(90_000) });
  if (r.status === 404 || r.status === 401 || r.status === 403) { off.add('desk'); console.log(`  desk: ${r.status}`); return null; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) console.log(`  desk: ${r.status}`);
  return r.ok && j.text ? ok(`desk:${j.dari || '?'}`, j.text) : null;
}

// `check(text)` throws when the answer cannot be used (not JSON, a language missing …): then the next source is asked.
export async function freeText(messages, { maxTokens = 2000, temperature = 0.7, check = (t) => t } = {}) {
  const sources = [
    ...(token ? [['desk', () => desk(messages, maxTokens, temperature)]] : []),
  ];
  for (const [name, ask] of sources) {
    if (off.has(name)) continue;
    try {
      const a = await ask();
      if (a) return { value: check(a.text), from: a.from };
    } catch (e) { console.log(`  ${name}: ${String(e.message).slice(0, 90)}`); }
  }
  return null;
}
