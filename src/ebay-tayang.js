// The last step of /admin/ebay: the ads that studio/ebay-iklan.mjs prepared as drafts at eBay, and the owner's buttons that put
// them online or take them down. Before each ad goes online eBay is asked again what it would cost: anything above $0 is refused
// and shown as a notice (owner, 1 Jan 2027: „klo melebihi dr yg gratis tolak otomatis dengan notif“).
// config/ebay-iklan.json = written by the job only · config/ebay-tayang.json = written here only, so the two never overwrite each other.
import { getJSON, putJSON } from './store.js';
import { esc } from './util.js';
import { send, call } from './ebay.js';
import { FREE_ADS, usd, feeOf, guard, usPrice, shipKey, overLimit, awayOf } from './ebay-us.js';
import { pfProducts, pfLine, pfSettings } from './printful-shop.js';
import { factorOf, longIn } from './pricing.js';

const ADS = 'config/ebay-iklan.json', LIVE = 'config/ebay-tayang.json', ACC = 'catalog/ebay-akun.json', PRICE = 'config/ebay-harga.json';
export const BATCH = 6; // ads per request: each one is two calls to eBay
const STATES = ['siap', 'tayang', 'ditolak', 'tahan', 'cek', 'gagal'];

// What the job prepared together with what the owner already put online.
export function merge(doc, live, limit, now = Date.now(), price = null) {
  const ads = Object.fromEntries(Object.entries(doc?.ads || {}).map(([id, a]) => [id, { ...a }]));
  // a price changed on /admin/harga after the job wrote this draft: shown at once, and set at eBay before the draft goes online
  for (const [id, p] of Object.entries(price?.p || {})) if (ads[id] && Date.parse(price.at) > Date.parse(ads[id].at || 0) && ads[id].price !== p) Object.assign(ads[id], { price: p, stale: 1 });
  for (const [id, l] of Object.entries(live?.ads || {})) {
    if (!l.off) ads[id] = { ...l, ...ads[id], offer: l.offer, price: Date.parse(ads[id]?.at || 0) > Date.parse(l.priced || l.online || 0) && !ads[id].stale ? ads[id].price : l.price, listing: l.listing, online: l.online, state: 'tayang', why: '' };
    else if (ads[id]) ads[id].online = l.online;
  }
  for (const a of Object.values(ads)) if (a.state === 'tayang' && !a.listing) a.state = 'cek';
  for (const [id, x] of Object.entries(live?.no || {})) if (ads[id] && ads[id].state !== 'tayang' && Date.parse(x.at) >= Date.parse(ads[id].at || 0)) { if (x.away) ads[id].away = 1; else if (x.over) ads[id].over = 1; else if (x.fee !== undefined) ads[id].fee = x.fee; else if (x.why) Object.assign(ads[id], { state: 'gagal', why: x.why }); }
  return guard(ads, limit, now);
}
export async function loadAds(env) {
  const [doc, live, acc, price] = await Promise.all([ADS, LIVE, ACC, PRICE].map((k) => getJSON(env.DATA, k).catch(() => null)));
  return { ads: merge(doc, live, acc?.limit, Date.now(), price), live: { ads: {}, no: {}, ...(live || {}) }, limit: acc?.limit || null, left: doc?.left ?? null, at: doc?.at || '' };
}
const keep = (env, live) => putJSON(env.DATA, LIVE, { ...live, at: new Date().toISOString() });

// The price of a draft at eBay: read the offer, put the new price in, send it back whole (eBay keeps only what is sent).
async function setPrice(env, a) {
  const at = `/sell/inventory/v1/offer/${encodeURIComponent(a.offer)}`, o = await call(env, 'production', at, 'GET').catch(() => null);
  if (!o?.ok || !o.d?.pricingSummary?.price) return false;
  const { offerId, status, listing, ...body } = o.d; // eslint-disable-line no-unused-vars
  body.pricingSummary = { ...body.pricingSummary, price: { value: a.price.toFixed(2), currency: 'USD' } };
  return Boolean((await call(env, 'production', at, 'PUT', body).catch(() => null))?.ok);
}

