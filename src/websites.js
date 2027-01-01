// The owner's article websites as goods (1 Jan 2027: „website artikelnya jg mau sy jual ke EBAY, bikinin narasi nya yg profesional“).
// studio/websites.mjs reads every site once a day (its own files and its live pages) → catalog/websites.json; here those facts
// become the ad. Only what the sites really hold is written: counted articles, real topics and tools, no visitor or income claims.
import { esc } from './util.js';
import { getJSON } from './store.js';

// A website may be sold once its own test has found no fault (studio/uji-situs.mjs).
export const sellable = (s) => Boolean(s && !s.off && s.test?.ok);
export const loadSites = (env) => getJSON(env.DATA, 'catalog/websites.json').catch(() => null);

// Whom each subject suits: [English, German for the sites written in German].
export const BUYERS = {
  'byodd.de': ['DIY shops, paint and hardware dealers, craftsmen and renovation bloggers', 'Baumärkte, Farbenhändler, Handwerksbetriebe und Heimwerker-Blogs'],
  'byoxy.de': ['plant shops, garden centres and houseplant bloggers', 'Pflanzenshops, Gartencenter und Zimmerpflanzen-Blogs'],
  'byoy.de': ['organic farms, seed sellers, garden centres and garden bloggers', 'Biohöfe, Saatguthändler, Gartencenter und Gartenblogs'],
  'nexvilo.de': ['publishers, agencies and shops in this field', 'Verlage, Agenturen und Shops aus diesem Fachgebiet'],
  'qarf.de': ['coffee roasters, tea shops, cafés and food bloggers', 'Kaffeeröstereien, Teeläden, Cafés und Genuss-Blogs'],
  'velnixo.de': ['bicycle dealers, workshops, tour operators and cycling bloggers', 'Fahrradhändler, Werkstätten, Tourenanbieter und Fahrrad-Blogs'],
  'zevok.de': ['cleaning services, household shops and lifestyle bloggers', 'Reinigungsdienste, Haushaltswaren-Shops und Ratgeber-Blogs'],
  'dawo.es': ['running clubs, trainers, sports shops and fitness bloggers'],
  'xko.es': ['energy advisers, electricians, comparison portals and appliance shops'],
  'rough.lat': ['jewellers, gemstone dealers, goldsmiths and collectors'],
  'saved.lat': ['finance bloggers, advisers, budgeting apps and education projects'],
  'crone.skin': ['beauty and fashion brands, lifestyle publishers and community projects for women over fifty'],
  'odaily.xyz': ['recipe publishers, kitchenware shops, cooking schools and food bloggers'],
  'auctions.my.id': ['antique dealers, auction houses, stamp and coin traders and collectors'],
  '1th.my.id': ['galleries, art schools, museums and art bloggers'],
  'v-deo.my.id': ['film schools, video studios, camera shops and creators'],
  'axto.us': ['reading tutors, schools, children’s book shops and parenting publishers'],
  'oldco.in': ['coin dealers, numismatic clubs and collectors in India'],
  'profity.in': ['finance publishers, advisers and education projects in India'],
  'xscan.es': ['schools, publishers, writing competitions and agencies'],
  'jenius.es': ['libraries, schools, publishers and education projects'],
  'luaja.com': ['language schools, tutors, course providers and education publishers'],
  'nfts.my.id': ['art schools, illustrators, photo clubs and creative publishers'],
  'rebuy.my.id': ['second-hand shops, repair services and consumer publishers'],
  'repay.my.id': ['family finance advisers, co-operatives and education projects'],
  'sweep.my.id': ['cleaning services, household shops and lifestyle publishers'],
  'acquisition.my.id': ['course providers, language schools, career coaches and education publishers'],
};
const GENERAL = ['publishers, agencies, shops and bloggers in this field', 'Verlage, Agenturen, Shops und Blogs aus diesem Fachgebiet'];

