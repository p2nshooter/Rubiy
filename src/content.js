// Text pages of rubiy.de: about, shipping and the legal pages (German law; English and French versions
// for buyers who order in those languages). The trader's identity is never written into this public repository: it is
// read from R2 (rubiy-data/config/impressum.json), which the owner fills in on /admin.
import { fill } from './langs.js';
import { LOC } from './locales/index.js';
import { esc } from './util.js';
import { cached } from './store.js';
import { T, COUNTRIES } from './i18n.js';
import { GALLERIES, gallery } from './galleries.js';
import { LINES, GROUPS } from './lines.js';
import { page, pre, textPage, siteOf, cdnOf } from './pages.js';
import { CHAINS } from './eth.js';

export const loadImpressum = (env) => cached(env.DATA, 'config/impressum.json', 5 * 60_000);
// A page text in the visitor's language: written here for de/en/fr, taken from the hand-written locale file for the
// other languages ({name} placeholders filled in), English otherwise. Legal texts are not re-worded in other languages:
// they get the English text with a short note in their own language that the German version is binding.
function body(lang, H, key, vars = {}, legal = false) {
  if (H[lang]) return H[lang];
  const tpl = !legal && LOC[lang]?.pages?.[key];
  if (tpl) return fill(tpl, vars);
  const note = legal && T[lang]?.x?.legalNote ? `<p class="muted small legal-note">${esc(T[lang].x.legalNote)}</p>` : '';
  return note + H.en;
}
const contact = (env, c) => c?.email || env.CONTACT_EMAIL || 'support@rubiy.de';

// Name, address and e-mail of the trader as one HTML block (or a clear placeholder while the owner has not filled it in).
function trader(env, c, lang, { phone = true, vat = true } = {}) {
  const missing = T[lang].x.addressMissing;
  const lines = [c?.operator || 'Rubiy', c?.person, c?.street, [c?.zip, c?.city].filter(Boolean).join(' '), c?.country].filter(Boolean).map(esc);
  if (!c?.street) lines.push(`<em>${missing}</em>`);
  const mail = contact(env, c);
  lines.push(`${esc(T[lang].x.email)}: <a href="mailto:${esc(mail)}">${esc(mail)}</a>`);
  if (phone && c?.phone) lines.push(`${esc(T[lang].x.phone)}: ${esc(c.phone)}`);
  if (vat && c?.vatId) lines.push(`${esc(T[lang].x.vat)}: ${esc(c.vatId)}`);
  return `<p class="address">${lines.join('<br>')}</p>`;
}
const oneLine = (env, c) => [c?.operator || 'Rubiy', c?.street, [c?.zip, c?.city].filter(Boolean).join(' '), c?.country, contact(env, c)].filter(Boolean).map(esc).join(', ');

// ---------- About ----------
export function aboutPage(env, lang, index) {
  const t = T[lang];
  const n = index?.works?.length || 0;
  const halls = GALLERIES.map((g) => `<li style="--hall:${g.color}"><a href="${pre(lang)}/galerie/${g.slug}"><b>${g.hall}</b> ${esc(g.name[lang])}</a><span>${esc(g.line[lang])}</span></li>`).join('');
  const html = body(lang, {
    de: `<p class="lead">Rubiy ist eine Online-Galerie und ein Kunsthandel. In zehn Hallen hängen ${n || 'hundert'} Werke – Alte Meister und Moderne, Landschaften und Traumwelten, Heiteres und Legendäres. Jedes Werk erzählt eine eigene Geschichte, die Sie neben dem Bild lesen können.</p>
<h2>Wie unsere Werke entstehen</h2><p>Die Werke sind Originale des Rubiy-Studios. Sie entstehen digital: Wir entwerfen Motiv, Stil und Erzählung, erzeugen die Bilder mit generativer Bildsoftware, wählen aus, vergrößern sie für den Druck und schreiben zu jedem Werk seine Geschichte. Sie sehen aus wie Gemälde – es sind aber keine handgemalten Unikate, sondern hochwertige Drucke dieser digitalen Originale.</p>
<h2>Gedruckt auf Bestellung</h2><p>Jedes Stück wird erst gefertigt, wenn Sie es bestellen – von spezialisierten Druckpartnern, vor allem in Europa. Bei jedem Produkt nennen wir das Material genau so, wie der Hersteller es beschreibt, und zeigen seinen Originaltext. Die Leinwände bestehen je nach Produkt aus Baumwolle oder einem Baumwoll-Polyester-Gewebe auf einem Holz-Keilrahmen – dem Material, auf dem auch Maler arbeiten.</p>
<h2>Klare Preise</h2><p>Sie sehen den Preis des Werks und die Versandkosten getrennt. Den Versand berechnen wir genau zum Tarif der Druckerei, ohne Aufschlag; Mehrwertsteuer und gegebenenfalls Zoll sind enthalten. An der Haustür kommt nichts hinzu.</p>
<h2>Auch als NFT</h2><p>Jedes Werk wird zusätzlich als einzelnes NFT (1/1) auf Base verkauft – getrennt vom Druck, mit eigenem Preis. <a href="${pre(lang)}/nft">Zu den NFT-Werken</a>.</p><h2>Die Hallen</h2><ul class="hall-list">${halls}</ul>`,
    en: `<p class="lead">Rubiy is an online gallery and art dealer. Ten halls hold ${n || 'a hundred'} works – Old Masters and Modernism, landscapes and dream worlds, the cheerful and the legendary. Every work tells a story of its own, which you can read next to the picture.</p>
<h2>How our works are made</h2><p>The works are originals of the Rubiy studio. They are made digitally: we design subject, style and story, create the pictures with generative imaging software, select them, enlarge them for print and write each work’s story. They look like paintings – but they are not hand-painted one-offs; they are high-quality prints of these digital originals.</p>
<h2>Printed to order</h2><p>Every piece is made only when you order it – by specialised print partners, mostly in Europe. For every product we name the material exactly as the maker describes it and show the maker’s original text. Depending on the product, the canvases are cotton or a cotton-polyester fabric on a wooden stretcher – the material painters work on.</p>
<h2>Clear prices</h2><p>You see the price of the work and the shipping cost separately. We charge shipping at exactly the print shop’s rate, with no mark-up; VAT and any customs duty are included. Nothing is added at your door.</p>
<h2>Also as an NFT</h2><p>Every work is also sold as a single NFT (1/1) on Base – separately from the print, at its own price. <a href="${pre(lang)}/nft">See the NFT works</a>.</p><h2>The halls</h2><ul class="hall-list">${halls}</ul>`,
    fr: `<p class="lead">Rubiy est une galerie en ligne et un marchand d’art. Dix salles accueillent ${n || 'cent'} œuvres – Maîtres anciens et modernes, paysages et mondes rêvés, le joyeux et le légendaire. Chaque œuvre raconte sa propre histoire, à lire à côté de l’image.</p>
<h2>Comment naissent nos œuvres</h2><p>Les œuvres sont des originaux de l’atelier Rubiy. Elles naissent en numérique : nous concevons le sujet, le style et le récit, créons les images avec un logiciel d’imagerie générative, les sélectionnons, les agrandissons pour l’impression et écrivons l’histoire de chaque œuvre. Elles ressemblent à des tableaux – mais ce ne sont pas des pièces uniques peintes à la main : ce sont des tirages de qualité de ces originaux numériques.</p>
<h2>Imprimé à la commande</h2><p>Chaque pièce n’est fabriquée qu’au moment de votre commande – par des partenaires d’impression spécialisés, surtout en Europe. Pour chaque produit, nous citons la matière exactement comme le fabricant la décrit et montrons son texte original. Selon le produit, les toiles sont en coton ou en tissu coton-polyester sur châssis en bois – la matière sur laquelle travaillent les peintres.</p>
<h2>Des prix clairs</h2><p>Vous voyez séparément le prix de l’œuvre et les frais de livraison. Nous facturons la livraison exactement au tarif de l’imprimeur, sans majoration ; la TVA et les éventuels droits de douane sont compris. Rien n’est ajouté à la livraison.</p>
<h2>Aussi en NFT</h2><p>Chaque œuvre est aussi vendue sous la forme d’un NFT unique (1/1) sur Base – séparément du tirage, à son propre prix. <a href="${pre(lang)}/nft">Voir les œuvres NFT</a>.</p><h2>Les salles</h2><ul class="hall-list">${halls}</ul>`,
  }, 'about', { n: n || 100, p: pre(lang), halls });
  return textPage(env, lang, '/ueber', t.aboutTitle, html, { active: 'about' });
}