// One press on /admin/harga: every print ad gets the new price. Live ads are changed at eBay at once (25 per call), drafts keep it
// in config/ebay-harga.json until the job or the button "put online" writes it there. Websites have prices of their own.
export async function reprice(env, { catalog, pricing, us, choice }) {
  const { ads, live } = await loadAds(env), s = pfSettings(env, { pricing }), at = new Date().toISOString(), p = {}, out = { all: 0, live: 0, bad: 0 };
  for (const [id, a] of Object.entries(ads)) {
    const pid = /^k:[a-z-]+-\d{2,4}:pf(\d+)$/.exec(id)?.[1], x = pid && pfProducts(catalog).find((y) => y.id === Number(pid)), v = x?.variants.find((y) => y.id === Number(String(a.sku).split('-').pop())), ship = v && us?.ship?.[shipKey(x.id, v.size)];
    if (!(ship >= 0)) continue;
    p[id] = usPrice(v.price, ship, factorOf(s, { ...pfLine(x), long: longIn(v.size) }), choice?.fee, choice?.edit?.[id]?.p || 0); out.all += 1;
  }
  const on = Object.keys(p).filter((id) => live.ads[id] && !live.ads[id].off && ads[id].price !== p[id]);
  await putJSON(env.DATA, PRICE, { at, p });
  for (let i = 0; i < on.length && i < 750; i += 25) {
    const part = on.slice(i, i + 25), r = await call(env, 'production', '/sell/inventory/v1/bulk_update_price_quantity', 'POST', { requests: part.map((id) => ({ sku: live.ads[id].sku, offers: [{ offerId: live.ads[id].offer, price: { value: p[id].toFixed(2), currency: 'USD' } }] })) }).catch(() => null);
    const good = new Set((r?.d?.responses || []).filter((x) => x.statusCode < 300).map((x) => String(x.offerId)));
    for (const id of part) if (good.has(String(live.ads[id].offer))) { Object.assign(live.ads[id], { price: p[id], priced: at }); out.live += 1; } else out.bad += 1;
  }
  if (on.length) await keep(env, live);
  return out;
}

// Puts ads online, at most BATCH per call. ids empty = the next free ones. Returns how many went online and how many are left.
export async function publish(env, ids = []) {
  const { ads, live } = await loadAds(env), ready = Object.keys(ads).filter((id) => ads[id].state === 'siap').sort((a, b) => ads[a].price - ads[b].price);
  const todo = (ids.length ? ready.filter((id) => ids.includes(id)) : ready).slice(0, BATCH);
  let done = 0;
  for (const id of todo) {
    const a = ads[id], at = new Date().toISOString();
    if (a.stale && !(await setPrice(env, a))) { live.no[id] = { at, why: 'eBay price' }; await keep(env, live); continue; }
    const f = await send(env, 'production', '/sell/inventory/v1/offer/get_listing_fees', { offers: [{ offerId: a.offer }] }).catch((e) => ({ ok: false, why: e.message })), fee = f.ok ? feeOf(f.d) : null;
    if (awayOf(f.d)) live.no[id] = { at, away: 1 };
    else if (overLimit(f.d)) live.no[id] = { at, over: 1 };
    else if (fee !== 0) live.no[id] = fee === null ? { at, why: `fee ${f.why || '?'}` } : { at, fee };
    else {
      const r = await send(env, 'production', `/sell/inventory/v1/offer/${encodeURIComponent(a.offer)}/publish`).catch((e) => ({ ok: false, why: e.message }));
      if (r.ok && r.d?.listingId) { delete live.no[id]; live.ads[id] = { offer: a.offer, sku: a.sku, kind: a.kind, ...(a.site ? { site: 1 } : {}), title: a.title, price: a.price, size: a.size || '', img: a.img, listing: String(r.d.listingId), online: at }; done += 1; } else live.no[id] = { at, why: `eBay ${r.why || '?'}` };
    }
    await keep(env, live);
  }
  return { done, tried: todo.length, left: ids.length ? 0 : ready.length - todo.length };
}
export async function withdraw(env, ids) {
  const { live } = await loadAds(env);
  let done = 0;
  for (const id of ids.filter((x) => live.ads[x] && !live.ads[x].off).slice(0, BATCH)) {
    const r = await send(env, 'production', `/sell/inventory/v1/offer/${encodeURIComponent(live.ads[id].offer)}/withdraw`).catch((e) => ({ ok: false, why: e.message }));
    if (!r.ok) continue;
    live.ads[id].off = new Date().toISOString(); done += 1;
    await keep(env, live);
  }
  return done;
}

