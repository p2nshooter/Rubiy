// Rubiy product lines. Each line = one Printify blueprint (bp) made by one print provider (pp), chosen from the live
// Printify scan (scripts/printify-scan.mjs, 21 Dec 2026): the cheapest standard shipping to Germany, EU makers first.
// No line ships for free at Printify; shipping is therefore built into every price ("Versand inklusive").
// Materials: `facts` only restates the maker's own Printify text; the full original text is stored by the catalog
// builder (studio/catalog.mjs) and shown on every product as "Herstellerangabe".
// Metal prints are not offered: Printify's metal art print (bp 1206) does not ship to Germany and bp 12841 is a
// cut-out garden sign, not an art print.

import { EXTRA } from './langs.js';
import { LOC } from './locales/index.js';

export const GROUPS = {
  wall: { de: 'Wandkunst', en: 'Wall art', fr: 'Art mural' },
  home: { de: 'Wohnen', en: 'Living', fr: 'Maison' },
  fashion: { de: 'Mode', en: 'Fashion', fr: 'Mode' },
  goods: { de: 'Accessoires', en: 'Accessories', fr: 'Accessoires' },
};

const CANVAS_COLORS = /black|white|natural|walnut|espresso|gold|silver/i;
const APPAREL_COLORS = /^(black|white|navy|ash|sport grey|natural|sand|dark heather)\b/i;
const APPAREL_SIZES = /\b(S|M|L|XL|2XL|3XL)\b/;
const PHONES = /iphone (1[3-8])|galaxy s2[3-6]/i;

