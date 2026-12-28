// Owner, 22 Dec 2026: every NFT shows "what comes with this work" (certificate of ownership, its own NFT certificate, the
// highest-resolution master in the member portal, the invoice, and from a certain price a free unframed canvas) and a traits
// card like axto.io (gallery, slot, style, palette, mood, era, subject, orientation, edition, creator, year). Also the words
// of the certificates (src/nft-cert.js). Written by hand in every storefront language, never machine-translated.
import { esc } from './util.js';

// The era of each hall's painting tradition (the style the studio paints in, src/galleries.js).
export const ERA = {
  'alte-meister': '1400–1750', impressionen: '1860–1910', moderne: '1905–1940', abstraktion: '1910–1980', legenden: '1780–1900',
  heiterkeit: '1650–1900', landschaften: '1800–1880', stillleben: '1600–1750', portraets: '1860–1950', traumwelten: '1920–1960',
};

const BY_HALL = { abstraktion: 'abstract', portraets: 'figure', stillleben: 'still', legenden: 'myth' };
const WORDS = [
  ['sea', /\b(sea|ocean|harbou?r|coast|beach|shore|waves?|ship|boat|sail|lighthouse|bay|port)\b/],
  ['city', /\b(city|street|town|village|square|bridge|caf[eé]|market|rooftops?|alley|station|boulevard)\b/],
  ['interior', /\b(room|interior|window|studio|library|kitchen|chamber)\b/],
  ['animal', /\b(horse|bird|cat|dog|fox|deer|owl|lion|fish|animal|cow|sheep|swan|peacock)\b/],
  ['still', /\b(still life|vase|flowers?|fruit|bowl|jug|teapot|bouquet|basket)\b/],
  ['myth', /\b(myth|legend|dragon|goddess|god|knight|hero|giant|mermaid|unicorn|nymph)\b/],
  ['figure', /\b(woman|man|girl|boy|lady|gentleman|figure|portrait|dancer|musician|child|children|people|couple|family|grandmother|grandfather|baker|fisherman|farmer)\b/],
  ['landscape', /\b(landscape|field|hill|mountain|valley|meadow|forest|garden|river|lake|sunset|sunrise|countryside|vineyard|orchard|park|snow|winter)\b/],
];

// The subject group of a work: by hall where the hall has one subject, else from the words of its brief.
export function subjectKey(w) {
  if (BY_HALL[w.gallery]) return BY_HALL[w.gallery];
  const s = String(w.subject || '').toLowerCase();
  for (const [k, re] of WORDS) if (re.test(s)) return k;
  return w.gallery === 'landschaften' ? 'landscape' : 'other';
}