const TX = {
  id: { siap: 'Siap tayang', tayang: 'Tayang', ditolak: 'Ditolak otomatis', tahan: 'Menunggu', cek: 'Sedang dicek', gagal: 'Perlu diperbaiki', every: 'Semua', go: 'Tayangkan', goAll: 'Tayangkan semua yang $0 ({n})', stop: 'Turunkan', see: 'Lihat di eBay', ad: 'Lihat iklan lengkap', free: 'Iklan gratis bulan ini', left: 'Sisa batas jual di eBay', of: 'dari', fee: 'Biaya pasang', none: 'Belum ada iklan di sini. Pilih barang dengan tombol Jual di etalase; iklannya disiapkan otomatis setiap jam.', read: 'Terakhir disiapkan',
    sure: 'Iklan ini akan tampil untuk umum di eBay.com. Lanjutkan?', sureAll: '{n} iklan akan tampil untuk umum di eBay.com. Biaya setiap iklan dicek lagi ke eBay, dan yang tidak $0 ditolak otomatis. Lanjutkan?', sureStop: 'Turunkan iklan ini dari eBay?', working: 'Sedang menayangkan… biarkan halaman ini terbuka.', went: '{n} iklan baru saja tayang.', zero: 'Tidak ada iklan yang tayang. Alasannya tertulis di tiap iklan.', down: 'Iklan sudah diturunkan dari eBay.',
    why: { biaya: 'eBay akan menagih {f} untuk iklan ini, jadi ditolak otomatis.', kuota: `Jatah ${FREE_ADS} iklan gratis bulan ini sudah habis, jadi ditolak otomatis supaya tidak kena $0.35.`, batas: 'Melebihi batas jual bulanan akun eBay Anda. Tayang setelah batasnya naik atau bulan berganti.', izin: 'Dicetak dan dikirim dari Amerika, jadi menunggu izin eBay untuk gudang di luar Indonesia. Dicek lagi otomatis setiap jam.' },
    noRed: '{n} iklan ditolak otomatis karena tidak gratis. Tidak ada biaya yang keluar.', noWait: '{n} iklan menunggu batas jual akun eBay Anda. Batasnya bisa diminta naik di eBay Seller Hub.', noIzin: '{n} cetakan dari Amerika menunggu izin eBay. Website Anda bisa tayang sekarang.', rule: 'Hanya iklan dengan biaya pasang $0 yang bisa tayang. Komisi dipotong eBay hanya bila barang laku, dan sudah dihitung di harga.', failed: 'Penyebab' },
  en: { siap: 'Ready', tayang: 'Live', ditolak: 'Refused automatically', tahan: 'Waiting', cek: 'Being checked', gagal: 'Needs a fix', every: 'All', go: 'Put online', goAll: 'Put all $0 ads online ({n})', stop: 'Take down', see: 'See on eBay', ad: 'See the full ad', free: 'Free ads this month', left: 'Selling limit left at eBay', of: 'of', fee: 'Listing fee', none: 'No ads here yet. Choose goods with the Sell button in the showcase; their ads are prepared every hour.', read: 'Last prepared',
    sure: 'This ad will be public on eBay.com. Go on?', sureAll: '{n} ads will be public on eBay.com. eBay is asked for the fee of each one again, and any that is not $0 is refused. Go on?', sureStop: 'Take this ad down from eBay?', working: 'Putting ads online… please keep this page open.', went: '{n} ads have just gone online.', zero: 'No ad went online. The reason is written on each ad.', down: 'The ad was taken down from eBay.',
    why: { biaya: 'eBay would charge {f} for this ad, so it was refused.', kuota: `The ${FREE_ADS} free ads of this month are used up, so it was refused to avoid $0.35.`, batas: 'Above your eBay account’s monthly selling limit. It can go online once the limit rises or the month changes.', izin: 'Printed and sent from the United States, so it waits for eBay to approve a warehouse outside your country. Checked again every hour.' },
    noRed: '{n} ads were refused automatically because they are not free. Nothing was charged.', noWait: '{n} ads wait for your eBay account’s selling limit. You can ask for a higher one in eBay Seller Hub.', noIzin: '{n} prints made in the United States wait for eBay’s approval. Your websites can go online now.', rule: 'Only ads with a listing fee of $0 can go online. eBay takes its commission only when something sells, and the price already contains it.', failed: 'Reason' },
  de: { siap: 'Bereit', tayang: 'Online', ditolak: 'Automatisch abgelehnt', tahan: 'Wartet', cek: 'Wird geprüft', gagal: 'Muss behoben werden', every: 'Alle', go: 'Online stellen', goAll: 'Alle $0-Anzeigen online stellen ({n})', stop: 'Herunternehmen', see: 'Bei eBay ansehen', ad: 'Ganze Anzeige ansehen', free: 'Kostenlose Anzeigen diesen Monat', left: 'Verkaufslimit bei eBay noch frei', of: 'von', fee: 'Angebotsgebühr', none: 'Hier gibt es noch keine Anzeigen. Waren im Schaufenster mit Verkaufen wählen; die Anzeigen entstehen jede Stunde.', read: 'Zuletzt vorbereitet',
    sure: 'Diese Anzeige wird öffentlich auf eBay.com. Fortfahren?', sureAll: '{n} Anzeigen werden öffentlich auf eBay.com. Für jede wird die Gebühr noch einmal bei eBay abgefragt, und was nicht $0 kostet, wird abgelehnt. Fortfahren?', sureStop: 'Diese Anzeige bei eBay herunternehmen?', working: 'Anzeigen werden online gestellt… bitte diese Seite offen lassen.', went: '{n} Anzeigen sind gerade online gegangen.', zero: 'Keine Anzeige ging online. Der Grund steht bei jeder Anzeige.', down: 'Die Anzeige wurde bei eBay heruntergenommen.',
    why: { biaya: 'eBay würde {f} für diese Anzeige berechnen, darum abgelehnt.', kuota: `Die ${FREE_ADS} kostenlosen Anzeigen dieses Monats sind verbraucht, darum abgelehnt, um $0,35 zu vermeiden.`, batas: 'Über dem monatlichen Verkaufslimit Ihres eBay-Kontos. Online möglich, sobald das Limit steigt oder der Monat wechselt.', izin: 'Wird in den USA gedruckt und verschickt und wartet darum auf die Zustimmung von eBay zu einem Lager außerhalb Ihres Landes. Wird jede Stunde erneut geprüft.' },
    noRed: '{n} Anzeigen wurden automatisch abgelehnt, weil sie nicht kostenlos sind. Es wurde nichts berechnet.', noWait: '{n} Anzeigen warten auf das Verkaufslimit Ihres eBay-Kontos. Ein höheres lässt sich im eBay Seller Hub beantragen.', noIzin: '{n} Drucke aus den USA warten auf die Zustimmung von eBay. Ihre Websites können jetzt online gehen.', rule: 'Nur Anzeigen mit $0 Angebotsgebühr können online gehen. eBay nimmt seine Provision erst bei einem Verkauf, und der Preis enthält sie schon.', failed: 'Grund' },
};
export const adsText = (lang) => TX[lang] || TX.en;
const put = (s, n) => s.replace('{n}', n);
const PER = 24;