// How a website is best sold on eBay. The first one is what we recommend.
export const WAYS = {
  tawar: { id: 'Harga tetap + terima penawaran', en: 'Fixed price, offers welcome', de: 'Festpreis mit Preisvorschlag' },
  tetap: { id: 'Harga tetap saja', en: 'Fixed price only', de: 'Nur Festpreis' },
  lelang: { id: 'Lelang 10 hari dengan harga mulai', en: 'Auction, 10 days, with a starting price', de: 'Auktion, 10 Tage, mit Startpreis' },
};
export const WAY = 'tawar', FLOOR = 75; // offers below 75 % of the price are declined

// A recommended price for a site without proven income: what it would cost to make again, kept inside what such sites fetch
// (about €300–1,700 each in published sales of sites without profit; marketplaces cap sites without revenue near $10,000).
export function advice(s) {
  if (s.app) return s.app;
  const x = 190 + 5 * (s.n || Math.min(60, s.pages || 0)) + 2 * (s.nEn || 0) + 35 * (s.tools?.length || 0);
  return Math.round(x / 10) * 10 - 1;
}

export const siteLang = (s, lang) => (lang === 'de' && s.lang === 'de' ? 'de' : 'en');
const own = (s, l) => (l === 'de' || s.lang === 'en' || !s.en ? s.own : s.en) || s.own || {};
const NAMES = { de: { de: 'Deutsch', en: 'Englisch', es: 'Spanisch', hi: 'Hindi', id: 'Indonesisch' }, en: { de: 'German', en: 'English', es: 'Spanish', hi: 'Hindi', id: 'Indonesian' } };
const cut = (s, n) => { const t = String(s).replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n + 1); return (c.includes(' ') ? c.slice(0, c.lastIndexOf(' ')) : t.slice(0, n)).replace(/[\s–:·,&-]+$/, ''); };

