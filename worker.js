import { INIT_STATEMENTS } from "./worker/db/schema.generated.js";

const PF = "https://api.printify.com/v1";
const BP = [1159, 937, 555];
const EUC = "DE FR GB NL AT CH BE IT ES PL SE DK IE CZ PT LU".split(" ");
const PROV = ["DE", "NL", "CZ", "LV", "GB"];
const L = ["de", "en", "fr"];
const ROOMS = {
  salon: "museum-grade grand European salon painting, rich oil texture",
  abstract: "thick impasto abstract expressionism, avant-garde",
  neoclassic: "contemporary surrealism with neo-classical European aesthetics",
};

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });

// Auto-init D1 (schema.sql is bundled as text)
let ready;
let DBH;
const init = (env) => ((DBH = env.DB), (ready ??= env.DB.batch(INIT_STATEMENTS.map((s) => env.DB.prepare(s)))));

async function pf(env, path, o = {}) {
  const r = await fetch(PF + path, { ...o, headers: { Authorization: `Bearer ${env.PRINTIFY_API_KEY}`, "User-Agent": "AxtoDigitalGlobal", "Content-Type": "application/json" } });
  if (!r.ok) throw new Error(`Printify ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

// Cache API (per colo) + D1 fallback (global), so costly Printify calls run once per TTL
async function cached(key, ttl, fn) {
  const c = caches.default, k = new Request("https://rubiy.de/__c/" + encodeURIComponent(key));
  const hit = await c.match(k);
  if (hit) return hit.json();
  const row = await DBH?.prepare("SELECT payload_json FROM printify_cache WHERE cache_key = ? AND expires_at > ?").bind(key, new Date().toISOString()).first().catch(() => null);
  let d;
  if (row) d = JSON.parse(row.payload_json);
  else {
    d = await fn();
    await DBH?.prepare("INSERT INTO printify_cache (cache_key, payload_json, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload_json = ?2, expires_at = ?3, updated_at = datetime('now')").bind(key, JSON.stringify(d), new Date(Date.now() + ttl * 1000).toISOString()).run().catch(() => {});
  }
  await c.put(k, new Response(JSON.stringify(d), { headers: { "cache-control": `max-age=${ttl}` } }));
  return d;
}

const shopId = (env) => cached("shop", 86400, async () => {
  const s = await pf(env, "/shops.json");
  return (s.find((x) => x.title === "AXTO DIGITAL GLOBAL") || s[0]).id;
});

// Printify variants.json carries no cost: probe with a throwaway product, read variant cost (cents), delete it
async function costs(env, bp, pid, ids, pos) {
  const shop = await shopId(env), a = await env.DB.prepare("SELECT image_key FROM artworks ORDER BY created_at DESC LIMIT 1").first();
  if (!a) throw new Error("Cost probe needs at least one artwork");
  const img = await pf(env, "/uploads/images.json", { method: "POST", body: JSON.stringify({ file_name: "probe.jpg", url: `${env.R2_PUBLIC_URL}/${a.image_key}` }) });
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const p = await pf(env, `/shops/${shop}/products.json`, { method: "POST", body: JSON.stringify({
      title: `__rubiy_cost_probe_${bp}`, description: "cost probe", blueprint_id: bp, print_provider_id: pid,
      variants: part.map((id, n) => ({ id, price: 99900, is_enabled: n === 0 })),
      print_areas: [{ variant_ids: part, placeholders: [{ position: pos, images: [{ id: img.id, x: 0.5, y: 0.5, scale: 1, angle: 0 }] }] }],
    }) });
    p.variants.forEach((v) => (out[v.id] = v.cost));
    await pf(env, `/shops/${shop}/products/${p.id}.json`, { method: "DELETE" }).catch(() => {});
  }
  return out;
}
const withCosts = async (env, bp, pid, vs) => {
  if (vs.every((x) => x.cost > 0)) return vs;
  const m = await costs(env, bp, pid, vs.map((x) => x.id), vs[0]?.pos || "front");
  return vs.map((x) => ({ ...x, cost: m[x.id] }));
};

// Blueprint + European provider (auto) + real variants, cached 6h
const catalog = (env, bp) => cached("cat" + bp, 21600, async () => {
  const list = await pf(env, `/catalog/blueprints/${bp}/print_providers.json`);
  const det = await Promise.all(list.slice(0, 15).map((p) => (p.location ? p : pf(env, `/catalog/print_providers/${p.id}.json`).catch(() => p))));
  const eu = PROV.map((c) => det.find((p) => p.location?.country === c)).find(Boolean) || det.find((p) => /choice/i.test(p.title)) || list[0];
  const [b, v] = await Promise.all([pf(env, `/catalog/blueprints/${bp}.json`), pf(env, `/catalog/blueprints/${bp}/print_providers/${eu.id}/variants.json`)]);
  return {
    pid: eu.id, title: b.title, desc: (b.description || "").replace(/<[^>]+>/g, " ").slice(0, 500),
    variants: await withCosts(env, bp, eu.id, v.variants.map((x) => { const pl = x.placeholders?.[0] || {}; return { id: x.id, title: x.title, cost: x.cost ?? x.price, pos: pl.position || "front", w: pl.width, h: pl.height }; })),
  };
});

// Price = ((cost*4 + shipping) + 0.35) / (1 - 0.044), never guessed: errors if Printify gives no cost/shipping
async function quote(env, bp, vid, country) {
  const c = await catalog(env, bp), v = c.variants.find((x) => x.id === vid) || (vid ? null : c.variants[0]);
  if (!v || !(v.cost > 0)) throw new Error("Variant or cost unavailable from Printify");
  const shop = await shopId(env);
  const sh = await cached(`ship${bp}-${vid}-${country}`, 21600, () =>
    pf(env, `/shops/${shop}/orders/shipping.json`, { method: "POST", body: JSON.stringify({ line_items: [{ print_provider_id: c.pid, blueprint_id: bp, variant_id: vid, quantity: 1 }], address_to: { country } }) }));
  const ship = (sh.standard ?? sh.economy) / 100;
  if (!(ship >= 0)) throw new Error("Shipping rate unavailable");
  const M = +env.PRICE_MULTIPLIER || 4, fp = +env.PAYPAL_FEE_PERCENT || 0.044, ff = +env.PAYPAL_FEE_FIXED_EUR || 0.35, art = (v.cost * M) / 100; // cost treated as EUR cents per spec; add FX here if billed in USD
  const total = Math.ceil(((art + ship + ff) / (1 - fp)) * 100) / 100;
  return { pid: c.pid, variant: v, art, ship, fee: +(total - art - ship).toFixed(2), total };
}

const PPU = (env) => (env.PAYPAL_MODE === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com");
async function pp(env, path, body) {
  const t = await fetch(PPU(env) + "/v1/oauth2/token", { method: "POST", headers: { Authorization: "Basic " + btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`), "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" }).then((r) => r.json());
  const r = await fetch(PPU(env) + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + t.access_token, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  return r.json();
}

