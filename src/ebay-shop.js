// /admin/ebay – the owner's eBay showcase (1 Jan 2027: „etalasenya lebih profesional, mudah dibaca dan difilter … bikin tombol jual
// ke eBay atau engga, tapi jangan dijual dulu“). Every Rubiy work on every product of Printify and Printful, the products in the
// owner's own Printify/Printful stores (catalog/ebay.json, studio/ebay.mjs), the owner's article websites (src/websites.js), and for each one a choice: sell on eBay or not.
// This module keeps the choice and shows the finished ad. Only the tab "Ads" (src/ebay-tayang.js) sends something to eBay, when the owner presses a button.
import { getJSON, putJSON } from './store.js';
import { esc } from './util.js';
import { loadIndex, loadCatalog, loadRates, loadWork, offers, quoteOf } from './catalog.js';
import { LINES } from './lines.js';
import { GALLERIES, gallery } from './galleries.js';
import { workTitle, workStory } from './worktext.js';
import { settings, pretty } from './pricing.js';
import { pfProducts, pfName, pfSettings } from './printful-shop.js';
import { KINDS, KIND_NAMES } from './printful.js';
import { account, orders, ebayMode, nftReady, NFT_RULE } from './ebay.js';
import { WM } from './pages.js';
import { US_FEE, US_KINDS, usd, usSizes, firstSize, usTitle, usText, frameMax } from './ebay-us.js';
import { adsTab, adsText, loadAds, publish, withdraw, BATCH } from './ebay-tayang.js';
import { loadSites, siteTitle, siteText, siteLang, advice, SITE_PROMO, WAYS, WAY, FLOOR } from './websites.js';

const KEY = 'config/ebay-jual.json';
const PER = 24, MAX = 3000;
export const MARKETS = { EBAY_DE: ['eBay.de', 'de'], EBAY_GB: ['eBay.co.uk', 'en'], EBAY_US: ['eBay.com', 'en'] };
// eBay's commission for business sellers without a shop (ebay.de, 1 Jul 2026): 14 % home and furnishing, 12 % art and clothing,
// plus €0.45 per order above €10. One percentage for all, the highest of them, changeable by the owner.
const FEE = { pct: 14, fix: 0.45 };
export const PROMO = {
  de: 'Rubiy – originale digitale Kunst. Jedes Motiv entsteht im Rubiy-Studio und wird erst nach Ihrer Bestellung für Sie gedruckt. Folgen Sie Rubiy bei eBay: In unseren anderen Angeboten finden Sie weitere Werke aus den zehn Hallen von Rubiy.',
  en: 'Rubiy – original digital art. Every motif is created in the Rubiy studio and printed for you only after you order. Follow Rubiy on eBay: our other listings show more works from the ten halls of Rubiy.',
};
// What eBay forbids in an ad: addresses of other websites (also as plain text), e-mail addresses and phone numbers.
export const forbidden = (s) => /https?:|www\.|[\w-]\s*\.\s*(?:de|com|net|org|eu|shop|store|info|biz|io|co|uk|es|id)\b|@[\w-]+\.|\+?\d[\d\s/().-]{7,}\d/i.test(String(s || ''));