export function siteTitle(s, lang) {
  const l = siteLang(s, lang), o = own(s, l), what = s.app ? (l === 'de' ? 'Web-App' : 'Web app') : 'Website';
  return cut(`${what} + Domain ${s.domain} – ${o.expansion || s.name}`, 80);
}
export function siteText(s, lang, { promo = '', extra = '' } = {}) {
  const l = siteLang(s, lang), de = l === 'de', o = own(s, l), li = (x) => `<li>${x}</li>`, N = NAMES[l];
  const two = s.nEn > 0 && s.lang !== 'en', first = N[s.lang] || s.lang;
  const who = (BUYERS[s.domain] || GENERAL)[de ? 1 : 0] || GENERAL[de ? 1 : 0];
  const have = s.app
    ? [de ? `Fertige Web-Anwendung, online seit ${s.since?.slice(0, 4) || '2026'}` : `A finished web application that is online now`, s.pages ? (de ? `${s.pages} Seiten in der Sitemap` : `${s.pages} pages in its sitemap`) : '']
    : [s.n ? (de ? `${s.n} fertige Artikel auf ${first}${two ? ` und ${s.nEn} auf Englisch` : ''}${o.topics?.length ? `, geordnet in ${o.topics.length} Themen` : ''}` : `${s.n} finished articles in ${first}${two ? ` and ${s.nEn} in English` : ''}${o.topics?.length ? `, sorted into ${o.topics.length} topics` : ''}`) : s.pages ? (de ? `${s.pages} Seiten in der Sitemap` : `${s.pages} pages in its sitemap`) : '',
      s.tools?.length ? (de ? `${s.tools.length} eigene Rechner und Helfer: ${s.tools.map((x) => esc(x.own)).join(', ')}` : `${s.tools.length} interactive tools of its own: ${s.tools.map((x) => esc(x.en || x.own)).join(', ')}`) : '',
      s.engine ? (de ? 'Eigenes Design mit eigenem Logo, für Handy, Tablet und Computer' : 'Its own design and logo, for phone, tablet and computer') : '',
      s.engine ? (de ? 'Vorlesefunktion, automatisches Blättern und Präsentationsansicht in jedem Artikel' : 'Read-aloud, auto scroll and slide view in every article') : '',
      s.engine ? (de ? 'Technik für Suchmaschinen: Sitemap, News-Sitemap, RSS, strukturierte Daten' : 'Search engine groundwork: sitemap, news sitemap, RSS, structured data') : ''];
  const get = [
    de ? `Die Domain <b>${esc(s.domain)}</b> mit Inhaberwechsel` : `The domain <b>${esc(s.domain)}</b>, transferred to you`,
    s.app ? (de ? 'Der vollständige Quellcode der Anwendung' : 'The complete source code of the application') : (de ? 'Alle Artikel, Seiten und Bilder als Dateien' : 'Every article, page and picture as files'),
    s.engine ? (de ? 'Design und Bauprogramm der Website, ohne Datenbank und ohne laufende Lizenz' : 'The design and the program that builds the site, without a database or licence fees') : '',
    de ? 'Eine Anleitung für den Umzug in Ihr eigenes Konto' : 'A guide for moving it into your own account'];
  const know = [
    s.app ? '' : (de ? 'Die Texte wurden mit Unterstützung von KI erstellt.' : 'The texts were written with the help of AI tools.'),
    de ? 'Konten für Werbung, Statistik oder soziale Netze gehören nicht dazu; Sie tragen Ihre eigenen ein.' : 'Advertising, statistics and social media accounts are not included; you enter your own.',
    de ? 'Besucherzahlen und Einnahmen werden nicht zugesagt.' : 'No visitor numbers or income are promised.',
    de ? 'Impressum und Kontaktdaten ersetzen Sie bitte durch Ihre eigenen.' : 'Please replace the legal notice and contact details with your own.'];
  const list = (a) => `<ul>${a.filter(Boolean).map(li).join('')}</ul>`, end = (x) => (/[.!?…]$/.test(x) ? x : `${x}.`);
  return `<h3>${esc(s.name)}${o.expansion ? ` – ${esc(o.expansion)}` : ''}</h3>${o.tagline ? `<p><b>${esc(end(o.tagline))}</b></p>` : ''}${o.description ? `<p>${esc(end(o.description))}</p>` : ''}
<p>${de ? 'Statt mit einer leeren Seite zu beginnen, übernehmen Sie ein fertiges Online-Magazin mit klarem Thema, eigenem Namen und eigener Domain. Es passt zu' : s.app ? 'Instead of starting development from zero, you take over a working product with its own name and domain. It suits' : 'Instead of starting with an empty page, you take over a finished online magazine with a clear subject, its own name and its own domain. It suits'} ${esc(who)}.</p>${extra ? `<p>${esc(extra)}</p>` : ''}
<h4>${de ? 'Das ist schon da' : 'What is already there'}</h4>${list(have)}
${o.topics?.length ? `<h4>${de ? 'Die Themen' : 'The topics'}</h4>${list(o.topics.map((x) => `<b>${esc(x.name)}:</b> ${esc(x.text)}`))}` : ''}
<h4>${de ? 'Das bekommen Sie' : 'What you receive'}</h4>${list(get)}
<h4>${de ? 'Gut zu wissen' : 'Good to know'}</h4>${list(know)}${promo ? `<p><b>Rubiy</b></p><p>${esc(promo)}</p>` : ''}`;
}
// The Rubiy sentence under a website ad: same brand, without the words about printing.
export const SITE_PROMO = {
  de: 'Ein Angebot von Rubiy, dem Studio für digitale Kunst und fertige Online-Magazine. Folgen Sie Rubiy bei eBay, um unsere weiteren Angebote zu sehen.',
  en: 'Offered by Rubiy, the studio for digital art and finished online magazines. Follow Rubiy on eBay to see our other listings.',
};
