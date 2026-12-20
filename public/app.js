const T = {
  de: { hero: "Zeitgenössische Kunst auf Leinwand", sub: "Täglich neu kuratiert, auf Galerie-Keilrahmen gedruckt und in ganz Europa geliefert.", salon: "Grand European Salon", abstract: "Abstract & Avant-Garde", neoclassic: "Neoklassik & Surrealismus", canvas: "Leinwand", size: "Größe", country: "Lieferland", art: "Kunstwerk", ship: "Versand", fee: "PayPal-Gebühr", total: "Gesamt", empty: "Die nächste Kollektion wird gerade gemalt. Bitte in einer Minute neu laden.", ok: "Danke. Ihre Bestellung geht in die Produktion.", err: "Etwas ist schiefgelaufen. Bitte erneut versuchen.", atelier: "AI Atelier", idea: "Beschreiben Sie Ihr Wunschmotiv", make: "Kunstwerk erschaffen", making: "Der Maler arbeitet, ca. 30 Sekunden …", limit: "Limit erreicht. Bitte später erneut versuchen.", unsafe: "Dieses Motiv können wir nicht malen.", dist: "Ideale Betrachtungsdistanz:" },
  en: { hero: "Contemporary art on canvas", sub: "Newly curated every day, printed on gallery stretchers and shipped across Europe.", salon: "Grand European Salon", abstract: "Abstract & Avant-Garde", neoclassic: "Neo-Classical & Surrealism", canvas: "Canvas", size: "Size", country: "Ship to", art: "Artwork", ship: "Shipping", fee: "PayPal fee", total: "Total", empty: "The next collection is being painted. Reload in a minute.", ok: "Thank you. Your order is going into production.", err: "Something went wrong. Please try again.", atelier: "AI Atelier", idea: "Describe the artwork you want", make: "Create artwork", making: "The painter is at work, about 30 seconds …", limit: "Limit reached. Please try again later.", unsafe: "We can't paint that idea.", dist: "Ideal viewing distance:" },
  fr: { hero: "L'art contemporain sur toile", sub: "Une nouvelle sélection chaque jour, imprimée sur châssis de galerie et livrée dans toute l'Europe.", salon: "Grand Salon Européen", abstract: "Abstrait & Avant-Garde", neoclassic: "Néoclassique & Surréalisme", canvas: "Toile", size: "Format", country: "Pays de livraison", art: "Œuvre", ship: "Livraison", fee: "Frais PayPal", total: "Total", empty: "La prochaine collection est en cours de peinture. Rechargez dans une minute.", ok: "Merci. Votre commande part en production.", err: "Une erreur est survenue. Veuillez réessayer.", atelier: "Atelier IA", idea: "Décrivez l'œuvre souhaitée", make: "Créer l'œuvre", making: "Le peintre est à l'œuvre, environ 30 secondes …", limit: "Limite atteinte. Réessayez plus tard.", unsafe: "Nous ne pouvons pas peindre ce sujet.", dist: "Distance idéale de vue :" },
};
const RM = ["salon", "abstract", "neoclassic", "atelier"];
const WALLS = {
  loft: { bg: "#d9d6d0", fl: "#8a7f73", n: { de: "Berliner Loft", en: "Berlin loft", fr: "Loft berlinois" }, l: { de: "Diffuses Nordlicht, 4000 K", en: "Diffuse north light, 4000 K", fr: "Lumière nord diffuse, 4000 K" } },
  haus: { bg: "#e7e1d3", fl: "#9b7b58", n: { de: "Haussmann, Paris", en: "Haussmann, Paris", fr: "Haussmannien, Paris" }, l: { de: "Warmes Seitenlicht hoher Fenster, 2700 K", en: "Warm side light from tall windows, 2700 K", fr: "Lumière latérale chaude des hautes fenêtres, 2700 K" } },
  lon: { bg: "#c9d0cf", fl: "#6d6a66", n: { de: "Wohnzimmer London", en: "London living room", fr: "Salon londonien" }, l: { de: "Weiches Lampenlicht, 3000 K", en: "Soft lamp light, 3000 K", fr: "Lumière douce de lampe, 3000 K" } },
  cube: { bg: "#f6f6f4", fl: "#b9b7b2", n: { de: "Weiße Galeriewand", en: "White gallery wall", fr: "Mur blanc de galerie" }, l: { de: "Neutrale Spots, 3000 K, 30° Winkel", en: "Neutral spots, 3000 K at 30°", fr: "Spots neutres, 3000 K à 30°" } },
};
let wall = "cube";
const CT = ["DE", "FR", "GB", "NL", "AT", "CH", "BE", "IT", "ES", "PL", "SE", "DK", "IE", "CZ", "PT", "LU"];
const TYPES = { 1159: 'Matte Canvas 1.25"', 937: 'Matte Canvas 0.75"', 555: "Stretched Canvas Classic" };
const $ = (s) => document.querySelector(s);
const api = (p, o) => fetch("/api/" + p, o).then((r) => r.json());
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nl = navigator.language.slice(0, 2);
let lang = localStorage.getItem("lang") || (["en", "fr"].includes(nl) ? nl : "de");
let room = "salon", art = [], cur, q, pay;
const t = (k) => T[lang][k];
const eur = (n) => new Intl.NumberFormat(lang, { style: "currency", currency: "EUR" }).format(n);