// Collection image for marketplaces (contractURI → image): the hall's numeral on its colour.
export function coverSvg(slug) {
  const g = gallery(slug);
  if (!g) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><defs><radialGradient id="r" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="${g.color}"/><stop offset="1" stop-color="#0b0a09"/></radialGradient></defs>
<rect width="1000" height="1000" fill="url(#r)"/><rect x="60" y="60" width="880" height="880" fill="none" stroke="#c8a45d" stroke-width="3"/><rect x="78" y="78" width="844" height="844" fill="none" stroke="#c8a45d" stroke-opacity=".45" stroke-width="1"/>
<text x="500" y="520" text-anchor="middle" font-family="Georgia,serif" font-size="300" fill="#efe7d8" fill-opacity=".92">${g.hall}</text>
<text x="500" y="690" text-anchor="middle" font-family="Georgia,serif" font-size="64" letter-spacing="8" fill="#e6cf94">${esc(g.name.de.toUpperCase())}</text>
<text x="500" y="860" text-anchor="middle" font-family="Georgia,serif" font-size="36" letter-spacing="22" fill="#efe7d8" fill-opacity=".7">RUBIY</text></svg>`;
}

// ---------- Shipping & payment ----------
export function versandPage(env, lang, catalog) {
  const t = T[lang];
  const cc = Object.keys(COUNTRIES).map((c) => COUNTRIES[c][lang]).sort((a, b) => a.localeCompare(b, lang)).join(', ');
  const day = T[lang].x.days;
  const rows = LINES.map((l) => {
    const c = catalog?.lines?.[`${l.key}:${l.bp}`];
    if (!c) return '';
    const h = c.handling?.value ? `${c.handling.value} ${day}` : '–';
    const de = c.delivery?.DE ? `${c.delivery.DE[0]}–${c.delivery.DE[1]} ${day}` : '–';
    return `<tr><td>${esc(GROUPS[l.group][lang])}: ${esc(l.name[lang])}</td><td>${esc(c.provider?.title || '')}${c.provider?.country ? ` (${esc(COUNTRIES[c.provider.country]?.[lang] || c.provider.country)})` : ''}</td><td>${h}</td><td>${de}</td></tr>`;
  }).join('');
  const head = T[lang].x.shipHead.map(esc);
  const html = body(lang, {
    de: `<h2>Lieferländer</h2><p>Wir liefern in alle 27 Mitgliedstaaten der EU: ${esc(cc)}.</p>
<h2>Preise und Versandkosten</h2><p>Alle Preise sind Endpreise in Euro inklusive Mehrwertsteuer. Der Preis des Werks und die Versandkosten stehen getrennt da – auf der Produktseite, im Warenkorb und bei PayPal. Den Versand zahlt der Käufer: genau den Betrag, den die gewählte Druckerei (Printify oder Printful) für die Lieferung in Ihr Land berechnet, zuzüglich Mehrwertsteuer und – bei Herstellern außerhalb der EU – der EU-Einfuhrabgabe. Rubiy schlägt auf den Versand nichts auf. Zoll und Einfuhrabgaben sind damit bezahlt; bei der Zustellung kommt nichts hinzu. Die Preise können je nach Lieferland verschieden sein, weil Steuern und Versandtarife verschieden sind; Sie sehen sie vor der Bestellung.</p>
<h2>Versanddienste</h2><p>Bei Printify fertigt und verschickt jeweils die Partnerdruckerei, bei Printful die eigene Produktion in der EU – immer mit deren Versanddienst – zum Beispiel DHL, UPS, GLS oder die nationale Post. Versanddienst und Sendungsnummer sehen Sie bei Ihrer Bestellung, sobald das Paket unterwegs ist.</p>
<h2>Zahlung</h2><p>Sie bezahlen sicher über PayPal – mit Ihrem PayPal-Konto oder den Zahlarten, die PayPal Ihnen anbietet (z. B. Lastschrift oder Kredit- und Debitkarte, auch ohne PayPal-Konto). Ihr Konto wird mit dem Abschluss der Bestellung belastet.</p>
<h2>Fertigung und Lieferzeit</h2><p>Jedes Stück wird nach Ihrer Bestellung einzeln gefertigt und anschließend mit Sendungsverfolgung verschickt. Die Fertigungszeit nennt der Hersteller, die Versanddauer schätzt der Druckdienstleister (Printify oder Printful) je Lieferland; beide sehen Sie auch auf der Produktseite. Enthält eine Bestellung Produkte verschiedener Hersteller, kommen sie in getrennten Paketen.</p>`,
    en: `<h2>Delivery countries</h2><p>We deliver to all 27 EU member states: ${esc(cc)}.</p>
<h2>Prices and shipping costs</h2><p>All prices are final prices in euros including VAT. The price of the work and the shipping cost are shown separately – on the product page, in the cart and at PayPal. The buyer pays the shipping: exactly what the print shop you chose (Printify or Printful) charges for delivery to your country, plus VAT and – for makers outside the EU – the EU import charge. Rubiy adds nothing to the shipping. Customs and import charges are thus paid; nothing is added on delivery. Prices can differ by destination country because taxes and shipping rates differ; you see them before you order.</p>
<h2>Carriers</h2><p>With Printify the partner print shop makes and ships your piece, with Printful its own production in the EU – always with their carrier – for example DHL, UPS, GLS or the national post. You see the carrier and the tracking number with your order as soon as the parcel is on its way.</p>
<h2>Payment</h2><p>You pay securely with PayPal – with your PayPal account or the payment methods PayPal offers you (e.g. direct debit or credit and debit card, also without a PayPal account). Your account is charged when you place the order.</p>
<h2>Production and delivery time</h2><p>Every piece is made individually after you order and then shipped with tracking. The production time is stated by the maker; the shipping time is estimated by the print service (Printify or Printful) for each country – you also see both on the product page. If an order contains products from different makers, they arrive in separate parcels.</p>`,
    fr: `<h2>Pays de livraison</h2><p>Nous livrons dans les 27 États membres de l’UE : ${esc(cc)}.</p>
<h2>Prix et frais de livraison</h2><p>Tous les prix sont des prix finaux en euros, TVA comprise. Le prix de l’œuvre et les frais de livraison sont indiqués séparément – sur la page du produit, dans le panier et chez PayPal. La livraison est à la charge de l’acheteur : exactement le montant que l’imprimeur choisi (Printify ou Printful) facture pour l’envoi dans votre pays, plus la TVA et – pour les fabricants hors UE – la taxe d’importation de l’UE. Rubiy n’ajoute rien aux frais de livraison. Les droits et taxes d’importation sont ainsi réglés ; rien n’est demandé à la livraison. Les prix peuvent varier selon le pays de livraison, car les taxes et les tarifs d’envoi diffèrent ; vous les voyez avant de commander.</p>
<h2>Transporteurs</h2><p>Avec Printify, l’imprimeur partenaire fabrique et expédie votre pièce ; avec Printful, c’est sa propre production dans l’UE – toujours avec leur transporteur – par exemple DHL, UPS, GLS ou la poste nationale. Vous voyez le transporteur et le numéro de suivi dans votre commande dès que le colis est en route.</p>
<h2>Paiement</h2><p>Vous payez en toute sécurité avec PayPal – avec votre compte PayPal ou les moyens que PayPal vous propose (p. ex. prélèvement ou carte bancaire, aussi sans compte PayPal). Votre compte est débité à la validation de la commande.</p>
<h2>Fabrication et délai de livraison</h2><p>Chaque pièce est fabriquée individuellement après votre commande, puis expédiée avec suivi. Le délai de fabrication est indiqué par le fabricant ; la durée d’acheminement est estimée par le prestataire (Printify ou Printful) pour chaque pays – vous les voyez aussi sur la page du produit. Si une commande contient des produits de fabricants différents, ils arrivent en colis séparés.</p>`,
  }, 'versand', { cc: esc(cc) });
  const table = rows ? `<div class="table-wrap"><table class="ship-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>` : '';
  return textPage(env, lang, '/versand', t.legal.versand, howWeWork(lang) + html + table);
}

