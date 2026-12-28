// Gate for the studio workflow: prints go=false once today's DAILY works are made or the free Workers AI allocation is
// used up (studio/day-<date>.json, written by studio/paint.mjs), so the later runs of the day skip the heavy setup.
import { appendFileSync } from 'node:fs';
import { ready, r2GetJSON } from './cf.mjs';

const DAILY = Number(process.env.DAILY || 100);
const date = new Date().toISOString().slice(0, 10);
let go = ready();
let why = go ? '' : 'Cloudflare secrets missing';
if (go) {
  const day = await r2GetJSON('rubiy-data', `studio/day-${date}.json`).catch(() => null);
  if (day?.exhausted) { go = false; why = 'the free daily allocation is used up today'; }
  else if ((day?.works || 0) >= DAILY) { go = false; why = `today's ${DAILY} works are made`; }
  else why = `${day?.works || 0} of ${DAILY} works made today`;
}
console.log(`${date}: ${why} → ${go ? 'paint' : 'skip'}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `go=${go}\n`);
