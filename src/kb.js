// Knowledge base of the Rubiy chat (customer service + advisor), built from the site's own data at build time and
// published as /kb/<lang>.json. Only public facts – no costs, margins, keys, wallets or internal notes.
import { LINES, GROUPS } from './lines.js';
import { workTitle } from './worktext.js';
import { GALLERIES } from './galleries.js';
import { COUNTRIES, T } from './i18n.js';
import { pt, fill } from './partner-text.js';
import { bt } from './brand-text.js';
import { partnerSettings } from './partner-config.js';

const span = (xs) => (xs.length ? [Math.min(...xs), Math.max(...xs)] : null);

// Facts derived from the live catalog: production days, delivery days to Germany, canvas sizes in cm.
export function facts(catalog) {
  const make = [], ship = [], sizes = [];
  for (const l of LINES) {
    const c = catalog?.lines?.[`${l.key}:${l.bp}`];
    if (!c) continue;
    if (l.wall && Number(c.handling?.value)) make.push(Number(c.handling.value));
    if (l.wall && c.delivery?.DE) ship.push(...c.delivery.DE);
    if (l.canvas) for (const v of c.variants) { const m = v.title.match(/(\d+(?:\.\d+)?)\D+?(\d+(?:\.\d+)?)/); if (m) sizes.push(Math.round(Math.max(+m[1], +m[2]) * 2.54)); }
  }
  return { make: span(make), ship: span(ship), sizes: span(sizes) };
}