// ---------- Impressum ----------
export function impressumPage(env, lang, c) {
  const t = T[lang];
  const resp = c?.responsible ? esc(c.responsible) : oneLine(env, c);
  const html = body(lang, {
    de: `<h2>Angaben gemäß § 5 DDG</h2>${trader(env, c, lang)}${c?.register ? `<p>${esc(c.register)}</p>` : ''}
<h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2><p>${resp}</p>
<h2>Verbraucherstreitbeilegung</h2><p>Wir sind nicht verpflichtet und nicht bereit, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>
<h2>Hinweis zu den Werken</h2><p>Die Werke der Galerie sind digitale Originale des Rubiy-Studios, die mit generativer Bildsoftware entstehen. Verkauft werden Drucke dieser Werke, keine handgemalten Bilder.</p>`,
    en: `<h2>Information pursuant to § 5 DDG (German Digital Services Act)</h2>${trader(env, c, lang)}${c?.register ? `<p>${esc(c.register)}</p>` : ''}
<h2>Responsible for content (§ 18 (2) MStV)</h2><p>${resp}</p>
<h2>Consumer dispute resolution</h2><p>We are neither obliged nor willing to take part in dispute resolution proceedings before a consumer arbitration board.</p>
<h2>About the works</h2><p>The gallery’s works are digital originals of the Rubiy studio, made with generative imaging software. We sell prints of these works, not hand-painted pictures.</p>`,
    fr: `<h2>Informations selon le § 5 DDG (loi allemande)</h2>${trader(env, c, lang)}${c?.register ? `<p>${esc(c.register)}</p>` : ''}
<h2>Responsable du contenu (§ 18 al. 2 MStV)</h2><p>${resp}</p>
<h2>Règlement des litiges de consommation</h2><p>Nous ne sommes ni tenus ni disposés à participer à une procédure de règlement des litiges devant un organisme de médiation de la consommation.</p>
<h2>À propos des œuvres</h2><p>Les œuvres de la galerie sont des originaux numériques de l’atelier Rubiy, créés avec un logiciel d’imagerie générative. Nous vendons des tirages de ces œuvres, pas des tableaux peints à la main.</p>`,
  }, 'impressum', {}, true);
  return textPage(env, lang, '/impressum', t.legal.impressum, html);
}

