// Free AI for the chat (owner: „pastiin 100% gratis … kumpulin semua api key“). Order of use:
// No Workers AI on the website (owner, 31 Dec 2026).
// Free keys from the AI_POOL secret (collected and tested by the deploy workflow, never printed), in rotation:
//    OpenRouter ":free" models only, NVIDIA NIM trial credits, Groq free tier. A key that answers 429/402 rests until
//    its reset; a refused key is dropped. Nothing paid is ever called.
export const PROVIDERS = {
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', model: 'meta-llama/llama-3.3-70b-instruct:free' },
  'nvidia-nim': { url: 'https://integrate.api.nvidia.com/v1/chat/completions', model: 'meta/llama-3.1-8b-instruct' },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.1-8b-instant' },
};
if (!PROVIDERS.openrouter.model.endsWith(':free')) throw new Error('OpenRouter must use a :free model');

let slots = null;
function pool(env) {
  if (slots) return slots;
  let list = [];
  try { list = JSON.parse(env.AI_POOL || '[]'); } catch { list = []; }
  slots = list.filter((k) => PROVIDERS[k.p] && k.k).map((k, i) => ({ id: `${k.p}#${i + 1}`, p: k.p, k: k.k, rest: 0, bad: 0 }));
  return slots;
}
let turn = 0;
const midnight = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 5); };

export async function aiStatus(env) {
  return { workersAi: false, keys: pool(env).filter((s) => s.rest <= Date.now() && s.bad < 3).length };
}

// messages → { text, source } or null when every free source is resting.
export async function ask(env, messages, maxTokens = 220) {
  const st = await aiStatus(env);
  const list = pool(env);
  for (let n = 0; n < list.length; n += 1) {
    const s = list[(turn + n) % list.length];
    if (s.rest > Date.now() || s.bad >= 3) continue;
    const pv = PROVIDERS[s.p];
    let r;
    try {
      r = await fetch(pv.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${s.k}`, 'content-type': 'application/json', ...(s.p === 'openrouter' ? { 'HTTP-Referer': 'https://rubiy.de', 'X-Title': 'Rubiy' } : {}) },
        body: JSON.stringify({ model: pv.model, messages, max_tokens: maxTokens, temperature: 0.2 }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch { s.bad += 1; continue; }
    if (r.status === 429 || r.status === 402) {
      const sec = Number(r.headers.get('retry-after'));
      s.rest = Number.isFinite(sec) && sec > 0 && sec <= 300 && r.status === 429 ? Date.now() + sec * 1000 : midnight();
      continue;
    }
    if (r.status === 401 || r.status === 403) { s.bad = 3; continue; }
    // Groq bills only a paid tier: its daily request limit tells the tier apart (free tier = 14,400 a day).
    if (s.p === 'groq' && Number(r.headers.get('x-ratelimit-limit-requests')) > 14_400) { s.bad = 3; continue; }
    if (!r.ok) { s.bad += 1; continue; }
    const j = await r.json().catch(() => ({}));
    const text = String(j.choices?.[0]?.message?.content || '').trim();
    if (!text) { s.bad += 1; continue; }
    s.bad = 0;
    turn = (turn + n + 1) % list.length;
    return { text, source: s.p };
  }
  return null;
}