const T = {
  id: {
    tabs: { etalase: 'Etalase', dijual: 'Dipilih untuk dijual', iklan: 'Iklan eBay', toko: 'Akun & toko', pesanan: 'Pesanan eBay', atur: 'Pengaturan' },
    safe: 'Tombol Jual menandai barang, lalu iklannya disiapkan otomatis setiap jam. Iklan baru tampil di eBay setelah Anda menekan Tayangkan di menu Iklan eBay, dan hanya yang biaya pasangnya $0.',
    acc: 'Akun eBay', on: 'Terhubung', off: 'Belum terhubung', store: 'Toko eBay di', chosen: 'Dipilih', of: 'produk', read: 'dibaca', noStore: 'belum terbaca',
    source: 'Sumber', works: 'Karya Rubiy', stores: 'Desain di toko', best: 'Disarankan untuk eBay', made: 'Karya dari aula Rubiy, dicetak {p}', own: 'Desain yang dibuat di {p}', prints: 'jenis produk', onSale: 'dipilih untuk dijual', every: 'Semua',
    about: { printful: 'Jangkauan eBay lebih luas: toko Printful terhubung lewat ebay.com dan iklannya ikut tampil di situs eBay negara lain. Pusat cetaknya ada di Amerika, Kanada, Meksiko, Inggris, Latvia, dan Spanyol, ditambah mitra di Jepang, Brasil, dan Australia.', printify: 'Sambungan eBay milik Printify hanya untuk eBay Amerika (ebay.com) dan meminta penjual yang terdaftar di Amerika. Untuk pembeli di luar Amerika, pakai Printful.' }, product: 'Produk cetak', hall: 'Aula', all: 'Semua', shape: 'Bentuk', shapes: { P: 'Tegak', L: 'Mendatar', S: 'Persegi' },
    status: 'Status', yes: 'Jual', no: 'Tidak', notyet: 'Belum dipilih', sort: 'Urutan', newest: 'Terbaru', oldest: 'Terlama', az: 'Nama A–Z', search: 'Cari judul atau kode…', apply: 'Tampilkan', reset: 'Hapus filter',
    found: 'produk ditemukan', none: 'Tidak ada yang cocok dengan filter ini.', allYes: 'Jual semua di halaman ini', allNo: 'Batalkan semua di halaman ini', sizes: 'ukuran/varian', detail: 'Lihat iklan', shop: 'harga rubiy.de', prev: '← Sebelumnya', next: 'Berikutnya →',
    page: 'Halaman', marked: 'Dijual', unfit: 'Tidak ada ukuran yang pas untuk karya ini', storeEmpty: 'Toko {p} Anda sudah terbaca, tetapi belum berisi desain. Desain yang Anda buat di {p} muncul di sini otomatis setiap jam.', live: 'sudah di eBay', draft: 'belum di eBay',
    back: '← Kembali ke etalase', preview: 'Tampilan iklan', edit: 'Ubah iklan ini', title: 'Judul (maks. 80 huruf)', extra: 'Kalimat tambahan (opsional)', plus: 'Tambah/kurangi harga ({c})', mult: 'Ubah pengali harga', multNote: 'Harga di eBay.com sama dengan di rubiy.de: harga asli Printful dikali pengali Anda, ongkir dan komisi eBay sudah termasuk. Harga asli tidak pernah tampil di iklan.', pickSize: 'Ukuran yang dijual', pickAuto: 'Otomatis', usShip: 'Ongkir di dalam Amerika sudah termasuk', usNote: 'Sisa = harga eBay dikurangi komisi eBay, biaya cetak, dan ongkir; sebelum pajak. Biaya cetak dan ongkir baru ditagih Printful setelah ada pesanan.', noUs: 'Produk ini belum bisa disiapkan untuk eBay.com: pembeli harus memilih ukuran atau tipe sendiri, atau stoknya tidak ada di Amerika.', onlyPf: 'Iklan eBay.com disiapkan dari produk Printful. Pilih karya yang sama di menu Printful.', save: 'Simpan', auto: 'Kembalikan ke otomatis', saved: 'Disimpan.',
    size: 'Ukuran / varian', price: 'Harga eBay', fee: 'Komisi eBay', cost: 'Cetak & kirim', left: 'Sisa', shipFree: 'Ongkir ke Jerman sudah termasuk', note: 'Sisa = harga eBay dikurangi komisi eBay, biaya cetak, PPN cetak, dan ongkir; sebelum pajak usaha.',
    bad: 'Tidak disimpan: eBay melarang alamat situs, email, dan nomor telepon di dalam iklan, dan akun bisa diblokir. Tulis nama Rubiy saja.',
    set: 'Pengaturan iklan', market: 'Situs eBay', lang: 'Bahasa iklan', promo: 'Kalimat promosi Rubiy', promoNote: 'Selalu ditambahkan di akhir setiap deskripsi. eBay melarang menulis alamat situs (seperti nama domain) di iklan, jadi yang dipromosikan nama Rubiy.', pct: 'Komisi eBay (%)', fix: 'Biaya tetap per pesanan ({c})',
    feeNote: 'Komisi eBay.com: 13,6% dari penjualan ditambah $0.40 per pesanan, dan 1,65% untuk penjual dari luar Amerika. Komisi dipotong eBay dari uang penjualan dan sudah dihitung ke harga, jadi yang menanggung pembeli.',
    free: 'Aturan supaya tetap gratis', freeList: ['Tidak berlangganan eBay Shop (berbayar per bulan).', 'Tidak memakai iklan berbayar atau fitur tambahan eBay.', 'eBay.com memberi 250 iklan gratis per bulan; berikutnya $0.35 per iklan. Karena itu biaya setiap iklan ditanyakan dulu ke eBay, dan yang tidak $0 ditolak otomatis dengan pemberitahuan.'],
    conn: 'Hubungkan lagi', connect: 'Hubungkan', since: 'terhubung sejak', missing: 'kunci belum ada', seller: 'Pendaftaran penjual', done: 'selesai', notDone: 'belum selesai', limit: 'Batas jual per bulan', items: 'barang', policies: 'Aturan kirim, bayar, retur', location: 'Lokasi barang', noAnswer: 'eBay belum menjawab', sandbox: 'Sandbox (uji coba)',
    stTitle: 'Toko yang terbaca', kind: 'Jenis', products: 'Produk', hourly: 'Dibaca otomatis setiap jam.', noOrders: 'Belum ada pesanan dari eBay.', order: 'Pesanan', date: 'Tanggal', total: 'Jumlah', what: 'Barang', noneChosen: 'Belum ada yang dipilih. Tekan Jual di etalase.',
    sites: 'Website artikel', site: 'Website', articles: 'artikel', inEn: 'versi Inggris', tools: 'alat', blank: 'Harga belum diisi', advised: 'rekomendasi', useIt: 'Pakai harga rekomendasi', yourPrice: 'Harga jual ({c}), boleh dikosongkan', how: 'Cara penjualan', floor: 'Tolak tawaran di bawah (%)', start: 'Harga mulai lelang = harga jual', subject: 'Jenis', magazines: 'Majalah artikel', apps: 'Aplikasi web', langs: 'Bahasa', visit: 'Buka website',
    how1: 'Saran kami: harga tetap dengan tawaran', howWhy: 'Website tanpa catatan pendapatan paling sering terjual lewat tawar-menawar. Lelang dari $1 berisiko terjual terlalu murah, jadi hanya cocok bila Anda memasang harga mulai yang rela dilepas.', advWhy: 'Harga saran dihitung dari jumlah artikel, versi Inggris, dan alat di website itu, lalu dijaga di kisaran harga jual website sejenis yang belum punya pendapatan (sekitar $300 sampai $1,700). Aplikasi web memakai perkiraan tersendiri. Semua angka bisa Anda ubah.',
    tested: 'Lulus uji', untested: 'Belum lulus uji, jadi belum dijual', domainOnly: 'eBay hanya menerima barang digital seperti ini bila dijual bersama domainnya, jadi setiap iklan menyebut domain sebagai barang utamanya.', waiting: 'Belum ditampilkan karena domainnya sedang tidak menampilkan website Anda:', nft: 'Syarat eBay untuk NFT', nftOk: 'Sudah memenuhi syarat', nftNo: 'Belum memenuhi syarat', nftDays: 'hari aktif jualan', nftOrders: 'transaksi 12 bulan', nftSales: 'penjualan 12 bulan', nftNote: 'Tanda ini dihitung otomatis dari data eBay setiap halaman dibuka. NFT-nya sendiri ada di etalase axto, bukan di sini.',
  },
  en: {
    tabs: { etalase: 'Showcase', dijual: 'Chosen to sell', iklan: 'eBay ads', toko: 'Account & stores', pesanan: 'eBay orders', atur: 'Settings' },
    safe: 'The Sell button marks goods, and their ads are prepared every hour. An ad appears on eBay only after you press Put online under eBay ads, and only if its listing fee is $0.',
    acc: 'eBay account', on: 'Connected', off: 'Not connected', store: 'eBay store at', chosen: 'Chosen', of: 'products', read: 'read', noStore: 'not visible yet',
    source: 'Source', works: 'Rubiy works', stores: 'Designs in the store', best: 'Recommended for eBay', made: 'Works from the Rubiy halls, printed by {p}', own: 'Designs made in {p}', prints: 'kinds of product', onSale: 'chosen to sell', every: 'All',
    about: { printful: 'Wider reach on eBay: a Printful store connects through ebay.com and its listings also appear on the eBay sites of other countries. Its print centres are in the United States, Canada, Mexico, the United Kingdom, Latvia and Spain, with partners in Japan, Brazil and Australia.', printify: 'Printify’s own eBay connection works for eBay US (ebay.com) only and asks for a seller registered in the United States. For buyers elsewhere, use Printful.' }, product: 'Printed product', hall: 'Hall', all: 'All', shape: 'Format', shapes: { P: 'Portrait', L: 'Landscape', S: 'Square' },
    status: 'Status', yes: 'Sell', no: 'Don’t', notyet: 'Not chosen', sort: 'Order', newest: 'Newest', oldest: 'Oldest', az: 'Name A–Z', search: 'Search title or code…', apply: 'Show', reset: 'Clear filters',
    found: 'products found', none: 'Nothing matches this filter.', allYes: 'Sell all on this page', allNo: 'Unmark all on this page', sizes: 'sizes/variants', detail: 'View ad', shop: 'rubiy.de price', prev: '← Previous', next: 'Next →',
    page: 'Page', marked: 'Selling', unfit: 'No size fits this work', storeEmpty: 'Your {p} store is visible but holds no designs yet. Designs you make in {p} appear here by themselves every hour.', live: 'on eBay', draft: 'not on eBay',
    back: '← Back to the showcase', preview: 'How the ad looks', edit: 'Change this ad', title: 'Title (80 characters at most)', extra: 'Extra sentence (optional)', plus: 'Add to / take off the price ({c})', mult: 'Change the price factor', multNote: 'Prices on eBay.com are the same as on rubiy.de: Printful’s own price times your factor, with shipping and eBay’s commission included. The original price never appears in an ad.', pickSize: 'Size on sale', pickAuto: 'Automatic', usShip: 'Shipping inside the United States included', usNote: 'Left over = eBay price less eBay commission, printing and shipping; before taxes. Printful charges printing and shipping only once there is an order.', noUs: 'This product cannot be prepared for eBay.com yet: the buyer would have to choose a size or model, or it is out of stock in the United States.', onlyPf: 'Ads for eBay.com are prepared from Printful products. Choose the same work under Printful.', save: 'Save', auto: 'Back to automatic', saved: 'Saved.',
    size: 'Size / variant', price: 'eBay price', fee: 'eBay commission', cost: 'Print & shipping', left: 'Left over', shipFree: 'Shipping to Germany included', note: 'Left over = eBay price less eBay commission, printing, the VAT on printing and shipping; before business taxes.',
    bad: 'Not saved: eBay forbids website addresses, e-mail addresses and phone numbers in ads and can suspend the account. Write only the name Rubiy.',
    set: 'Ad settings', market: 'eBay site', lang: 'Ad language', promo: 'Rubiy promotion text', promoNote: 'Always added at the end of every description. eBay forbids website addresses (such as a domain name) in ads, so the name Rubiy is what is promoted.', pct: 'eBay commission (%)', fix: 'Fixed fee per order ({c})',
    feeNote: 'eBay.com’s commission: 13.6% of the sale plus $0.40 per order, and 1.65% for sellers outside the United States. eBay takes it out of the sale money; it is already part of the price, so the buyer bears it.',
    free: 'Rules that keep it free', freeList: ['No eBay Shop subscription (monthly fee).', 'No paid promotion and no paid listing extras.', 'eBay.com gives 250 free ads a month; after that an ad costs $0.35. So eBay is asked for the fee of every ad first, and any that is not $0 is refused automatically with a notice.'],
    conn: 'Connect again', connect: 'Connect', since: 'connected since', missing: 'keys missing', seller: 'Seller registration', done: 'complete', notDone: 'not complete', limit: 'Monthly selling limit', items: 'items', policies: 'Shipping, payment, return policies', location: 'Item location', noAnswer: 'no answer from eBay yet', sandbox: 'Sandbox (testing)',
    stTitle: 'Stores that are visible', kind: 'Kind', products: 'Products', hourly: 'Read automatically every hour.', noOrders: 'No eBay orders yet.', order: 'Order', date: 'Date', total: 'Amount', what: 'Items', noneChosen: 'Nothing chosen yet. Press Sell in the showcase.',
    sites: 'Article websites', site: 'Website', articles: 'articles', inEn: 'in English', tools: 'tools', blank: 'No price yet', advised: 'recommended', useIt: 'Use the recommended price', yourPrice: 'Selling price ({c}), may stay empty', how: 'Way of selling', floor: 'Decline offers below (%)', start: 'Starting price of an auction = selling price', subject: 'Kind', magazines: 'Article magazines', apps: 'Web apps', langs: 'Language', visit: 'Open the website',
    how1: 'Our advice: fixed price with offers', howWhy: 'Websites without an income record mostly sell through negotiation. An auction from $1 can end far too low, so it only fits with a starting price you would accept.', advWhy: 'The recommended price follows the number of articles, English versions and tools, kept inside what comparable websites without income fetch (about $300 to $1,700). Web apps have an estimate of their own. You can change every figure.',
    tested: 'Passed its test', untested: 'Has not passed its test, so it is not sold yet', domainOnly: 'eBay accepts digital goods like these only together with their domain, so every ad names the domain as the main item.', waiting: 'Not shown because the domain does not show your website at the moment:', nft: 'eBay’s conditions for NFTs', nftOk: 'Conditions met', nftNo: 'Conditions not met yet', nftDays: 'days of selling', nftOrders: 'orders in 12 months', nftSales: 'sales in 12 months', nftNote: 'Worked out automatically from eBay’s data whenever this page opens. The NFTs themselves are in the axto showcase, not here.',
  },
  de: {
    tabs: { etalase: 'Schaufenster', dijual: 'Zum Verkauf gewählt', iklan: 'eBay-Anzeigen', toko: 'Konto & Shops', pesanan: 'eBay-Bestellungen', atur: 'Einstellungen' },
    safe: 'Der Knopf Verkaufen merkt die Ware, ihre Anzeige entsteht jede Stunde. Sie erscheint bei eBay erst, wenn Sie unter eBay-Anzeigen auf Online stellen drücken, und nur bei $0 Angebotsgebühr.',
    acc: 'eBay-Konto', on: 'Verbunden', off: 'Nicht verbunden', store: 'eBay-Shop bei', chosen: 'Gewählt', of: 'Produkte', read: 'gelesen', noStore: 'noch nicht sichtbar',
    source: 'Quelle', works: 'Rubiy-Werke', stores: 'Entwürfe im Shop', best: 'Empfohlen für eBay', made: 'Werke aus den Rubiy-Hallen, gedruckt von {p}', own: 'Entwürfe, die in {p} entstanden sind', prints: 'Produktarten', onSale: 'zum Verkauf gewählt', every: 'Alle',
    about: { printful: 'Größere Reichweite bei eBay: Ein Printful-Shop ist über ebay.com verbunden, und seine Angebote erscheinen auch auf den eBay-Seiten anderer Länder. Druckzentren stehen in den USA, Kanada, Mexiko, Großbritannien, Lettland und Spanien, dazu Partner in Japan, Brasilien und Australien.', printify: 'Die eBay-Verbindung von Printify gilt nur für eBay USA (ebay.com) und verlangt einen in den USA registrierten Verkäufer. Für Käufer in anderen Ländern Printful nutzen.' }, product: 'Druckprodukt', hall: 'Halle', all: 'Alle', shape: 'Format', shapes: { P: 'Hochformat', L: 'Querformat', S: 'Quadrat' },
    status: 'Status', yes: 'Verkaufen', no: 'Nicht', notyet: 'Nicht gewählt', sort: 'Reihenfolge', newest: 'Neueste', oldest: 'Älteste', az: 'Name A–Z', search: 'Titel oder Code suchen…', apply: 'Anzeigen', reset: 'Filter löschen',
    found: 'Produkte gefunden', none: 'Nichts passt zu diesem Filter.', allYes: 'Alle auf dieser Seite verkaufen', allNo: 'Alle auf dieser Seite abwählen', sizes: 'Größen/Varianten', detail: 'Anzeige ansehen', shop: 'Preis bei rubiy.de', prev: '← Zurück', next: 'Weiter →',
    page: 'Seite', marked: 'Verkauf', unfit: 'Keine Größe passt zu diesem Werk', storeEmpty: 'Ihr {p}-Shop ist sichtbar, enthält aber noch keine Entwürfe. Entwürfe, die Sie in {p} anlegen, erscheinen hier jede Stunde von selbst.', live: 'bei eBay', draft: 'nicht bei eBay',
    back: '← Zurück zum Schaufenster', preview: 'So sieht die Anzeige aus', edit: 'Diese Anzeige ändern', title: 'Titel (höchstens 80 Zeichen)', extra: 'Zusätzlicher Satz (optional)', plus: 'Preis erhöhen/senken ({c})', mult: 'Preisfaktor ändern', multNote: 'Die Preise bei eBay.com sind dieselben wie bei rubiy.de: Printfuls eigener Preis mal Ihr Faktor, Versand und eBay-Provision enthalten. Der Einkaufspreis steht nie in einer Anzeige.', pickSize: 'Größe im Verkauf', pickAuto: 'Automatisch', usShip: 'Versand innerhalb der USA enthalten', usNote: 'Rest = eBay-Preis abzüglich eBay-Provision, Druck und Versand; vor Steuern. Printful berechnet Druck und Versand erst bei einer Bestellung.', noUs: 'Dieses Produkt lässt sich für eBay.com noch nicht vorbereiten: Käufer müssten Größe oder Modell wählen, oder es ist in den USA nicht vorrätig.', onlyPf: 'Anzeigen für eBay.com entstehen aus Printful-Produkten. Bitte dasselbe Werk unter Printful wählen.', save: 'Speichern', auto: 'Zurück auf automatisch', saved: 'Gespeichert.',
    size: 'Größe / Variante', price: 'eBay-Preis', fee: 'eBay-Provision', cost: 'Druck & Versand', left: 'Rest', shipFree: 'Versand nach Deutschland enthalten', note: 'Rest = eBay-Preis abzüglich eBay-Provision, Druck, MwSt. auf den Druck und Versand; vor Unternehmenssteuern.',
    bad: 'Nicht gespeichert: eBay verbietet Website-Adressen, E-Mail-Adressen und Telefonnummern in Anzeigen und kann das Konto sperren. Bitte nur den Namen Rubiy schreiben.',
    set: 'Anzeigen-Einstellungen', market: 'eBay-Seite', lang: 'Sprache der Anzeige', promo: 'Werbetext für Rubiy', promoNote: 'Steht immer am Ende jeder Beschreibung. eBay verbietet Website-Adressen (wie Domainnamen) in Anzeigen, darum wird der Name Rubiy beworben.', pct: 'eBay-Provision (%)', fix: 'Fester Betrag je Bestellung ({c})',
    feeNote: 'Provision bei eBay.com: 13,6 % des Verkaufs plus $0,40 je Bestellung und 1,65 % für Verkäufer außerhalb der USA. eBay zieht sie vom Verkaufserlös ab; sie ist im Preis schon enthalten, der Käufer trägt sie also.',
    free: 'Regeln, damit es kostenlos bleibt', freeList: ['Kein eBay-Shop-Abonnement (monatliche Gebühr).', 'Keine bezahlte Werbung und keine bezahlten Zusatzoptionen.', 'eBay.com gibt 250 kostenlose Anzeigen im Monat; danach kostet eine Anzeige $0,35. Darum wird die Gebühr jeder Anzeige zuerst bei eBay abgefragt, und was nicht $0 kostet, wird mit Hinweis automatisch abgelehnt.'],
    conn: 'Neu verbinden', connect: 'Verbinden', since: 'verbunden seit', missing: 'Schlüssel fehlen', seller: 'Verkäuferregistrierung', done: 'abgeschlossen', notDone: 'nicht abgeschlossen', limit: 'Monatliches Verkaufslimit', items: 'Artikel', policies: 'Versand-, Zahlungs-, Rückgabebedingungen', location: 'Artikelstandort', noAnswer: 'noch keine Antwort von eBay', sandbox: 'Sandbox (Test)',
    stTitle: 'Sichtbare Shops', kind: 'Art', products: 'Produkte', hourly: 'Wird jede Stunde automatisch gelesen.', noOrders: 'Noch keine eBay-Bestellungen.', order: 'Bestellung', date: 'Datum', total: 'Betrag', what: 'Artikel', noneChosen: 'Noch nichts gewählt. Im Schaufenster auf Verkaufen drücken.',
    sites: 'Artikel-Websites', site: 'Website', articles: 'Artikel', inEn: 'auf Englisch', tools: 'Helfer', blank: 'Noch kein Preis', advised: 'empfohlen', useIt: 'Empfohlenen Preis übernehmen', yourPrice: 'Verkaufspreis ({c}), darf leer bleiben', how: 'Verkaufsart', floor: 'Angebote ablehnen unter (%)', start: 'Startpreis einer Auktion = Verkaufspreis', subject: 'Art', magazines: 'Artikel-Magazine', apps: 'Web-Apps', langs: 'Sprache', visit: 'Website öffnen',
    how1: 'Unser Rat: Festpreis mit Preisvorschlag', howWhy: 'Websites ohne nachgewiesene Einnahmen werden meist ausgehandelt. Eine Auktion ab $1 kann viel zu niedrig enden und passt nur mit einem Startpreis, den Sie annehmen würden.', advWhy: 'Der empfohlene Preis richtet sich nach Artikeln, englischen Fassungen und Helfern und bleibt in dem Bereich, den vergleichbare Websites ohne Einnahmen erzielen (etwa $300 bis $1.700). Web-Apps haben eine eigene Schätzung. Jede Zahl lässt sich ändern.',
    tested: 'Prüfung bestanden', untested: 'Prüfung noch nicht bestanden, daher noch nicht im Verkauf', domainOnly: 'eBay lässt solche digitalen Waren nur zusammen mit der Domain zu, darum nennt jede Anzeige die Domain als Hauptartikel.', waiting: 'Nicht gezeigt, weil die Domain zurzeit nicht Ihre Website zeigt:', nft: 'eBays Bedingungen für NFTs', nftOk: 'Bedingungen erfüllt', nftNo: 'Bedingungen noch nicht erfüllt', nftDays: 'Tage Verkauf', nftOrders: 'Bestellungen in 12 Monaten', nftSales: 'Umsatz in 12 Monaten', nftNote: 'Wird bei jedem Öffnen automatisch aus den eBay-Daten berechnet. Die NFTs selbst stehen im Schaufenster von axto, nicht hier.',
  },
};