// ---------- Cancellation policy (official model texts) + the withdrawal function (§ 356a BGB, from 19 Jun 2026) ----------
export function widerrufPage(env, lang, c) {
  const t = T[lang];
  const who = oneLine(env, c);
  const btn = esc(T[lang].x.withdrawBtn);
  const html = body(lang, {
    de: `<p><a class="btn gold" href="${pre(lang)}/vertrag-widerrufen">${btn}</a></p>
<h2>Widerrufsrecht</h2><p>Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.</p><p>Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem Sie oder ein von Ihnen benannter Dritter, der nicht der Beförderer ist, die letzte Ware in Besitz genommen haben bzw. hat.</p>
<p>Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${who}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular oder die Widerrufsfunktion auf unserer Website („${btn}“) verwenden, das jedoch nicht vorgeschrieben ist.</p><p>Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.</p>
<h2>Folgen des Widerrufs</h2><p>Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet. Wir können die Rückzahlung verweigern, bis wir die Waren wieder zurückerhalten haben oder bis Sie den Nachweis erbracht haben, dass Sie die Waren zurückgesandt haben, je nachdem, welches der frühere Zeitpunkt ist.</p>
<p>Sie haben die Waren unverzüglich und in jedem Fall spätestens binnen vierzehn Tagen ab dem Tag, an dem Sie uns über den Widerruf dieses Vertrags unterrichten, an ${c?.returnAddress ? esc(c.returnAddress) : 'uns'} zurückzusenden oder zu übergeben. Die Frist ist gewahrt, wenn Sie die Waren vor Ablauf der Frist von vierzehn Tagen absenden. Sie tragen die unmittelbaren Kosten der Rücksendung der Waren.</p><p>Sie müssen für einen etwaigen Wertverlust der Waren nur aufkommen, wenn dieser Wertverlust auf einen zur Prüfung der Beschaffenheit, Eigenschaften und Funktionsweise der Waren nicht notwendigen Umgang mit ihnen zurückzuführen ist.</p>
<h2>Muster-Widerrufsformular</h2><p class="form-text">(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)<br>– An ${who}:<br>– Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*)/die Erbringung der folgenden Dienstleistung (*)<br>– Bestellt am (*)/erhalten am (*)<br>– Name des/der Verbraucher(s)<br>– Anschrift des/der Verbraucher(s)<br>– Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)<br>– Datum<br>(*) Unzutreffendes streichen.</p>`,
    en: `<p><a class="btn gold" href="${pre(lang)}/vertrag-widerrufen">${btn}</a></p>
<h2>Right of withdrawal</h2><p>You have the right to withdraw from this contract within 14 days without giving any reason.</p><p>The withdrawal period will expire after 14 days from the day on which you acquire, or a third party other than the carrier and indicated by you acquires, physical possession of the last good.</p>
<p>To exercise the right of withdrawal, you must inform us (${who}) of your decision to withdraw from this contract by an unequivocal statement (e.g. a letter sent by post or e-mail). You may use the attached model withdrawal form or the withdrawal function on our website (“${btn}”), but it is not obligatory.</p><p>To meet the withdrawal deadline, it is sufficient for you to send your communication concerning your exercise of the right of withdrawal before the withdrawal period has expired.</p>
<h2>Effects of withdrawal</h2><p>If you withdraw from this contract, we shall reimburse to you all payments received from you, including the costs of delivery (with the exception of the supplementary costs resulting from your choice of a type of delivery other than the least expensive type of standard delivery offered by us), without undue delay and in any event not later than 14 days from the day on which we are informed about your decision to withdraw from this contract. We will carry out such reimbursement using the same means of payment as you used for the initial transaction, unless you have expressly agreed otherwise; in any event, you will not incur any fees as a result of such reimbursement. We may withhold reimbursement until we have received the goods back or you have supplied evidence of having sent back the goods, whichever is the earliest.</p>
<p>You shall send back the goods or hand them over to ${c?.returnAddress ? esc(c.returnAddress) : 'us'} without undue delay and in any event not later than 14 days from the day on which you communicate your withdrawal from this contract to us. The deadline is met if you send back the goods before the period of 14 days has expired. You will have to bear the direct cost of returning the goods.</p><p>You are only liable for any diminished value of the goods resulting from the handling other than what is necessary to establish the nature, characteristics and functioning of the goods.</p>
<h2>Model withdrawal form</h2><p class="form-text">(Complete and return this form only if you wish to withdraw from the contract.)<br>– To ${who}:<br>– I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*)/for the provision of the following service (*),<br>– Ordered on (*)/received on (*),<br>– Name of consumer(s),<br>– Address of consumer(s),<br>– Signature of consumer(s) (only if this form is notified on paper),<br>– Date<br>(*) Delete as appropriate.</p>`,
    fr: `<p><a class="btn gold" href="${pre(lang)}/vertrag-widerrufen">${btn}</a></p>
<h2>Droit de rétractation</h2><p>Vous avez le droit de vous rétracter du présent contrat sans donner de motif dans un délai de quatorze jours.</p><p>Le délai de rétractation expire quatorze jours après le jour où vous-même, ou un tiers autre que le transporteur et désigné par vous, prend physiquement possession du dernier bien.</p>
<p>Pour exercer le droit de rétractation, vous devez nous notifier (${who}) votre décision de rétractation du présent contrat au moyen d’une déclaration dénuée d’ambiguïté (par exemple, lettre envoyée par la poste ou courrier électronique). Vous pouvez utiliser le modèle de formulaire de rétractation ou la fonction de rétractation de notre site (« ${btn} »), mais ce n’est pas obligatoire.</p><p>Pour que le délai de rétractation soit respecté, il suffit que vous transmettiez votre communication relative à l’exercice du droit de rétractation avant l’expiration du délai de rétractation.</p>
<h2>Effets de la rétractation</h2><p>En cas de rétractation de votre part du présent contrat, nous vous rembourserons tous les paiements reçus de vous, y compris les frais de livraison (à l’exception des frais supplémentaires découlant du fait que vous avez choisi, le cas échéant, un mode de livraison autre que le mode moins coûteux de livraison standard proposé par nous) sans retard excessif et, en tout état de cause, au plus tard quatorze jours à compter du jour où nous sommes informés de votre décision de rétractation du présent contrat. Nous procéderons au remboursement en utilisant le même moyen de paiement que celui que vous aurez utilisé pour la transaction initiale, sauf si vous convenez expressément d’un moyen différent ; en tout état de cause, ce remboursement n’occasionnera pas de frais pour vous. Nous pouvons différer le remboursement jusqu’à ce que nous ayons reçu le bien ou jusqu’à ce que vous ayez fourni une preuve d’expédition du bien, la date retenue étant celle du premier de ces faits.</p>
<p>Vous devrez renvoyer ou rendre le bien à ${c?.returnAddress ? esc(c.returnAddress) : 'nous-mêmes'} sans retard excessif et, en tout état de cause, au plus tard quatorze jours après que vous nous aurez communiqué votre décision de rétractation du présent contrat. Ce délai est réputé respecté si vous renvoyez le bien avant l’expiration du délai de quatorze jours. Vous devrez prendre en charge les frais directs de renvoi du bien.</p><p>Votre responsabilité est engagée qu’à l’égard de la dépréciation du bien résultant de manipulations autres que celles nécessaires pour établir la nature, les caractéristiques et le bon fonctionnement de ce bien.</p>
<h2>Modèle de formulaire de rétractation</h2><p class="form-text">(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat.)<br>– À l’attention de ${who} :<br>– Je/Nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de services (*) ci-dessous :<br>– Commandé le (*)/reçu le (*) :<br>– Nom du (des) consommateur(s) :<br>– Adresse du (des) consommateur(s) :<br>– Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier) :<br>– Date :<br>(*) Rayez la mention inutile.</p>`,
  }, 'widerruf', {}, true);
  return textPage(env, lang, '/widerruf', t.legal.widerruf, html);
}

// The withdrawal function: a form with a confirm button; the receipt (date and time) is shown and can be saved.
export function withdrawPage(env, lang, prefill = {}) {
  const W = {
    de: { t: 'Vertrag widerrufen', intro: 'Hier können Sie Ihren Kaufvertrag widerrufen. Geben Sie an, wer Sie sind, welche Bestellung Sie widerrufen und an welche E-Mail-Adresse wir die Eingangsbestätigung senden sollen.', name: 'Ihr Name', order: 'Bestellnummer', email: 'E-Mail-Adresse für die Bestätigung', scope: 'Was widerrufen Sie?', all: 'Die gesamte Bestellung', part: 'Nur einen Teil (bitte unten angeben)', note: 'Welche Artikel? (nur bei Teilwiderruf)', confirm: 'Widerruf bestätigen', ok: 'Ihr Widerruf ist eingegangen am', save: 'Bestätigung speichern' },
    en: { t: 'Withdraw from the contract', intro: 'Here you can withdraw from your purchase contract. Tell us who you are, which order you withdraw from and which e-mail address should receive the acknowledgement of receipt.', name: 'Your name', order: 'Order number', email: 'E-mail address for the acknowledgement', scope: 'What do you withdraw from?', all: 'The whole order', part: 'Only part of it (please specify below)', note: 'Which items? (partial withdrawal only)', confirm: 'Confirm withdrawal', ok: 'Your withdrawal was received on', save: 'Save acknowledgement' },
    fr: { t: 'Se rétracter du contrat', intro: 'Ici, vous pouvez vous rétracter de votre contrat d’achat. Indiquez qui vous êtes, de quelle commande vous vous rétractez et à quelle adresse e-mail nous devons envoyer l’accusé de réception.', name: 'Votre nom', order: 'Numéro de commande', email: 'Adresse e-mail pour l’accusé de réception', scope: 'De quoi vous rétractez-vous ?', all: 'De toute la commande', part: 'D’une partie (préciser ci-dessous)', note: 'Quels articles ? (rétractation partielle)', confirm: 'Confirmer la rétractation', ok: 'Votre rétractation a été reçue le', save: 'Enregistrer l’accusé' },
  };
  const L = W[lang] || { ...W.en, ...(LOC[lang]?.withdrawForm || {}) };
  const body = `<section class="narrow"><h1 class="display">${esc(L.t)}</h1><p>${esc(L.intro)}</p>
<form class="withdraw" data-withdraw data-ok="${esc(L.ok)}" data-save="${esc(L.save)}"><label class="field"><span>${esc(L.name)}</span><input name="name" required maxlength="120" autocomplete="name"></label>
<label class="field"><span>${esc(L.order)}</span><input name="order" required maxlength="40" value="${esc(prefill.order || '')}" placeholder="RB-261221-ABC234" autocomplete="off"></label>
<label class="field"><span>${esc(L.email)}</span><input name="email" type="email" required maxlength="160" autocomplete="email"></label>
<fieldset class="field"><legend>${esc(L.scope)}</legend><label><input type="radio" name="scope" value="all" checked> ${esc(L.all)}</label><label><input type="radio" name="scope" value="part"> ${esc(L.part)}</label></fieldset>
<label class="field"><span>${esc(L.note)}</span><textarea name="note" maxlength="600" rows="3"></textarea></label>
<button class="btn gold">${esc(L.confirm)}</button><div class="okay" data-withdraw-msg hidden></div></form></section>`;
  return page(env, lang, { path: '/vertrag-widerrufen', title: `${L.t} · Rubiy`, body, extraHead: '<meta name="robots" content="noindex">' });
}