async function webhookId(env) {
  const row = await env.DB.prepare("SELECT v FROM settings WHERE k='pp_wh'").first();
  if (row) return row.v;
  const url = env.SITE_URL + "/api/paypal-webhook";
  const list = (await pp(env, "/v1/notifications/webhooks")).webhooks || [];
  const wh = list.find((w) => w.url === url) || (await pp(env, "/v1/notifications/webhooks", { url, event_types: [{ name: "PAYMENT.CAPTURE.COMPLETED" }] }));
  if (!wh.id) throw new Error("PayPal webhook setup failed");
  await env.DB.prepare("INSERT OR REPLACE INTO settings VALUES ('pp_wh', ?)").bind(wh.id).run();
  return wh.id;
}

// Autonomous curator: Llama (3-language JSON) + Flux -> R2 + D1
async function paint(env, room = Object.keys(ROOMS)[new Date().getUTCDate() % 3], idea) {
  await init(env);
  const sys = 'You are a Berlin/Paris gallery curator. Reply with ONLY valid JSON: {"prompt":"English image prompt, no text, no faces","de":{"title":"","story":"curatorial narrative and philosophy, 60-90 words","place":"interior placement advice, 25 words"},"en":{...},"fr":{...}}. Write de/en/fr natively in elevated gallery language.';
  const out = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
    messages: [{ role: "system", content: sys }, { role: "user", content: idea ? `Visitor commission, turn this idea into a refined English image prompt: "${idea}"` : `Invent one new unique artwork. Style: ${ROOMS[room]}. Seed ${Date.now()}` }],
    max_tokens: 1500,
  });
  const j = typeof out.response === "string" ? JSON.parse(out.response.match(/\{[\s\S]*\}/)[0]) : out.response;
  const img = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: `${j.prompt}, fine art, highly detailed`.slice(0, 2000), steps: 8 });
  const id = crypto.randomUUID().slice(0, 12), key = `art/${id}.jpg`;
  await env.ART_BUCKET.put(key, Uint8Array.from(atob(img.image), (c) => c.charCodeAt(0)), { httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" } });
  await env.DB.prepare("INSERT INTO artworks (id, room, image_key, title_de, title_en, title_fr, story_de, story_en, story_fr, place_de, place_en, place_fr) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, room, key, ...["title", "story", "place"].flatMap((f) => L.map((l) => j[l][f]))).run();
  return { id, room, image: `${env.R2_PUBLIC_URL}/${key}`, ...Object.fromEntries(["title", "story", "place"].flatMap((f) => L.map((l) => [`${f}_${l}`, j[l][f]]))) };
}

// Paid -> upload image -> create product -> create order (idempotent via status claim)
async function onCaptured(env, cap) {
  const o = await env.DB.prepare("SELECT id, total_paid_eur FROM orders WHERE id=?").bind(cap.custom_id).first();
  if (!o) return;
  const paid = Number(cap.amount?.value || 0);
  if (cap.amount?.currency_code !== "EUR" || Math.abs(paid - o.total_paid_eur) > 0.01) {
    await env.DB.prepare("UPDATE orders SET fulfillment_status='mismatch', error=?, updated_at=datetime('now') WHERE id=?").bind(`paid ${paid} ${cap.amount?.currency_code}`, o.id).run();
    return;
  }
  const c = await env.DB.prepare("UPDATE orders SET fulfillment_status='paid', capture_id=?, updated_at=datetime('now') WHERE id=? AND fulfillment_status='created'").bind(cap.id, o.id).run();
  if (c.meta.changes) await fulfill(env, o.id, cap.supplementary_data?.related_ids?.order_id);
}

async function fulfill(env, id, ppOrder) {
  const claim = await env.DB.prepare("UPDATE orders SET fulfillment_status = 'processing', updated_at = datetime('now') WHERE id = ? AND fulfillment_status IN ('paid', 'failed')").bind(id).run();
  if (!claim.meta.changes) return { skipped: true };
  try {
    const o = await env.DB.prepare("SELECT o.*, a.image_key, a.title_en, a.story_en FROM orders o JOIN artworks a ON a.id=o.artwork_id WHERE o.id=?").bind(id).first();
    const po = await pp(env, `/v2/checkout/orders/${ppOrder || o.paypal_order_id}`);
    const s = po.purchase_units[0].shipping, a = s.address, [first, ...rest] = (s.name.full_name || "").split(" ");
    if (a.country_code !== o.country) throw new Error("country mismatch: " + a.country_code);
    const shop = await shopId(env), c = await catalog(env, o.blueprint_id), v = c.variants.find((x) => x.id === o.variant_id);
    const img = await pf(env, "/uploads/images.json", { method: "POST", body: JSON.stringify({ file_name: o.image_key.split("/").pop(), url: `${env.R2_PUBLIC_URL}/${o.image_key}` }) });
    const prod = await pf(env, `/shops/${shop}/products.json`, { method: "POST", body: JSON.stringify({
      title: o.title_en, description: o.story_en || o.title_en, blueprint_id: o.blueprint_id, print_provider_id: c.pid,
      variants: [{ id: v.id, price: Math.round(o.total_paid_eur * 100), is_enabled: true }],
      print_areas: [{ variant_ids: [v.id], placeholders: [{ position: v.pos, images: [{ id: img.id, x: 0.5, y: 0.5, scale: Math.max(1, v.h / v.w || 1), angle: 0 }] }] }],
    }) });
    const ord = await pf(env, `/shops/${shop}/orders.json`, { method: "POST", body: JSON.stringify({
      external_id: id, label: id.slice(0, 8), shipping_method: 1, send_shipping_notification: true,
      line_items: [{ product_id: prod.id, variant_id: v.id, quantity: 1 }],
      address_to: { first_name: first || "-", last_name: rest.join(" ") || "-", email: po.payer?.email_address, phone: po.payer?.phone?.phone_number?.national_number || "", country: a.country_code, region: a.admin_area_1 || "", address1: a.address_line_1, address2: a.address_line_2 || "", city: a.admin_area_2, zip: a.postal_code },
    }) });
    await env.DB.prepare("UPDATE orders SET fulfillment_status='fulfilled', printify_order_id=?, error=NULL, updated_at=datetime('now') WHERE id=?").bind(ord.id, id).run();
  } catch (e) {
    await env.DB.prepare("UPDATE orders SET fulfillment_status='failed', error=?, updated_at=datetime('now') WHERE id=?").bind(String(e.message).slice(0, 500), id).run();
  }
}

const allow = async (env, key, max, windowSec = 3600) => {
  const now = Date.now(), cut = new Date(now - windowSec * 1000).toISOString();
  const row = await env.DB.prepare(`
    INSERT INTO rate_limits (bucket_key, request_count, window_start) VALUES (?1, 1, ?2)
    ON CONFLICT(bucket_key) DO UPDATE SET
      request_count = CASE WHEN rate_limits.window_start < ?3 THEN 1 ELSE rate_limits.request_count + 1 END,
      window_start  = CASE WHEN rate_limits.window_start < ?3 THEN ?2 ELSE rate_limits.window_start END
    RETURNING request_count
  `).bind(key, new Date(now).toISOString(), cut).first();
  return row.request_count <= max;
};
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
const tr = (env, bp, lg, text) => (lg === "en" || !text ? text : cached(`tr${bp}${lg}`, 86400, async () => (await env.AI.run("@cf/meta/m2m100-1.2b", { text, source_lang: "en", target_lang: lg })).translated_text).catch(() => text));
const paintAll = (env) => Promise.all(Object.keys(ROOMS).map((r) => paint(env, r).catch((e) => console.error(r, e.message))));
const seedAll = async (env) => {
  const l = await env.DB.prepare("INSERT OR IGNORE INTO settings VALUES ('seed', ?)").bind(String(Date.now())).run();
  if (l.meta.changes) await paintAll(env);
};

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url), p = u.pathname, q = u.searchParams;
    if (!p.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      await init(env);
      if (p === "/api/config") return json({ paypal: env.PAYPAL_CLIENT_ID });

      if (p === "/api/artworks") {
        const room = q.get("room") !== "salon" && ROOMS[q.get("room")] ? q.get("room") : null;
        const { results } = await env.DB.prepare("SELECT * FROM artworks WHERE room <> 'atelier' AND (?1 IS NULL OR room = ?1) ORDER BY created_at DESC LIMIT 60").bind(room).all();
        if (!results.length && !room) ctx.waitUntil(seedAll(env)); // first-run seed, runs once
        return json(results.map((a) => ({ ...a, image: `${env.R2_PUBLIC_URL}/${a.image_key}` })));
      }

      if (p === "/api/atelier" && req.method === "POST") {
        const idea = String((await req.json()).idea || "").trim().slice(0, 300);
        if (idea.length < 3) return json({ error: "idea" }, 400);
        const hr = Math.floor(Date.now() / 36e5), who = await sha(req.headers.get("cf-connecting-ip") || "x");
        if (!(await allow(env, `atelier:${who}`, 3, 3600)) || !(await allow(env, "atelier:all", 150, 86400))) return json({ error: "limit" }, 429);
        const g = await env.AI.run("@cf/meta/llama-guard-3-8b", { messages: [{ role: "user", content: idea }] }).catch(() => null);
        if (g?.response?.safe === false) return json({ error: "unsafe" }, 400);
        return json(await paint(env, "atelier", idea));
      }

      if (p === "/api/catalog-canvas") {
        const bp = +(q.get("bp") || q.get("blueprint_id"));
        if (!BP.includes(bp)) return json({ error: "unknown blueprint" }, 400);
        const c = await catalog(env, bp);
        const lg = ["de", "fr"].includes(q.get("lang")) ? q.get("lang") : "en";
        return json({ title: c.title, desc: await tr(env, bp, lg, c.desc), sizes: c.variants.map((v) => ({ id: v.id, title: v.title })) });
      }

      if (p === "/api/price") {
        const bp = +(q.get("bp") || q.get("blueprint_id") || 1159), c = q.get("country") || "DE";
        if (!BP.includes(bp) || !EUC.includes(c)) return json({ error: "bad request" }, 400);
        const { art, ship, fee, total } = await quote(env, bp, +q.get("variant"), c);
        return json({ art, ship, fee, total });
      }

      if (p === "/api/checkout" && req.method === "POST") {
        const b = await req.json();
        if (!(await allow(env, `co:${await sha(req.headers.get("cf-connecting-ip") || "x")}`, 20, 3600))) return json({ error: "limit" }, 429);
        const art = await env.DB.prepare("SELECT id, title_en FROM artworks WHERE id=?").bind(b.artwork_id).first();
        if (!art || !BP.includes(+b.bp) || !EUC.includes(b.country)) return json({ error: "bad request" }, 400);
        const z = await quote(env, +b.bp, +b.variant, b.country), id = crypto.randomUUID();
        const o = await pp(env, "/v2/checkout/orders", { intent: "CAPTURE", purchase_units: [{ custom_id: id, description: `${art.title_en} - ${z.variant.title}`.slice(0, 120), amount: { currency_code: "EUR", value: z.total.toFixed(2) } }] });
        if (!o.id) return json({ error: "paypal" }, 502);
        await env.DB.prepare("INSERT INTO orders (id, artwork_id, blueprint_id, variant_id, size_label, country, total_paid_eur, paypal_order_id) VALUES (?,?,?,?,?,?,?,?)")
          .bind(id, art.id, +b.bp, z.variant.id, z.variant.title, b.country, z.total, o.id).run();
        return json({ id: o.id });
      }

      if (p === "/api/capture" && req.method === "POST") {
        const { orderID } = await req.json();
        const row = await env.DB.prepare("SELECT id FROM orders WHERE paypal_order_id=?").bind(orderID).first();
        if (!row) return json({ error: "unknown order" }, 404);
        const r = await pp(env, `/v2/checkout/orders/${orderID}/capture`, {});
        return json({ status: r.status });
      }

      if (p === "/api/setup-webhook") return json({ webhook_id: await webhookId(env) });

      if (p === "/api/paypal-webhook" && req.method === "POST") {
        const ev = await req.json(), h = (n) => req.headers.get(n);
        const v = await pp(env, "/v1/notifications/verify-webhook-signature", {
          auth_algo: h("paypal-auth-algo"), cert_url: h("paypal-cert-url"), transmission_id: h("paypal-transmission-id"),
          transmission_sig: h("paypal-transmission-sig"), transmission_time: h("paypal-transmission-time"),
          webhook_id: await webhookId(env), webhook_event: ev,
        });
        if (v.verification_status !== "SUCCESS") return json({ error: "bad signature" }, 400);
        if (ev.event_type === "PAYMENT.CAPTURE.COMPLETED") ctx.waitUntil(onCaptured(env, ev.resource));
        return json({ ok: true });
      }

      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: e.message }, 500);
    }
  },

  async scheduled(_ev, env, ctx) {
    ctx.waitUntil(paintAll(env));
  },
};