export const LINES = [
  {
    key: 'leinwand-baumwolle', group: 'wall', bp: 555, pp: 69, wall: true, fit: 'cover', canvas: true,
    name: { de: 'Künstlerleinwand · Baumwolle', en: 'Artist canvas · cotton', fr: 'Toile d’artiste · coton' },
    facts: {
      de: '100 % Baumwollgewebe mit glatter, matter Oberfläche (behandelte Baumwolle) auf Holzrahmen – der Stoff, auf dem auch gemalt wird. Lebenslange Farbgarantie des Herstellers. Für den Innenbereich; ohne Aufhängematerial.',
      en: '100% cotton fabric with a smooth matte surface (treated cotton) on a wooden frame – the cloth painters paint on. Lifelong colour guarantee from the maker. Indoor use; no mounting hardware included.',
      fr: 'Tissu 100 % coton à surface mate et lisse (coton traité) sur châssis en bois – la toile des peintres. Garantie couleur à vie du fabricant. Usage intérieur ; sans fixation.',
    },
  },
  {
    key: 'leinwand-galerie', group: 'wall', bp: 1159, pp: 105, wall: true, fit: 'cover', canvas: true, depthIn: 1.25,
    name: { de: 'Galerie-Leinwand 3,2 cm', en: 'Gallery canvas 1.25″', fr: 'Toile galerie 3,2 cm' },
    facts: {
      de: 'Leinwand aus Baumwoll-Polyester-Mischgewebe, matt, auf 3,2 cm tiefem Keilrahmen aus Radiata-Kiefer – wirkt wie ein Gemälde auf dem Keilrahmen. Aufhängung montiert, Gummipuffer an den unteren Ecken. Toleranz ±3,2 mm.',
      en: 'Matte cotton-polyester composite canvas on a 1.25″ deep radiata pine stretcher – it hangs like a painting. Back hanging included, soft rubber dots on the lower corners. Tolerance ±1/8″.',
      fr: 'Toile mate en composite coton-polyester sur châssis de 3,2 cm en pin radiata – elle se présente comme un tableau. Système d’accroche inclus, patins en caoutchouc. Tolérance ±3,2 mm.',
    },
  },
  {
    key: 'leinwand-klassik', group: 'wall', bp: 937, pp: 105, wall: true, fit: 'cover', canvas: true, depthIn: 0.75,
    name: { de: 'Leinwand Klassik 1,9 cm', en: 'Classic canvas 0.75″', fr: 'Toile classique 1,9 cm' },
    facts: {
      de: 'Strapazierfähiges Baumwoll-Polyester-Verbundgewebe (333 g/m²) mit Spezialbeschichtung für lange leuchtende Farben, Rahmen aus Radiata-Kiefer aus nachhaltiger Forstwirtschaft, 1,9 cm tief. Aufhängung inklusive.',
      en: 'Durable cotton-polyester composite (9.82 oz/yd², 333 g/m²) with a proprietary coating for long-lasting colour, frame of responsibly sourced radiata pine, 0.75″ deep. Hanging hardware included.',
      fr: 'Composite coton-polyester résistant (333 g/m²) avec revêtement spécial pour des couleurs durables, châssis en pin radiata issu de forêts gérées durablement, 1,9 cm. Accroche incluse.',
    },
  },
  {
    key: 'leinwand-rahmen', group: 'wall', bp: 944, pp: 105, wall: true, fit: 'cover', canvas: true, framed: true, depthIn: 1.25, colors: CANVAS_COLORS,
    name: { de: 'Leinwand im Schattenfugenrahmen', en: 'Framed canvas', fr: 'Toile encadrée' },
    facts: {
      de: 'Baumwoll-Polyester-Leinwand mit Spezialbeschichtung in einem Rahmen aus Kiefernholz (Schattenfuge) – der Auftritt eines gerahmten Gemäldes. Sägezahn-Aufhänger inklusive. Toleranz ±3,2 mm.',
      en: 'Cotton-polyester canvas with a special coating, set in a pinewood floater frame – the presence of a framed painting. Sawtooth hanger included. Tolerance ±1/8″.',
      fr: 'Toile coton-polyester à revêtement spécial dans un cadre caisse américaine en pin – l’allure d’un tableau encadré. Crochet dentelé inclus. Tolérance ±3,2 mm.',
    },
  },
  {
    key: 'poster', group: 'wall', bp: 443, pp: 30, wall: true, fit: 'cover',
    name: { de: 'Kunstdruck · Poster', en: 'Art print · poster', fr: 'Tirage d’art · affiche' },
    facts: {
      de: 'Posterdruck aus der EU (Tschechien), matt oder glänzend, in mehreren Formaten, für den Innenbereich.',
      en: 'Poster printed in the EU (Czech Republic), matte or glossy, several sizes, for indoor use.',
      fr: 'Affiche imprimée dans l’UE (Tchéquie), mate ou brillante, plusieurs formats, pour l’intérieur.',
    },
  },
  {
    key: 'poster-rahmen', group: 'wall', bp: 492, bpLandscape: 493, pp: 36, wall: true, fit: 'cover', framed: true, colors: /black|white/i,
    name: { de: 'Gerahmter Kunstdruck', en: 'Framed art print', fr: 'Tirage d’art encadré' },
    facts: {
      de: 'Holzrahmen in Museumsqualität (schwarz oder weiß), mattes Premiumpapier, Front aus Plexiglas. Gefertigt in der EU (Lettland).',
      en: 'Museum-quality wooden frame (black or white), matte premium paper, plexiglass front. Made in the EU (Latvia).',
      fr: 'Cadre en bois qualité musée (noir ou blanc), papier premium mat, façade en plexiglas. Fabriqué dans l’UE (Lettonie).',
    },
  },
  {
    key: 'acryl', group: 'wall', bp: 1303, pp: 220, fit: 'cover', wall: false,
    name: { de: 'Acrylglas-Aufsteller', en: 'Acrylic block with stand', fr: 'Plaque acrylique sur socle' },
    facts: {
      de: '3 mm starkes Acrylglas mit stabilem Holzständer, 13 × 20 cm oder 20 × 30 cm. Gefertigt in Mannheim, Rohling aus Deutschland.',
      en: '3 mm acrylic glass with a sturdy wooden stand, 13 × 20 cm or 20 × 30 cm. Made in Mannheim, Germany.',
      fr: 'Verre acrylique de 3 mm avec socle en bois, 13 × 20 cm ou 20 × 30 cm. Fabriqué à Mannheim (Allemagne).',
    },
  },
  {
    key: 'wandteppich', group: 'wall', bp: 241, pp: 10, wall: true, fit: 'cover',
    name: { de: 'Wandteppich', en: 'Wall tapestry', fr: 'Tenture murale' },
    facts: {
      de: '100 % Polyester mit gesäumten Kanten; leicht, einfach aufzuhängen und zu falten. Rohware aus China.',
      en: '100% polyester with hemmed edges; lightweight, easy to hang and fold. Blanks sourced from China.',
      fr: '100 % polyester, bords ourlés ; léger, facile à suspendre et à plier. Tissu brut de Chine.',
    },
  },
  {
    key: 'wanduhr', group: 'wall', bp: 277, pp: 1, wall: true, fit: 'cover', square: true, master: 'sq',
    name: { de: 'Wanduhr', en: 'Wall clock', fr: 'Horloge murale' },
    facts: {
      de: 'Rahmen aus 100 % Holz, Front aus Plexiglas, Uhrwerk aus Metall, lautlos. 25,4 × 25,4 cm. Benötigt eine AA-Batterie (nicht enthalten).',
      en: '100% wood frame, plexiglass face, silent metal mechanism. 10″ × 10″. Requires one AA battery (not included).',
      fr: 'Cadre 100 % bois, façade en plexiglas, mécanisme métal silencieux. 25,4 × 25,4 cm. Pile AA non incluse.',
    },
  },
  {
    key: 'kissen', group: 'home', bp: 229, pp: 10, fit: 'cover', square: true, twin: true, master: 'sq',
    name: { de: 'Kissenhülle', en: 'Cushion cover', fr: 'Housse de coussin' },
    facts: {
      de: '100 % Polyester, beidseitig bedruckt, verdeckter Reißverschluss. Ohne Füllung.',
      en: '100% polyester, printed on both sides, concealed zip. Insert not included.',
      fr: '100 % polyester, impression recto verso, fermeture invisible. Sans garnissage.',
    },
  },
  {
    key: 'decke', group: 'home', bp: 238, pp: 10, fit: 'cover',
    name: { de: 'Sherpa-Kuscheldecke', en: 'Sherpa fleece blanket', fr: 'Plaid sherpa' },
    facts: {
      de: '100 % Polyester, 3 mm stark; einseitig bedruckt, Rückseite flauschiges Sherpa.',
      en: '100% polyester, 1/8″ (3 mm) thick; printed on one side, fluffy sherpa back.',
      fr: '100 % polyester, 3 mm d’épaisseur ; imprimé d’un côté, dos sherpa moelleux.',
    },
  },
  {
    key: 'tshirt', group: 'fashion', bp: 6, pp: 26, fit: 'contain', margin: 0.86, y: 0.42, colors: APPAREL_COLORS, sizes: APPAREL_SIZES,
    name: { de: 'T-Shirt Heavy Cotton', en: 'Heavy cotton tee', fr: 'T-shirt coton épais' },
    facts: {
      de: 'Gildan 5000: 100 % Baumwolle, 180 g/m², ohne Seitennähte. Gedruckt in Halle (Saale), Deutschland.',
      en: 'Gildan 5000: 100% cotton, 5.3 oz/yd² (180 g/m²), seamless body. Printed in Halle (Saale), Germany.',
      fr: 'Gildan 5000 : 100 % coton, 180 g/m², sans coutures latérales. Imprimé à Halle (Allemagne).',
    },
  },
  {
    key: 'hoodie', group: 'fashion', bp: 77, pp: 26, fit: 'contain', margin: 0.8, y: 0.45, colors: APPAREL_COLORS, sizes: APPAREL_SIZES,
    name: { de: 'Kapuzenpullover', en: 'Hoodie', fr: 'Sweat à capuche' },
    facts: {
      de: 'Gildan 18500: 50 % Baumwolle, 50 % Polyester, 271 g/m², doppellagige Kapuze, Kängurutasche. Gedruckt in Deutschland.',
      en: 'Gildan 18500: 50% cotton, 50% polyester, 8.0 oz/yd² (271 g/m²), double-lined hood, pouch pocket. Printed in Germany.',
      fr: 'Gildan 18500 : 50 % coton, 50 % polyester, 271 g/m², capuche doublée, poche kangourou. Imprimé en Allemagne.',
    },
  },
  {
    key: 'sweatshirt', group: 'fashion', bp: 49, pp: 26, fit: 'contain', margin: 0.86, y: 0.45, colors: APPAREL_COLORS, sizes: APPAREL_SIZES,
    name: { de: 'Sweatshirt', en: 'Crewneck sweatshirt', fr: 'Sweat-shirt' },
    facts: {
      de: 'Gildan 18000: 50/50 Baumwolle-Polyester, 271 g/m², Rippbündchen. Gedruckt in Deutschland.',
      en: 'Gildan 18000: 50/50 cotton-polyester, 8.0 oz/yd² (271 g/m²), ribbed collar and cuffs. Printed in Germany.',
      fr: 'Gildan 18000 : 50/50 coton-polyester, 271 g/m², bords côtes. Imprimé en Allemagne.',
    },
  },
  {
    key: 'tasche', group: 'goods', bp: 553, pp: 217, fit: 'contain', margin: 0.9,
    name: { de: 'Baumwolltasche', en: 'Cotton tote bag', fr: 'Tote bag en coton' },
    facts: {
      de: '100 % Baumwoll-Canvas, 320 g/m², 42 × 42 cm, verstärkte Henkel.',
      en: '100% cotton canvas, 9.44 oz/yd² (320 g/m²), 42 × 42 cm, reinforced straps.',
      fr: 'Toile 100 % coton, 320 g/m², 42 × 42 cm, anses renforcées.',
    },
  },
  {
    key: 'huelle', group: 'goods', bp: 370, pp: 23, fit: 'cover', models: PHONES, orient: /^[PS]$/,
    name: { de: 'Handyhülle', en: 'Phone case', fr: 'Coque de téléphone' },
    facts: {
      de: 'Flexible Hülle aus TPU (thermoplastisches Polyurethan), schlank und leicht, halbtransparent matt, kabelloses Laden möglich.',
      en: 'Flexible TPU (thermoplastic polyurethane) case, slim and light, semi-transparent matte finish, supports wireless charging.',
      fr: 'Coque souple en TPU, fine et légère, finition mate semi-transparente, compatible recharge sans fil.',
    },
  },
  {
    key: 'tasse', group: 'goods', bp: 441, pp: 30, fit: 'contain', margin: 0.94, twin: true,
    name: { de: 'Keramiktasse', en: 'Ceramic mug', fr: 'Mug en céramique' },
    facts: {
      de: 'Weiße Keramik, 0,33 l oder 0,44 l, Sublimationsdruck, C-Henkel. Gefertigt in der EU (Tschechien).',
      en: 'White ceramic, 11 oz or 15 oz, sublimation print, C-handle. Made in the EU (Czech Republic).',
      fr: 'Céramique blanche, 0,33 l ou 0,44 l, impression par sublimation, anse en C. Fabriqué dans l’UE (Tchéquie).',
    },
  },
  {
    key: 'flasche', group: 'goods', bp: 646, pp: 86, fit: 'contain', margin: 0.94,
    name: { de: 'Isolierflasche', en: 'Insulated bottle', fr: 'Gourde isotherme' },
    facts: {
      de: 'Doppelwandiger Edelstahl, vakuumisoliert, 0,6 l, matt mit glänzendem Druck. Nur Handwäsche.',
      en: 'Double-walled stainless steel, vacuum insulated, 20 oz (0.6 l), matte with glossy print. Hand wash only.',
      fr: 'Inox double paroi, isolation sous vide, 0,6 l, mat avec impression brillante. Lavage à la main.',
    },
  },
];