const num = (v, d, lo, hi) => { const n = Number(String(v ?? '').replace(',', '.')); return v !== '' && v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : d; };
// Since 1 Jan 2027 the ads are for eBay.com in US dollars (owner: „Pake USD aja“); settings saved before that (v 1) were for eBay.de.
export async function loadChoice(env) {
  const d = (await getJSON(env.DATA, KEY).catch(() => null)) || {}, now = d.v >= 2;
  const market = now && MARKETS[d.market] ? d.market : 'EBAY_US', usa = market === 'EBAY_US';
  return { v: 2, items: d.items || {}, edit: d.edit || {}, market, cur: usa ? 'USD' : 'EUR', lang: now && PROMO[d.lang] ? d.lang : MARKETS[market][1], promo: { ...PROMO, ...(d.promo || {}) }, fee: { ...(usa ? US_FEE : FEE), ...(now ? d.fee || {} : {}) }, contoh: d.contoh || '' };
}
const store = (env, d) => putJSON(env.DATA, KEY, { ...d, updated: new Date().toISOString() });
const ID = /^(?:k:([a-z-]+-\d{2,4}):([a-z-]{3,30}|pf\d{1,6})|(?:py|pf)-\d{1,12}-[\w-]{1,40}|w:([a-z0-9-]+(?:\.[a-z0-9-]+)+))$/;
const workItem = (id) => { const m = ID.exec(id); return m?.[1] ? { work: m[1], key: m[2] } : null; };
const siteItem = (id) => ID.exec(id)?.[3] || null;

