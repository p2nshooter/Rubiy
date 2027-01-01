// Interface texts of rubiy.de in German (default), English and French; the other languages are filled in at the end of
// this file from the hand-written files in src/locales/ (English where a key is missing).
import { LANGS, EXTRA, META, fill } from './langs.js';
import { LOC, merge } from './locales/index.js';
import { CHAT } from './chatui.js';

export { LANGS };

export const T = {
  de: {
    htmlLang: 'de', tagline: 'Galerie & Kunsthandel', title: 'Rubiy – Online-Galerie für Kunstdrucke auf Künstlerleinwand',
    description: "Rubiy ist eine Online-Galerie: zehn Hallen, Hunderte Werke mit eigener Geschichte – gedruckt auf Künstlerleinwand, Papier und mehr, geliefert in die ganze EU.",
    nav: { galleries: 'Hallen', works: 'Werke', about: 'Über Rubiy', cart: 'Warenkorb' },
    skip: 'Überspringen', enter: 'Galerie betreten',
    heroKicker: 'Online-Galerie · seit 2026', heroTitle: 'Kunst, die eine Geschichte erzählt.',
    heroText: 'Zehn Hallen, Hunderte Werke – jedes mit seiner eigenen Erzählung. Als Leinwand, Kunstdruck oder Begleiter für jeden Tag, gefertigt auf Bestellung und geliefert bis an Ihre Wand.',
    heroCta: 'Die Hallen entdecken', heroCta2: 'Werk des Tages',
    tallyKicker: 'Die Sammlung', tallyWorks: 'Werke in der Galerie', tallyHalls: 'Hallen', tallyToday: 'heute neu', hallsTitle: 'Die zehn Hallen', hallsText: 'Von den Alten Meistern bis zu den Traumwelten – wandeln Sie durch die Räume der Rubiy-Galerie.',
    hall: 'Halle', works: 'Werke', newTitle: 'Neu im Atelier', allWorks: 'Alle Werke',
    howTitle: 'Vom Bild zu Ihrer Wand',
    how: [
      ['Werk wählen', 'Jedes Werk hat eine eigene Geschichte. Lesen Sie sie – und finden Sie das Bild, das zu Ihnen spricht.'],
      ['Format wählen', 'Künstlerleinwand, Galerie-Keilrahmen, gerahmter Kunstdruck, Poster oder ein Begleiter für jeden Tag. Die Wandvorschau zeigt die echte Größe.'],
      ['Gefertigt für Sie', 'Unsere Druckpartner fertigen Ihr Stück einzeln auf Bestellung – die Materialien nennen wir genau so, wie der Hersteller sie angibt.'],
    ],
    promiseTitle: "Klare Preise.",
    promise: ["Versand zum Originaltarif der Druckerei, getrennt ausgewiesen","Mehrwertsteuer & Zoll inklusive","Sichere Zahlung mit PayPal","Materialangaben direkt vom Hersteller"],
    story: 'Die Geschichte', fromGallery: 'aus der Halle', format: { P: 'Hochformat', L: 'Querformat', S: 'Quadrat' },
    configure: 'Ihr Exemplar', chooseProduct: 'Produkt', chooseVariant: 'Größe & Ausführung', price: 'Preis',
    priceNote: "Gesamtpreis inkl. MwSt. und Zoll", addToCart: 'In den Warenkorb', added: 'Im Warenkorb ✓',
    country: 'Lieferland', qty: 'Menge', from: 'ab',
    material: 'Material & Verarbeitung', makerText: 'Herstellerangabe (Originaltext)', madeBy: 'Gefertigt von', in: 'in',
    production: 'Fertigung', productionDays: (d) => `ca. ${d} Werktage Fertigung, danach Versand`,
    preview: 'So wirkt es an Ihrer Wand', previewNote: 'Maßstabsgetreue Vorschau: das Sofa ist 210 cm breit.', previewGoods: 'Vorschau (schematisch)',
    wall: 'Wandfarbe', furniture: 'Möbel', sofa: 'Sofa', sideboard: 'Sideboard', bed: 'Bett',
    notOffered: 'Für dieses Lieferland ist dieses Werk derzeit nicht bestellbar.', soon: 'Die Preise werden gerade berechnet – bitte schauen Sie in Kürze wieder vorbei.',
    cartTitle: 'Warenkorb', cartEmpty: 'Ihr Warenkorb ist leer.', remove: 'Entfernen', total: 'Gesamt', checkout: 'Bezahlen mit PayPal',
    checkoutNote: 'Nach der Zahlung geben wir Ihre Bestellung sofort in die Fertigung. Mit dem Kauf akzeptieren Sie unsere AGB; Informationen zum Widerrufsrecht finden Sie in der Widerrufsbelehrung.',
    payOff: 'Die Kasse ist in dieser Vorschau ausgeschaltet.', payError: 'Die Zahlung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.',
    countryError: 'Wir liefern derzeit nur innerhalb der EU.',
    orderTitle: 'Ihre Bestellung', orderNumber: 'Bestellnummer', status: 'Status', thanks: 'Vielen Dank! Ihre Zahlung ist eingegangen.',
    statuses: { created: 'Warten auf Zahlung', payment_pending: 'Zahlung wird geprüft', paid: 'Bezahlt', submitting: 'Wird an die Fertigung übergeben', submitted: 'In Vorbereitung', in_production: 'In Fertigung', shipped: 'Versendet', delivered: 'Zugestellt', refunded: 'Erstattet', cancelled: 'Storniert', payment_failed: 'Zahlung fehlgeschlagen' },
    tracking: 'Sendungsverfolgung', keepLink: 'Bewahren Sie diesen Link auf – er führt jederzeit zu Ihrer Bestellung.',
    carrier: 'Versanddienst', copy: 'Kopieren', trackParcel: 'Sendung verfolgen', etaLabel: 'Voraussichtliche Zustellung',
    trackSoon: 'Sobald Ihr Paket unterwegs ist, erscheinen hier Versanddienst und Sendungsnummer.', withdrawLink: 'Vertrag widerrufen',
    chatOpen: 'Kundenservice-Chat öffnen', chatFab: 'Fragen?',
    ui: { pf: {"art": ["Warum diese Leinwand ihren Preis hat", "Ein eigenes Werk. Es entstand im Rubiy-Studio und hängt in einer der zehn Hallen von Rubiy. Es ist kein Bild aus einer Bilddatenbank.", "Für Sie einzeln gefertigt. Es gibt keinen Stapel fertiger Kopien: Ihre Leinwand wird erst nach Ihrer Bestellung gedruckt.", "Stoff und Holz statt Papier. Das Werk wird mit haltbaren Farben auf Leinwand gedruckt und auf einen Holzrahmen gespannt.", "Für sein Format vorbereitet. Jede Größe hat eine eigene Druckdatei, damit Licht, Tiefe und feine Details auch an einer großen Wand tragen.", "Sie bezahlen das Kunstwerk, nicht nur den Stoff: die Idee, die Komposition, die Farben und die Geschichte dahinter."], "noFrame": "Diese Größe ({m}) wird ohne Außenrahmen verkauft. Leinwände mit Holzrahmen gibt es bis {s}; größere Leinwände kommen fertig aufgespannt auf einem Keilrahmen aus Holz.", "title": "Ihre Druckerei", "printifyLine": "Partnerdruckereien in ganz Europa", "printfulLine": "Eigene Produktion von Printful in der EU", "note": "Jeder Preis deckt Druck, Material und Versand der gewählten Druckerei. Was darüber liegt, ist die Wertschätzung für ein Original von Rubiy – ein Werk, das Sie auf keiner anderen Seite finden. Die beiden Druckereien arbeiten mit unterschiedlichen Materialien und Kosten, darum unterscheiden sich ihre Preise.", "homeTitle": "Zwei Druckereien, ein Original", "homeText": "Wählen Sie, wer Ihr Werk fertigt: das europäische Partnernetz von Printify oder die eigene EU-Produktion von Printful. Ihre Wahl gilt für jedes Werk – und lässt sich bei jedem Produkt ändern.", "chosen": "Gewählt", "choose": "Wählen", "previewMock": "Vorschau dieses Werks auf dem gewählten Produkt – Farben am Bildschirm können leicht abweichen.", "previewSimilar": "Vorschau auf einem ähnlichen Produkt – der Schnitt dieser Druckerei kann leicht abweichen.", "byPrintful": "Angabe von Printful", "madeIn": "in seinen Werkstätten in der EU", "none": "Für dieses Werk bietet diese Druckerei noch kein Produkt an."}, itemPrice: "Werk {p}", shipTo: "Versand nach {c} {p}", shipToShort: "Versand nach {c}", products: "Werke", shipping: "Versand", byPrintify: "Angabe von Printify", shipWho: "Den Versand zahlt der Käufer – zum Originaltarif der Printify-Druckerei, ohne Aufschlag. Die Druckerei verschickt mit ihrem Versanddienst (z. B. DHL, UPS, GLS oder die Landespost); die Sendungsnummer erscheint bei Ihrer Bestellung.",
      from: 'ab', added: 'Im Warenkorb ✓', toCart: 'Zum Warenkorb', material: 'Material & Verarbeitung', makerText: 'Herstellerangabe (Originaltext)',
      madeBy: 'Gefertigt von', in: 'in', makeDays: 'Fertigung ca. {d} Werktage', shipDays: 'Versand ca. {a}–{b} Werktage', deliveryTo: 'Lieferung nach {c}',
      previewGoods: 'Vorschau (schematisch)', previewNote: 'Maßstabsgetreue Vorschau: das Sofa ist 210 cm breit.', remove: 'Entfernen', total: 'Gesamt',
      cartEmpty: 'Ihr Warenkorb ist leer.', unavailable: 'In dieses Land derzeit nicht lieferbar – bitte entfernen.', payError: 'Die Zahlung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.',
      countryError: 'Wir liefern nur innerhalb der EU.', loading: 'Einen Moment …', copied: 'Kopiert ✓', 
      notFound: 'Keine Bestellung gefunden. Bitte Nummer und E-Mail prüfen.', error: 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.', qty: 'Menge', size: 'Größe', perPiece: 'je Stück',
    },
    lookupTitle: 'Bestellstatus', lookupText: 'Bestellnummer und die E-Mail-Adresse Ihres PayPal-Kontos eingeben.', email: 'E-Mail-Adresse', find: 'Bestellung finden', notFound: 'Keine Bestellung gefunden.',
    
    aboutTitle: 'Über Rubiy',
    footer: 'Rubiy ist eine Online-Galerie und ein Kunsthandel. Alle Werke sind Originale des Rubiy-Studios.',
    legal: { impressum: 'Impressum', agb: 'AGB', datenschutz: 'Datenschutz', widerruf: 'Widerrufsbelehrung', versand: 'Versand & Zahlung', status: 'Bestellstatus' },
    back: 'Zurück', notFoundPage: 'Diese Seite gibt es nicht – vielleicht hängt das Bild in einer anderen Halle.', home: 'Zur Startseite',
  },
  en: {
    htmlLang: 'en', tagline: 'Gallery & art dealer', title: 'Rubiy – online gallery for prints on artist canvas',
    description: "Rubiy is an online gallery: ten halls, hundreds of works, each with its own story – printed on artist canvas, paper and more, delivered across the EU.",
    nav: { galleries: 'Halls', works: 'Works', about: 'About', cart: 'Cart' },
    skip: 'Skip', enter: 'Enter the gallery',
    heroKicker: 'Online gallery · since 2026', heroTitle: 'Art that tells a story.',
    heroText: 'Ten halls, hundreds of works – each with a story of its own. As a canvas, an art print or an everyday companion, made to order and delivered to your wall.',
    heroCta: 'Explore the halls', heroCta2: 'Work of the day',
    tallyKicker: 'The collection', tallyWorks: 'works in the gallery', tallyHalls: 'halls', tallyToday: 'new today', hallsTitle: 'The ten halls', hallsText: 'From the Old Masters to the Dream Worlds – stroll through the rooms of the Rubiy gallery.',
    hall: 'Hall', works: 'works', newTitle: 'New in the studio', allWorks: 'All works',
    howTitle: 'From picture to your wall',
    how: [
      ['Choose a work', 'Every work has its own story. Read it – and find the picture that speaks to you.'],
      ['Choose a format', 'Artist canvas, gallery stretcher, framed print, poster or an everyday companion. The wall preview shows the true size.'],
      ['Made for you', 'Our print partners make your piece to order – we name the materials exactly as the maker states them.'],
    ],
    promiseTitle: "Clear prices.",
    promise: ["Shipping at the print shop’s own rate, shown separately","VAT & customs included","Secure payment with PayPal","Material details straight from the maker"],
    story: 'The story', fromGallery: 'from the hall', format: { P: 'Portrait', L: 'Landscape', S: 'Square' },
    configure: 'Your piece', chooseProduct: 'Product', chooseVariant: 'Size & finish', price: 'Price',
    priceNote: "Total incl. VAT and customs", addToCart: 'Add to cart', added: 'In your cart ✓',
    country: 'Ship to', qty: 'Quantity', from: 'from',
    material: 'Material & make', makerText: 'Maker’s description (original text)', madeBy: 'Made by', in: 'in',
    production: 'Production', productionDays: (d) => `about ${d} working days to make, then shipping`,
    preview: 'How it looks on your wall', previewNote: 'True-to-scale preview: the sofa is 210 cm wide.', previewGoods: 'Preview (schematic)',
    wall: 'Wall colour', furniture: 'Furniture', sofa: 'Sofa', sideboard: 'Sideboard', bed: 'Bed',
    notOffered: 'This work cannot be ordered to this country at the moment.', soon: 'Prices are being calculated – please check back shortly.',
    cartTitle: 'Cart', cartEmpty: 'Your cart is empty.', remove: 'Remove', total: 'Total', checkout: 'Pay with PayPal',
    checkoutNote: 'After payment your order goes straight into production. By buying you accept our terms; see the cancellation policy for your right of withdrawal.',
    payOff: 'Checkout is switched off in this preview.', payError: 'The payment could not be completed. Please try again.',
    countryError: 'We currently deliver within the EU only.',
    orderTitle: 'Your order', orderNumber: 'Order number', status: 'Status', thanks: 'Thank you! Your payment has been received.',
    statuses: { created: 'Awaiting payment', payment_pending: 'Payment being checked', paid: 'Paid', submitting: 'Handing over to production', submitted: 'Being prepared', in_production: 'In production', shipped: 'Shipped', delivered: 'Delivered', refunded: 'Refunded', cancelled: 'Cancelled', payment_failed: 'Payment failed' },
    tracking: 'Tracking', keepLink: 'Keep this link – it always leads to your order.',
    carrier: 'Carrier', copy: 'Copy', trackParcel: 'Track parcel', etaLabel: 'Estimated delivery',
    trackSoon: 'As soon as your parcel is on its way, the carrier and tracking number appear here.', withdrawLink: 'Withdraw from the contract',
    chatOpen: 'Open customer service chat', chatFab: 'Questions?',
    ui: { pf: {"art": ["Why this canvas has its price", "An original work. It was created in the Rubiy studio and hangs in one of the ten halls of Rubiy. It is not a stock picture.", "Made for you, one at a time. There is no pile of finished copies: your canvas is printed only after you order it.", "Cloth and wood, not paper. The work is printed on canvas with colours made to last and stretched over a wooden frame.", "Prepared for its size. Every format has its own print file, so light, depth and fine detail hold even on a large wall.", "You pay for the work of art, not only for the cloth: its idea, its composition, its colours and the story behind it."], "noFrame": "This size ({m}) is sold without an outer frame. Wood-framed canvases are available up to {s}; larger canvases come ready stretched over wooden bars.", "title": "Your print shop", "printifyLine": "Partner print shops across Europe", "printfulLine": "Printful’s own production in the EU", "note": "Every price covers the printing, materials and shipping of the print shop you choose. What lies above that is the appreciation of an original from Rubiy – a work you will find on no other site. The two print shops use different materials and have different costs, so their prices differ.", "homeTitle": "Two print shops, one original", "homeText": "Choose who makes your piece: Printify’s European partner network or Printful’s own EU production. Your choice applies to every work – and you can change it on any product.", "chosen": "Chosen", "choose": "Choose", "previewMock": "Preview of this work on the product you chose – colours on screen may differ slightly.", "previewSimilar": "Preview on a similar product – this print shop’s cut may differ slightly.", "byPrintful": "Printful’s estimate", "madeIn": "in its EU facilities", "none": "This print shop has no product for this work yet."}, itemPrice: "Work {p}", shipTo: "Shipping to {c} {p}", shipToShort: "Shipping to {c}", products: "Works", shipping: "shipping", byPrintify: "Printify’s estimate", shipWho: "The buyer pays shipping – at the Printify print shop’s own rate, with no mark-up. The print shop ships with its carrier (e.g. DHL, UPS, GLS or the national post); the tracking number appears with your order.",
      from: 'from', added: 'In your cart ✓', toCart: 'Go to cart', material: 'Material & make', makerText: 'Maker’s description (original text)',
      madeBy: 'Made by', in: 'in', makeDays: 'Production about {d} working days', shipDays: 'Shipping about {a}–{b} working days', deliveryTo: 'Delivery to {c}',
      previewGoods: 'Preview (schematic)', previewNote: 'True-to-scale preview: the sofa is 210 cm wide.', remove: 'Remove', total: 'Total',
      cartEmpty: 'Your cart is empty.', unavailable: 'Not deliverable to this country at the moment – please remove.', payError: 'The payment could not be completed. Please try again.',
      countryError: 'We deliver within the EU only.', loading: 'One moment …', copied: 'Copied ✓', 
      notFound: 'No order found. Please check the number and e-mail.', error: 'Something went wrong. Please try again.', qty: 'Quantity', size: 'Size', perPiece: 'each',
    },
    lookupTitle: 'Order status', lookupText: 'Enter your order number and the e-mail address of your PayPal account.', email: 'E-mail address', find: 'Find order', notFound: 'No order found.',
    
    aboutTitle: 'About Rubiy',
    footer: 'Rubiy is an online gallery and art dealer. All works are originals of the Rubiy studio.',
    legal: { impressum: 'Legal notice', agb: 'Terms', datenschutz: 'Privacy', widerruf: 'Cancellation policy', versand: 'Shipping & payment', status: 'Order status' },
    back: 'Back', notFoundPage: 'This page does not exist – perhaps the picture hangs in another hall.', home: 'Home',
  },
  fr: {
    htmlLang: 'fr', tagline: 'Galerie & marchand d’art', title: 'Rubiy – galerie en ligne de reproductions sur toile d’artiste',
    description: "Rubiy est une galerie en ligne : dix salles, des centaines d’œuvres, chacune avec son histoire – imprimées sur toile d’artiste, papier et plus, livrées dans toute l’UE.",
    nav: { galleries: 'Salles', works: 'Œuvres', about: 'À propos', cart: 'Panier' },
    skip: 'Passer', enter: 'Entrer dans la galerie',
    heroKicker: 'Galerie en ligne · depuis 2026', heroTitle: 'L’art qui raconte une histoire.',
    heroText: 'Dix salles, des centaines d’œuvres – chacune avec son propre récit. En toile, en tirage d’art ou en compagnon du quotidien, fabriqué à la commande et livré jusqu’à votre mur.',
    heroCta: 'Découvrir les salles', heroCta2: 'L’œuvre du jour',
    tallyKicker: 'La collection', tallyWorks: 'œuvres dans la galerie', tallyHalls: 'salles', tallyToday: 'nouvelles aujourd’hui', hallsTitle: 'Les dix salles', hallsText: 'Des Maîtres anciens aux Mondes rêvés – flânez dans les salles de la galerie Rubiy.',
    hall: 'Salle', works: 'œuvres', newTitle: 'Nouveau à l’atelier', allWorks: 'Toutes les œuvres',
    howTitle: 'De l’image à votre mur',
    how: [
      ['Choisir une œuvre', 'Chaque œuvre a son histoire. Lisez-la – et trouvez l’image qui vous parle.'],
      ['Choisir un format', 'Toile d’artiste, châssis galerie, tirage encadré, affiche ou compagnon du quotidien. L’aperçu mural montre la taille réelle.'],
      ['Fabriqué pour vous', 'Nos partenaires d’impression fabriquent votre pièce à la commande – nous citons les matériaux tels que le fabricant les décrit.'],
    ],
    promiseTitle: "Des prix clairs.",
    promise: ["Livraison au tarif de l’imprimeur, indiquée à part","TVA et droits de douane inclus","Paiement sécurisé avec PayPal","Matériaux décrits par le fabricant"],
    story: 'L’histoire', fromGallery: 'de la salle', format: { P: 'Portrait', L: 'Paysage', S: 'Carré' },
    configure: 'Votre exemplaire', chooseProduct: 'Produit', chooseVariant: 'Taille & finition', price: 'Prix',
    priceNote: "Total TTC, droits de douane compris", addToCart: 'Ajouter au panier', added: 'Dans le panier ✓',
    country: 'Pays de livraison', qty: 'Quantité', from: 'dès',
    material: 'Matière & fabrication', makerText: 'Description du fabricant (texte original)', madeBy: 'Fabriqué par', in: 'à',
    production: 'Fabrication', productionDays: (d) => `environ ${d} jours ouvrés de fabrication, puis expédition`,
    preview: 'Sur votre mur', previewNote: 'Aperçu à l’échelle : le canapé mesure 210 cm.', previewGoods: 'Aperçu (schématique)',
    wall: 'Couleur du mur', furniture: 'Meuble', sofa: 'Canapé', sideboard: 'Buffet', bed: 'Lit',
    notOffered: 'Cette œuvre ne peut pas être livrée dans ce pays pour le moment.', soon: 'Les prix sont en cours de calcul – revenez bientôt.',
    cartTitle: 'Panier', cartEmpty: 'Votre panier est vide.', remove: 'Retirer', total: 'Total', checkout: 'Payer avec PayPal',
    checkoutNote: 'Après le paiement, votre commande part aussitôt en fabrication. En achetant, vous acceptez nos CGV ; voir les informations sur le droit de rétractation.',
    payOff: 'Le paiement est désactivé dans cet aperçu.', payError: 'Le paiement n’a pas pu aboutir. Veuillez réessayer.',
    countryError: 'Nous livrons actuellement uniquement dans l’UE.',
    orderTitle: 'Votre commande', orderNumber: 'Numéro de commande', status: 'Statut', thanks: 'Merci ! Votre paiement a bien été reçu.',
    statuses: { created: 'En attente de paiement', payment_pending: 'Paiement en vérification', paid: 'Payée', submitting: 'Transmission à la fabrication', submitted: 'En préparation', in_production: 'En fabrication', shipped: 'Expédiée', delivered: 'Livrée', refunded: 'Remboursée', cancelled: 'Annulée', payment_failed: 'Paiement échoué' },
    tracking: 'Suivi du colis', keepLink: 'Conservez ce lien – il mène toujours à votre commande.',
    carrier: 'Transporteur', copy: 'Copier', trackParcel: 'Suivre le colis', etaLabel: 'Livraison estimée',
    trackSoon: 'Dès que votre colis est en route, le transporteur et le numéro de suivi s’affichent ici.', withdrawLink: 'Se rétracter du contrat',
    chatOpen: 'Ouvrir le chat du service client', chatFab: 'Des questions ?',
    ui: { pf: {"art": ["Pourquoi cette toile a ce prix", "Une œuvre originale. Elle a été créée dans l’atelier Rubiy et fait partie des dix salles de Rubiy. Ce n’est pas une image de banque d’images.", "Fabriquée pour vous, une à la fois. Il n’y a pas de pile de copies : votre toile n’est imprimée qu’après votre commande.", "Du tissu et du bois, pas du papier. L’œuvre est imprimée sur toile avec des couleurs durables et tendue sur un châssis en bois.", "Préparée pour son format. Chaque taille a son propre fichier d’impression : lumière, profondeur et détails tiennent même sur un grand mur.", "Vous payez l’œuvre d’art, pas seulement le tissu : son idée, sa composition, ses couleurs et son histoire."], "noFrame": "Ce format ({m}) est vendu sans cadre extérieur. Les toiles avec cadre en bois existent jusqu’à {s} ; les toiles plus grandes arrivent tendues sur un châssis en bois.", "title": "Votre imprimeur", "printifyLine": "Imprimeurs partenaires dans toute l’Europe", "printfulLine": "Production propre de Printful dans l’UE", "note": "Chaque prix couvre l’impression, les matériaux et la livraison de l’imprimeur choisi. Ce qui s’y ajoute est la reconnaissance d’une œuvre originale de Rubiy – une œuvre que vous ne trouverez sur aucun autre site. Les deux imprimeurs utilisent des matériaux différents et ont des coûts différents, c’est pourquoi leurs prix diffèrent.", "homeTitle": "Deux imprimeurs, une œuvre originale", "homeText": "Choisissez qui réalise votre pièce : le réseau européen de partenaires de Printify ou la production européenne de Printful. Votre choix s’applique à chaque œuvre – et se modifie sur chaque produit.", "chosen": "Choisi", "choose": "Choisir", "previewMock": "Aperçu de cette œuvre sur le produit choisi – les couleurs à l’écran peuvent légèrement différer.", "previewSimilar": "Aperçu sur un produit similaire – la coupe de cet imprimeur peut légèrement différer.", "byPrintful": "estimation Printful", "madeIn": "dans ses ateliers de l’UE", "none": "Cet imprimeur ne propose pas encore de produit pour cette œuvre."}, itemPrice: "Œuvre {p}", shipTo: "Livraison vers {c} {p}", shipToShort: "Livraison vers {c}", products: "Œuvres", shipping: "livraison", byPrintify: "estimation Printify", shipWho: "La livraison est à la charge de l’acheteur – au tarif de l’imprimeur Printify, sans majoration. L’imprimeur expédie avec son transporteur (p. ex. DHL, UPS, GLS ou la poste nationale) ; le numéro de suivi apparaît dans votre commande.",
      from: 'dès', added: 'Dans le panier ✓', toCart: 'Voir le panier', material: 'Matière & fabrication', makerText: 'Description du fabricant (texte original)',
      madeBy: 'Fabriqué par', in: 'à', makeDays: 'Fabrication env. {d} jours ouvrés', shipDays: 'Livraison env. {a}–{b} jours ouvrés', deliveryTo: 'Livraison en {c}',
      previewGoods: 'Aperçu (schématique)', previewNote: 'Aperçu à l’échelle : le canapé mesure 210 cm.', remove: 'Retirer', total: 'Total',
      cartEmpty: 'Votre panier est vide.', unavailable: 'Non livrable dans ce pays pour le moment – veuillez retirer.', payError: 'Le paiement n’a pas pu aboutir. Veuillez réessayer.',
      countryError: 'Nous livrons uniquement dans l’UE.', loading: 'Un instant …', copied: 'Copié ✓', 
      notFound: 'Aucune commande trouvée. Vérifiez le numéro et l’e-mail.', error: 'Une erreur est survenue. Veuillez réessayer.', qty: 'Quantité', size: 'Taille', perPiece: 'l’unité',
    },
    lookupTitle: 'Suivi de commande', lookupText: 'Saisissez le numéro de commande et l’adresse e-mail de votre compte PayPal.', email: 'Adresse e-mail', find: 'Trouver la commande', notFound: 'Aucune commande trouvée.',
    
    aboutTitle: 'À propos de Rubiy',
    footer: 'Rubiy est une galerie en ligne et un marchand d’art. Toutes les œuvres sont des originaux de l’atelier Rubiy.',
    legal: { impressum: 'Mentions légales', agb: 'CGV', datenschutz: 'Confidentialité', widerruf: 'Droit de rétractation', versand: 'Livraison & paiement', status: 'Suivi de commande' },
    back: 'Retour', notFoundPage: 'Cette page n’existe pas – le tableau est peut-être accroché dans une autre salle.', home: 'Accueil',
  },
};