const range = (r, lang) => (r ? (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`) : (T[lang]?.x?.someDays || 'a few'));

function topics(lang, f, p, mail, partner) {
  // Topic answers are written in de/en/fr; other languages read the English answer (the AI answers in their language).
  const L = (de, en, fr) => ({ de, en, fr })[lang] ?? en;
  const make = range(f.make, lang), ship = range(f.ship, lang), sizes = f.sizes ? `${f.sizes[0]}–${f.sizes[1]} cm` : '';
  return [
    { id: 'track', flow: 'track', k: ['bestellung', 'sendung', 'paket', 'tracking', 'sendungsnummer', 'verfolgen', 'bestellstatus', 'lieferstatus', 'wo ist meine bestellung', 'order', 'parcel', 'where is my order', 'status', 'commande', 'colis', 'suivi', 'livree'],
      a: L('Gern sehe ich nach! Nennen Sie mir Ihre Bestellnummer (RB-…) und die E-Mail-Adresse Ihres PayPal-Kontos – oder öffnen Sie den Link aus Ihrer Bestellbestätigung.', 'Happy to check! Tell me your order number (RB-…) and the e-mail address of your PayPal account – or open the link from your order confirmation.', 'Je regarde volontiers ! Indiquez votre numéro de commande (RB-…) et l’adresse e-mail de votre compte PayPal – ou ouvrez le lien de votre confirmation.'),
      l: [[L('Bestellstatus', 'Order status', 'Suivi de commande'), `${p}/bestellstatus`]] },
    { id: 'versand', k: ['versand', 'versandkosten', 'lieferzeit', 'lieferung', 'liefern', 'dauer', 'wann kommt', 'shipping', 'delivery', 'deliver', 'how long', 'livraison', 'delai', 'expedition'],
      a: L(`Den Versand zahlt der Käufer – genau zum Tarif der gewählten Druckerei (Printify oder Printful), ohne Aufschlag; er steht bei jedem Produkt, im Warenkorb und bei PayPal getrennt. Wir liefern in alle 27 EU-Länder. Jedes Stück wird auf Bestellung gefertigt (meist ${make} Werktage) und dann mit dem Versanddienst der Druckerei verschickt (z. B. DHL, UPS, GLS oder die Landespost) – nach Deutschland meist ${ship} Werktage.`,
        `The buyer pays shipping – at exactly the rate of the print shop you choose (Printify or Printful), with no mark-up; it is shown separately on every product, in the cart and at PayPal. We deliver to all 27 EU countries. Every piece is made to order (usually ${make} working days) and then sent with the print shop’s carrier (e.g. DHL, UPS, GLS or the national post) – to Germany usually ${ship} working days.`,
        `La livraison est à la charge de l’acheteur – exactement au tarif de l’imprimeur choisi (Printify ou Printful), sans majoration ; elle est indiquée à part sur chaque produit, dans le panier et chez PayPal. Nous livrons dans les 27 pays de l’UE. Chaque pièce est fabriquée à la commande (en général ${make} jours ouvrés) puis expédiée avec le transporteur de l’imprimeur (p. ex. DHL, UPS, GLS ou la poste nationale) – vers l’Allemagne en général ${ship} jours ouvrés.`),
      l: [[L('Versand & Zahlung', 'Shipping & payment', 'Livraison & paiement'), `${p}/versand`]] },
    { id: 'preis', k: ['preis', 'kosten', 'teuer', 'gunstig', 'inklusive', 'mwst', 'mehrwertsteuer', 'gebuhr', 'price', 'cost', 'vat', 'fee', 'prix', 'tva', 'frais', 'cher'],
      a: L('Der Preis hat zwei Teile, die getrennt angezeigt werden: den Werkpreis (inkl. Mehrwertsteuer) und den Versand in Ihr Land zum Tarif der Druckerei (inkl. Mehrwertsteuer und gegebenenfalls Zoll). Bei der Zustellung kommt nichts hinzu. Der Preis hängt vom Lieferland ab, deshalb wählen Sie es zuerst.', 'The price has two parts, shown separately: the price of the work (incl. VAT) and shipping to your country at the print shop’s rate (incl. VAT and any customs duty). Nothing is added on delivery. The price depends on the delivery country, so please choose it first.', 'Le prix comporte deux parties, indiquées séparément : le prix de l’œuvre (TVA comprise) et la livraison dans votre pays au tarif de l’imprimeur (TVA et douane éventuelle comprises). Rien ne s’ajoute à la livraison. Le prix dépend du pays de livraison, choisissez-le d’abord.') },
    { id: 'zahlung', k: ['zahlung', 'bezahlen', 'zahlen', 'paypal', 'kreditkarte', 'karte', 'visa', 'mastercard', 'lastschrift', 'sepa', 'payment', 'pay', 'card', 'paiement', 'payer', 'carte'],
      a: L('Sie bezahlen sicher über PayPal – mit PayPal-Konto oder, je nach Land, auch mit Kreditkarte oder Lastschrift über PayPal. Wir sehen keine Kartendaten.', 'You pay securely via PayPal – with a PayPal account or, depending on your country, by card or direct debit through PayPal. We never see card data.', 'Vous payez en toute sécurité via PayPal – avec un compte PayPal ou, selon le pays, par carte ou prélèvement via PayPal. Nous ne voyons jamais vos données de carte.') },
    { id: 'widerruf', k: ['widerruf', 'widerrufen', 'ruckgabe', 'zuruckgeben', 'zurucksenden', 'umtausch', 'retoure', 'geld zuruck', 'return', 'refund', 'withdraw', 'money back', 'retour', 'retractation', 'rembourse'],
      a: L('Sie haben ein 14-tägiges Widerrufsrecht ab Erhalt der Ware. Den Widerruf können Sie direkt online erklären – Sie erhalten sofort eine Eingangsbestätigung.', 'You have a 14-day right of withdrawal from receipt of the goods. You can declare it online and get an acknowledgement at once.', 'Vous disposez d’un droit de rétractation de 14 jours à compter de la réception. Vous pouvez le déclarer en ligne et recevez aussitôt un accusé de réception.'),
      l: [[L('Widerrufsbelehrung', 'Cancellation policy', 'Droit de rétractation'), `${p}/widerruf`], [L('Vertrag widerrufen', 'Withdraw from the contract', 'Se rétracter'), `${p}/vertrag-widerrufen`]] },
    { id: 'schaden', k: ['beschadigt', 'kaputt', 'defekt', 'fehler', 'falsch', 'reklamation', 'mangel', 'damaged', 'broken', 'wrong', 'defect', 'endommage', 'casse', 'defaut', 'erreur'],
      a: L(`Das tut uns leid! Schreiben Sie uns bitte mit Bestellnummer und Fotos an ${mail} – ein beschädigtes oder fehlerhaftes Stück ersetzen wir kostenlos. Ihre gesetzlichen Gewährleistungsrechte bleiben unberührt.`, `We are sorry! Please write to ${mail} with your order number and photos – we replace a damaged or faulty piece free of charge. Your statutory rights remain unaffected.`, `Nous en sommes désolés ! Écrivez-nous à ${mail} avec le numéro de commande et des photos – nous remplaçons gratuitement une pièce endommagée ou défectueuse. Vos droits légaux restent intacts.`) },
    { id: 'aendern', k: ['andern', 'anderung', 'adresse andern', 'stornieren', 'storno', 'abbrechen', 'change', 'cancel', 'modify', 'address', 'modifier', 'annuler', 'adresse'],
      a: L(`Die Fertigung beginnt gleich nach der Zahlung. Schreiben Sie uns sofort mit Bestellnummer an ${mail} – solange noch nicht gedruckt wurde, ändern oder stornieren wir gern.`, `Production starts right after payment. Write to ${mail} with your order number straight away – as long as nothing has been printed, we gladly change or cancel.`, `La fabrication commence juste après le paiement. Écrivez-nous tout de suite à ${mail} avec le numéro de commande – tant que rien n’est imprimé, nous modifions ou annulons volontiers.`) },
    { id: 'rechnung', k: ['rechnung', 'quittung', 'beleg', 'invoice', 'receipt', 'facture', 'recu'],
      a: L(`Ihre Rechnung entsteht automatisch mit der Zahlung: Sie finden sie auf Ihrer Bestellseite („Bestellstatus“ mit Bestellnummer und E-Mail-Adresse) und unter „Mein Konto“ – zum Drucken oder Speichern als PDF. Die Zahlungsbestätigung schickt Ihnen PayPal.`, `Your invoice is issued automatically with the payment: you find it on your order page (“Order status” with your order number and e-mail address) and under “My account” – to print or to save as a PDF. PayPal sends you the payment confirmation.`, `Votre facture est établie automatiquement avec le paiement : vous la trouvez sur la page de votre commande (« Suivi de commande » avec le numéro et l’adresse e-mail) et dans « Mon compte » – à imprimer ou à enregistrer en PDF. PayPal vous envoie la confirmation de paiement.`) },
    { id: 'leinwand', k: ['leinwand', 'keilrahmen', 'canvas', 'stretcher', 'toile', 'chassis', 'gemalde', 'painting', 'tableau'],
      a: L(`Unsere Leinwände: Künstlerleinwand aus 100 % Baumwolle (matt, die Oberfläche, auf der auch gemalt wird), Galerie-Leinwand auf 3,2 cm Keilrahmen, Klassik-Leinwand 1,9 cm und Leinwand im Schattenfugenrahmen – in Größen von etwa ${sizes}. Bei jedem Produkt steht die Materialangabe im Wortlaut des Herstellers.`,
        `Our canvases: artist canvas of 100% cotton (matte – the surface painters paint on), gallery canvas on a 1.25″ stretcher, classic canvas 0.75″ and framed canvas – in sizes of about ${sizes}. Each product shows the maker’s own material description.`,
        `Nos toiles : toile d’artiste 100 % coton (mate – la surface des peintres), toile galerie sur châssis de 3,2 cm, toile classique 1,9 cm et toile encadrée – d’environ ${sizes}. Chaque produit reprend la description du fabricant.`) },
    { id: 'material', k: ['material', 'papier', 'qualitat', 'druck', 'drucken', 'farbe', 'farben', 'verblassen', 'haltbar', 'material', 'paper', 'quality', 'print', 'fade', 'matiere', 'papier', 'qualite', 'impression'],
      a: L('Wir nennen Materialien genau so, wie der Hersteller sie angibt – ohne Raten. Jedes Produkt zeigt unter „Material & Verarbeitung“ den Originaltext des Herstellers, wer es fertigt und wo.', 'We state materials exactly as the maker does – no guessing. Under “Material & make” every product shows the maker’s original text, who makes it and where.', 'Nous décrivons les matériaux exactement comme le fabricant – sans supposition. Sous « Matière & fabrication », chaque produit montre le texte du fabricant, qui le fabrique et où.') },
    { id: 'unterschied', k: ['unterschied', 'poster oder leinwand', 'was ist besser', 'difference', 'canvas or poster', 'which is better', 'toile ou affiche', 'mieux'],
      a: L('Leinwand wirkt wie ein Gemälde: Gewebe auf Holzrahmen, ohne Glas, sofort aufhängbar. Ein Kunstdruck auf Papier ist leichter und günstiger; gerahmt mit Plexiglas wirkt er wie im Museum. Für das Gefühl eines echten Bildes empfehlen wir die Galerie-Leinwand.', 'Canvas looks like a painting: cloth on a wooden frame, no glass, ready to hang. A paper print is lighter and cheaper; framed behind acrylic it looks like a museum piece. For the feel of a real painting we recommend the gallery canvas.', 'La toile ressemble à un tableau : tissu sur châssis bois, sans verre, prête à accrocher. Un tirage papier est plus léger et moins cher ; encadré sous plexiglas, il a l’allure d’un musée. Pour l’effet d’un vrai tableau, nous conseillons la toile galerie.') },
    { id: 'groesse', k: ['grosse', 'format', 'masse', 'zentimeter', 'cm', 'wie gross', 'size', 'dimensions', 'how big', 'taille', 'dimension'],
      a: L('Jedes Werk zeigt nur Formate, die zu seinem Seitenverhältnis passen; bei einzelnen Größen fällt am Rand ein schmaler Streifen weg. Die Wandvorschau zeigt die echte Größe neben einem 210 cm breiten Sofa. Faustregel: Das Bild sollte etwa zwei Drittel so breit sein wie das Möbel darunter.', 'Each work only offers formats that suit its proportions; at some sizes a narrow strip at the edge is trimmed. The wall preview shows the true size next to a 210 cm sofa. Rule of thumb: the picture should be about two thirds as wide as the furniture below it.', 'Chaque œuvre ne propose que des formats adaptés à ses proportions ; pour certaines tailles, une fine bande est rognée au bord. L’aperçu mural montre la taille réelle à côté d’un canapé de 210 cm. Repère : l’image doit faire environ deux tiers de la largeur du meuble.') },
    { id: 'ki', k: ['handgemalt', 'gemalt', 'original', 'ki', 'kunstliche intelligenz', 'kunstler', 'wer malt', 'hand painted', 'ai', 'artist', 'who paints', 'peint', 'ia', 'artiste'],
      a: L('Die Werke sind digitale Originale des Rubiy-Studios, entstanden mit generativer Bildsoftware und kuratiert von uns; jede Geschichte wurde für ihr Bild geschrieben. Sie erhalten einen hochwertigen Druck, kein handgemaltes Bild.', 'The works are digital originals by the Rubiy studio, created with generative imaging software and curated by us; every story was written for its picture. You receive a high-quality print, not a hand-painted picture.', 'Les œuvres sont des originaux numériques de l’atelier Rubiy, créés avec un logiciel d’image génératif et sélectionnés par nous ; chaque histoire a été écrite pour son image. Vous recevez une impression de qualité, pas une peinture à la main.'),
      l: [[L('Über Rubiy', 'About', 'À propos'), `${p}/ueber`]] },
    { id: 'nft-certificate', k: ['zertifikat nft', 'eigentumszertifikat', 'zertifikat prufen', 'echtheit', 'certificate', 'ownership', 'authenticity', 'verify', 'certificat', 'authenticite', 'sertifikat', 'keaslian', 'kepemilikan', 'master', 'download'],
      a: L('Wer ein NFT von rubiy.de besitzt, findet unter „Mein Konto“ ein Eigentumszertifikat und ein NFT-Zertifikat zum Drucken, den Master ohne Wasserzeichen in höchster Auflösung und die Rechnung. Jedes Zertifikat trägt eine Nummer und einen QR-Code; auf der Prüfseite sieht jeder, ob es echt ist und ob die Wallet das NFT noch besitzt.', 'Owners of a rubiy.de NFT find a certificate of ownership and an NFT certificate to print, the master without the watermark in the highest resolution, and the invoice under "My account". Every certificate has a number and a QR code; on the check page anyone can see whether it is genuine and whether the wallet still owns the NFT.', 'Les propriétaires d’un NFT rubiy.de trouvent dans « Mon compte » un certificat de propriété et un certificat NFT à imprimer, le master sans filigrane en très haute résolution et la facture. Chaque certificat porte un numéro et un QR code ; sur la page de vérification, chacun voit s’il est authentique et si le wallet possède toujours le NFT.'),
      l: [[L('Zertifikat prüfen', 'Check a certificate', 'Vérifier un certificat'), `${p}/pruefen`], [L('Mein Konto', 'My account', 'Mon compte'), `${p}/konto`]] },
    { id: 'nft', k: ['nft', 'blockchain', 'base', 'krypto', 'token', 'digital', 'crypto', 'numerique', '1/1'],
      a: L('Jedes Werk gibt es zusätzlich als einzelnes NFT (1/1) auf Base, getrennt vom Druck verkauft. Preis und Vorteile stehen auf der NFT-Seite des Werks; bezahlt wird mit ETH oder USDC direkt aus Ihrer Wallet, die Netzwerkgebühr trägt der Käufer.', 'Every work is also available as a single NFT (1/1) on Base, sold separately from the print. Its price and benefits are on the work’s NFT page; you pay in ETH or USDC straight from your wallet, and the buyer pays the network fee.', 'Chaque œuvre existe aussi sous la forme d’un NFT unique (1/1) sur Base, vendu séparément du tirage. Son prix et ses avantages figurent sur la page NFT de l’œuvre ; vous payez en ETH ou en USDC directement depuis votre wallet, les frais de réseau étant à la charge de l’acheteur.'),
      l: [[L('NFT-Werke kaufen', 'NFT works for sale', 'Œuvres NFT à vendre'), `${p}/nft`]] },
    { id: 'wallet', k: ['wallet', 'metamask', 'coinbase', 'gas', 'netzwerkgebuhr', 'portefeuille', 'usdc', 'eth'],
      a: L('So kaufen Sie ein NFT: rubiy.de im Browser Ihrer Wallet-App öffnen (z. B. MetaMask oder Coinbase Wallet), das Werk auf der NFT-Seite wählen und mit ETH oder USDC bezahlen. Zahlung und Prägung erfolgen in einer Transaktion auf Base; die Netzwerkgebühr beträgt meist wenige Cent.', 'To buy an NFT: open rubiy.de in your wallet app’s browser (e.g. MetaMask or Coinbase Wallet), choose the work on the NFT page and pay in ETH or USDC. Payment and minting happen in one transaction on Base; the network fee is usually a few cents.', 'Pour acheter un NFT : ouvrez rubiy.de dans le navigateur de votre application wallet (p. ex. MetaMask ou Coinbase Wallet), choisissez l’œuvre sur la page NFT et payez en ETH ou en USDC. Le paiement et la frappe ont lieu en une seule transaction sur Base ; les frais de réseau sont souvent de quelques centimes.') },
    { id: 'kontakt', k: ['kontakt', 'email', 'e-mail', 'mail', 'telefon', 'anrufen', 'mensch', 'mitarbeiter', 'support', 'contact', 'phone', 'human', 'humain', 'telephone'],
      a: L(`Sie erreichen uns per E-Mail an ${mail}. Nennen Sie bei Fragen zu einer Bestellung bitte die Bestellnummer.`, `You can reach us by e-mail at ${mail}. For questions about an order, please include the order number.`, `Vous pouvez nous écrire à ${mail}. Pour une commande, indiquez le numéro de commande.`),
      l: [[L('Impressum', 'Legal notice', 'Mentions légales'), `${p}/impressum`]] },
    { id: 'laender', k: ['lander', 'land', 'ausland', 'schweiz', 'osterreich', 'usa', 'england', 'countries', 'country', 'abroad', 'switzerland', 'uk', 'pays', 'suisse', 'etranger'],
      a: L(`Wir liefern in alle 27 EU-Länder, z. B. ${COUNTRIES.DE.de}, ${COUNTRIES.AT.de}, ${COUNTRIES.FR.de} und ${COUNTRIES.IT.de}. Außerhalb der EU (z. B. Schweiz, Vereinigtes Königreich, USA) liefern wir derzeit nicht.`, 'We deliver to all 27 EU countries. Outside the EU (e.g. Switzerland, the UK or the USA) we do not deliver at the moment.', 'Nous livrons dans les 27 pays de l’UE. Hors UE (p. ex. Suisse, Royaume-Uni, États-Unis), nous ne livrons pas pour le moment.') },
    { id: 'zoll', k: ['zoll', 'einfuhr', 'einfuhrabgaben', 'customs', 'import', 'duty', 'douane', 'droits'],
      a: L('Zoll und Einfuhrabgaben sind bereits im Preis enthalten – bei der Zustellung zahlen Sie nichts.', 'Customs and import charges are already included – you pay nothing on delivery.', 'Les droits de douane sont déjà inclus – vous ne payez rien à la livraison.') },
    { id: 'pakete', k: ['mehrere pakete', 'teillieferung', 'getrennt', 'nicht alles', 'separate', 'several parcels', 'plusieurs colis', 'separement'],
      a: L('Verschiedene Produkte fertigen unterschiedliche Werkstätten – sie kommen dann in getrennten Paketen. Jedes Paket erscheint mit eigener Sendungsnummer in Ihrer Bestellung.', 'Different products are made by different workshops and may arrive in separate parcels. Each parcel appears with its own tracking number in your order.', 'Des produits différents sont fabriqués par des ateliers différents et peuvent arriver en colis séparés. Chaque colis apparaît avec son numéro de suivi dans votre commande.') },
    { id: 'rabatt', k: ['rabatt', 'gutschein', 'gutscheincode', 'angebot', 'sale', 'discount', 'coupon', 'voucher', 'promo', 'reduction', 'code promo'],
      a: L('Gutscheincodes gibt es derzeit nicht. Dafür sind die Preise klar: Den Versand berechnen wir ohne Aufschlag, Mehrwertsteuer und Zoll sind enthalten.', 'There are no discount codes at the moment. Instead, prices are clear: we charge shipping with no mark-up, and VAT and customs are included.', 'Pas de codes promo pour le moment. En revanche, les prix sont clairs : la livraison est facturée sans majoration, TVA et douane comprises.') },
    { id: 'geschenk', k: ['geschenk', 'verschenken', 'andere adresse', 'lieferadresse', 'gift', 'present', 'other address', 'cadeau', 'offrir'],
      a: L('Als Geschenk: Wählen Sie bei PayPal einfach die Lieferadresse der beschenkten Person in der EU. Eine Geschenkverpackung bieten wir nicht an.', 'As a gift: simply choose the recipient’s delivery address in the EU at PayPal. We do not offer gift wrapping.', 'En cadeau : choisissez simplement chez PayPal l’adresse du destinataire dans l’UE. Nous ne proposons pas d’emballage cadeau.') },
    { id: 'rechte', k: ['rechte', 'lizenz', 'kommerziell', 'urheberrecht', 'nutzungsrechte', 'license', 'copyright', 'commercial', 'licence', 'droits'],
      a: L('Mit einem Druck erwerben Sie das gedruckte Stück, mit einem NFT den Token des Werks. Urheber- und Nutzungsrechte am Motiv (z. B. für Werbung oder Weiterverkauf von Drucken) sind in keinem Fall enthalten.', 'A print gives you the printed piece, an NFT gives you the work’s token. Copyright and usage rights to the motif (e.g. for advertising or reselling prints) are never included.', 'Un tirage vous donne la pièce imprimée, un NFT le jeton de l’œuvre. Les droits d’auteur et d’utilisation du motif (publicité, revente de tirages) ne sont jamais inclus.'),
      l: [[L('AGB', 'Terms', 'CGV'), `${p}/agb`]] },
    { id: 'datenschutz', k: ['datenschutz', 'daten', 'cookies', 'privatsphare', 'privacy', 'data', 'confidentialite', 'donnees'],
      a: L('Wir speichern nur, was für Ihre Bestellung nötig ist, und setzen keine Werbe-Cookies. Details stehen in der Datenschutzerklärung.', 'We only store what your order needs and use no advertising cookies. Details are in the privacy policy.', 'Nous ne conservons que ce qu’exige votre commande, sans cookies publicitaires. Détails dans la politique de confidentialité.'),
      l: [[L('Datenschutz', 'Privacy', 'Confidentialité'), `${p}/datenschutz`]] },
    { id: 'hallen', k: ['hallen', 'halle', 'galerie', 'stil', 'stile', 'kategorie', 'kunstrichtung', 'gallery', 'halls', 'style', 'salles', 'salle', 'galerie'],
      a: L(`Rubiy hat zehn Hallen: ${GALLERIES.map((g) => `${g.hall} ${g.name.de}`).join(', ')}. Jede Halle hat ihren eigenen Stil und ihre eigenen Geschichten.`, `Rubiy has ten halls: ${GALLERIES.map((g) => `${g.hall} ${g.name.en}`).join(', ')}. Each hall has its own style and stories.`, `Rubiy compte dix salles : ${GALLERIES.map((g) => `${g.hall} ${g.name.fr}`).join(', ')}. Chacune a son style et ses histoires.`),
      l: [[L('Die Hallen', 'The halls', 'Les salles'), `${p}/#hallen`]] },
    { id: 'aufhaengen', k: ['aufhangen', 'aufhangung', 'montage', 'nagel', 'haken', 'hang', 'hanging', 'mount', 'accrocher', 'fixation'],
      a: L('Galerie-, Klassik- und gerahmte Leinwand kommen mit montierter Aufhängung. Die Baumwoll-Künstlerleinwand wird laut Hersteller ohne Aufhängematerial geliefert; gerahmte Kunstdrucke haben Aufhänger am Rahmen.', 'Gallery, classic and framed canvases arrive with hanging hardware fitted. According to the maker, the cotton artist canvas comes without hanging material; framed prints have hangers on the frame.', 'Les toiles galerie, classique et encadrée arrivent avec leur système d’accroche. Selon le fabricant, la toile d’artiste en coton est livrée sans fixation ; les tirages encadrés ont des attaches au cadre.') },
    { id: 'pflege', k: ['reinigen', 'pflege', 'staub', 'putzen', 'sonne', 'clean', 'care', 'dust', 'nettoyer', 'entretien', 'poussiere'],
      a: L('Abstauben mit einem weichen, trockenen Tuch genügt. Bitte keine Flüssigkeiten verwenden und dauerhafte direkte Sonne vermeiden.', 'Dusting with a soft dry cloth is enough. Please avoid liquids and constant direct sunlight.', 'Un chiffon doux et sec suffit. Évitez les liquides et le soleil direct permanent.') },
    { id: 'bestellen', k: ['bestellen', 'kaufen', 'wie bestelle', 'how to order', 'buy', 'purchase', 'commander', 'acheter'],
      a: L('So einfach: Werk öffnen → Lieferland, Produkt und Größe wählen → in den Warenkorb → mit PayPal bezahlen. Danach geht Ihr Stück sofort in die Fertigung.', 'Simple: open a work → choose delivery country, product and size → add to cart → pay with PayPal. Your piece then goes straight into production.', 'Simple : ouvrez une œuvre → pays de livraison, produit et taille → panier → paiement PayPal. Votre pièce part aussitôt en fabrication.') },
    { id: 'partner', k: ['partner', 'partnerprogramm', 'affiliate', 'afiliasi', 'mitra', 'komisi', 'provision', 'provisionen', 'commission', 'commissions', 'mitverdienen', 'reseller', 'partenaire', 'partenaires', 'afiliado', 'comision', 'parceiro', 'comissao'],
      a: fill(pt(lang).kb, { r: new Intl.NumberFormat(T[lang]?.htmlLang || 'en', { style: 'percent', maximumFractionDigits: 1 }).format(partner.affiliate.rate) }),
      l: [[pt(lang).title, `${p}/partner`]] },
    ...(partner.shop.open ? [{ id: 'white-label', k: ['white label', 'whitelabel', 'white-label', 'marque blanche', 'marca blanca', 'marca propria', 'eigene marke', 'eigener shop', 'own brand', 'own shop', 'merek sendiri', 'toko sendiri', 'dropshipping'],
      a: fill(bt(lang).a.none[1], { s: new Intl.NumberFormat(T[lang]?.htmlLang || 'en', { style: 'percent', maximumFractionDigits: 1 }).format(Math.max(...Object.values(partner.shop.packages).map((x) => x.share))) }),
      l: [[bt(lang).title, `${p}/partner/white-label`]] }] : []),
    { id: 'beratung', flow: 'advise', k: ['beratung', 'beraten', 'empfehlung', 'empfehlen', 'welches bild', 'was passt', 'unsicher', 'hilfe beim', 'advice', 'recommend', 'which picture', 'help me choose', 'conseil', 'conseiller', 'quelle oeuvre'],
      a: L('Sehr gern helfe ich bei der Auswahl – vier kurze Fragen.', 'I’d love to help you choose – four quick questions.', 'Avec plaisir – quatre petites questions.') },
  ];
}

