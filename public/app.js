const T = {
  de: { hero: "Zeitgenössische Kunst auf Leinwand", sub: "Täglich neu kuratiert, auf Galerie-Keilrahmen gedruckt und in ganz Europa geliefert.", salon: "Grand European Salon", abstract: "Abstract & Avant-Garde", neoclassic: "Neoklassik & Surrealismus", canvas: "Leinwand", size: "Größe", country: "Lieferland", art: "Kunstwerk", ship: "Versand", fee: "PayPal-Gebühr", total: "Gesamt", empty: "Die nächste Kollektion wird gerade gemalt. Bitte in einer Minute neu laden.", ok: "Danke. Ihre Bestellung geht in die Produktion.", err: "Etwas ist schiefgelaufen. Bitte erneut versuchen." },
  en: { hero: "Contemporary art on canvas", sub: "Newly curated every day, printed on gallery stretchers and shipped across Europe.", salon: "Grand European Salon", abstract: "Abstract & Avant-Garde", neoclassic: "Neo-Classical & Surrealism", canvas: "Canvas", size: "Size", country: "Ship to", art: "Artwork", ship: "Shipping", fee: "PayPal fee", total: "Total", empty: "The next collection is being painted. Reload in a minute.", ok: "Thank you. Your order is going into production.", err: "Something went wrong. Please try again." },
  fr: { hero: "L'art contemporain sur toile", sub: "Une nouvelle sélection chaque jour, imprimée sur châssis de galerie et livrée dans toute l'Europe.", salon: "Grand Salon Européen", abstract: "Abstrait & Avant-Garde", neoclassic: "Néoclassique & Surréalisme", canvas: "Toile", size: "Format", country: "Pays de livraison", art: "Œuvre", ship: "Livraison", fee: "Frais PayPal", total: "Total", empty: "La prochaine collection est en cours de peinture. Rechargez dans une minute.", ok: "Merci. Votre commande part en production.", err: "Une erreur est survenue. Veuillez réessayer." },
};
const RM = ["salon", "abstract", "neoclassic"];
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
  $("#grid").innerHTML = art.length
    ? art.map((a) => `<figure data-id="${a.id}"><img loading="lazy" src="${esc(a.image)}" alt="${esc(a["title_" + lang])}"><figcaption>${esc(a["title_" + lang])}</figcaption></figure>`).join("")
    : `<p class="empty">${t("empty")}</p>`;
  const sel = $("#ctry").value || "DE", dn = new Intl.DisplayNames([lang], { type: "region" });
  $("#ctry").innerHTML = CT.map((c) => `<option value="${c}">${dn.of(c)}</option>`).join("");
  $("#ctry").value = sel;
  if (cur) { fill(); show(); }
}

function fill() {
  $("#dimg").src = cur.image;
  $("#dimg").alt = cur["title_" + lang];
  $("#dt").textContent = cur["title_" + lang];
  $("#ds").textContent = cur["story_" + lang];
  $("#dp").textContent = cur["place_" + lang];
}

function show() {
  const ok = q && !q.error;
  $("#pr").innerHTML = ok ? `<li>${t("art")}<b>${eur(q.art)}</b></li><li>${t("ship")}<b>${eur(q.ship)}</b></li><li>${t("fee")}<b>${eur(q.fee)}</b></li><li class="tot">${t("total")}<b>${eur(q.total)}</b></li>` : "";
  $("#pay").classList.toggle("off", !ok);
  $("#msg").textContent = q?.error ? t("err") : "";
}

async function sizes() {
  q = null; show();
  const c = await api("catalog-canvas?bp=" + $("#bp").value);
  $("#spec").textContent = c.desc || "";
  $("#size").innerHTML = (c.sizes || []).map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join("");
  price();
}

async function price() {
  q = null; show();
  const v = $("#size").value;
  if (!v) return;
  q = await api(`price?bp=${$("#bp").value}&variant=${v}&country=${$("#ctry").value}`);
  show();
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
  art = await api("artworks?room=" + room);
  draw();
  if (!art.length) setTimeout(load, 45000);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-l],[data-r],figure,#x");
  if (!b) return;
  if (b.dataset.l) { lang = b.dataset.l; localStorage.setItem("lang", lang); draw(); }
  else if (b.dataset.r) { room = b.dataset.r; load(); }
  else if (b.id === "x") $("#dlg").close();
  else view(b.dataset.id);
});
$("#bp").innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
$("#bp").onchange = sizes;
$("#size").onchange = $("#ctry").onchange = price;
$("#dlg").onclose = () => (cur = null);
load();