export const COUNTRIES = {
  AT: { de: 'Österreich', en: 'Austria', fr: 'Autriche' }, BE: { de: 'Belgien', en: 'Belgium', fr: 'Belgique' },
  BG: { de: 'Bulgarien', en: 'Bulgaria', fr: 'Bulgarie' }, CY: { de: 'Zypern', en: 'Cyprus', fr: 'Chypre' },
  CZ: { de: 'Tschechien', en: 'Czechia', fr: 'Tchéquie' }, DE: { de: 'Deutschland', en: 'Germany', fr: 'Allemagne' },
  DK: { de: 'Dänemark', en: 'Denmark', fr: 'Danemark' }, EE: { de: 'Estland', en: 'Estonia', fr: 'Estonie' },
  ES: { de: 'Spanien', en: 'Spain', fr: 'Espagne' }, FI: { de: 'Finnland', en: 'Finland', fr: 'Finlande' },
  FR: { de: 'Frankreich', en: 'France', fr: 'France' }, GR: { de: 'Griechenland', en: 'Greece', fr: 'Grèce' },
  HR: { de: 'Kroatien', en: 'Croatia', fr: 'Croatie' }, HU: { de: 'Ungarn', en: 'Hungary', fr: 'Hongrie' },
  IE: { de: 'Irland', en: 'Ireland', fr: 'Irlande' }, IT: { de: 'Italien', en: 'Italy', fr: 'Italie' },
  LT: { de: 'Litauen', en: 'Lithuania', fr: 'Lituanie' }, LU: { de: 'Luxemburg', en: 'Luxembourg', fr: 'Luxembourg' },
  LV: { de: 'Lettland', en: 'Latvia', fr: 'Lettonie' }, MT: { de: 'Malta', en: 'Malta', fr: 'Malte' },
  NL: { de: 'Niederlande', en: 'Netherlands', fr: 'Pays-Bas' }, PL: { de: 'Polen', en: 'Poland', fr: 'Pologne' },
  PT: { de: 'Portugal', en: 'Portugal', fr: 'Portugal' }, RO: { de: 'Rumänien', en: 'Romania', fr: 'Roumanie' },
  SE: { de: 'Schweden', en: 'Sweden', fr: 'Suède' }, SI: { de: 'Slowenien', en: 'Slovenia', fr: 'Slovénie' },
  SK: { de: 'Slowakei', en: 'Slovakia', fr: 'Slovaquie' },
};