// eBay price: the rubiy.de total (shipping to Germany included) with eBay's commission in place of PayPal's fee.
export function ebayPrice(total, s, fee, plus = 0) {
  const net = total * (1 - s.ppRate) - s.ppFixed;
  return pretty((net + fee.fix) / (1 - fee.pct / 100) + plus);
}
const commission = (p, fee) => Math.round((p * fee.pct + fee.fix * 100)) / 100;

const cut = (s, n) => { const t = String(s).replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n + 1); return (c.includes(' ') ? c.slice(0, c.lastIndexOf(' ')) : t.slice(0, n)).replace(/[\s–·,-]+$/, ''); };
export function adTitle(title, product, lang) {
  const tail = lang === 'de' ? ' Kunst Geschenk Rubiy' : ' Art Gift Rubiy';
  const name = product.replace(/\s*[·|].*$/, '').trim(), base = `${title} – ${name}`;
  return base.length + tail.length <= 80 ? base + tail : base.length + 6 <= 80 ? `${base} Rubiy` : cut(base, 80);
}
export function adText(lang, { title, story, offer, sizes, promo, extra }) {
  const de = lang === 'de', li = (x) => `<li>${esc(x)}</li>`;
  const facts = [offer?.facts, ...(offer?.maker?.text || []).slice(0, 6)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && !forbidden(x));
  return `<h3>${esc(title)}</h3>${story ? `<p>${esc(story)}</p>` : ''}${extra ? `<p>${esc(extra)}</p>` : ''}
${facts.length ? `<h4>${de ? 'Das Produkt' : 'The product'}</h4><ul>${facts.map(li).join('')}</ul>` : ''}
${sizes?.length ? `<h4>${de ? 'Größen und Varianten' : 'Sizes and variants'}</h4><ul>${sizes.slice(0, 24).map(li).join('')}</ul>` : ''}
<h4>${de ? 'Gut zu wissen' : 'Good to know'}</h4><ul>${[
    de ? 'Digitales Original des Rubiy-Studios, mit generativer Bildsoftware gestaltet. Sie erhalten einen Druck, kein handgemaltes Bild.' : 'Digital original of the Rubiy studio, made with generative imaging software. You receive a print, not a hand-painted picture.',
    de ? 'Wird nach Ihrer Bestellung einzeln für Sie gefertigt und mit Sendungsverfolgung verschickt.' : 'Made individually for you after you order and shipped with tracking.',
  ].map(li).join('')}</ul>
<p><b>Rubiy</b></p><p>${esc(promo)}</p>`;
}

const cdn = (env) => (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
const euro = (n, lang) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : lang, { style: 'currency', currency: 'EUR' }).format(n);
const q = (o) => { const u = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); return `/admin/ebay${String(u) ? `?${u}` : ''}`; };
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
// Printful first: the owner chose it for eBay (1 Jan 2027) for its wider reach.
const PROVIDER = { printful: 'Printful', printify: 'Printify' };
const makerOf = (id) => (id.startsWith('w:') ? 'site' : id.startsWith('k:') ? (/:pf\d+$/.test(id) ? 'printful' : 'printify') : id.startsWith('pf-') ? 'printful' : 'printify');
const say = (text, by) => text.replaceAll('{p}', PROVIDER[by]);
const GROUP = { ...PROVIDER, situs: 'Website' };
// The address the showcase was opened with, older ones included: one print shop (its works or the designs in its store), or the websites.
function sourceOf(url, pf) {
  const v = (k) => url.searchParams.get(k) || '', old = v('sumber') === 'toko', by = Object.hasOwn(PROVIDER, v('sumber')) ? v('sumber') : Object.hasOwn(PROVIDER, v('cetak')) ? v('cetak') : v('produk') ? (/^pf\d/.test(v('produk')) ? 'printful' : 'printify') : pf ? 'printful' : 'printify';
  return v('sumber') === 'situs' ? { src: 'situs', by: '' } : { src: old || v('lihat') === 'desain' ? 'toko' : 'karya', by };
}
const BADGE = { ...PROVIDER, site: 'Website' };

// The choice of one product, as two buttons that always show what is set.
const toggle = (t, id, on, here) => `<form method="post" action="/admin/ebay" class="eb-toggle"><input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="ke" value="${esc(here)}"><button name="aksi" value="jual" class="${on ? 'on' : ''}" aria-pressed="${on}">${esc(t.yes)}</button><button name="aksi" value="tidak" class="${on ? '' : 'off'}" aria-pressed="${!on}">${esc(t.no)}</button></form>`;
const bulk = (t, ids, here) => (ids.length ? `<form method="post" action="/admin/ebay" class="btn-row">${ids.map((i) => `<input type="hidden" name="id" value="${esc(i)}">`).join('')}<input type="hidden" name="ke" value="${esc(here)}"><button class="btn gold" name="aksi" value="jual">${esc(t.allYes)}</button><button class="btn ghost" name="aksi" value="tidak">${esc(t.allNo)}</button></form>` : '');

function card(t, lang, x, here) {
  return `<article class="eb-card${x.on ? ' on' : ''}" id="p-${esc(x.id.replace(/[^\w-]/g, '-'))}"><div class="eb-pic">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : ''}<span class="eb-by ${x.by}">${BADGE[x.by] || ''}</span>${x.on ? `<span class="eb-mark">✓ ${esc(t.marked)}</span>` : ''}</div>
<div class="eb-info"><h3>${esc(x.title)}</h3><p>${esc(x.sub)}</p><p class="eb-price">${x.price ? `<b>${esc(x.price)}</b>${x.was ? `<small>${esc(t.shop)} ${esc(x.was)}</small>` : ''}` : `<small>${esc(x.why || '–')}</small>`}</p>
${x.ok === false ? '' : toggle(t, x.id, x.on, here)}${x.href ? `<a class="eb-more" href="${esc(x.href)}">${esc(t.detail)} →</a>` : ''}</div></article>`;
}

// One work on one product: what the card and the ad need.
function onProduct(env, lang, c, data, w, key, choice) {
  const o = offers(env, w, data.catalog, data.rates, 'DE', c.lang, key)[0], mine = choice?.p || 0;
  if (!o) return null;
  const p = o.variants.map((v) => ebayPrice(v.price, data.s, c.fee, mine));
  return { offer: o, from: Math.min(...p), to: Math.max(...p), shopFrom: o.from };
}
const span = (a, b, lang) => (a === b ? euro(a, lang) : `${euro(a, lang)} – ${euro(b, lang)}`);
const productName = (key, catalog, lang) => { const l = LINES.find((x) => x.key === key); if (l) return l.name[lang] || l.name.en; const p = pfProducts(catalog).find((x) => `pf${x.id}` === key); return p ? pfName(p, lang) : ''; };

// The same work on eBay.com: sizes in stock in the US, prices in dollars. null = not for eBay.com.
function onUs(env, c, data, w, key, e) {
  if (c.market !== 'EBAY_US' || !/^pf\d+$/.test(key)) return null;
  const p = pfProducts(data.catalog).find((x) => `pf${x.id}` === key), o = p && US_KINDS.includes(p.kind) && data.us ? offers(env, w, data.catalog, data.rates, 'DE', 'en', key)[0] : null;
  const list = o ? usSizes(data.catalog, data.us, p.id, o.variants, { s: pfSettings(env, data.rates), fee: c.fee, plus: e?.p || 0 }) : [];
  return list.length ? { p, list, v: list.find((x) => x.id === e?.s) || firstSize(p.kind, list, w.id) } : null;
}
function workCard(env, t, lang, c, data, w, key) {
  const id = `k:${w.id}:${key}`, ch = c.items[id], r = onProduct(env, lang, c, data, w, key, c.edit[id]), by = /^pf\d/.test(key) ? 'printful' : 'printify', usa = c.market === 'EBAY_US' && by === 'printful', us = usa ? onUs(env, c, data, w, key, c.edit[id]) : null;
  return { id, on: Boolean(ch), by, ok: Boolean((usa ? us : r) || ch), img: `${cdn(env)}/t/${w.id}.webp?${WM}`, title: workTitle(w, lang) || w.id, sub: `${productName(key, data.catalog, lang)}${us ? ` · ${us.v.label}` : r && !usa ? ` · ${r.offer.variants.length} ${t.sizes}` : ''}`, price: us ? usd(us.v.price) : usa ? '' : r ? span(r.from, r.to, lang) : '', was: usa || !r ? '' : euro(r.shopFrom, lang), why: usa ? t.noUs : t.unfit, href: q({ item: id }) };
}
function storeCard(t, lang, c, p) {
  const m = (x) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : lang, { style: 'currency', currency: /^[A-Z]{3}$/.test(p.cur) ? p.cur : 'USD' }).format(x / 100);
  return { id: p.id, on: Boolean(c.items[p.id]), by: p.by, img: /^https:\/\//.test(p.img || '') ? p.img : '', title: p.title, sub: `${p.n} ${t.sizes} · ${p.live ? t.live : t.draft}`, price: p.price ? (p.price[0] === p.price[1] ? m(p.price[0]) : `${m(p.price[0])} – ${m(p.price[1])}`) : '', href: p.live && p.link ? p.link : '' };
}