const rgb = (h) => {
  const m = /^#([0-9a-f]{6})$/i.exec(String(h || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
// The mood of a work from its palette (studio/paint.mjs keeps up to six colours): warm or cool, light or dark.
export function moodKey(colors = []) {
  const c = (colors || []).map(rgb).filter(Boolean);
  if (!c.length) return null;
  const warm = c.reduce((s, [r, , b]) => s + r - b, 0) / c.length >= 0;
  const light = c.reduce((s, [r, g, b]) => s + (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, 0) / c.length >= 0.45;
  return `${warm ? 'warm' : 'cool'}${light ? 'Light' : 'Dark'}`;
}

const TX = {
  de: {
    inc: 'Was zu diesem Werk gehört', incAll: 'Das gehört zu jedem NFT',
    items: ['Eigentumszertifikat: auf Ihre Wallet ausgestellt, mit Nummer und QR-Code, den jeder online prüfen kann.', 'NFT-Zertifikat: Vertrag, Token-Nummer und Netzwerk Ihres NFT, zum Drucken oder als PDF.', 'Master in höchster Auflösung: ohne Wasserzeichen in Ihrem Konto herunterladen, für Ihren privaten Gebrauch.', 'Rechnung: entsteht automatisch mit dem Kauf und liegt in Ihrem Konto.', 'Leinwand als Geschenk (ab {min}): Ihr Werk im Großformat auf Künstlerleinwand, ohne Rahmen, weltweit kostenlos geliefert.'],
    dl: 'Master in höchster Auflösung herunterladen', dlNote: 'Wird beim Herunterladen scharf vergrößert, oft mehrere Dutzend MB; die vergrößerte Datei wird nicht gespeichert.',
    cOwn: 'Eigentumszertifikat', cNft: 'NFT-Zertifikat', print: 'Drucken / als PDF speichern',
    work: 'Werk', artist: 'Künstler', owner: 'Wallet des Eigentümers', issued: 'Ausgestellt am', number: 'Zertifikatsnummer',
    ownText: 'Hiermit wird bestätigt, dass die unten genannte Wallet rechtmäßige Eigentümerin des NFT 1/1 dieses Originalwerks ist.',
    nftText: 'Die Daten dieses NFT sind öffentlich und dauerhaft im Netzwerk Base gespeichert.', verify: 'Auf Basescan prüfen',
    traits: 'Eigenschaften', gallery: 'Galerie', slot: 'Platz', style: 'Stil', palette: 'Palette', mood: 'Stimmung', era: 'Stilepoche', subject: 'Motiv', orient: 'Format', edition: 'Edition', creator: 'Urheber', year: 'Jahr',
    orients: { P: 'Hochformat', L: 'Querformat', S: 'Quadrat' },
    moods: { warmLight: 'Warm und hell', warmDark: 'Warm und dramatisch', coolLight: 'Kühl und ruhig', coolDark: 'Kühl und geheimnisvoll' },
    subjects: { landscape: 'Landschaft', sea: 'Meer und Küste', city: 'Stadt und Straße', figure: 'Figur und Porträt', still: 'Stillleben', interior: 'Interieur', animal: 'Tiere', myth: 'Mythos und Legende', abstract: 'Abstrakt', other: 'Fantasieszene' },
    since: 'Erworben am', mint: 'Prägung (Transaktion)', scan: 'Echtheit prüfen: QR-Code scannen oder rubiy.de/pruefen öffnen.', back: 'Zu meinem Konto',
    vTitle: 'Zertifikat prüfen', vLead: 'Geben Sie die Zertifikatsnummer und die Wallet-Adresse ein, die auf dem Zertifikat stehen. Das Eigentum lesen wir direkt aus der Blockchain Base.', vGo: 'Prüfen', vOk: 'Echt und aktuell', vOkText: 'Die genannte Wallet besitzt dieses NFT. Soeben auf Base geprüft.', vMoved: 'Echt, aber nicht mehr aktuell', vMovedText: 'Das NFT gehört inzwischen einer anderen Wallet. Wer es heute besitzt, erhält auf rubiy.de sein eigenes Zertifikat.', vBad: 'Nicht gültig', vBadText: 'Nummer und Wallet passen nicht zusammen. Bitte vergleichen Sie beide Angaben mit dem Zertifikat.', vWait: 'Nummer echt, Eigentum noch offen', vWaitText: 'Die Nummer stimmt. Die Blockchain antwortet gerade nicht; bitte laden Sie die Seite gleich noch einmal.',
  },
  en: {
    inc: 'What comes with this work', incAll: 'What comes with every NFT',
    items: ['Certificate of ownership: issued to your wallet, with a number and a QR code anyone can check online.', 'NFT certificate: contract, token number and network of your NFT, to print or save as a PDF.', 'Master in the highest resolution: download it without the watermark in your account, for your private use.', 'Invoice: issued automatically with the purchase and kept in your account.', 'Canvas as a gift (from {min}): your work in large format on artist canvas, without a frame, delivered free worldwide.'],
    dl: 'Download the highest-resolution master', dlNote: 'Enlarged sharply while it downloads, often tens of MB; the enlarged file is not stored.',
    cOwn: 'Certificate of ownership', cNft: 'NFT certificate', print: 'Print / save as PDF',
    work: 'Work', artist: 'Artist', owner: 'Owner’s wallet', issued: 'Issued', number: 'Certificate number',
    ownText: 'This certifies that the wallet below is the rightful owner of the 1/1 NFT of this original work.',
    nftText: 'The data of this NFT is recorded publicly and permanently on the Base network.', verify: 'Verify on Basescan',
    traits: 'Traits', gallery: 'Gallery', slot: 'Slot', style: 'Style', palette: 'Palette', mood: 'Mood', era: 'Style era', subject: 'Subject', orient: 'Orientation', edition: 'Edition', creator: 'Creator', year: 'Year',
    orients: { P: 'Portrait', L: 'Landscape', S: 'Square' },
    moods: { warmLight: 'Warm and bright', warmDark: 'Warm and dramatic', coolLight: 'Cool and calm', coolDark: 'Cool and mysterious' },
    subjects: { landscape: 'Landscape', sea: 'Sea and coast', city: 'City and street', figure: 'Figure and portrait', still: 'Still life', interior: 'Interior', animal: 'Animals', myth: 'Myth and legend', abstract: 'Abstract', other: 'Imaginary scene' },
    since: 'Acquired on', mint: 'Mint (transaction)', scan: 'Check authenticity: scan the QR code or open rubiy.de/pruefen.', back: 'To my account',
    vTitle: 'Check a certificate', vLead: 'Enter the certificate number and the wallet address printed on the certificate. We read the ownership directly from the Base blockchain.', vGo: 'Check', vOk: 'Genuine and current', vOkText: 'The wallet named here owns this NFT. Checked on Base just now.', vMoved: 'Genuine, but no longer current', vMovedText: 'The NFT has since moved to another wallet. Whoever owns it today receives their own certificate at rubiy.de.', vBad: 'Not valid', vBadText: 'The number and the wallet do not belong together. Please compare both with the certificate.', vWait: 'Number genuine, ownership still open', vWaitText: 'The number is correct. The blockchain is not answering at the moment; please reload the page shortly.',
  },
  fr: {
    inc: 'Ce qui accompagne cette œuvre', incAll: 'Ce qui accompagne chaque NFT',
    items: ['Certificat de propriété : établi au nom de votre wallet, avec un numéro et un QR code que chacun peut vérifier en ligne.', 'Certificat NFT : contrat, numéro de token et réseau de votre NFT, à imprimer ou en PDF.', 'Master en très haute résolution : à télécharger sans filigrane dans votre compte, pour votre usage privé.', 'Facture : établie automatiquement à l’achat et disponible dans votre compte.', 'Toile offerte (à partir de {min}) : votre œuvre en grand format sur toile d’artiste, sans cadre, livrée gratuitement dans le monde entier.'],
    dl: 'Télécharger le master en plus haute résolution', dlNote: 'Agrandi avec netteté pendant le téléchargement, souvent plusieurs dizaines de Mo ; le fichier agrandi n’est pas conservé.',
    cOwn: 'Certificat de propriété', cNft: 'Certificat NFT', print: 'Imprimer / enregistrer en PDF',
    work: 'Œuvre', artist: 'Artiste', owner: 'Wallet du propriétaire', issued: 'Délivré le', number: 'Numéro de certificat',
    ownText: 'Il est certifié que le wallet ci-dessous est le propriétaire légitime du NFT 1/1 de cette œuvre originale.',
    nftText: 'Les données de ce NFT sont inscrites publiquement et durablement sur le réseau Base.', verify: 'Vérifier sur Basescan',
    traits: 'Attributs', gallery: 'Galerie', slot: 'Emplacement', style: 'Style', palette: 'Palette', mood: 'Ambiance', era: 'Époque du style', subject: 'Sujet', orient: 'Orientation', edition: 'Édition', creator: 'Créateur', year: 'Année',
    orients: { P: 'Portrait', L: 'Paysage', S: 'Carré' },
    moods: { warmLight: 'Chaud et lumineux', warmDark: 'Chaud et dramatique', coolLight: 'Frais et calme', coolDark: 'Frais et mystérieux' },
    subjects: { landscape: 'Paysage', sea: 'Mer et côte', city: 'Ville et rue', figure: 'Figure et portrait', still: 'Nature morte', interior: 'Intérieur', animal: 'Animaux', myth: 'Mythe et légende', abstract: 'Abstrait', other: 'Scène imaginaire' },
    since: 'Acquis le', mint: 'Frappe (transaction)', scan: 'Vérifier l’authenticité : scannez le QR code ou ouvrez rubiy.de/pruefen.', back: 'Vers mon compte',
    vTitle: 'Vérifier un certificat', vLead: 'Saisissez le numéro du certificat et l’adresse du wallet qui y figurent. Nous lisons la propriété directement sur la blockchain Base.', vGo: 'Vérifier', vOk: 'Authentique et à jour', vOkText: 'Le wallet indiqué possède ce NFT. Vérifié à l’instant sur Base.', vMoved: 'Authentique, mais plus à jour', vMovedText: 'Le NFT appartient désormais à un autre wallet. Son propriétaire actuel obtient son propre certificat sur rubiy.de.', vBad: 'Non valable', vBadText: 'Le numéro et le wallet ne correspondent pas. Veuillez comparer les deux avec le certificat.', vWait: 'Numéro authentique, propriété à confirmer', vWaitText: 'Le numéro est correct. La blockchain ne répond pas pour le moment ; veuillez recharger la page dans un instant.',
  },
  id: {
    inc: 'Yang menyertai karya ini', incAll: 'Yang menyertai setiap NFT',
    items: ['Sertifikat kepemilikan: diterbitkan untuk dompet Anda, dengan nomor dan kode QR yang bisa dicek siapa saja secara online.', 'Sertifikat NFT: kontrak, nomor token, dan jaringan NFT Anda, siap dicetak atau disimpan sebagai PDF.', 'Master beresolusi tertinggi: unduh tanpa tanda air di akun Anda, untuk pemakaian pribadi.', 'Invoice: terbit otomatis saat pembelian dan tersimpan di akun Anda.', 'Hadiah kanvas (mulai {min}): karya Anda berukuran besar di kanvas lukis, tanpa bingkai, dikirim gratis ke seluruh dunia.'],
    dl: 'Unduh master resolusi tertinggi', dlNote: 'Diperbesar tajam saat diunduh, bisa puluhan MB per karya; file hasil pembesaran tidak disimpan.',
    cOwn: 'Sertifikat kepemilikan', cNft: 'Sertifikat NFT', print: 'Cetak / simpan sebagai PDF',
    work: 'Karya', artist: 'Seniman', owner: 'Dompet pemilik', issued: 'Diterbitkan', number: 'Nomor sertifikat',
    ownText: 'Dengan ini dinyatakan bahwa dompet di bawah ini adalah pemilik sah NFT 1/1 atas karya asli ini.',
    nftText: 'Data NFT ini tercatat secara publik dan permanen di jaringan Base.', verify: 'Periksa di Basescan',
    traits: 'Sifat', gallery: 'Galeri', slot: 'Slot', style: 'Gaya', palette: 'Palet', mood: 'Suasana', era: 'Era gaya', subject: 'Subjek', orient: 'Orientasi', edition: 'Edisi', creator: 'Kreator', year: 'Tahun',
    orients: { P: 'Potret', L: 'Lanskap', S: 'Persegi' },
    moods: { warmLight: 'Hangat dan cerah', warmDark: 'Hangat dan dramatis', coolLight: 'Sejuk dan tenang', coolDark: 'Sejuk dan misterius' },
    subjects: { landscape: 'Pemandangan alam', sea: 'Laut dan pantai', city: 'Kota dan jalanan', figure: 'Figur dan potret', still: 'Benda mati', interior: 'Interior', animal: 'Hewan', myth: 'Mitos dan legenda', abstract: 'Abstrak', other: 'Adegan imajinatif' },
    since: 'Diperoleh pada', mint: 'Pencetakan (transaksi)', scan: 'Cek keaslian: pindai kode QR atau buka rubiy.de/pruefen.', back: 'Ke akun saya',
    vTitle: 'Cek sertifikat', vLead: 'Masukkan nomor sertifikat dan alamat dompet yang tertulis di sertifikat. Kepemilikannya kami baca langsung dari blockchain Base.', vGo: 'Cek', vOk: 'Asli dan masih berlaku', vOkText: 'Dompet yang tertera memiliki NFT ini. Baru saja diperiksa di Base.', vMoved: 'Asli, tetapi sudah berpindah', vMovedText: 'NFT ini kini dimiliki dompet lain. Pemiliknya yang sekarang bisa memperoleh sertifikatnya sendiri di rubiy.de.', vBad: 'Tidak berlaku', vBadText: 'Nomor dan dompet tidak cocok. Mohon bandingkan keduanya dengan sertifikat.', vWait: 'Nomor asli, kepemilikan belum terbaca', vWaitText: 'Nomornya benar. Blockchain sedang tidak menjawab; silakan muat ulang halaman ini sebentar lagi.',
  },
  es: {
    inc: 'Lo que acompaña a esta obra', incAll: 'Lo que acompaña a cada NFT',
    items: ['Certificado de propiedad: emitido a nombre de su wallet, con un número y un código QR que cualquiera puede comprobar en línea.', 'Certificado NFT: contrato, número de token y red de su NFT, para imprimir o guardar en PDF.', 'Máster en la máxima resolución: descárguelo sin marca de agua en su cuenta, para uso privado.', 'Factura: se emite automáticamente con la compra y queda en su cuenta.', 'Lienzo de regalo (desde {min}): su obra en gran formato sobre lienzo de artista, sin marco, con envío gratuito a todo el mundo.'],
    dl: 'Descargar el máster en máxima resolución', dlNote: 'Se amplía con nitidez al descargarlo, a menudo decenas de MB; el archivo ampliado no se guarda.',
    cOwn: 'Certificado de propiedad', cNft: 'Certificado NFT', print: 'Imprimir / guardar como PDF',
    work: 'Obra', artist: 'Artista', owner: 'Wallet del propietario', issued: 'Emitido', number: 'Número de certificado',
    ownText: 'Se certifica que la wallet indicada abajo es la propietaria legítima del NFT 1/1 de esta obra original.',
    nftText: 'Los datos de este NFT están registrados de forma pública y permanente en la red Base.', verify: 'Verificar en Basescan',
    traits: 'Atributos', gallery: 'Galería', slot: 'Posición', style: 'Estilo', palette: 'Paleta', mood: 'Ambiente', era: 'Época del estilo', subject: 'Tema', orient: 'Orientación', edition: 'Edición', creator: 'Creador', year: 'Año',
    orients: { P: 'Vertical', L: 'Horizontal', S: 'Cuadrado' },
    moods: { warmLight: 'Cálido y luminoso', warmDark: 'Cálido y dramático', coolLight: 'Fresco y sereno', coolDark: 'Fresco y misterioso' },
    subjects: { landscape: 'Paisaje', sea: 'Mar y costa', city: 'Ciudad y calle', figure: 'Figura y retrato', still: 'Naturaleza muerta', interior: 'Interior', animal: 'Animales', myth: 'Mito y leyenda', abstract: 'Abstracto', other: 'Escena imaginaria' },
    since: 'Adquirido el', mint: 'Acuñación (transacción)', scan: 'Comprobar la autenticidad: escanee el código QR o abra rubiy.de/pruefen.', back: 'A mi cuenta',
    vTitle: 'Comprobar un certificado', vLead: 'Introduzca el número del certificado y la dirección de la wallet que figuran en él. Leemos la propiedad directamente en la blockchain Base.', vGo: 'Comprobar', vOk: 'Auténtico y vigente', vOkText: 'La wallet indicada posee este NFT. Comprobado ahora mismo en Base.', vMoved: 'Auténtico, pero ya no vigente', vMovedText: 'El NFT pertenece ahora a otra wallet. Quien lo posee hoy recibe su propio certificado en rubiy.de.', vBad: 'No válido', vBadText: 'El número y la wallet no se corresponden. Compare ambos datos con el certificado.', vWait: 'Número auténtico, propiedad pendiente', vWaitText: 'El número es correcto. La blockchain no responde en este momento; vuelva a cargar la página en breve.',
  },
  pt: {
    inc: 'O que acompanha esta obra', incAll: 'O que acompanha cada NFT',
    items: ['Certificado de propriedade: emitido em nome da sua carteira, com um número e um código QR que qualquer pessoa pode verificar online.', 'Certificado NFT: contrato, número do token e rede do seu NFT, para imprimir ou guardar em PDF.', 'Master na resolução máxima: descarregue-o sem marca de água na sua conta, para uso privado.', 'Fatura: emitida automaticamente com a compra e disponível na sua conta.', 'Tela de oferta (a partir de {min}): a sua obra em grande formato em tela de artista, sem moldura, com entrega gratuita em todo o mundo.'],
    dl: 'Baixar o master na resolução máxima', dlNote: 'Ampliado com nitidez durante o download, muitas vezes dezenas de MB; o arquivo ampliado não é guardado.',
    cOwn: 'Certificado de propriedade', cNft: 'Certificado NFT', print: 'Imprimir / salvar em PDF',
    work: 'Obra', artist: 'Artista', owner: 'Carteira do proprietário', issued: 'Emitido em', number: 'Número do certificado',
    ownText: 'Certifica-se que a carteira abaixo é a legítima proprietária do NFT 1/1 desta obra original.',
    nftText: 'Os dados deste NFT estão registrados de forma pública e permanente na rede Base.', verify: 'Verificar no Basescan',
    traits: 'Atributos', gallery: 'Galeria', slot: 'Posição', style: 'Estilo', palette: 'Paleta', mood: 'Atmosfera', era: 'Época do estilo', subject: 'Tema', orient: 'Orientação', edition: 'Edição', creator: 'Criador', year: 'Ano',
    orients: { P: 'Retrato', L: 'Paisagem', S: 'Quadrado' },
    moods: { warmLight: 'Quente e luminoso', warmDark: 'Quente e dramático', coolLight: 'Fresco e sereno', coolDark: 'Fresco e misterioso' },
    subjects: { landscape: 'Paisagem natural', sea: 'Mar e costa', city: 'Cidade e rua', figure: 'Figura e retrato', still: 'Natureza-morta', interior: 'Interior', animal: 'Animais', myth: 'Mito e lenda', abstract: 'Abstrato', other: 'Cena imaginária' },
    since: 'Adquirido em', mint: 'Cunhagem (transação)', scan: 'Verificar a autenticidade: leia o código QR ou abra rubiy.de/pruefen.', back: 'Para a minha conta',
    vTitle: 'Verificar um certificado', vLead: 'Introduza o número do certificado e o endereço da carteira que nele constam. Lemos a propriedade diretamente na blockchain Base.', vGo: 'Verificar', vOk: 'Autêntico e atual', vOkText: 'A carteira indicada possui este NFT. Verificado agora mesmo na Base.', vMoved: 'Autêntico, mas já não atual', vMovedText: 'O NFT pertence agora a outra carteira. Quem o possui hoje recebe o seu próprio certificado em rubiy.de.', vBad: 'Não é válido', vBadText: 'O número e a carteira não correspondem. Compare ambos com o certificado.', vWait: 'Número autêntico, propriedade por confirmar', vWaitText: 'O número está correto. A blockchain não está a responder neste momento; volte a carregar a página dentro de instantes.',
  },
  ar: {
    inc: 'ما يرافق هذا العمل', incAll: 'ما يرافق كل NFT',
    items: ['شهادة ملكية: تصدر باسم محفظتك، برقم ورمز QR يمكن لأي شخص التحقق منه عبر الإنترنت.', 'شهادة NFT: العقد ورقم التوكن والشبكة الخاصة بـ NFT، للطباعة أو الحفظ بصيغة PDF.', 'النسخة الأصلية بأعلى دقة: نزّلها من حسابك دون علامة مائية، لاستخدامك الخاص.', 'الفاتورة: تصدر تلقائيًا مع الشراء وتبقى محفوظة في حسابك.', 'لوحة قماشية هدية (ابتداءً من {min}): عملك بحجم كبير على قماش الرسم، دون إطار، مع توصيل مجاني إلى جميع أنحاء العالم.'],
    dl: 'تنزيل النسخة الأصلية بأعلى دقة', dlNote: 'تُكبَّر بحدة أثناء التنزيل وقد يبلغ حجمها عشرات الميغابايت؛ ولا يُحفظ الملف المكبَّر.',
    cOwn: 'شهادة الملكية', cNft: 'شهادة NFT', print: 'طباعة / حفظ بصيغة PDF',
    work: 'العمل', artist: 'الفنان', owner: 'محفظة المالك', issued: 'تاريخ الإصدار', number: 'رقم الشهادة',
    ownText: 'نشهد بأن المحفظة المذكورة أدناه هي المالك الشرعي لرمز NFT ‏1/1 لهذا العمل الأصلي.',
    nftText: 'بيانات هذا الرمز مسجلة علنًا وبشكل دائم على شبكة Base.', verify: 'التحقق على Basescan',
    traits: 'السمات', gallery: 'المعرض', slot: 'الموضع', style: 'الأسلوب', palette: 'لوحة الألوان', mood: 'الأجواء', era: 'حقبة الأسلوب', subject: 'الموضوع', orient: 'الاتجاه', edition: 'الإصدار', creator: 'المبدع', year: 'السنة',
    orients: { P: 'عمودي', L: 'أفقي', S: 'مربع' },
    moods: { warmLight: 'دافئ ومشرق', warmDark: 'دافئ ودرامي', coolLight: 'بارد وهادئ', coolDark: 'بارد وغامض' },
    subjects: { landscape: 'منظر طبيعي', sea: 'البحر والساحل', city: 'المدينة والشارع', figure: 'شخصيات وبورتريه', still: 'طبيعة صامتة', interior: 'مشهد داخلي', animal: 'حيوانات', myth: 'أسطورة وحكاية', abstract: 'تجريدي', other: 'مشهد خيالي' },
    since: 'تاريخ الاقتناء', mint: 'السكّ (المعاملة)', scan: 'للتحقق من الأصالة: امسح رمز QR أو افتح rubiy.de/pruefen.', back: 'إلى حسابي',
    vTitle: 'التحقق من شهادة', vLead: 'أدخل رقم الشهادة وعنوان المحفظة المدوّنين عليها. نقرأ الملكية مباشرة من سلسلة الكتل Base.', vGo: 'تحقّق', vOk: 'أصلية وسارية', vOkText: 'المحفظة المذكورة تملك هذا الـ NFT. تم التحقق الآن على Base.', vMoved: 'أصلية، لكنها لم تعد سارية', vMovedText: 'انتقل هذا الـ NFT إلى محفظة أخرى. يحصل مالكه الحالي على شهادته الخاصة في rubiy.de.', vBad: 'غير صالحة', vBadText: 'الرقم والمحفظة لا يتطابقان. يُرجى مقارنتهما بما ورد في الشهادة.', vWait: 'الرقم أصلي، والملكية لم تُقرأ بعد', vWaitText: 'الرقم صحيح. سلسلة الكتل لا تستجيب حاليًا؛ يُرجى إعادة تحميل الصفحة بعد قليل.',
  },
  hi: {
    inc: 'इस कृति के साथ क्या मिलता है', incAll: 'हर NFT के साथ क्या मिलता है',
    items: ['स्वामित्व प्रमाणपत्र: आपके वॉलेट के नाम जारी, एक नंबर और QR कोड के साथ जिसे कोई भी ऑनलाइन जाँच सकता है।', 'NFT प्रमाणपत्र: आपके NFT का कॉन्ट्रैक्ट, टोकन नंबर और नेटवर्क, प्रिंट करने या PDF में सहेजने के लिए।', 'सबसे ऊँचे रिज़ॉल्यूशन का मास्टर: अपने खाते से बिना वॉटरमार्क डाउनलोड करें, निजी उपयोग के लिए।', 'चालान: खरीद के साथ अपने आप बनता है और आपके खाते में रहता है।', 'उपहार में कैनवास ({min} से): आपकी कृति बड़े आकार में आर्टिस्ट कैनवास पर, बिना फ़्रेम, दुनिया भर में मुफ़्त डिलीवरी।'],
    dl: 'सबसे ऊँचे रेज़ोल्यूशन का मास्टर डाउनलोड करें', dlNote: 'डाउनलोड के दौरान साफ़ बड़ा किया जाता है, अक्सर दसियों MB; बड़ी की गई फ़ाइल सहेजी नहीं जाती।',
    cOwn: 'स्वामित्व प्रमाणपत्र', cNft: 'NFT प्रमाणपत्र', print: 'प्रिंट करें / PDF के रूप में सहेजें',
    work: 'कृति', artist: 'कलाकार', owner: 'मालिक का वॉलेट', issued: 'जारी करने की तिथि', number: 'प्रमाणपत्र संख्या',
    ownText: 'प्रमाणित किया जाता है कि नीचे दिया गया वॉलेट इस मूल कृति के 1/1 NFT का वैध मालिक है।',
    nftText: 'इस NFT का डेटा Base नेटवर्क पर सार्वजनिक और स्थायी रूप से दर्ज है।', verify: 'Basescan पर जाँचें',
    traits: 'विशेषताएँ', gallery: 'गैलरी', slot: 'स्थान', style: 'शैली', palette: 'रंग-पट्टिका', mood: 'भाव', era: 'शैली का युग', subject: 'विषय', orient: 'अभिविन्यास', edition: 'संस्करण', creator: 'रचनाकार', year: 'वर्ष',
    orients: { P: 'पोर्ट्रेट', L: 'लैंडस्केप', S: 'वर्गाकार' },
    moods: { warmLight: 'गर्म और उजला', warmDark: 'गर्म और नाटकीय', coolLight: 'ठंडा और शांत', coolDark: 'ठंडा और रहस्यमय' },
    subjects: { landscape: 'प्राकृतिक दृश्य', sea: 'समुद्र और तट', city: 'शहर और सड़क', figure: 'आकृति और पोर्ट्रेट', still: 'स्थिर जीवन', interior: 'आंतरिक दृश्य', animal: 'जीव-जंतु', myth: 'मिथक और किंवदंती', abstract: 'अमूर्त', other: 'काल्पनिक दृश्य' },
    since: 'प्राप्त करने की तिथि', mint: 'मिंट (लेनदेन)', scan: 'प्रामाणिकता जाँचें: QR कोड स्कैन करें या rubiy.de/pruefen खोलें।', back: 'मेरे खाते पर',
    vTitle: 'प्रमाणपत्र जाँचें', vLead: 'प्रमाणपत्र पर छपा नंबर और वॉलेट पता दर्ज करें। स्वामित्व हम सीधे Base ब्लॉकचेन से पढ़ते हैं।', vGo: 'जाँचें', vOk: 'असली और मान्य', vOkText: 'दिया गया वॉलेट इस NFT का मालिक है। अभी-अभी Base पर जाँचा गया।', vMoved: 'असली, लेकिन अब मान्य नहीं', vMovedText: 'यह NFT अब किसी दूसरे वॉलेट के पास है। आज का मालिक rubiy.de पर अपना प्रमाणपत्र पाता है।', vBad: 'मान्य नहीं', vBadText: 'नंबर और वॉलेट मेल नहीं खाते। कृपया दोनों को प्रमाणपत्र से मिलाएँ।', vWait: 'नंबर असली, स्वामित्व की पुष्टि बाकी', vWaitText: 'नंबर सही है। ब्लॉकचेन अभी उत्तर नहीं दे रहा; कृपया थोड़ी देर में पेज फिर से लोड करें।',
  },
  ja: {
    inc: 'この作品に付属するもの', incAll: 'すべてのNFTに付属するもの',
    items: ['所有証明書：お客様のウォレット宛てに発行。番号とQRコードで、どなたでもオンラインで確認できます。', 'NFT証明書：NFTのコントラクト、トークン番号、ネットワークを記載。印刷もPDF保存も可能です。', '最高解像度のマスター：透かしなしの画像をアカウントからダウンロードできます（個人利用）。', '請求書：ご購入と同時に自動で発行され、アカウントに保存されます。', 'キャンバスのプレゼント（{min}以上）：作品を大判のアーティストキャンバスに。額なし、世界中へ送料無料でお届けします。'],
    dl: '最高解像度のマスターをダウンロード', dlNote: 'ダウンロード中に鮮明に拡大され、数十MBになることもあります。拡大したファイルは保存されません。',
    cOwn: '所有証明書', cNft: 'NFT証明書', print: '印刷 / PDFで保存',
    work: '作品', artist: 'アーティスト', owner: '所有者のウォレット', issued: '発行日', number: '証明書番号',
    ownText: '下記のウォレットが、この原作品の1/1 NFTの正当な所有者であることを証明します。',
    nftText: 'このNFTのデータは、Baseネットワーク上に公開かつ恒久的に記録されています。', verify: 'Basescanで確認',
    traits: '属性', gallery: 'ギャラリー', slot: 'スロット', style: 'スタイル', palette: 'パレット', mood: 'ムード', era: '様式の時代', subject: '主題', orient: '向き', edition: 'エディション', creator: 'クリエイター', year: '年',
    orients: { P: '縦長', L: '横長', S: '正方形' },
    moods: { warmLight: '暖かく明るい', warmDark: '暖かくドラマチック', coolLight: '涼しく穏やか', coolDark: '涼しく神秘的' },
    subjects: { landscape: '風景', sea: '海と海岸', city: '街と通り', figure: '人物と肖像', still: '静物', interior: '室内', animal: '動物', myth: '神話と伝説', abstract: '抽象', other: '空想の情景' },
    since: '取得日', mint: 'ミント（トランザクション）', scan: '真正性の確認：QRコードを読み取るか、rubiy.de/pruefen を開いてください。', back: 'マイアカウントへ',
    vTitle: '証明書を確認する', vLead: '証明書に記載された番号とウォレットアドレスを入力してください。所有者はBaseブロックチェーンから直接読み取ります。', vGo: '確認する', vOk: '本物・有効です', vOkText: '記載のウォレットがこのNFTを所有しています。たった今Baseで確認しました。', vMoved: '本物ですが、現在は有効ではありません', vMovedText: 'このNFTは別のウォレットに移りました。現在の所有者は rubiy.de でご自身の証明書を取得できます。', vBad: '無効です', vBadText: '番号とウォレットが一致しません。証明書の記載と照らし合わせてください。', vWait: '番号は本物、所有は未確認', vWaitText: '番号は正しいものです。ただいまブロックチェーンが応答していません。少し後に再読み込みしてください。',
  },
  zh: {
    inc: '本作品附带', incAll: '每件 NFT 均附带',
    items: ['所有权证书：以您的钱包名义签发，附编号和二维码，任何人都可在线核验。', 'NFT 证书：载明您的 NFT 的合约、代币编号和网络，可打印或保存为 PDF。', '最高分辨率母版：可在您的账户中下载无水印版本，供个人使用。', '发票：随购买自动开具，并保存在您的账户中。', '赠送画布（{min} 起）：您的作品以大尺寸呈现在艺术画布上，无画框，全球免费配送。'],
    dl: '下载最高分辨率母版', dlNote: '下载时清晰放大，文件常达数十MB；放大后的文件不会保存。',
    cOwn: '所有权证书', cNft: 'NFT证书', print: '打印 / 另存为PDF',
    work: '作品', artist: '艺术家', owner: '所有者钱包', issued: '签发日期', number: '证书编号',
    ownText: '兹证明下列钱包为本原创作品1/1 NFT的合法所有者。',
    nftText: '此NFT的数据公开且永久地记录在Base网络上。', verify: '在Basescan上查验',
    traits: '属性', gallery: '画廊', slot: '位置', style: '风格', palette: '色板', mood: '氛围', era: '风格年代', subject: '题材', orient: '方向', edition: '版本', creator: '创作者', year: '年份',
    orients: { P: '竖幅', L: '横幅', S: '方形' },
    moods: { warmLight: '温暖明亮', warmDark: '温暖而富戏剧性', coolLight: '清凉宁静', coolDark: '清凉神秘' },
    subjects: { landscape: '风景', sea: '海洋与海岸', city: '城市与街道', figure: '人物与肖像', still: '静物', interior: '室内', animal: '动物', myth: '神话与传说', abstract: '抽象', other: '想象场景' },
    since: '取得日期', mint: '铸造（交易）', scan: '核验真伪：扫描二维码或打开 rubiy.de/pruefen。', back: '前往我的账户',
    vTitle: '核验证书', vLead: '请输入证书上印有的编号和钱包地址。所有权直接从 Base 区块链读取。', vGo: '核验', vOk: '真实有效', vOkText: '所示钱包拥有此 NFT。刚刚在 Base 上完成核验。', vMoved: '真实，但已不再有效', vMovedText: '该 NFT 现已属于另一个钱包。当前所有者可在 rubiy.de 获得自己的证书。', vBad: '无效', vBadText: '编号与钱包不匹配。请与证书上的信息核对。', vWait: '编号真实，所有权待确认', vWaitText: '编号正确。区块链暂时没有响应，请稍后重新加载页面。',
  },
  ko: {
    inc: '이 작품과 함께 제공되는 것', incAll: '모든 NFT와 함께 드리는 것',
    items: ['소유권 증명서: 회원님의 지갑 앞으로 발급되며, 번호와 QR 코드로 누구나 온라인에서 확인할 수 있습니다.', 'NFT 증명서: NFT의 컨트랙트, 토큰 번호, 네트워크를 담아 인쇄하거나 PDF로 저장할 수 있습니다.', '최고 해상도 마스터: 내 계정에서 워터마크 없이 다운로드할 수 있습니다(개인용).', '청구서: 구매와 동시에 자동으로 발행되어 계정에 보관됩니다.', '캔버스 선물({min}부터): 작품을 대형 아티스트 캔버스에 담아 액자 없이 전 세계 무료 배송해 드립니다.'],
    dl: '최고 해상도 마스터 다운로드', dlNote: '다운로드하는 동안 선명하게 확대되며 수십 MB에 이를 수 있습니다. 확대된 파일은 저장되지 않습니다.',
    cOwn: '소유권 증명서', cNft: 'NFT 증명서', print: '인쇄 / PDF로 저장',
    work: '작품', artist: '작가', owner: '소유자 지갑', issued: '발급일', number: '증명서 번호',
    ownText: '아래 지갑이 이 원작의 1/1 NFT의 정당한 소유자임을 증명합니다.',
    nftText: '이 NFT의 데이터는 Base 네트워크에 공개적이고 영구적으로 기록되어 있습니다.', verify: 'Basescan에서 확인',
    traits: '속성', gallery: '갤러리', slot: '슬롯', style: '스타일', palette: '팔레트', mood: '분위기', era: '양식의 시대', subject: '주제', orient: '방향', edition: '에디션', creator: '크리에이터', year: '연도',
    orients: { P: '세로형', L: '가로형', S: '정사각형' },
    moods: { warmLight: '따뜻하고 밝음', warmDark: '따뜻하고 극적임', coolLight: '시원하고 차분함', coolDark: '시원하고 신비로움' },
    subjects: { landscape: '풍경', sea: '바다와 해안', city: '도시와 거리', figure: '인물과 초상', still: '정물', interior: '실내', animal: '동물', myth: '신화와 전설', abstract: '추상', other: '상상의 장면' },
    since: '취득일', mint: '민팅(트랜잭션)', scan: '진위 확인: QR 코드를 스캔하거나 rubiy.de/pruefen 을 여세요.', back: '내 계정으로',
    vTitle: '증명서 확인', vLead: '증명서에 적힌 번호와 지갑 주소를 입력하세요. 소유 여부는 Base 블록체인에서 직접 읽어 옵니다.', vGo: '확인', vOk: '진품이며 유효합니다', vOkText: '표시된 지갑이 이 NFT를 소유하고 있습니다. 방금 Base에서 확인했습니다.', vMoved: '진품이지만 더 이상 유효하지 않습니다', vMovedText: '이 NFT는 현재 다른 지갑의 소유입니다. 현재 소유자는 rubiy.de에서 자신의 증명서를 받을 수 있습니다.', vBad: '유효하지 않습니다', vBadText: '번호와 지갑이 일치하지 않습니다. 증명서의 내용과 비교해 주세요.', vWait: '번호는 진품, 소유 확인 대기', vWaitText: '번호는 맞습니다. 지금 블록체인이 응답하지 않습니다. 잠시 후 페이지를 새로 고쳐 주세요.',
  },
};
export const LANGS_EXTRA = Object.keys(TX);
export const xt = (lang) => TX[lang] || TX.en;

// "Lead: rest" → <b>Lead</b>: rest (also with the full-width colon of Japanese and Chinese).
const lead = (s) => { const i = s.search(/[:：]/); return i > 0 ? `<b>${esc(s.slice(0, i))}</b>${esc(s.slice(i))}` : esc(s); };
const hallSlot = (id) => Number(/-(\d{2,4})$/.exec(String(id || ''))?.[1] || 0);

// The traits card of an NFT (owner: like axto.io): every value comes from the work and its hall.
export function traitsCard(lang, w, g, galleryLabel) {
  const x = xt(lang);
  const sw = (w.colors || []).filter((c) => rgb(c)).slice(0, 6).map((c) => `<i style="background:${esc(c)}" title="${esc(c)}"></i>`).join('');
  const style = String(g?.line?.[lang] || g?.line?.en || '').split(/\s[–—]\s/)[0];
  const mood = moodKey(w.colors);
  const rows = [
    [x.gallery, galleryLabel], [x.slot, `Nº ${String(hallSlot(w.id)).padStart(2, '0')}`], [x.style, style],
    [x.palette, sw ? `<span class="palette">${sw}</span>` : '', true], [x.mood, mood ? x.moods[mood] : ''], [x.era, ERA[w.gallery] || ''],
    [x.subject, x.subjects[subjectKey(w)]], [x.orient, x.orients[w.orient] || ''], [x.edition, '1/1'], [x.creator, 'Rubiy'],
    [x.year, String(w.created || '').slice(0, 4) || String(new Date().getUTCFullYear())],
  ].filter(([, v]) => v);
  return `<section class="nft-sifat"><h2 class="display small">${esc(x.traits)}</h2><div class="sifat-grid">${rows.map(([k, v, raw]) => `<div class="sifat"><span>${esc(k)}</span><b>${raw ? v : esc(v)}</b></div>`).join('')}</div></section>`;
}


// "What comes with this work": the certificates, the master, the invoice, and the free canvas where the price reaches it.
export function includesBlock(lang, price, min, usd) {
  const x = xt(lang), items = price >= min ? x.items : x.items.slice(0, 4);
  return `<section class="nft-includes"><h2 class="display small">${esc(price === Infinity ? x.incAll : x.inc)}</h2><ul class="nft-benefits">${items.map((b) => `<li>${lead(b.replace('{min}', usd(lang, min)))}</li>`).join('')}</ul></section>`;
}

// Member portal: the certificates, the master (enlarged while it downloads) and the invoice of an NFT the member holds.
export function memberLinks(lang, id, prefix, bill) {
  const x = xt(lang), at = `${prefix}/konto/zertifikat/${esc(id)}`;
  const doc = (href, label) => `<a class="btn ghost" href="${href}" target="_blank" rel="noopener">${esc(label)}</a>`;
  return `<p class="btn-row nft-docs">${doc(at, x.cOwn)} ${doc(`${at}?art=nft`, x.cNft)}${bill ? ` ${doc(esc(bill.href), bill.label)}` : ''}</p>
<p class="btn-row"><a class="btn gold" href="/api/konto/master/${esc(id)}.jpg" download>${esc(x.dl)}</a></p><p class="small muted">${esc(x.dlNote)}</p>`;
}