function draw() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i]").forEach((e) => (e.textContent = t(e.dataset.i)));
  document.querySelectorAll("#langs button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.l === lang));
  $("#rooms").innerHTML = RM.map((r) => `<button data-r="${r}" ${r === room ? 'aria-current="true"' : ""}>${t(r)}</button>`).join("");
  const figs = art.map((a) => `<figure data-id="${a.id}"><img loading="lazy" src="${esc(a.image)}" alt="${esc(a["title_" + lang])}"><figcaption>${esc(a["title_" + lang])}</figcaption></figure>`).join("");
  $("#grid").innerHTML = room === "atelier"
    ? `<form id="ai" class="ai"><label>${t("idea")}<textarea name="idea" rows="4" maxlength="300" required></textarea></label><button>${t("make")}</button><p id="aim" role="status"></p></form>${figs}`
    : figs || `<p class="empty">${t("empty")}</p>`;
  const sel = $("#ctry").value || "DE", dn = new Intl.DisplayNames([lang], { type: "region" });
  $("#ctry").innerHTML = CT.map((c) => `<option value="${c}">${dn.of(c)}</option>`).join("");
  $("#ctry").value = sel;
  if (cur) { fill(); show(); spec(); }
}

function fill() {
  $("#dimg").src = cur.image;
  $("#dimg").alt = cur["title_" + lang];
  $("#dt").textContent = cur["title_" + lang];
  $("#ds").textContent = cur["story_" + lang];
  $("#dp").textContent = cur["place_" + lang];
  mock();
}

function show() {
  const ok = q && !q.error;
  $("#pr").innerHTML = ok ? `<li>${t("art")}<b>${eur(q.art)}</b></li><li>${t("ship")}<b>${eur(q.ship)}</b></li><li>${t("fee")}<b>${eur(q.fee)}</b></li><li class="tot">${t("total")}<b>${eur(q.total)}</b></li>` : "";
  $("#pay").classList.toggle("off", !ok);
  $("#msg").textContent = q?.error ? t("err") : "";
}

async function sizes() {
  q = null; show();
  const c = await api(`catalog-canvas?bp=${$("#bp").value}&lang=${lang}`);
  $("#spec").textContent = c.desc || "";
  $("#size").innerHTML = (c.sizes || []).map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join("");
  price();
}

async function price() {
  q = null; show(); mock();
  const v = $("#size").value;
  if (!v) return;
  q = await api(`price?bp=${$("#bp").value}&variant=${v}&country=${$("#ctry").value}`);
  show();
}

const spec = () => api(`catalog-canvas?bp=${$("#bp").value}&lang=${lang}`).then((c) => ($("#spec").textContent = c.desc || ""));

function mock() {
  const txt = $("#size").selectedOptions[0]?.text || "", m = txt.match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/), W = WALLS[wall];
  $("#mrooms").innerHTML = Object.entries(WALLS).map(([k, v]) => `<button data-w="${k}" ${k === wall ? 'aria-current="true"' : ""}>${v.n[lang]}</button>`).join("");
  if (!m || !cur) { $("#mock").innerHTML = ""; $("#mnote").textContent = ""; return; }
  const u = /cm/i.test(txt) ? 1 / 2.54 : 1, w = m[1] * u, h = m[2] * u, k = 2.2, bottom = Math.max(38, 57 - h / 2);
  $("#mock").style.cssText = `--bg:${W.bg};--fl:${W.fl}`;
  $("#mock").innerHTML = `<div class="sofa"></div><img class="art" alt="" src="${esc(cur.image)}" style="width:${w * k}px;height:${h * k}px;bottom:calc(12% + ${bottom * k}px)">`;
  $("#mnote").textContent = `${W.l[lang]}. ${t("dist")} ${(Math.hypot(w, h) * 0.0381).toFixed(1)} m. ${w.toFixed(0)} × ${h.toFixed(0)} in`;
}

async function buttons() {
  const { paypal: id } = await api("config");
  await new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${id}&currency=EUR&intent=capture`;
    s.onload = ok; s.onerror = no;
    document.head.append(s);
  });
  window.paypal.Buttons({
    style: { layout: "vertical", color: "black", shape: "rect" },
    createOrder: async () => {
      const r = await api("checkout", { method: "POST", body: JSON.stringify({ artwork_id: cur.id, bp: +$("#bp").value, variant: +$("#size").value, country: $("#ctry").value }) });
      if (!r.id) throw new Error(r.error);
      return r.id;
    },
    onApprove: async (d) => {
      await api("capture", { method: "POST", body: JSON.stringify({ orderID: d.orderID }) });
      $("#msg").textContent = t("ok");
    },
    onError: () => ($("#msg").textContent = t("err")),
  }).render("#pay");
}

function view(id) {
  cur = art.find((a) => a.id === id);
  fill();
  $("#dlg").showModal();
  sizes();
  pay ??= buttons();
}

async function load() {
  art = room === "atelier" ? [] : await api("artworks?room=" + room);
  draw();
  if (!art.length && room !== "atelier") setTimeout(load, 45000);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-l],[data-r],[data-w],figure,#x");
  if (!b) return;
  if (b.dataset.l) { lang = b.dataset.l; localStorage.setItem("lang", lang); draw(); }
  else if (b.dataset.r) { room = b.dataset.r; load(); }
  else if (b.dataset.w) { wall = b.dataset.w; mock(); }
  else if (b.id === "x") $("#dlg").close();
  else view(b.dataset.id);
});
$("#bp").innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
$("#bp").onchange = sizes;
$("#size").onchange = $("#ctry").onchange = price;
$("#dlg").onclose = () => (cur = null);
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "ai") return;
  e.preventDefault();
  const m = $("#aim"), btn = e.target.querySelector("button");
  btn.disabled = true; m.textContent = t("making");
  const r = await api("atelier", { method: "POST", body: JSON.stringify({ idea: e.target.idea.value }) }).catch(() => ({}));
  if (r.id) { art = [r]; draw(); view(r.id); }
  else { m.textContent = t(r.error === "limit" ? "limit" : r.error === "unsafe" ? "unsafe" : "err"); btn.disabled = false; }
});
load();