const sitePrice = (c, s) => c.edit[`w:${s.domain}`]?.h || 0;
function siteCard(t, lang, c, s) {
  const id = `w:${s.domain}`, p = sitePrice(c, s), rec = advice(s);
  return { id, on: Boolean(c.items[id]), by: 'site', img: s.img || '', title: `${s.name} · ${s.domain}`, sub: [(s.en || s.own)?.expansion, s.app ? t.apps : s.n ? `${s.n} ${t.articles}${s.nEn ? ` + ${s.nEn} ${t.inEn}` : ''}${s.tools?.length ? ` · ${s.tools.length} ${t.tools}` : ''}` : `${s.pages} ${t.page.toLowerCase()}`, s.test ? (s.test.ok ? t.tested : t.untested) : ''].filter(Boolean).join(' · '), price: p ? usd(p) : '', why: `${t.blank} · ${t.advised} ${usd(rec)}`, href: q({ item: id }) };
}

const pager = (t, n, page, base) => { const last = Math.max(1, Math.ceil(n / PER)); return last < 2 ? '' : `<nav class="eb-pages">${page > 1 ? `<a class="btn ghost" href="${esc(q({ ...base, hal: page - 1 }))}">${esc(t.prev)}</a>` : ''}<span>${esc(t.page)} ${page} / ${last}</span>${page < last ? `<a class="btn ghost" href="${esc(q({ ...base, hal: page + 1 }))}">${esc(t.next)}</a>` : ''}</nav>`; };

function showcase(env, t, lang, c, data, index, shops, sites, url) {
  const g = (k) => (url.searchParams.get(k) || '').slice(0, 60), text = g('cari').toLowerCase().trim(), st = ['jual', 'belum'].includes(g('status')) ? g('status') : '', sort = ['lama', 'az'].includes(g('urut')) ? g('urut') : '';
  const words = text.split(/\s+/).filter(Boolean), page = Math.max(1, Math.min(500, Number(g('hal')) || 1));
  const pf = pfProducts(data.catalog).slice().sort((a, b) => KINDS.findIndex((k) => k.key === a.kind) - KINDS.findIndex((k) => k.key === b.kind));
  const { src, by } = sourceOf(url, pf.length), full = by === 'printful', first = full ? (pf.length ? `pf${pf[0].id}` : '') : 'leinwand-galerie';
  const key = (full ? pf.some((p) => `pf${p.id}` === g('produk')) : LINES.some((l) => l.key === g('produk'))) ? g('produk') : first;
  const hall = gallery(g('aula')) ? g('aula') : '', shape = ['P', 'L', 'S'].includes(g('bentuk')) ? g('bentuk') : '', kind = KIND_NAMES[g('jenis')] ? g('jenis') : '';
  const field = (label, name, html) => `<label><span>${esc(label)}</span><select name="${name}">${html}</select></label>`;
  let list, base, controls, empty = t.none, under = '';
  const mine = (sites?.sites || []).filter((x) => !x.off), what = ['majalah', 'app'].includes(g('jenis')) ? g('jenis') : '', tongue = /^[a-z]{2}$/.test(g('bahasa')) ? g('bahasa') : '';
  const stock = Object.fromEntries(Object.keys(PROVIDER).map((k) => [k, (shops?.products || []).filter((p) => p.by === k)])), sold = Object.keys(c.items).reduce((m, id) => ({ ...m, [makerOf(id)]: (m[makerOf(id)] || 0) + 1 }), {}), nw = index?.works?.length || 0;
  if (src === 'karya') {
    base = { sumber: by, produk: key === first ? '' : key, aula: hall, bentuk: shape, status: st, urut: sort, cari: text };
    list = (key ? index?.works || [] : []).filter((w) => (!hall || w.gallery === hall) && (!shape || (w.orient || 'S') === shape) && (!st || Boolean(c.items[`k:${w.id}:${key}`]) === (st === 'jual')) && (!words.length || words.every((x) => `${w.id} ${workTitle(w, lang)}`.toLowerCase().includes(x))));
    if (sort === 'az') list = list.slice().sort((a, b) => workTitle(a, lang).localeCompare(workTitle(b, lang), lang)); else if (sort !== 'lama') list = list.slice().reverse();
    controls = field(t.product, 'produk', full ? pf.map((p) => opt(`pf${p.id}`, cut(pfName(p, lang), 60), key)).join('') : LINES.map((l) => opt(l.key, l.name[lang] || l.name.en, key)).join(''))
      + field(t.hall, 'aula', opt('', t.all, hall) + GALLERIES.map((x) => opt(x.slug, `${x.hall}. ${x.name[lang] || x.name.en}`, hall)).join('')) + field(t.shape, 'bentuk', opt('', t.all, shape) + ['P', 'L', 'S'].map((x) => opt(x, t.shapes[x], shape)).join(''));
  } else if (src === 'situs') {
    base = { sumber: 'situs', jenis: what, bahasa: tongue, status: st, urut: sort, cari: text };
    list = mine.filter((x) => (!what || Boolean(x.app) === (what === 'app')) && (!tongue || x.lang === tongue) && (!st || Boolean(c.items[`w:${x.domain}`]) === (st === 'jual')) && words.every((y) => `${x.domain} ${x.name} ${x.own?.expansion} ${x.en?.expansion || ''} ${x.own?.tagline} ${x.en?.tagline || ''}`.toLowerCase().includes(y)));
    if (sort === 'az') list = list.slice().sort((a, b) => a.name.localeCompare(b.name, lang)); else if (sort) list = list.slice().sort((a, b) => (sort === 'lama' ? 1 : -1) * String(a.since || '').localeCompare(String(b.since || '')));
    const names = new Intl.DisplayNames([lang], { type: 'language' });
    controls = field(t.subject, 'jenis', opt('', t.all, what) + opt('majalah', t.magazines, what) + opt('app', t.apps, what)) + field(t.langs, 'bahasa', opt('', t.all, tongue) + [...new Set(mine.map((x) => x.lang))].sort().map((x) => opt(x, names.of(x), tongue)).join(''));
    const away = [...(sites?.wait || []), ...(sites?.sites || []).filter((x) => x.off).map((x) => x.domain)];
    under = `<details class="admin-card"><summary><b>${esc(t.how1)}</b></summary><p>${esc(t.howWhy)}</p><p>${esc(t.advWhy)}</p><p>${esc(t.domainOnly)}</p>${away.length ? `<p class="warn">${esc(t.waiting)} ${esc(away.join(', '))}</p>` : ''}</details>`;
  } else {
    base = { sumber: by, lihat: 'desain', jenis: kind, status: st, urut: sort, cari: text };
    const all = stock[by];
    if (!all.length) empty = say(t.storeEmpty, by);
    list = all.filter((p) => (!kind || p.kind === kind) && (!st || Boolean(c.items[p.id]) === (st === 'jual')) && words.every((x) => p.title.toLowerCase().includes(x)));
    list = sort === 'az' ? list.slice().sort((a, b) => a.title.localeCompare(b.title, lang)) : list.slice().sort((a, b) => (sort === 'lama' ? 1 : -1) * String(a.at || '').localeCompare(String(b.at || '')));
    controls = field(t.product, 'jenis', opt('', t.all, kind) + KINDS.map((k) => opt(k.key, KIND_NAMES[k.key][lang] || KIND_NAMES[k.key].en, kind)).join(''));
  }
  const shown = list.slice((page - 1) * PER, page * PER), here = q({ ...base, hal: page > 1 ? page : '' });
  const cards = shown.map((x) => (src === 'karya' ? workCard(env, t, lang, c, data, x, key) : src === 'situs' ? siteCard(t, lang, c, x) : storeCard(t, lang, c, x)));
  const shop = by && (shops?.stores || []).find((x) => x.by === by && x.ebay), kinds = full ? pf.length : LINES.length;
  const head = by ? `<section class="eb-maker ${by}"><div><h2>${PROVIDER[by]}${full ? ` <span class="pill st-shipped">${esc(t.best)}</span>` : ''}</h2><p>${esc(t.about[by])}</p></div><dl><div><dt>${esc(t.prints)}</dt><dd>${kinds}</dd></div><div><dt>${esc(t.stores)}</dt><dd>${shop ? stock[by].length : '–'}</dd></div><div><dt>${esc(t.onSale)}</dt><dd>${sold[by] || 0}</dd></div></dl></section>
<nav class="eb-sub"><a class="${src === 'karya' ? 'on' : ''}" href="${esc(q({ sumber: by }))}">${esc(say(t.made, by))} <em>${nw}</em></a><a class="${src === 'toko' ? 'on' : ''}" href="${esc(q({ sumber: by, lihat: 'desain' }))}">${esc(say(t.own, by))} <em>${stock[by].length}</em></a></nav>` : '';
  return `<div class="eb-source">${Object.keys(PROVIDER).map((k) => `<a class="${k === by ? 'on' : ''}" href="${esc(q({ sumber: k }))}">${PROVIDER[k]} <em>${sold[k] || 0} ${esc(t.onSale)}</em></a>`).join('')}<a class="${src === 'situs' ? 'on' : ''}" href="${esc(q({ sumber: 'situs' }))}">${esc(t.sites)} <em>${mine.length}</em></a></div>${head}${under}
<form class="eb-filter" method="get" action="/admin/ebay"><input type="hidden" name="sumber" value="${by || src}">${src === 'toko' ? '<input type="hidden" name="lihat" value="desain">' : ''}<label class="eb-wide"><span>${esc(t.search)}</span><input type="search" name="cari" value="${esc(text)}" placeholder="${esc(t.search)}"></label>${controls}
${field(t.status, 'status', opt('', t.all, st) + opt('jual', t.marked, st) + opt('belum', t.notyet, st))}${field(t.sort, 'urut', opt('', t.newest, sort) + opt('lama', t.oldest, sort) + opt('az', t.az, sort))}
<div class="btn-row"><button class="btn gold">${esc(t.apply)}</button><a class="btn ghost" href="${esc(q({ sumber: by || src, lihat: src === 'toko' ? 'desain' : '' }))}">${esc(t.reset)}</a></div></form>
<div class="eb-bar"><p><b>${list.length}</b> ${esc(t.found)}</p>${bulk(t, cards.filter((x) => x.ok !== false).map((x) => x.id), here)}</div>
${cards.length ? `<div class="eb-grid">${cards.map((x) => card(t, lang, x, here)).join('')}</div>` : `<p class="note">${esc(empty)}</p>`}${pager(t, list.length, page, base)}`;
}