// ---------- Terms ----------
export function agbPage(env, lang, c) {
  const t = T[lang];
  const who = oneLine(env, c);
  const html = body(lang, {
    de: `<h2>§ 1 Geltungsbereich, Anbieter</h2><p>Diese Allgemeinen Geschäftsbedingungen gelten für alle Bestellungen über rubiy.de. Vertragspartner ist ${who} („Rubiy“, „wir“).</p>
<h2>§ 2 Vertragsschluss</h2><p>Die Darstellung der Werke und Produkte ist kein bindendes Angebot, sondern eine Aufforderung zur Bestellung. Sie legen Produkte in den Warenkorb, wählen Ihr Lieferland und gehen zu PayPal. Mit dem Klick auf den Bezahl-Button bei PayPal („Jetzt bezahlen“) geben Sie ein verbindliches Angebot zum Kauf ab. Der Vertrag kommt zustande, wenn wir Ihre Zahlung annehmen und Ihnen die Bestellbestätigung mit Ihrer Bestellnummer anzeigen. Den Vertragstext speichern wir; Sie können Ihre Bestellung jederzeit über den Link auf der Bestellseite oder unter „Bestellstatus“ abrufen.</p>
<h2>§ 3 Preise und Zahlung</h2><p>Alle Preise sind Endpreise in Euro inklusive Mehrwertsteuer. Versand in Ihr EU-Land, gegebenenfalls anfallende Einfuhrabgaben und die Zahlungsgebühr sind im Preis enthalten. Die Zahlung erfolgt über PayPal mit den dort angebotenen Zahlarten.</p>
<h2>§ 4 Lieferung</h2><p>Wir liefern in alle Mitgliedstaaten der EU. Jedes Produkt wird nach Ihrer Bestellung von unseren Druckpartnern gefertigt und anschließend versandt; Fertigungs- und Versandzeiten sind auf der Produktseite und unter „Versand &amp; Zahlung“ angegeben. Produkte verschiedener Hersteller werden getrennt geliefert; dadurch entstehen Ihnen keine Mehrkosten.</p>
<h2>§ 5 Eigentumsvorbehalt</h2><p>Die Ware bleibt bis zur vollständigen Bezahlung unser Eigentum.</p>
<h2>§ 6 Widerrufsrecht</h2><p>Verbrauchern steht ein gesetzliches Widerrufsrecht zu. Einzelheiten finden Sie in der <a href="${pre(lang)}/widerruf">Widerrufsbelehrung</a>; widerrufen können Sie auch direkt über „<a href="${pre(lang)}/vertrag-widerrufen">Vertrag hier widerrufen</a>“.</p>
<h2>§ 7 Mängel</h2><p>Es gelten die gesetzlichen Mängelrechte. Bitte melden Sie Transportschäden oder Mängel mit Bestellnummer und Fotos an ${esc(contact(env, c))}; wir veranlassen dann Ersatz oder Erstattung. Bildschirme stellen Farben unterschiedlich dar; geringe Abweichungen zwischen Bildschirm und Druck sind kein Mangel, sofern sie technisch unvermeidbar sind.</p>
<h2>§ 8 NFT-Werke</h2><p>Jedes Werk wird zusätzlich und getrennt vom Druck als einzelnes NFT (1/1) auf dem Netzwerk Base verkauft; der Kauf eines Drucks enthält kein NFT. Sie kaufen das NFT mit Ihrer eigenen Wallet in ETH oder USDC zu dem auf rubiy.de genannten Preis; Zahlung und Prägung (Lazy Mint) erfolgen in einer einzigen Transaktion, deren Netzwerkgebühr Sie tragen. Der Vertrag kommt mit der Bestätigung dieser Transaktion auf Base zustande. Da das NFT sofort geliefert wird, erlischt Ihr Widerrufsrecht mit dieser Bestätigung, wenn Sie dem vorher ausdrücklich zugestimmt haben. Bei einem Weiterverkauf ist eine Creator-Gebühr von 2,5 % im Vertrag hinterlegt (ERC-2981). Das NFT berechtigt zur privaten Anzeige des Werks und zum Weiterverkauf des Tokens; Urheber- und Nutzungsrechte am Motiv werden nicht übertragen. Inhaber eines NFT, dessen Preis den auf der NFT-Seite genannten Betrag erreicht, können einmal je Werk einen kostenlosen Druck auf ungerahmter Künstlerleinwand anfordern; Leinwand und Größe empfehlen wir im Mitgliederportal, gefertigt und versandt wird er von unseren Druckpartnern Printify oder Printful. Außerhalb der EU können im Bestimmungsland Einfuhrabgaben anfallen.</p>
<h2>§ 9 Nutzungsrechte</h2><p>Mit dem Kauf erwerben Sie das Eigentum an dem gelieferten Produkt für den privaten Gebrauch. Eine Vervielfältigung oder gewerbliche Nutzung der Werke ist nicht gestattet.</p>
<h2>§ 10 Schlussbestimmungen</h2><p>Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts. Für Verbraucher gilt diese Rechtswahl nur, soweit ihnen nicht der Schutz zwingender Bestimmungen des Rechts ihres gewöhnlichen Aufenthalts entzogen wird. Vertragssprachen sind Deutsch, Englisch und Französisch.</p>`,
    en: `<h2>1 Scope, seller</h2><p>These terms apply to all orders placed on rubiy.de. Your contracting party is ${who} (“Rubiy”, “we”).</p>
<h2>2 Conclusion of the contract</h2><p>The presentation of works and products is not a binding offer but an invitation to order. You add products to the cart, choose your delivery country and continue to PayPal. By clicking the payment button at PayPal (“Pay Now”) you make a binding offer to buy. The contract is concluded when we accept your payment and show you the order confirmation with your order number. We store the contract text; you can view your order at any time via the link on the order page or under “Order status”.</p>
<h2>3 Prices and payment</h2><p>All prices are final prices in euros including VAT. Shipping to your EU country, any import charges and the payment fee are included. Payment is made via PayPal with the payment methods offered there.</p>
<h2>4 Delivery</h2><p>We deliver to all EU member states. Every product is made by our print partners after you order and then shipped; production and shipping times are shown on the product page and under “Shipping &amp; payment”. Products from different makers are delivered separately at no extra cost to you.</p>
<h2>5 Retention of title</h2><p>The goods remain our property until paid in full.</p>
<h2>6 Right of withdrawal</h2><p>Consumers have a statutory right of withdrawal. See the <a href="${pre(lang)}/widerruf">cancellation policy</a>; you can also withdraw directly via “<a href="${pre(lang)}/vertrag-widerrufen">Withdraw from the contract here</a>”.</p>
<h2>7 Defects</h2><p>The statutory warranty rights apply. Please report transport damage or defects with your order number and photos to ${esc(contact(env, c))}; we will then arrange a replacement or refund. Screens show colours differently; slight differences between screen and print are not a defect where they are technically unavoidable.</p>
<h2>8 NFT works</h2><p>Every work is also sold, separately from the print, as a single NFT (1/1) on the Base network; buying a print does not include an NFT. You buy the NFT with your own wallet in ETH or USDC at the price shown on rubiy.de; payment and minting (lazy mint) happen in a single transaction whose network fee you pay. The contract is concluded when that transaction is confirmed on Base. As the NFT is delivered immediately, your right of withdrawal ends on that confirmation if you expressly agreed to this beforehand. A 2.5% creator fee on resale is set in the contract (ERC-2981). The NFT permits private display of the work and resale of the token; copyright and usage rights to the motif are not transferred. Holders of an NFT whose price reaches the amount shown on the NFT page may request, once per work, a free print on unframed artist canvas; we recommend the canvas and the size in the member portal, and our print partners Printify or Printful make and ship it. Outside the EU, import charges may apply in the destination country.</p>
<h2>9 Rights of use</h2><p>With the purchase you acquire ownership of the product delivered for private use. Reproduction or commercial use of the works is not permitted.</p>
<h2>10 Final provisions</h2><p>German law applies, excluding the UN Convention on Contracts for the International Sale of Goods. For consumers this choice of law applies only insofar as it does not deprive them of the protection of mandatory provisions of the law of their habitual residence. The contract languages are German, English and French.</p>`,
    fr: `<h2>1 Champ d’application, vendeur</h2><p>Les présentes conditions s’appliquent à toutes les commandes passées sur rubiy.de. Votre cocontractant est ${who} (« Rubiy », « nous »).</p>
<h2>2 Conclusion du contrat</h2><p>La présentation des œuvres et produits n’est pas une offre ferme mais une invitation à commander. Vous ajoutez des produits au panier, choisissez votre pays de livraison et passez à PayPal. En cliquant sur le bouton de paiement chez PayPal (« Payer maintenant »), vous faites une offre d’achat ferme. Le contrat est conclu lorsque nous acceptons votre paiement et affichons la confirmation de commande avec votre numéro. Nous conservons le texte du contrat ; vous pouvez consulter votre commande à tout moment via le lien de la page de commande ou sous « Suivi de commande ».</p>
<h2>3 Prix et paiement</h2><p>Tous les prix sont des prix finaux en euros TVA comprise. La livraison dans votre pays de l’UE, les éventuels frais d’importation et les frais de paiement sont inclus. Le paiement s’effectue via PayPal avec les moyens qui y sont proposés.</p>
<h2>4 Livraison</h2><p>Nous livrons dans tous les États membres de l’UE. Chaque produit est fabriqué par nos partenaires d’impression après votre commande, puis expédié ; les délais de fabrication et d’expédition figurent sur la page du produit et sous « Livraison &amp; paiement ». Les produits de fabricants différents sont livrés séparément, sans frais supplémentaires.</p>
<h2>5 Réserve de propriété</h2><p>La marchandise reste notre propriété jusqu’au paiement complet.</p>
<h2>6 Droit de rétractation</h2><p>Les consommateurs disposent d’un droit de rétractation légal. Voir les <a href="${pre(lang)}/widerruf">informations sur la rétractation</a> ; vous pouvez aussi vous rétracter directement via « <a href="${pre(lang)}/vertrag-widerrufen">Se rétracter du contrat ici</a> ».</p>
<h2>7 Défauts</h2><p>Les garanties légales s’appliquent. Signalez tout dommage de transport ou défaut avec votre numéro de commande et des photos à ${esc(contact(env, c))} ; nous organiserons alors un remplacement ou un remboursement. Les écrans affichent les couleurs différemment ; de légers écarts entre l’écran et l’impression ne constituent pas un défaut lorsqu’ils sont techniquement inévitables.</p>
<h2>8 Œuvres NFT</h2><p>Chaque œuvre est en outre vendue, séparément du tirage, sous la forme d’un NFT unique (1/1) sur le réseau Base ; l’achat d’un tirage ne comprend aucun NFT. Vous achetez le NFT avec votre propre wallet, en ETH ou en USDC, au prix indiqué sur rubiy.de ; le paiement et la frappe (lazy mint) ont lieu en une seule transaction, dont les frais de réseau sont à votre charge. Le contrat est conclu à la confirmation de cette transaction sur Base. Le NFT étant livré immédiatement, votre droit de rétractation prend fin à cette confirmation si vous y avez expressément consenti au préalable. Des frais de créateur de 2,5 % à la revente sont inscrits dans le contrat (ERC-2981). Le NFT permet l’affichage privé de l’œuvre et la revente du jeton ; les droits d’auteur et d’utilisation du motif ne sont pas cédés. Le détenteur d’un NFT dont le prix atteint le montant indiqué sur la page NFT peut demander, une fois par œuvre, un tirage gratuit sur toile d’artiste sans cadre ; la toile et le format sont recommandés dans l’espace membre, et nos partenaires d’impression Printify ou Printful le réalisent et l’expédient. Hors de l’UE, des droits d’importation peuvent s’appliquer dans le pays de destination.</p>
<h2>9 Droits d’utilisation</h2><p>Par l’achat, vous acquérez la propriété du produit livré pour un usage privé. Toute reproduction ou utilisation commerciale des œuvres est interdite.</p>
<h2>10 Dispositions finales</h2><p>Le droit allemand s’applique, à l’exclusion de la Convention des Nations unies sur la vente internationale de marchandises. Pour les consommateurs, ce choix ne s’applique que dans la mesure où il ne les prive pas de la protection des dispositions impératives du droit de leur résidence habituelle. Les langues du contrat sont l’allemand, l’anglais et le français.</p>`,
  }, 'agb', {}, true);
  return textPage(env, lang, '/agb', t.legal.agb, html);
}