// Group and product names in the other languages (hand-written, src/locales/<lang>.js); the maker's material text stays
// in English there, as Printify publishes it.
for (const l of EXTRA) {
  for (const [k, g] of Object.entries(GROUPS)) g[l] = LOC[l]?.groups?.[k] || g.en;
  for (const ln of LINES) { ln.name[l] = LOC[l]?.lines?.[ln.key] || ln.name.en; if (ln.facts) ln.facts[l] = ln.facts.en; }
}

export const line = (key) => LINES.find((l) => l.key === key);

// Inches from a Printify variant title: '16″ x 12″ (Horizontal) / 1.25"', '11.7" x 16.5" / Matte', '50" × 60"'
export function inches(title) {
  const m = String(title).match(/(\d+(?:\.\d+)?)\s*(?:"|″|''|”|in)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:"|″|''|”|in)/i);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// Which variants of a line suit one artwork. Wall art: the format must match the work (±12 %) so it is not cut, and
// the print master must reach 100 dpi at the real print size. Apparel/cases: a curated choice of colours, sizes, models.
export function suits(l, v, art) {
  const t = v.title;
  if (l.colors && !t.split('/').some((x) => l.colors.test(x.trim()))) return false;
  if (l.sizes && !l.sizes.test(t)) return false;
  if (l.models && !l.models.test(t)) return false;
  if (l.orient && !l.orient.test(art.orient || '')) return false;
  const d = inches(t);
  if ((l.wall || l.key === 'acryl') && d && !l.square) {
    const a = d[0] / d[1], w = art.w / art.h;
    if (Math.abs(a - w) / w > 0.12) return false;
  }
  if (d && art.mw && art.mh) {
    const dpi = l.square || l.twin ? Math.min(art.mw, art.mh) / Math.max(d[0], d[1]) : Math.min(art.mw / d[0], art.mh / d[1]);
    if (dpi < 100) return false;
  } else if (v.pw && v.ph && art.mw && art.mh && (l.wall || l.key === 'acryl')) {
    if (Math.min(art.mw / v.pw, art.mh / v.ph) < 1 / 3) return false;
  }
  return true;
}

// Printify placement: x/y = centre in the print area (0..1), scale = image width ÷ print-area width.
// twin = the same motif twice (pillow: front and back of one 2:1 area; mug: left and right of the handle).
export function placement(l, v, art) {
  const ia = l.master === 'sq' ? 1 : art.w / art.h; // 'sq' lines print the square centre crop of the master
  const aa = v.pw && v.ph ? v.pw / v.ph : 1;
  if (l.twin) {
    const half = aa / 2;
    const s = l.fit === 'cover' ? Math.max(1, ia / half) : Math.min(1, ia / half) * (l.margin ?? 0.9);
    return [0.25, 0.75].map((x) => ({ x, y: 0.5, scale: +(s / 2).toFixed(4), angle: 0 }));
  }
  if (l.fit === 'cover') return [{ x: 0.5, y: 0.5, scale: +Math.max(1, ia / aa).toFixed(4), angle: 0 }];
  return [{ x: 0.5, y: l.y ?? 0.5, scale: +(Math.min(1, ia / aa) * (l.margin ?? 0.9)).toFixed(4), angle: 0 }];
}