function chosen(env, t, lang, c, data, index, shops, sites, url) {
  const page = Math.max(1, Number(url.searchParams.get('hal')) || 1), byId = new Map((index?.works || []).map((w) => [w.id, w])), inStore = new Map((shops?.products || []).map((p) => [p.id, p]));
  const every = Object.entries(c.items).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).map(([id]) => id), of = Object.hasOwn(GROUP, url.searchParams.get('sumber') || '') ? url.searchParams.get('sumber') : '', put = (id) => (makerOf(id) === 'site' ? 'situs' : makerOf(id));
  const ids = of ? every.filter((id) => put(id) === of) : every, here = q({ tab: 'dijual', sumber: of, hal: page > 1 ? page : '' });
  const cards = ids.slice((page - 1) * PER, page * PER).map((id) => { const k = workItem(id); if (k) return byId.has(k.work) ? workCard(env, t, lang, c, data, byId.get(k.work), k.key) : null; const d = siteItem(id); if (d) { const x = sites?.sites?.find((y) => y.domain === d); return x ? siteCard(t, lang, c, x) : null; } const p = inStore.get(id); return p ? storeCard(t, lang, c, p) : null; }).filter(Boolean);
  return `<nav class="eb-sub">${[['', t.every], ...Object.entries({ ...GROUP, situs: t.sites })].map(([k, label]) => `<a class="${k === of ? 'on' : ''}" href="${esc(q({ tab: 'dijual', sumber: k }))}">${esc(label)} <em>${k ? every.filter((id) => put(id) === k).length : every.length}</em></a>`).join('')}</nav><div class="eb-bar"><p><b>${ids.length}</b> ${esc(t.of)}</p>${bulk(t, cards.map((x) => x.id), here).replace(/<button class="btn gold"[^]*?<\/button>/, '')}</div>${cards.length ? `<div class="eb-grid">${cards.map((x) => card(t, lang, x, here)).join('')}</div>` : `<p class="note">${esc(t.noneChosen)}</p>`}${pager(t, ids.length, page, { tab: 'dijual', sumber: of })}`;
}

async function adPage(env, t, lang, c, data, id, here, msg) {
  const k = workItem(id), w = k && (await loadWork(env, k.work));
  if (!w) return `<p class="warn">${esc(t.none)}</p>`;
  const ch = c.edit[id] || {}, r = onProduct(env, lang, c, data, w, k.key, ch);
  const back = q({ sumber: makerOf(id), produk: k.key });
  if (!r) return `<p><a href="${esc(back)}">${esc(t.back)}</a></p><p class="warn">${esc(t.unfit)}</p>`;
  if (c.market === 'EBAY_US') return usAd(env, t, lang, c, data, w, k.key, id, here, back, msg);
  const title = workTitle(w, c.lang), name = ch.t || adTitle(title, productName(k.key, data.catalog, c.lang), c.lang);
  const rows = r.offer.variants.map((v) => { const p = ebayPrice(v.price, data.s, c.fee, ch.p || 0), f = commission(p, c.fee), cost = quoteOf(env, data.catalog, data.rates, 'DE', k.key, r.offer.bp ?? bpOf(w, k.key), v.id)?.printify; return { label: v.label, p, f, cost, left: cost === undefined ? null : p - f - cost }; });
  const body = adText(c.lang, { title, story: workStory(w, c.lang), offer: r.offer, sizes: rows.map((x) => x.label), promo: c.promo[c.lang], extra: ch.d });
  return `<p><a href="${esc(back)}">${esc(t.back)}</a></p>${msg}<div class="eb-ad"><section class="admin-card"><h2>${esc(t.preview)} · ${esc(MARKETS[c.market][0])}</h2><div class="eb-adtop"><img src="${esc(`${cdn(env)}/w/${w.id}.webp?${WM}`)}" onerror="this.onerror=null;this.src='${esc(`${cdn(env)}/t/${w.id}.webp?${WM}`)}'" alt=""><div><h3>${esc(name)}</h3><p class="big">${esc(span(r.from, r.to, lang))}</p><p class="small muted">${esc(t.shipFree)}</p><p><span class="eb-by ${r.offer.provider}">${PROVIDER[r.offer.provider]}</span></p>${toggle(t, id, Boolean(c.items[id]), here)}</div></div><div class="eb-text" lang="${c.lang}">${body}</div></section>
<div><form class="admin-card" method="post" action="/admin/ebay"><input type="hidden" name="aksi" value="iklan"><input type="hidden" name="id" value="${esc(id)}"><h2>${esc(t.edit)}</h2><label class="field"><span>${esc(t.title)}</span><input name="judul" maxlength="80" value="${esc(name)}"></label><label class="field"><span>${esc(t.extra)}</span><textarea name="teks" rows="3" maxlength="600">${esc(ch.d || '')}</textarea></label><label class="field"><span>${esc(t.plus.replace('{c}', '€'))}</span><input name="tambah" inputmode="decimal" value="${esc(ch.p || 0)}"></label><div class="btn-row"><button class="btn gold">${esc(t.save)}</button><button class="btn ghost" name="otomatis" value="1" formnovalidate>${esc(t.auto)}</button></div></form>
<div class="admin-card"><div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.size)}</th><th class="num">${esc(t.price)}</th><th class="num">${esc(t.fee)}</th><th class="num">${esc(t.cost)}</th><th class="num">${esc(t.left)}</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${esc(x.label)}</td><td class="num"><b>${euro(x.p, lang)}</b></td><td class="num">${euro(x.f, lang)}</td><td class="num">${x.cost === undefined ? '–' : euro(x.cost, lang)}</td><td class="num">${x.left === null ? '–' : `<b class="${x.left > 0 ? 'ok' : 'warn'}">${euro(x.left, lang)}</b>`}</td></tr>`).join('')}</tbody></table></div><p class="small muted">${esc(t.note)}</p></div></div></div>`;
}
// The ad for eBay.com exactly as the studio job sends it: one size, material in full, dollars.
function usAd(env, t, lang, c, data, w, key, id, here, back, msg) {
  const e = c.edit[id] || {}, us = onUs(env, c, data, w, key, e), top = `<p><a href="${esc(back)}">${esc(t.back)}</a></p>${msg}`;
  if (!us) return `${top}<p class="warn">${esc(/^pf/.test(key) ? t.noUs : t.onlyPf)}</p>`;
  const { p, list, v } = us, title = workTitle(w, 'en') || w.id, name = e.t || usTitle(title, p.kind, v), x = adsText(lang), ad = data.ads?.ads?.[id];
  const pic = ad?.img?.[0] || `${cdn(env)}/w/${w.id}.webp?${WM}`;
  return `${top}<div class="eb-ad"><section class="admin-card"><h2>${esc(t.preview)} · eBay.com</h2><div class="eb-adtop"><img src="${esc(pic)}" alt=""><div><h3>${esc(name)}</h3><p class="big">${esc(usd(v.price))}</p><p class="small muted">${esc(v.label)} · ${esc(t.usShip)}</p><p><span class="eb-by printful">Printful</span>${ad ? ` <a href="/admin/ebay?tab=iklan&amp;keadaan=${ad.state}"><b>${esc(x[ad.state])}</b></a>` : ''}</p>${toggle(t, id, Boolean(c.items[id]), here)}</div></div>${ad?.img?.length > 1 ? `<div class="eb-more-pics">${ad.img.slice(1).map((i) => `<img src="${esc(i)}" alt="" loading="lazy">`).join('')}</div>` : ''}<div class="eb-text" lang="en">${usText({ title, story: workStory(w, 'en'), p, v, promo: c.promo.en, extra: e.d, max: frameMax(data.catalog) })}</div></section>