// ---------- Privacy ----------
export function datenschutzPage(env, lang, c) {
  const t = T[lang];
  const html = body(lang, {
    de: `<h2>1. Verantwortlicher</h2>${trader(env, c, lang, { vat: false })}
<h2>2. Besuch der Website</h2><p>Die Website wird über Cloudflare, Inc. (USA) ausgeliefert. Dabei werden technisch notwendige Verbindungsdaten (z. B. IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browser) verarbeitet, um die Seiten auszuliefern und Angriffe abzuwehren (Art. 6 Abs. 1 lit. f DSGVO). Cloudflare ist unter dem EU-US Data Privacy Framework zertifiziert. Schriften und Bilder liefern wir selbst aus; es werden keine Analyse- oder Werbedienste eingesetzt.</p>
<h2>3. Speicherung im Browser</h2><p>Ihr Warenkorb wird nur in Ihrem Browser gespeichert (localStorage), ebenso der Hinweis, dass Sie die Eröffnungsanimation schon gesehen haben (sessionStorage). Cookies setzen wir nur, wenn sie für eine von Ihnen gewünschte Funktion nötig sind: die gewählte Sprache und – nach der Anmeldung in „Mein Konto“ – Ihre Anmeldung. Diese Speicherung ist für die von Ihnen gewünschten Funktionen unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).</p>
<h2>4. Bestellung und Zahlung</h2><p>Für die Abwicklung Ihrer Bestellung verarbeiten wir Name, Lieferanschrift, E-Mail-Adresse, gegebenenfalls Telefonnummer sowie die bestellten Produkte (Art. 6 Abs. 1 lit. b DSGVO). Die Zahlung erfolgt über PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxemburg; dabei gelten zusätzlich die Datenschutzhinweise von PayPal. Beim Laden der PayPal-Schaltflächen im Warenkorb werden Daten an PayPal übertragen.</p>
<h2>5. Fertigung und Versand</h2><p>Zur Fertigung und Lieferung geben wir Name, Lieferanschrift, E-Mail-Adresse und gegebenenfalls Telefonnummer an den von Ihnen gewählten Druckdienstleister – Printify, Inc. (USA) mit dem jeweiligen Druckpartner in der EU oder im Vereinigten Königreich, oder Printful, Inc. (USA) mit seiner Fertigung in der EU – sowie an das Versandunternehmen weiter (Art. 6 Abs. 1 lit. b DSGVO). Übermittlungen in Drittländer erfolgen auf Grundlage von Standardvertragsklauseln der EU-Kommission bzw. eines Angemessenheitsbeschlusses.</p>
<h2>6. Speicherdauer</h2><p>Bestelldaten speichern wir bei Cloudflare (EU-Speicherort, sofern verfügbar) so lange, wie es für die Vertragsabwicklung und die gesetzlichen Aufbewahrungspflichten (bis zu 10 Jahre nach § 147 AO, § 257 HGB) erforderlich ist.</p>
<h2>7. NFT-Werke und Wallets</h2><p>Wenn Sie ein NFT kaufen, wird Ihre Wallet-Adresse in der öffentlichen Blockchain Base gespeichert. Diese Einträge sind für jeden einsehbar und können technisch nicht gelöscht werden. Verbinden Sie eine Wallet mit Ihrem Kundenkonto, speichern wir die Adresse zu Ihrem Konto, um Ihnen dort Ihre NFTs zu zeigen (Art. 6 Abs. 1 lit. b DSGVO). Fordern Sie den kostenlosen Leinwanddruck an, verarbeiten wir Name, Anschrift, Telefonnummer und E-Mail-Adresse für Fertigung und Versand; wir geben sie dafür an den Druckpartner Ihrer Wahl, Printify oder Printful, weiter (Art. 6 Abs. 1 lit. b DSGVO).</p>
<h2>8. Widerruf über die Website</h2><p>Nutzen Sie die Widerrufsfunktion, speichern wir Ihre Angaben (Name, Bestellnummer, E-Mail-Adresse, Zeitpunkt) zur Bearbeitung und zum Nachweis (Art. 6 Abs. 1 lit. c DSGVO).</p>
<h2>9. Chat-Assistent</h2><p>Der Chat beantwortet Fragen aus unseren eigenen Hilfetexten und Ihren Bestellstatus aus unserem System. Genügt das nicht, übermitteln wir nur den Text Ihrer Frage – ohne Name, E-Mail- oder IP-Adresse – an einen KI-Dienst (Cloudflare Workers AI, ersatzweise OpenRouter, NVIDIA oder Groq, USA), der die Antwort formuliert (Art. 6 Abs. 1 lit. b und f DSGVO). Bitte geben Sie im Chat keine persönlichen Daten ein, die für Ihre Frage nicht nötig sind.</p>
<h2>10. Ihre Rechte</h2><p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde. Schreiben Sie uns dazu an ${esc(contact(env, c))}.</p>`,
    en: `<h2>1. Controller</h2>${trader(env, c, lang, { vat: false })}
<h2>2. Visiting the website</h2><p>The website is delivered via Cloudflare, Inc. (USA). Technically necessary connection data (e.g. IP address, time, address requested, browser) is processed to deliver the pages and fend off attacks (Art. 6(1)(f) GDPR). Cloudflare is certified under the EU-US Data Privacy Framework. We serve fonts and images ourselves; no analytics or advertising services are used.</p>
<h2>3. Storage in your browser</h2><p>Your cart is stored only in your browser (localStorage), as is the note that you have already seen the opening animation (sessionStorage). We set cookies only where a function you ask for needs them: the language you chose and – after you sign in to “My account” – your sign-in. This storage is strictly necessary for functions you request (§ 25(2) no. 2 TDDDG).</p>
<h2>4. Order and payment</h2><p>To process your order we use your name, delivery address, e-mail address, phone number where given and the products ordered (Art. 6(1)(b) GDPR). Payment is handled by PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxembourg; PayPal’s privacy notice also applies. Loading the PayPal buttons in the cart transfers data to PayPal.</p>
<h2>5. Production and shipping</h2><p>To make and deliver your order we pass your name, delivery address, e-mail address and phone number where given to the print service you chose – Printify, Inc. (USA) with the print partner concerned in the EU or the United Kingdom, or Printful, Inc. (USA) with its own production in the EU – and to the carrier (Art. 6(1)(b) GDPR). Transfers to third countries are based on the EU Commission’s standard contractual clauses or an adequacy decision.</p>
<h2>6. Storage period</h2><p>We store order data at Cloudflare (EU location where available) for as long as needed to perform the contract and for statutory retention (up to 10 years under § 147 AO, § 257 HGB).</p>
<h2>7. NFT works and wallets</h2><p>When you buy an NFT, your wallet address is recorded on the public Base blockchain. These records are visible to anyone and cannot technically be erased. If you link a wallet to your customer account, we store the address with your account to show your NFTs there (Art. 6(1)(b) GDPR). If you request the free canvas print, we process your name, address, phone number and e-mail address for production and shipping; we pass them on to the print partner you chose, Printify or Printful, for this purpose (Art. 6(1)(b) GDPR).</p>
<h2>8. Withdrawal via the website</h2><p>If you use the withdrawal function, we store your details (name, order number, e-mail address, time) to process and document it (Art. 6(1)(c) GDPR).</p>
<h2>9. Chat assistant</h2><p>The chat answers from our own help texts and shows your order status from our system. Where that is not enough, we pass only the text of your question – without your name, e-mail or IP address – to an AI service (Cloudflare Workers AI, alternatively OpenRouter, NVIDIA or Groq, USA) that words the answer (Art. 6(1)(b) and (f) GDPR). Please do not enter personal data in the chat that your question does not need.</p>
<h2>10. Your rights</h2><p>You have the right of access, rectification, erasure, restriction, data portability and to object to processing based on legitimate interests, and the right to lodge a complaint with a data protection authority. Write to us at ${esc(contact(env, c))}.</p>`,
    fr: `<h2>1. Responsable du traitement</h2>${trader(env, c, lang, { vat: false })}
<h2>2. Visite du site</h2><p>Le site est diffusé via Cloudflare, Inc. (États-Unis). Des données de connexion techniquement nécessaires (p. ex. adresse IP, heure, adresse consultée, navigateur) sont traitées pour afficher les pages et repousser les attaques (art. 6, par. 1, f RGPD). Cloudflare est certifiée au titre du Data Privacy Framework UE-États-Unis. Nous hébergeons nous-mêmes polices et images ; aucun service d’analyse ou de publicité n’est utilisé.</p>
<h2>3. Stockage dans votre navigateur</h2><p>Votre panier est stocké uniquement dans votre navigateur (localStorage), de même que l’indication que vous avez déjà vu l’animation d’ouverture (sessionStorage). Nous ne déposons des cookies que si une fonction demandée par vous l’exige : la langue choisie et – après connexion à « Mon compte » – votre connexion. Ce stockage est strictement nécessaire aux fonctions que vous demandez (§ 25, al. 2, n° 2 TDDDG).</p>
<h2>4. Commande et paiement</h2><p>Pour traiter votre commande, nous utilisons vos nom, adresse de livraison, adresse e-mail, téléphone le cas échéant et les produits commandés (art. 6, par. 1, b RGPD). Le paiement est assuré par PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxembourg ; la politique de confidentialité de PayPal s’applique également. Le chargement des boutons PayPal dans le panier transmet des données à PayPal.</p>
<h2>5. Fabrication et livraison</h2><p>Pour fabriquer et livrer votre commande, nous transmettons vos nom, adresse de livraison, adresse e-mail et téléphone le cas échéant au prestataire d’impression que vous avez choisi – Printify, Inc. (États-Unis) avec le partenaire d’impression concerné dans l’UE ou au Royaume-Uni, ou Printful, Inc. (États-Unis) avec sa propre production dans l’UE – ainsi qu’au transporteur (art. 6, par. 1, b RGPD). Les transferts vers des pays tiers reposent sur les clauses contractuelles types de la Commission européenne ou une décision d’adéquation.</p>
<h2>6. Durée de conservation</h2><p>Nous conservons les données de commande chez Cloudflare (stockage dans l’UE lorsque disponible) aussi longtemps que nécessaire à l’exécution du contrat et aux obligations légales de conservation (jusqu’à 10 ans selon le § 147 AO et le § 257 HGB).</p>
<h2>7. Œuvres NFT et wallets</h2><p>Lorsque vous achetez un NFT, l’adresse de votre wallet est inscrite sur la blockchain publique Base. Ces inscriptions sont visibles par tous et ne peuvent techniquement pas être effacées. Si vous associez un wallet à votre compte client, nous enregistrons l’adresse avec votre compte afin d’y afficher vos NFT (art. 6, par. 1, point b du RGPD). Si vous demandez le tirage gratuit sur toile, nous traitons vos nom, adresse, numéro de téléphone et adresse e-mail pour la fabrication et l’expédition ; nous les transmettons à cette fin au partenaire d’impression que vous avez choisi, Printify ou Printful (art. 6, par. 1, point b du RGPD).</p>
<h2>8. Rétractation via le site</h2><p>Si vous utilisez la fonction de rétractation, nous conservons vos données (nom, numéro de commande, adresse e-mail, heure) pour la traiter et en garder la preuve (art. 6, par. 1, c RGPD).</p>
<h2>9. Assistant de discussion</h2><p>Le chat répond à partir de nos propres textes d’aide et affiche l’état de votre commande depuis notre système. Si cela ne suffit pas, nous transmettons uniquement le texte de votre question – sans nom, adresse e-mail ni adresse IP – à un service d’IA (Cloudflare Workers AI, à défaut OpenRouter, NVIDIA ou Groq, États-Unis) qui formule la réponse (art. 6, par. 1, b et f RGPD). Merci de ne pas saisir dans le chat de données personnelles inutiles à votre question.</p>
<h2>10. Vos droits</h2><p>Vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation, de portabilité et d’opposition aux traitements fondés sur l’intérêt légitime, ainsi que du droit d’introduire une réclamation auprès d’une autorité de protection des données. Écrivez-nous à ${esc(contact(env, c))}.</p>`,
  }, 'datenschutz', {}, true);
  return textPage(env, lang, '/datenschutz', t.legal.datenschutz, html);
}