export async function adsTab(env, lang, url) {
  const t = adsText(lang), { ads, at, left } = await loadAds(env), all = Object.entries(ads), g = (k) => url.searchParams.get(k) || '';
  const of = (s) => all.filter(([, a]) => a.state === s), st = STATES.includes(g('keadaan')) ? g('keadaan') : '', page = Math.max(1, Number(g('hal')) || 1);
  const list = (st ? of(st) : all).sort(([, a], [, b]) => STATES.indexOf(a.state) - STATES.indexOf(b.state) || a.price - b.price), last = Math.max(1, Math.ceil(list.length / PER));
  const ready = of('siap').length, used = of('tayang').length, to = (o) => `/admin/ebay?${new URLSearchParams({ tab: 'iklan', ...Object.fromEntries(Object.entries(o).filter(([, v]) => v)) })}`;
  const form = (aksi, id, label, cls, ask, extra = '') => `<form method="post" action="/admin/ebay"${extra}><input type="hidden" name="aksi" value="${aksi}">${id ? `<input type="hidden" name="id" value="${esc(id)}">` : ''}<button class="btn ${cls}" data-confirm="${esc(ask)}">${esc(label)}</button></form>`;
  const go = g('lanjut') === '1' && ready > 0, n = Number(g('n')) || 0;
  const msg = go ? `<p class="okay admin-msg" role="status">${esc(t.working)}</p>` : g('m') === 'tayang' ? `<p class="${n ? 'okay' : 'warn'} admin-msg" role="status">${esc(n ? put(t.went, n) : t.zero)}</p>` : g('m') === 'turun' ? `<p class="okay admin-msg" role="status">${esc(t.down)}</p>` : '';
  const card = ([id, a]) => `<article class="eb-card st-${a.state}"><div class="eb-pic">${a.img?.[0] ? `<img src="${esc(a.img[0])}" alt="" loading="lazy">` : ''}<span class="eb-by ${a.site ? 'site' : 'printful'}">${a.site ? 'Website' : 'Printful'}</span><span class="eb-state ${a.state}">${esc(t[a.state])}</span></div>
<div class="eb-info"><h3>${esc(a.title || id)}</h3>${a.size ? `<p>${esc(a.size)}</p>` : ''}<p class="eb-price"><b>${a.price ? esc(usd(a.price)) : '–'}</b>${a.fee === undefined || a.fee === null || a.state === 'gagal' ? '' : `<small>${esc(t.fee)} ${esc(usd(a.fee))}</small>`}</p>
${a.why ? `<p class="warn small">${esc(t.why[a.why]?.replace('{f}', usd(a.fee || 0)) || `${t.failed}: ${a.why}`)}</p>` : ''}${a.state === 'siap' ? form('tayang', id, t.go, 'gold', t.sure) : a.state === 'tayang' ? form('turun', id, t.stop, 'ghost', t.sureStop) : ''}
<a class="eb-more" href="/admin/ebay?item=${encodeURIComponent(id)}">${esc(t.ad)} →</a>${a.state === 'tayang' && /^\d+$/.test(a.listing || '') ? `<a class="eb-more" href="https://www.ebay.com/itm/${a.listing}" target="_blank" rel="noopener">${esc(t.see)} ↗</a>` : ''}</div></article>`;
  const red = of('ditolak').length, izin = of('tahan').filter(([, a]) => a.why === 'izin').length, wait = of('tahan').length - izin;
  return `${msg}${red ? `<p class="eb-note red" role="alert">${esc(put(t.noRed, red))}</p>` : ''}${izin ? `<p class="eb-note">${esc(put(t.noIzin, izin))}</p>` : ''}${wait ? `<p class="eb-note">${esc(put(t.noWait, wait))}</p>` : ''}
<section class="eb-maker"><div><h2>eBay.com · USD</h2><p>${esc(t.rule)}</p>${at ? `<p class="small">${esc(t.read)} ${esc(at.slice(0, 16).replace('T', ' '))} UTC</p>` : ''}</div><dl><div><dt>${esc(t.siap)}</dt><dd>${ready}</dd></div><div><dt>${esc(t.tayang)}</dt><dd>${used}</dd></div><div><dt>${esc(t.free)}</dt><dd>${used} / ${FREE_ADS}</dd></div>${left === null ? '' : `<div><dt>${esc(t.left)}</dt><dd>${esc(usd(left))}</dd></div>`}</dl></section>
${ready ? `<div class="eb-bar">${form('tayang', '', put(t.goAll, ready), 'gold', put(t.sureAll, ready), go ? ' data-eb-go' : '')}</div>` : ''}
<nav class="eb-sub"><a class="${st ? '' : 'on'}" href="${to({})}">${esc(t.every)} <em>${all.length}</em></a>${STATES.filter((s) => of(s).length).map((s) => `<a class="${s === st ? 'on' : ''}" href="${to({ keadaan: s })}">${esc(t[s])} <em>${of(s).length}</em></a>`).join('')}</nav>
${list.length ? `<div class="eb-grid">${list.slice((page - 1) * PER, page * PER).map(card).join('')}</div>` : `<p class="note">${esc(t.none)}</p>`}${last > 1 ? `<nav class="eb-pages">${page > 1 ? `<a class="btn ghost" href="${to({ keadaan: st, hal: page - 1 })}">←</a>` : ''}<span>${page} / ${last}</span>${page < last ? `<a class="btn ghost" href="${to({ keadaan: st, hal: page + 1 })}">→</a>` : ''}</nav>` : ''}`;
}