// Short texts used across pages (footer, legal pages, shipping table, chat knowledge, withdrawal receipt).
const X = {
  de: {
    account: 'Mein Konto', certificate: 'Zertifikat', depth: 'Tiefe', days: 'Tage', someDays: 'einige',
    shipHead: ['Produkt', 'Gefertigt von', 'Fertigung', 'Versand nach DE'], withdrawBtn: 'Vertrag hier widerrufen',
    addressMissing: 'Die vollständige Anschrift wird in Kürze ergänzt.', email: 'E-Mail', phone: 'Telefon', vat: 'USt-IdNr.', order: 'Bestellung',
    receipt: ['Eingangsbestätigung Ihres Widerrufs', 'Ihr Widerruf ist bei uns eingegangen am', 'Bestellung', 'Verbraucher', 'Umfang', 'gesamte Bestellung', 'Teilwiderruf', 'Händler'],
    language: 'Sprache', auto: 'Automatisch (nach Standort)', legalNote: '',
  },
  en: {
    account: 'My account', certificate: 'Certificate', depth: 'depth', days: 'days', someDays: 'a few',
    shipHead: ['Product', 'Made by', 'Production', 'Shipping to DE'], withdrawBtn: 'Withdraw from the contract here',
    addressMissing: 'The full postal address will be added shortly.', email: 'E-mail', phone: 'Phone', vat: 'VAT ID', order: 'Order',
    receipt: ['Acknowledgement of receipt of your withdrawal', 'Your withdrawal was received on', 'Order', 'Consumer', 'Scope', 'whole order', 'partial withdrawal', 'Trader'],
    language: 'Language', auto: 'Automatic (by location)',
    legalNote: 'This legal text is provided in English. The German version is binding.',
  },
  fr: {
    account: 'Mon compte', certificate: 'Certificat', depth: 'épaisseur', days: 'jours', someDays: 'quelques',
    shipHead: ['Produit', 'Fabriqué par', 'Fabrication', 'Livraison en DE'], withdrawBtn: 'Se rétracter du contrat ici',
    addressMissing: 'L’adresse postale complète sera ajoutée prochainement.', email: 'E-mail', phone: 'Téléphone', vat: 'N° TVA', order: 'Commande',
    receipt: ['Accusé de réception de votre rétractation', 'Votre rétractation a été reçue le', 'Commande', 'Consommateur', 'Étendue', 'toute la commande', 'rétractation partielle', 'Vendeur'],
    language: 'Langue', auto: 'Automatique (selon la position)', legalNote: '',
  },
};
for (const l of ['de', 'en', 'fr']) Object.assign(T[l], { x: X[l], chat: CHAT[l], native: META[l].native });

// The other languages: English as the base, overlaid by the hand-written locale file.
const EN_DAYS = 'about {d} working days to make, then shipping';
for (const l of EXTRA) {
  const loc = LOC[l]?.t || {};
  const days = loc.productionDays || EN_DAYS;
  T[l] = { ...merge(T.en, loc), htmlLang: META[l].html, native: META[l].native, productionDays: (d) => fill(days, { d }) };
}

// Country names: written out for de/en/fr above, from the Unicode CLDR data built into the runtime (Intl) for the rest.
for (const code of Object.keys(COUNTRIES)) {
  for (const l of EXTRA) {
    let n;
    try { n = new Intl.DisplayNames([META[l].intl], { type: 'region' }).of(code); } catch { n = null; }
    COUNTRIES[code][l] = n && n !== code ? n : COUNTRIES[code].en;
  }
}
