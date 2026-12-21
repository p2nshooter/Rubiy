// Rubiy chat: finds the knowledge-base answer for a question by keywords – no AI, same code in the browser and in the
// Worker. Keywords may be single words (compared by stem, so "Lieferzeit" finds "Lieferung") or phrases.
export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9\- ]+/g, ' ').replace(/\s+/g, ' ').trim();

const STOP = new Set(('der die das den dem des und oder ist sind war ein eine einen einem einer mit von zu zum zur im in am an auf fur '
  + 'wie was wo wann warum ich mir mich mein meine meinen kann konnen sie ihr ihre ihnen es bitte gibt hallo hi danke noch schon '
  + 'the a an and or is are was of to in on at for how what where when why my me i you your do does can could please hello thanks '
  + 'le la les un une des et ou est sont de du au aux pour comment quoi quand pourquoi je mon ma mes vous votre il elle merci bonjour').split(' '));

export const tokens = (s) => norm(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

function same(w, k) {
  if (w === k) return 1;
  if (w.length < 4 || k.length < 4) return 0;
  const n = Math.max(4, Math.min(w.length, k.length) - 2);
  return w.slice(0, n) === k.slice(0, n) ? 0.8 : 0;
}

// → [{ t: topic, score }] best first. A score of 1 or more is a confident answer.
export function match(kb, q, limit = 3) {
  const ws = tokens(q);
  const nq = ` ${norm(q)} `;
  if (!ws.length) return [];
  const out = [];
  for (const t of kb?.topics || []) {
    let score = 0;
    for (const k of t.k) {
      const kw = tokens(k);
      if (!kw.length) continue;
      if (kw.length > 1) { if (nq.includes(` ${kw.join(' ')} `)) score += 2; continue; }
      let best = 0;
      for (const w of ws) best = Math.max(best, same(w, kw[0]));
      score += best;
    }
    if (score >= 0.8) out.push({ t, score: Math.round(score * 10) / 10 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

// Works whose title, hall or subject words appear in the question ("Bilder mit Katzen", "Venedig").
export function findWorks(kb, q, limit = 4) {
  const ws = tokens(q).filter((w) => w.length > 3);
  if (!ws.length) return [];
  return (kb?.works || []).map((w) => {
    const words = tokens(`${w.t} ${w.s || ''}`);
    return { w, score: ws.reduce((n, x) => n + Math.max(0, ...words.map((y) => same(x, y))), 0) };
  }).filter((x) => x.score >= 0.8).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.w);
}

export const ORDER_RE = /\bRB[\s-]?(\d{6})[\s-]?([A-Z0-9]{6})\b/i;
export const orderNo = (s) => { const m = String(s || '').match(ORDER_RE); return m ? `RB-${m[1]}-${m[2].toUpperCase()}` : null; };