// ---------- One certificate (the official licence to run the online shop) + how Rubiy works with Printify ----------
// The owner enters the certificate in /admin (Impressum form); nothing is shown that the owner has not entered.
export const HOW = {
  de: { title: 'Zulassung & Arbeitsweise', cert: 'Amtliche Zulassung für den Online-Handel', holder: 'Inhaber', type: 'Art', no: 'Nummer', by: 'Ausgestellt von', on: 'Ausgestellt am',
    how: 'Vom digitalen Original zum gedruckten Werk', lines: [
      'Rubiy ist ein Atelier für digitale Kunst. Jedes Werk entsteht als digitales Original; den Druck vertrauen wir einem Partner an.',
      'Unsere Druckpartner sind Printify und Printful; Sie wählen. Ihr Werk entsteht in einer Partnerdruckerei von Printify im Lieferland oder in dessen Nähe oder in der eigenen EU-Produktion von Printful und kommt von dort unmittelbar zu Ihnen, auf kurzem Weg und mit Sorgfalt.',
      "Die Versandkosten bestimmt nicht Rubiy: Sie folgen dem Tarif der Druckerei am Druckort, werden getrennt ausgewiesen und vom Käufer bezahlt.",
      'Bei Anliegen zu Druck oder Zustellung steht Ihnen der Kundendienst von Printify oder Printful zur Seite; Ihre Nachricht aus „Mein Konto“ leiten wir umgehend weiter.'] },
  en: { title: 'Licence & our way of working', cert: 'Official licence for online commerce', holder: 'Holder', type: 'Type', no: 'Number', by: 'Issued by', on: 'Issued on',
    how: 'From digital original to printed work', lines: [
      'Rubiy is a studio for digital art. Every work is conceived as a digital original; its printing is entrusted to a partner.',
      'Our print partners are Printify and Printful; you choose. Your work is made by a Printify partner workshop in or near the country of delivery, or by Printful’s own production in the EU, and sent to you directly from there, by the shortest route and with care.',
      "Shipping costs are not set by Rubiy: they follow the print shop’s rate at the place of printing, are shown separately and paid by the buyer.",
      'For any question about printing or delivery, the customer service of Printify or Printful is at your disposal; we pass on your message from “My account” without delay.'] },
  fr: { title: 'Agrément & notre démarche', cert: 'Autorisation officielle de commerce en ligne', holder: 'Titulaire', type: 'Nature', no: 'Numéro', by: 'Délivré par', on: 'Délivré le',
    how: 'De l’original numérique à l’œuvre imprimée', lines: [
      'Rubiy est un atelier d’art numérique. Chaque œuvre naît en original numérique ; son impression est confiée à un partenaire.',
      'Nos partenaires d’impression sont Printify et Printful ; vous choisissez. Votre œuvre est réalisée par un atelier partenaire de Printify dans le pays de livraison ou à proximité, ou par la propre production de Printful dans l’UE, puis vous est expédiée directement, par le chemin le plus court et avec soin.',
      "Les frais de port ne sont pas fixés par Rubiy : ils suivent le tarif de l’imprimeur du lieu d’impression, sont indiqués séparément et payés par l’acheteur.",
      'Pour toute question relative à l’impression ou à la livraison, le service client de Printify ou de Printful se tient à votre disposition ; nous lui transmettons sans délai votre message depuis « Mon compte ».'] },
};

const how = (lang) => HOW[lang] || { ...HOW.en, ...(LOC[lang]?.how || {}) };

export function howWeWork(lang) {
  const h = how(lang);
  return `<section class="how"><h2>${esc(h.how)}</h2><ul>${h.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>`;
}

export function certificatePage(env, lang, c) {
  const h = how(lang);
  const has = c?.certNumber && c?.operator;
  const row = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '');
  const cert = has ? `<figure class="certificate"><div class="cert-seal" aria-hidden="true">R</div><p class="eyebrow">${esc(h.cert)}</p>
<p class="cert-holder">${esc(c.operator)}</p><dl>${row(h.type, c.certTitle)}${row(h.no, c.certNumber)}${row(h.by, c.certIssuer)}${row(h.on, c.certDate)}</dl></figure>` : '';
  return textPage(env, lang, '/zertifikat', h.title, `${cert}${howWeWork(lang)}`);
}

export { siteOf, cdnOf };