<div><form class="admin-card" method="post" action="/admin/ebay"><input type="hidden" name="aksi" value="iklan"><input type="hidden" name="id" value="${esc(id)}"><h2>${esc(t.edit)}</h2><label class="field"><span>${esc(t.pickSize)}</span><select name="ukuran">${opt('', t.pickAuto, e.s || '')}${list.map((y) => opt(y.id, `${y.label} · ${usd(y.price)}`, e.s || '')).join('')}</select></label><label class="field"><span>${esc(t.title)}</span><input name="judul" maxlength="80" value="${esc(name)}"><input type="hidden" name="asli" value="${esc(usTitle(title, p.kind, v))}"></label><label class="field"><span>${esc(t.extra)}</span><textarea name="teks" rows="3" maxlength="600">${esc(e.d || '')}</textarea></label><label class="field"><span>${esc(t.plus.replace('{c}', '$'))}</span><input name="tambah" inputmode="decimal" value="${esc(e.p || 0)}"></label><div class="btn-row"><button class="btn gold">${esc(t.save)}</button><button class="btn ghost" name="otomatis" value="1" formnovalidate>${esc(t.auto)}</button></div></form>
<div class="admin-card"><div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.size)}</th><th class="num">${esc(t.price)}</th><th class="num">${esc(t.fee)}</th><th class="num">${esc(t.cost)}</th><th class="num">${esc(t.left)}</th></tr></thead><tbody>${list.map((y) => { const f = commission(y.price, c.fee), cost = (y.cost + y.ship) / 100, left = y.price - f - cost; return `<tr${y.id === v.id ? ' class="on"' : ''}><td>${esc(y.label)} <small class="muted">× ${y.factor}</small></td><td class="num"><b>${usd(y.price)}</b></td><td class="num">${usd(f)}</td><td class="num">${usd(cost)}</td><td class="num"><b class="${left > 0 ? 'ok' : 'warn'}">${usd(left)}</b></td></tr>`; }).join('')}</tbody></table></div><p class="small muted">${esc(t.usNote)}</p></div></div></div>`;
}
function siteAd(t, lang, c, s, here, msg) {
  const id = `w:${s.domain}`, e = c.edit[id] || {}, rec = advice(s), al = siteLang(s, c.lang), name = e.t || siteTitle(s, c.lang), p = e.h || 0, shown = p || rec, way = WAYS[e.c] ? e.c : WAY;
  const f = commission(shown, c.fee);
  return `<p><a href="/admin/ebay?sumber=situs">${esc(t.back)}</a></p>${msg}<div class="eb-ad"><section class="admin-card"><h2>${esc(t.preview)} · ${esc(MARKETS[c.market][0])}</h2><div class="eb-adtop">${s.img ? `<img src="${esc(s.img)}" alt="">` : ''}<div><h3>${esc(name)}</h3><p class="big">${p ? esc(usd(p)) : esc(t.blank)}</p><p class="small muted">${esc(t.advised)}: <b>${esc(usd(rec))}</b> · ${esc(WAYS[way][lang] || WAYS[way].en)}</p><p><a href="https://${esc(s.domain)}/" target="_blank" rel="noopener">${esc(t.visit)} ↗</a></p>${toggle(t, id, Boolean(c.items[id]), here)}</div></div><div class="eb-text" lang="${al}">${siteText(s, c.lang, { promo: SITE_PROMO[al], extra: e.d })}</div></section>
<div><form class="admin-card" method="post" action="/admin/ebay"><input type="hidden" name="aksi" value="iklan"><input type="hidden" name="id" value="${esc(id)}"><h2>${esc(t.edit)}</h2><label class="field"><span>${esc(t.yourPrice.replace('{c}', '$'))}</span><input name="harga" inputmode="decimal" value="${p || ''}" placeholder="${esc(t.advised)}: ${rec}"></label>
<label class="field"><span>${esc(t.how)}</span><select name="cara">${Object.entries(WAYS).map(([k, x]) => opt(k, `${x[lang] || x.en}${k === WAY ? ` (${t.advised})` : ''}`, way)).join('')}</select></label><label class="field"><span>${esc(t.floor)}</span><input name="batas" inputmode="numeric" value="${e.m ?? FLOOR}"></label><p class="small muted">${esc(t.start)}</p>
<label class="field"><span>${esc(t.title)}</span><input name="judul" maxlength="80" value="${esc(name)}"></label><label class="field"><span>${esc(t.extra)}</span><textarea name="teks" rows="4" maxlength="600">${esc(e.d || '')}</textarea></label><div class="btn-row"><button class="btn gold">${esc(t.save)}</button><button class="btn ghost" name="saran" value="1">${esc(t.useIt)}: ${esc(usd(rec))}</button><button class="btn ghost" name="otomatis" value="1" formnovalidate>${esc(t.auto)}</button></div></form>
<div class="admin-card"><dl class="kv"><dt>${esc(t.price)}${p ? '' : ` (${esc(t.advised)})`}</dt><dd>${usd(shown)}</dd><dt>${esc(t.fee)}</dt><dd>${usd(f)}</dd><dt>${esc(t.left)}</dt><dd><b>${usd(shown - f)}</b></dd></dl><p class="small muted">${esc(t.howWhy)}</p></div></div></div>`;
}
const bpOf = (w, key) => { const l = LINES.find((x) => x.key === key); return l ? (w.orient === 'L' && l.bpLandscape ? l.bpLandscape : l.bp) : undefined; };

async function storesTab(env, t, c, shops) {
  const box = async (mode, name) => {
    const s = await ebayMode(env, mode), a = s.connected ? await account(env, mode, c.market) : null;
    const row = (k, v, ok) => `<dt>${esc(k)}</dt><dd class="${ok ? 'ok' : 'warn'}">${esc(v)}</dd>`;
    return `<div class="admin-card"><h2>${esc(name)}</h2><dl class="kv">${row(t.acc, !s.keys ? t.missing : s.connected ? `${t.since} ${s.connected.slice(0, 10)}` : t.off, s.connected)}${a ? (a.error ? row('eBay', t.noAnswer) : `${row(t.seller, a.seller ? t.done : t.notDone, a.seller)}${a.limit ? row(t.limit, a.limit.replace('{i}', t.items), true) : ''}${row(t.policies, a.policies.join(' · '), a.policies.every((x) => x > 0))}${row(t.location, String(a.locations), a.locations > 0)}`) : ''}</dl>${s.keys ? `<a class="btn ${s.connected ? 'ghost' : 'gold'}" href="/admin/ebay?env=${mode}">${esc(s.connected ? t.conn : t.connect)}</a>` : ''}</div>`;
  };
  const list = (shops?.stores || []).map((s) => `<tr><td><b>${PROVIDER[s.by]}</b><br><small class="muted">${esc(s.name)}</small></td><td>${s.ebay ? '<span class="pill st-shipped">eBay</span>' : `<span class="pill">${esc(s.type)}</span>`}</td><td class="num">${s.n}</td><td>${s.error ? `<span class="warn">${esc(s.error)}</span>` : `<span class="ok">${esc(t.on)}</span>`}</td></tr>`).join('');
  const r = await nftReady(env).catch(() => null), line = (v, need, label, show = String) => `<dt>${esc(label)}</dt><dd class="${v >= need ? 'ok' : 'warn'}">${v >= need ? '✓ ' : ''}${esc(show(v))} / ${esc(show(need))}</dd>`;
  const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  const nft = `<div class="admin-card"><h2>${esc(t.nft)}</h2>${r ? `<p class="${r.ok ? 'ok' : 'warn'}"><b>${r.ok ? '✓ ' : ''}${esc(r.ok ? t.nftOk : t.nftNo)}</b></p><dl class="kv">${line(r.days, NFT_RULE.days, t.nftDays)}${line(r.orders, NFT_RULE.orders, t.nftOrders)}${line(r.sales, NFT_RULE.sales, t.nftSales, usd)}</dl>` : `<p class="warn">${esc(t.noAnswer)}</p>`}<p class="small muted">${esc(t.nftNote)}</p></div>`;
  return `<div class="admin-grid">${await box('production', t.acc)}${nft}${await box('sandbox', t.sandbox)}</div><div class="admin-card"><h2>${esc(t.stTitle)}</h2>${list ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th></th><th>${esc(t.kind)}</th><th class="num">${esc(t.products)}</th><th>${esc(t.status)}</th></tr></thead><tbody>${list}</tbody></table></div>` : `<p class="warn">${esc(t.noStore)}</p>`}<p class="small muted">${esc(t.hourly)}${shops?.at ? ` ${esc(shops.at.slice(0, 16).replace('T', ' '))} UTC` : ''}</p></div>`;
}