// The whole knowledge base for one language. `data` = { catalog, index, contact, site }.
// Print only (owner, 30 Dec 2026): the helper no longer offers NFTs; owners of sold ones keep the certificate topic.
function forShop(list, lang, p, print) {
  if (!print) return list;
  const L = (de, en, fr) => ({ de, en, fr })[lang] ?? en;
  return list.filter((x) => x.id !== 'wallet').map((x) => (x.id !== 'nft' ? x : { ...x,
    a: L('Rubiy verkauft keine neuen NFTs mehr: Alle Werke gibt es als Drucke. Wer bereits ein NFT von rubiy.de besitzt, findet es weiterhin unter „Mein Konto“.', 'Rubiy no longer sells new NFTs: every work is available as a print. If you already own a rubiy.de NFT, you still find it under “My account”.', 'Rubiy ne vend plus de nouveaux NFT : toutes les œuvres existent en tirage. Si vous possédez déjà un NFT rubiy.de, il reste visible dans « Mon compte ».'),
    l: [[L('Alle Werke', 'All works', 'Toutes les œuvres'), `${p}/werke`]] }));
}

export function buildKB(lang, data) {
  const p = lang === 'de' ? '' : `/${lang}`;
  const f = facts(data.catalog);
  const mail = data.contact || 'support@rubiy.de';
  const works = (data.index?.works || []).map((w) => ({ id: w.id, t: workTitle(w, lang) || w.id, g: w.gallery, o: w.orient, s: w.subject || '' }));
  return {
    lang, contact: mail, facts: f,
    topics: forShop(topics(lang, f, p, mail, data.partner || partnerSettings()), lang, p, data.print),
    galleries: GALLERIES.map((g) => ({ slug: g.slug, hall: g.hall, name: g.name[lang], line: g.line[lang], color: g.color })),
    lines: LINES.map((l) => ({ key: l.key, group: l.group, groupName: GROUPS[l.group][lang], name: l.name[lang], wall: Boolean(l.wall), canvas: Boolean(l.canvas), framed: Boolean(l.framed) })),
    works,
  };
}

// Advisor: moods → halls, and which product lines fit a budget and a use.
export const MOODS = {
  classic: ['alte-meister', 'legenden', 'portraets'], light: ['impressionen', 'landschaften'], modern: ['moderne', 'abstraktion'],
  calm: ['landschaften', 'stillleben'], fun: ['heiterkeit'], dream: ['traumwelten'],
};
export const BUDGET_LINES = {
  low: ['poster', 'leinwand-baumwolle'], mid: ['leinwand-klassik', 'poster-rahmen', 'leinwand-baumwolle'],
  high: ['leinwand-galerie', 'leinwand-rahmen', 'acryl'], any: ['leinwand-galerie', 'leinwand-rahmen', 'poster-rahmen'],
};
