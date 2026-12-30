// The brand shops on the owner's side (/admin/mitra): applications and looks to decide, the fee, and the packages' settings.
import { getJSON, putJSON, remember } from './store.js';
import { esc } from './util.js';
import { fill, intlOf } from './admin-text.js';
import { siteOf } from './pages.js';
import { PARTNER_KEY, partnerSettings } from './partner-config.js';
import { bt } from './brand-text.js';
import { shopHost } from './brand.js';
import { PACKAGES, termsOf } from './brand-partner.js';

const T = {
  id: {
    title: 'Toko merek sendiri', st: { requested: 'Menunggu persetujuan', approved: 'Disetujui, menunggu biaya', active: 'Buka', closed: 'Ditutup', rejected: 'Ditolak' }, off: 'ditutup oleh mitra',
    f: { brand: 'Merek', host: 'Alamat toko', pkg: 'Paket', fee: 'Biaya sekali bayar', share: 'Bagi hasil sampai', k: 'Harga jual', addr: 'Alamat tagihan', vat: 'Nomor PPN', paid: 'Biaya dibayar', bill: 'Tagihan biaya' }, same: 'sama dengan rubiy.de', more: '{x} di atas rubiy.de',
    ask: 'Setujui kalau merek dan alamat tokonya cocok. Sesudah itu mitra melihat keuntungannya per produk dan membayar biayanya lewat PayPal. Toko buka otomatis begitu biayanya masuk.', approve: 'Setujui toko', reject: 'Tolak toko', rejectAsk: 'Tolak permohonan toko ini?', mail: 'Kabari lewat email',
    hand: 'Biaya dibayar dengan cara lain? Catat di sini, lalu tokonya buka.', usd: 'Jumlah (USD)', tx: 'Nomor transaksi', book: 'Catat pembayaran', bookAsk: 'Sudah menerima biaya ini?',
    look: 'Tampilan toko', next: 'Tampilan baru menunggu persetujuan', now: 'Tampilan sekarang', tag: 'Baris di bawah nama', about: 'Cerita merek', color: 'Warna', logo: 'Logo', empty: 'belum diisi', yes: 'Tayangkan', no: 'Tolak perubahan',
    close: 'Tutup toko', closeAsk: 'Tutup toko ini? Pembeli masih bisa melihat pesanannya, tapi tidak bisa membeli.', open: 'Buka lagi', own: 'Aturan khusus toko ini', name: 'Nama merek', ownShare: 'Bagi hasil khusus (%), kosong = ikut paket', ownFee: 'Biaya khusus (USD), kosong = ikut paket', save: 'Simpan',
    set: 'Paket toko merek sendiri', sOpen: 'Terima permohonan toko baru', sDemo: 'Tampilkan toko contoh di {u}', sFee: '{p}: biaya sekali bayar (USD)', sShare: '{p}: bagi hasil sampai (% dari harga produk)', sTop: 'Mitra boleh menaikkan harga sampai (%)', sNote: 'Bagi hasil dipotong otomatis per produk kalau sisanya untuk Rubiy akan kurang dari sisa minimum di atas. Penjual resmi selalu Rubiy, dan NFT tidak ikut.',
  },
  en: {
    title: 'Own brand shop', st: { requested: 'Waiting for approval', approved: 'Approved, waiting for the fee', active: 'Open', closed: 'Closed', rejected: 'Rejected' }, off: 'closed by the partner',
    f: { brand: 'Brand', host: 'Shop address', pkg: 'Package', fee: 'One-time fee', share: 'Share up to', k: 'Selling price', addr: 'Billing address', vat: 'VAT ID', paid: 'Fee paid', bill: 'Fee invoice' }, same: 'same as rubiy.de', more: '{x} above rubiy.de',
    ask: 'Approve if brand and shop address fit. The partner then sees the profit per product and pays the fee with PayPal. The shop opens by itself as soon as the fee has arrived.', approve: 'Approve shop', reject: 'Reject shop', rejectAsk: 'Reject this shop application?', mail: 'Tell them by e-mail',
    hand: 'Was the fee paid another way? Record it here and the shop opens.', usd: 'Amount (USD)', tx: 'Transaction number', book: 'Record payment', bookAsk: 'Have you received this fee?',
    look: 'Look of the shop', next: 'New look waiting for approval', now: 'Present look', tag: 'Line under the name', about: 'Story of the brand', color: 'Colour', logo: 'Logo', empty: 'not filled in', yes: 'Put it live', no: 'Decline the change',
    close: 'Close shop', closeAsk: 'Close this shop? Buyers can still see their orders but cannot buy.', open: 'Open again', own: 'Rules for this shop', name: 'Brand name', ownShare: 'Own share (%), empty = as the package', ownFee: 'Own fee (USD), empty = as the package', save: 'Save',
    set: 'Packages for own brand shops', sOpen: 'Accept new shop applications', sDemo: 'Show the example shop at {u}', sFee: '{p}: one-time fee (USD)', sShare: '{p}: share up to (% of the product price)', sTop: 'Partners may raise prices by up to (%)', sNote: 'The share is cut automatically per product where less than the minimum above would be left for Rubiy. The legal seller is always Rubiy, and NFTs are not included.',
  },
  de: {
    title: 'Shop mit eigener Marke', st: { requested: 'Wartet auf Freigabe', approved: 'Freigegeben, wartet auf die Gebühr', active: 'Geöffnet', closed: 'Geschlossen', rejected: 'Abgelehnt' }, off: 'vom Partner geschlossen',
    f: { brand: 'Marke', host: 'Adresse des Shops', pkg: 'Paket', fee: 'Einmalige Gebühr', share: 'Anteil bis zu', k: 'Verkaufspreis', addr: 'Rechnungsadresse', vat: 'USt-IdNr.', paid: 'Gebühr bezahlt', bill: 'Rechnung über die Gebühr' }, same: 'wie auf rubiy.de', more: '{x} über rubiy.de',
    ask: 'Geben Sie den Shop frei, wenn Marke und Adresse passen. Der Partner sieht dann seinen Gewinn je Produkt und zahlt die Gebühr mit PayPal. Der Shop öffnet von selbst, sobald die Gebühr da ist.', approve: 'Shop freigeben', reject: 'Shop ablehnen', rejectAsk: 'Diese Bewerbung für einen Shop ablehnen?', mail: 'Per E-Mail informieren',
    hand: 'Wurde die Gebühr anders bezahlt? Tragen Sie sie hier ein, dann öffnet der Shop.', usd: 'Betrag (USD)', tx: 'Transaktionsnummer', book: 'Zahlung eintragen', bookAsk: 'Haben Sie diese Gebühr erhalten?',
    look: 'Aussehen des Shops', next: 'Neues Aussehen wartet auf Freigabe', now: 'Jetziges Aussehen', tag: 'Zeile unter dem Namen', about: 'Geschichte der Marke', color: 'Farbe', logo: 'Logo', empty: 'nicht ausgefüllt', yes: 'Veröffentlichen', no: 'Änderung ablehnen',
    close: 'Shop schließen', closeAsk: 'Diesen Shop schließen? Käufer sehen ihre Bestellungen weiter, können aber nichts kaufen.', open: 'Wieder öffnen', own: 'Regeln für diesen Shop', name: 'Name der Marke', ownShare: 'Eigener Anteil (%), leer = wie im Paket', ownFee: 'Eigene Gebühr (USD), leer = wie im Paket', save: 'Speichern',
    set: 'Pakete für Shops mit eigener Marke', sOpen: 'Neue Bewerbungen für Shops annehmen', sDemo: 'Beispielshop unter {u} zeigen', sFee: '{p}: einmalige Gebühr (USD)', sShare: '{p}: Anteil bis zu (% vom Produktpreis)', sTop: 'Partner dürfen Preise erhöhen um bis zu (%)', sNote: 'Der Anteil wird je Produkt automatisch gekürzt, wenn für Rubiy weniger als der Mindestrest oben bliebe. Verkäufer ist immer Rubiy, NFTs gehören nicht dazu.',
  },
};
const tx = (lang) => T[lang] || T.en;
const usd = (n, lang) => new Intl.NumberFormat(intlOf(lang), { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
const pct = (r, lang) => new Intl.NumberFormat(intlOf(lang), { style: 'percent', maximumFractionDigits: 1 }).format(r);
/** Does something about this partner's shop wait for the owner? */
export const shopWaits = (p) => Boolean(p.shop && (p.shop.state === 'requested' || p.shop.next));
export const shopTag = (p, lang) => (p.shop && p.shop.state !== 'rejected' ? `<br><small>${esc(p.shop.name)} · ${esc(tx(lang).st[p.shop.state] || '')}${p.shop.next ? ` · ${esc(tx(lang).next)}` : ''}</small>` : '');

export function shopCard(env, p, cfg, lang) {
  const s = p.shop, t = tx(lang), at = `/admin/mitra/${p.id}`;
  if (!s) return '';
  const { fee, share } = termsOf(s, cfg), host = shopHost(env, s.slug), cdn = (env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '');
  const act = (action, label, cls = 'gold', confirm = '', extra = '') => `<form method="post" action="${at}"><input type="hidden" name="action" value="${action}">${extra}<button class="btn ${cls}"${confirm ? ` data-confirm="${esc(confirm)}"` : ''}>${esc(label)}</button></form>`;
  const kv = (rows) => `<dl class="kv">${rows.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const day = (iso) => esc(new Date(iso).toLocaleDateString(intlOf(lang), { dateStyle: 'medium', timeZone: 'Europe/Berlin' }));
  const look = (l) => kv([[t.tag, esc(l?.tagline || '') || `<i>${esc(t.empty)}</i>`], [t.about, esc(l?.about || '').replace(/\n/g, '<br>') || `<i>${esc(t.empty)}</i>`], [t.color, l?.color ? `<span class="cp-swatch" style="background:${esc(l.color)}"></span> <code>${esc(l.color)}</code>` : `<i>${esc(t.empty)}</i>`], [t.logo, l?.logo ? `<span class="cp-logo"><img src="${esc(`${cdn}/${l.logo}`)}" alt=""></span>` : `<i>${esc(t.empty)}</i>`]]);
  const web = `${siteOf(env)}${p.lang === 'de' ? '' : `/${p.lang}`}/partner/konto#toko`, [subject, text] = bt(p.lang).mail, say = { b: s.name, n: p.name, u: web };
  const mail = `<a class="btn gold" href="${esc(`mailto:${encodeURIComponent(p.email).replace(/%40/g, '@')}?subject=${encodeURIComponent(fill(subject, say))}&body=${encodeURIComponent(fill(text, say))}`)}">${esc(t.mail)}</a>`;
  const k = Math.round(((s.k || 1) - 1) * 100);
  const steps = {
    requested: `<p>${esc(t.ask)}</p><div class="btn-row">${act('shop-approve', t.approve)}${act('shop-reject', t.reject, 'ghost', t.rejectAsk)}</div>`,
    approved: `<div class="btn-row">${mail}${act('shop-reject', t.reject, 'ghost', t.rejectAsk)}</div><h3>${esc(t.book)}</h3><p class="small muted">${esc(t.hand)}</p><form method="post" action="${at}"><input type="hidden" name="action" value="shop-paid"><div class="fields"><label class="field"><span>${esc(t.usd)}</span><input name="usd" type="number" min="1" max="100000" step="0.01" required value="${fee}"></label><label class="field"><span>${esc(t.tx)}</span><input name="tx" required maxlength="40" autocomplete="off"></label></div><button class="btn ghost" data-confirm="${esc(t.bookAsk)}">${esc(t.book)}</button></form>`,
    active: `<div class="btn-row">${act('shop-close', t.close, 'ghost', t.closeAsk)}</div>`,
    closed: s.paid ? `<div class="btn-row">${act('shop-open', t.open)}</div>` : '',
    rejected: `<div class="btn-row">${act('shop-approve', t.approve, 'ghost')}</div>`,
  }[s.state] || '';
  return `<section class="admin-card" id="toko"><h2>${esc(t.title)} <span class="pill">${esc(t.st[s.state] || s.state)}</span></h2>
${kv([[t.f.brand, `<b>${esc(s.name)}</b>`], [t.f.host, s.paid ? `<a href="https://${esc(host)}" target="_blank" rel="noopener">${esc(host)}</a>${s.on === false ? ` (${esc(t.off)})` : ''}` : `<code>${esc(host)}</code>`], [t.f.pkg, esc(PACKAGES[s.pkg] || '')], [t.f.fee, esc(usd(fee, lang))], [t.f.share, esc(pct(share, lang))], [t.f.k, esc(k ? fill(t.more, { x: `${k} %` }) : t.same)], [t.f.addr, [s.street, `${s.zip} ${s.city}`, p.country].map(esc).join('<br>')], [t.f.vat, esc(s.vat || '')], [t.f.paid, s.paid ? `${esc(usd(s.paid.usd, lang))} · ${day(s.paid.at)} · <code>${esc(s.paid.capture || '')}</code>` : '']])}
${steps}
${s.next ? `<h3>${esc(t.next)}</h3>${look(s.next)}<div class="btn-row">${act('shop-look', t.yes)}${act('shop-look-no', t.no, 'ghost')}</div>` : ''}${s.look ? `<h3>${esc(t.now)}</h3>${look(s.look)}` : ''}
<details><summary>${esc(t.own)}</summary><form method="post" action="${at}"><input type="hidden" name="action" value="shop-edit"><div class="fields"><label class="field"><span>${esc(t.name)}</span><input name="name" required maxlength="40" value="${esc(s.name)}"></label><label class="field"><span>${esc(t.ownShare)}</span><input name="share" type="number" min="0" max="90" step="1" value="${s.share === undefined ? '' : +(s.share * 100).toFixed(1)}"></label><label class="field"><span>${esc(t.ownFee)}</span><input name="fee" type="number" min="1" max="100000" step="1" value="${s.fee ?? ''}"></label></div><button class="btn gold">${esc(t.save)}</button></form></details></section>`;
}

export function shopSettingsCard(env, cfg, lang) {
  const t = tx(lang), s = cfg.shop, demo = shopHost(env, 'demo');
  const num = (name, label, val, attrs) => `<label class="field"><span>${esc(label)}</span><input name="${name}" type="number" value="${val}" required ${attrs}></label>`;
  return `<form class="admin-card" method="post" action="/admin/mitra"><h2>${esc(t.set)}</h2><input type="hidden" name="action" value="shop-settings">
<label class="check choice"><input type="checkbox" name="open" value="1"${s.open ? ' checked' : ''}> <span>${esc(t.sOpen)}</span></label>
<label class="check choice"><input type="checkbox" name="demo" value="1"${s.demo ? ' checked' : ''}> <span>${fill(esc(t.sDemo), { u: `<a href="https://${esc(demo)}" target="_blank" rel="noopener">${esc(demo)}</a>` })}</span></label>
<div class="fields">${Object.entries(s.packages).map(([k, x]) => num(`${k}-fee`, fill(t.sFee, { p: PACKAGES[k] }), x.fee, 'min="1" max="100000" step="1"') + num(`${k}-share`, fill(t.sShare, { p: PACKAGES[k] }), +(x.share * 100).toFixed(1), 'min="0" max="90" step="1"')).join('')}${num('top', t.sTop, Math.round((s.markup - 1) * 100), 'min="0" max="400" step="1"')}</div>
<p class="small muted">${esc(t.sNote)}</p><button class="btn gold">${esc(t.save)}</button></form>`;
}
/** Saves the packages. False when a value is outside what the settings allow. */
export async function saveShopSettings(env, form) {
  const n = (k) => { const s = String(form.get(k) ?? '').trim().replace(',', '.'); return s === '' ? NaN : Number(s); };
  const have = (await getJSON(env.DATA, PARTNER_KEY)) || {}, want = { open: form.get('open') === '1', demo: form.get('demo') === '1', markup: 1 + n('top') / 100, packages: Object.fromEntries(Object.keys(PACKAGES).map((k) => [k, { fee: n(`${k}-fee`), share: n(`${k}-share`) / 100 }])) };
  const next = partnerSettings({ ...have, shop: want }), near = (a, b) => Math.abs(a - b) < 1e-9;
  if (!near(next.shop.markup, want.markup) || Object.entries(want.packages).some(([k, x]) => !near(next.shop.packages[k].fee, x.fee) || !near(next.shop.packages[k].share, x.share))) return false;
  const doc = { ...have, ...next, updated: new Date().toISOString() };
  await putJSON(env.DATA, PARTNER_KEY, doc);
  remember(PARTNER_KEY, doc);
  return true;
}