async function ordersTab(env, t) {
  const list = await orders(env, 'production').catch(() => null);
  if (!list) return `<p class="warn">${esc(t.noAnswer)}</p>`;
  return `<div class="admin-card">${list.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th>${esc(t.date)}</th><th>${esc(t.order)}</th><th>${esc(t.what)}</th><th class="num">${esc(t.total)}</th><th>${esc(t.status)}</th></tr></thead><tbody>${list.map((o) => `<tr><td>${esc(o.creationDate?.slice(0, 10))}</td><td><code>${esc(o.orderId)}</code></td><td>${esc((o.lineItems || []).map((l) => `${l.quantity}× ${l.title}`).join(', '))}</td><td class="num">${esc(`${o.pricingSummary?.total?.value ?? ''} ${o.pricingSummary?.total?.currency ?? ''}`)}</td><td>${esc(o.orderFulfillmentStatus)}</td></tr>`).join('')}</tbody></table></div>` : `<p>${esc(t.noOrders)}</p>`}</div>`;
}

const settingsTab = (t, c, lang) => `<div class="admin-grid"><form class="admin-card" method="post" action="/admin/ebay"><input type="hidden" name="aksi" value="atur"><h2>${esc(t.set)}</h2>
<label class="field"><span>${esc(t.market)}</span><select name="market">${Object.entries(MARKETS).map(([k, [n]]) => opt(k, n, c.market)).join('')}</select></label><label class="field"><span>${esc(t.lang)}</span><select name="bahasa">${opt('de', 'Deutsch', c.lang)}${opt('en', 'English', c.lang)}</select></label>
${Object.keys(PROMO).map((l) => `<label class="field"><span>${esc(t.promo)} (${l.toUpperCase()})</span><textarea name="promo_${l}" rows="4" maxlength="800">${esc(c.promo[l])}</textarea></label>`).join('')}<p class="small muted">${esc(t.promoNote)}</p>
<div class="fields"><label class="field"><span>${esc(t.pct)}</span><input name="pct" inputmode="decimal" value="${String(c.fee.pct).replace('.', lang === 'en' ? '.' : ',')}"></label><label class="field"><span>${esc(t.fix.replace('{c}', c.cur === 'USD' ? '$' : '€'))}</span><input name="fix" inputmode="decimal" value="${String(c.fee.fix).replace('.', lang === 'en' ? '.' : ',')}"></label></div><p class="small muted">${esc(t.multNote)} <a href="/admin/harga">${esc(t.mult)} →</a></p><p class="small muted">${esc(t.feeNote)}</p><button class="btn gold">${esc(t.save)}</button></form>
<div class="admin-card"><h2>${esc(t.free)}</h2><ul class="eb-rules">${t.freeList.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`;

export const ebayShops = (env) => getJSON(env.DATA, 'catalog/ebay.json').catch(() => null);

export async function ebayPage(env, lang, url) {
  const t = T[lang] || T.en, c = await loadChoice(env);
  const tab = url.searchParams.get('item') ? 'etalase' : Object.hasOwn(t.tabs, url.searchParams.get('tab') || '') ? url.searchParams.get('tab') : 'etalase';
  const item = (url.searchParams.get('item') || '').slice(0, 90), dom = siteItem(item);
  const grid = !item && ['etalase', 'dijual'].includes(tab), other = url.searchParams.get('sumber') === 'situs', print = (grid && !(tab === 'etalase' && other)) || (item && !dom);
  const [us, ads, shops, mode, sites, catalog, rates, index] = await Promise.all([print && c.market === 'EBAY_US' ? getJSON(env.DATA, 'catalog/printful-us.json').catch(() => null) : null, item || tab === 'etalase' ? loadAds(env).catch(() => null) : null, ebayShops(env), ebayMode(env, 'production'), grid || dom ? loadSites(env) : null, print ? loadCatalog(env) : null, print ? loadRates(env) : null, grid ? loadIndex(env) : null]);
  const data = { us, ads, catalog: catalog || { lines: {} }, rates, s: settings(env, rates?.pricing) }, n = Object.keys(c.items).length, m = url.searchParams.get('m');
  const msg = m === 'ok' ? `<p class="okay admin-msg">${esc(t.saved)}</p>` : m === 'larang' ? `<p class="warn admin-msg">${esc(t.bad)}</p>` : '';
  const kpi = (label, value, ok, small) => `<div class="${ok ? 'good' : 'bad'}"><span>${esc(label)}</span><b>${esc(value)}</b><small>${esc(small || '')}</small></div>`;
  const at = (by) => (shops?.stores || []).find((s) => s.by === by && s.ebay);
  const one = dom && sites?.sites?.find((x) => x.domain === dom);
  const body = one ? siteAd(t, lang, c, one, q({ item }), msg) : item ? await adPage(env, t, lang, c, data, item, q({ item }), msg)
    : tab === 'dijual' ? chosen(env, t, lang, c, data, index, shops, sites, url)
      : tab === 'toko' ? await storesTab(env, t, c, shops)
        : tab === 'iklan' ? await adsTab(env, lang, url)
        : tab === 'pesanan' ? await ordersTab(env, t)
          : tab === 'atur' ? msg + settingsTab(t, c, lang) : showcase(env, t, lang, c, data, index, shops, sites, url);
  return `<p class="eb-safe"><b>$0</b> ${esc(t.safe)}</p>${item ? '' : `<div class="kpis">${kpi(t.acc, mode.connected ? t.on : t.off, mode.connected, mode.connected?.slice(0, 10))}${Object.keys(PROVIDER).map((by) => { const s = at(by); return kpi(`${t.store} ${PROVIDER[by]}`, s ? t.on : t.noStore, s, s ? `${s.n} ${t.of}` : ''); }).join('')}${kpi(t.chosen, String(n), true, t.of)}</div>`}
<nav class="eb-tabs">${Object.entries(t.tabs).map(([k, label]) => `<a class="${k === tab ? 'on' : ''}" href="/admin/ebay${k === 'etalase' ? '' : `?tab=${k}`}">${esc(label)}${k === 'dijual' && n ? ` <em>${n}</em>` : ''}</a>`).join('')}</nav>${body}`;
}

// The owner's press of a button: the choice, one ad's own words, or the settings. Returns where to go next.
export async function ebaySave(env, form) {
  const get = (k) => String(form.get(k) ?? '').trim(), act = get('aksi'), c = await loadChoice(env), now = new Date().toISOString();
  const ke = /^\/admin\/ebay(?:\?[\w=&%.+:-]*)?$/.test(get('ke')) ? get('ke') : '/admin/ebay';
  if (act === 'jual' || act === 'tidak') {
    const ids = [...new Set(form.getAll('id').map(String))].filter((x) => ID.test(x)).slice(0, 200);
    for (const id of ids) { if (act === 'tidak') delete c.items[id]; else if (!c.items[id] && Object.keys(c.items).length < MAX) c.items[id] = { at: now }; }
    await store(env, c);
    return ids.length === 1 && !/[?&]item=/.test(ke) ? `${ke}#p-${ids[0].replace(/[^\w-]/g, '-')}` : ke;
  }
  if (act === 'tayang') {
    const ids = form.getAll('id').map(String).filter((x) => ID.test(x)), r = await publish(env, ids), before = ids.length ? 0 : num(get('sudah'), 0, 0, 1000), n = before + r.done;
    return `/admin/ebay?tab=iklan&m=tayang&n=${n}${!ids.length && r.left > 0 && r.done > 0 ? '&lanjut=1' : ''}`;
  }
  if (act === 'turun') { const n = await withdraw(env, form.getAll('id').map(String).filter((x) => ID.test(x)).slice(0, BATCH)); return `/admin/ebay?tab=iklan&m=${n ? 'turun' : 'tayang'}`; }
  if (act === 'iklan') {
    const id = get('id'), to = `/admin/ebay?item=${encodeURIComponent(id)}`, site = siteItem(id);
    if (!workItem(id) && !site) return '/admin/ebay';
    if (get('otomatis')) { delete c.edit[id]; await store(env, c); return `${to}&m=ok`; }
    const judul = get('judul').slice(0, 80), teks = get('teks').slice(0, 600), clean = site ? judul.split(site).join(' ') : judul;
    if (forbidden(clean) || forbidden(teks)) return `${to}&m=larang`;
    const e = { ...(teks ? { d: teks } : {}) };
    if (site) {
      const s = (await loadSites(env))?.sites?.find((x) => x.domain === site);
      if (!s) return '/admin/ebay?sumber=situs';
      const price = get('saran') ? advice(s) : num(get('harga'), 0, 0, 1_000_000), m = num(get('batas'), FLOOR, 1, 100);
      if (judul && judul !== siteTitle(s, c.lang)) e.t = judul;
      if (price) e.h = price;
      if (WAYS[get('cara')] && get('cara') !== WAY) e.c = get('cara');
      if (m !== FLOOR) e.m = Math.round(m);
    } else {
      if (judul && judul !== get('asli')) e.t = judul; // the automatic title is not kept, so it follows the chosen size
      const plus = num(get('tambah'), 0, -500, 2000);
      if (plus) e.p = plus;
      if (/^\d{1,7}$/.test(get('ukuran'))) e.s = Number(get('ukuran'));
    }
    if (Object.keys(e).length) c.edit[id] = e; else delete c.edit[id];
    await store(env, c);
    return `${to}&m=ok`;
  }
  if (act === 'atur') {
    const promo = Object.fromEntries(Object.keys(PROMO).map((l) => [l, get(`promo_${l}`).slice(0, 800) || PROMO[l]]));
    if (Object.values(promo).some(forbidden)) return '/admin/ebay?tab=atur&m=larang';
    await store(env, { ...c, promo, market: MARKETS[get('market')] ? get('market') : c.market, lang: PROMO[get('bahasa')] ? get('bahasa') : c.lang, fee: { pct: num(get('pct'), c.fee.pct, 0, 40), fix: num(get('fix'), c.fee.fix, 0, 5) } });
    return '/admin/ebay?tab=atur&m=ok';
  }
  return '/admin/ebay';
}
