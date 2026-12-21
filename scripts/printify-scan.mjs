// Live Printify catalog scan for every Rubiy product line. Nothing is guessed:
// blueprints are matched on TITLE only, all numbers/texts come straight from api.printify.com (cents, currency as returned).
import { mkdirSync, writeFileSync } from "node:fs";
const KEY = (process.env.PF || "").replace(/\s+/g, "");
if (KEY) console.log("::add-mask::" + KEY);
const API = "https://api.printify.com/v1", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(API + p, { headers: { Authorization: "Bearer " + KEY, "User-Agent": "AxtoDigitalGlobal" } }).catch(() => null);
    if (r?.ok) return r.json();
    if (r && r.status !== 429 && r.status < 500) return null;
    await sleep(1500 * (i + 1));
  }
  return null;
}
const strip = (h = "") => h.replace(/<br *\/?>|<\/(div|p|li)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").split("\n").map((s) => s.trim()).filter(Boolean);
// [category, title regex, exclude regex]
const LINES = [
  ["canvas", /^(stretched canvas|satin canvas|matte canvas|canvas stretched|classic canvas)/i],
  ["poster", /poster/i, /board|banner|calendar|postcard|sticker|flag/i],
  ["metal", /metal (print|wall|art|poster|sign)|aluminum (print|wall)|aluminium/i],
  ["acrylic", /acrylic (print|wall|art|panel|sign|block)/i],
  ["pillow", /pillow/i],
  ["blanket", /blanket/i, /infant|baby|pet|towel/i],
  ["tapestry", /tapestry/i],
  ["clock", /clock/i],
  ["tee", /^unisex (heavy cotton|jersey short sleeve) tee$/i],
  ["hoodie", /heavy blend.*hooded sweatshirt/i, /youth|kids|women/i],
  ["sweatshirt", /heavy blend.*crewneck sweatshirt/i, /youth|kids|women/i],
  ["tote", /^(cotton )?tote bag$/i],
  ["case", /(tough|clear|snap|slim|flexi|impact).*case/i, /pencil|cosmetic|pouch|airpod|laptop|ipad|tablet|watch|lunch/i],
  ["mug", /(ceramic|accent|coffee|two-tone|enamel|color).*mug|mug.*(11oz|15oz)/i, /travel|stein|tumbler/i],
  ["bottle", /water bottle|flask/i],
];
const CAP = 8, EU = "DE FR IT ES NL PL SE AT BE IE DK CZ PT LU CH GB".split(" ");
mkdirSync("scan", { recursive: true });
const all = await get("/catalog/blueprints.json");
console.log("blueprints in catalog:", all?.length);
const pc = new Map(), out = [];
for (const [cat, re, ex] of LINES) {
  const hits = all.filter((b) => re.test(b.title) && !(ex && ex.test(b.title))).slice(0, CAP);
  console.log(`\n##### ${cat}: ${hits.length} blueprint(s): ${hits.map((b) => b.id).join(",")}`);
  for (const b of hits) {
    const [d, list] = await Promise.all([get(`/catalog/blueprints/${b.id}.json`), get(`/catalog/blueprints/${b.id}/print_providers.json`)]);
    const row = { cat, id: b.id, title: b.title, brand: b.brand, text: strip(d?.description), providers: [] };
    console.log(`\n################ [${cat}] BLUEPRINT ${b.id} | ${b.title} | ${b.brand}\n--- materials text (Printify):\n${row.text.join("\n")}`);
    for (const p of (list || []).slice(0, 12)) {
      if (!pc.has(p.id)) pc.set(p.id, await get(`/catalog/print_providers/${p.id}.json`));
      const pr = pc.get(p.id), base = `/catalog/blueprints/${b.id}/print_providers/${p.id}`;
      const [v, s] = await Promise.all([get(base + "/variants.json"), get(base + "/shipping.json")]);
      const ship = {};
      for (const c of EU) {
        const f = (s?.profiles || []).filter((x) => x.countries?.includes(c));
        const use = f.length ? f : (s?.profiles || []).filter((x) => x.countries?.includes("REST_OF_THE_WORLD"));
        const costs = use.map((x) => x.first_item?.cost).filter((n) => n >= 0);
        ship[c] = costs.length ? [Math.min(...costs), Math.max(...costs)] : null;
      }
      const e = { id: p.id, title: pr?.title || p.title, loc: `${pr?.location?.city || "?"}, ${pr?.location?.country || "?"}`, variants: v?.variants?.length || 0,
        sample: (v?.variants || []).slice(0, 3).map((x) => x.title), print_area: (v?.variants?.[0]?.placeholders || []).map((x) => `${x.position} ${x.width}x${x.height}`),
        currency: [...new Set((s?.profiles || []).map((x) => x.first_item?.currency))], handling: s?.handling_time, ship };
      row.providers.push(e);
      const de = ship.DE, eu = EU.filter((c) => ship[c]).length;
      console.log(`== provider ${e.id}: ${e.title} (${e.loc}) | variants ${e.variants} | DE ${de ? de.join("..") : "-"} ${e.currency} | ships to ${eu}/${EU.length} EU+ | area: ${e.print_area.join("; ")} | e.g. ${e.sample.join(" | ")}`);
      await sleep(150);
    }
    out.push(row);
  }
}
writeFileSync("scan/catalog.json", JSON.stringify(out));
console.log("\n##### SHORTLIST: cheapest first-item shipping to DE per blueprint (cents, currency as returned by Printify)");
for (const r of out) {
  const ok = r.providers.filter((p) => p.ship.DE).sort((a, b) => a.ship.DE[0] - b.ship.DE[0]);
  const f = ok[0];
  console.log(`${r.cat}\tbp=${r.id}\t${r.title}\t${f ? `provider=${f.id} ${f.title} (${f.loc}) DE=${f.ship.DE.join("..")} ${f.currency} variants=${f.variants} free=${f.ship.DE[0] === 0}` : "NO provider ships to DE"}`);
}
