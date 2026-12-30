// /admin/mitra – the owner's side of the partner programme: applications to approve, every partner's sales and balance, payouts,
// and the programme's settings. Money is never sent from here: the owner pays with PayPal and records it.
import { getJSON, putJSON, remember } from './store.js';
import { esc } from './util.js';
import { eurOf, intlOf, fill } from './admin-text.js';
import { siteOf } from './pages.js';
import { META } from './langs.js';
import { PARTNER_KEY, partnerConfig, partnerSettings } from './partner-config.js';
import { adjust, allPartners, balance, clicksOf, decide, forget, getPartner, ledgerOf, rateOf, recordPayout, release, resetLink, saleNo } from './partner.js';
import { statement } from './partner-pages.js';
import { pt } from './partner-text.js';
import { publish, shopAction } from './brand-partner.js';
import { saveShopSettings, shopCard, shopSettingsCard, shopTag, shopWaits } from './brand-admin.js';

const T = {
  id: {
    title: 'Mitra', intro: 'Mitra membagikan tautan rubiy.de dan menerima komisi dari harga produk cetak yang terjual. NFT dan ongkos kirim tidak dihitung.', wait: 'Menunggu persetujuan', active: 'Mitra aktif', ready: 'Siap dicairkan', later: 'Belum bisa dicairkan', paid: 'Sudah dibayarkan',
    list: 'Semua mitra', none: 'Belum ada mitra. Halaman pendaftarannya: {u}', cols: ['Mitra', 'Kode', 'Status', 'Penjualan', 'Siap dicairkan', 'Belum bisa', ''], open: 'Buka', st: { pending: 'Menunggu', active: 'Aktif', blocked: 'Dihentikan', rejected: 'Ditolak' },
    set: 'Pengaturan program', sOpen: 'Terima pendaftaran baru', sRate: 'Komisi afiliasi (% dari harga produk)', sHold: 'Komisi bisa dicairkan setelah (hari)', sRef: 'Tautan mitra diingat di browser (hari)', sFloor: 'Sisa minimum untuk Rubiy (% dari harga produk)', sNote: 'Komisi dipotong otomatis kalau sebuah pesanan akan tersisa kurang dari sisa minimum ini, sesudah biaya cetak, PPN, ongkos kirim, dan PayPal. Perubahan berlaku untuk pesanan berikutnya.', save: 'Simpan', saved: 'Tersimpan.', bad: 'Ada isian yang belum benar.',
    back: '← Semua mitra', data: 'Data mitra', f: { email: 'Email', paypal: 'PayPal', company: 'Perusahaan', country: 'Negara', web: 'Situs', about: 'Rencana promosi', at: 'Mendaftar', link: 'Tautan', rate: 'Komisi', clicks: 'Kunjungan (bulan ini dan lalu)', lang: 'Bahasa' }, waitText: 'Setujui kalau mitra ini cocok. Sesudah itu, kabari lewat email dengan tombol di bawah.', approve: 'Setujui', reject: 'Tolak', block: 'Hentikan mitra', unblock: 'Aktifkan lagi', mail: 'Kabari lewat email', confirmReject: 'Tolak pendaftaran ini?', confirmBlock: 'Hentikan mitra ini? Penjualan baru tidak lagi dihitung.',
    pay: 'Pencairan', payNone: 'Belum ada komisi yang siap dicairkan.', payHow: 'Kirim {a} ke {p} lewat PayPal. Sesudah terkirim, isi nomor transaksinya di sini.', payNoteName: 'Catatan untuk PayPal: {n}', payTx: 'Nomor transaksi PayPal', payDone: 'Tandai sudah dibayar', payConfirm: 'Sudah mengirim {a} ke {p}?', paySaved: 'Pencairan {n} tercatat.', payChanged: 'Tidak dicatat: jumlahnya sudah berubah. Periksa lagi di bawah ini.', payMoved: 'Alamat PayPal ini diganti oleh mitra pada {d}. Pastikan dulu ke mitra sebelum mengirim uang.', openPaypal: 'Buka PayPal',
    sales: 'Penjualan', sCols: ['Tanggal', 'Pesanan', 'Harga produk', 'Komisi', 'Status', ''], noSales: 'Belum ada penjualan.', rs: { wait: 'cair mulai {t}', ready: 'siap cair', paid: 'sudah dibayar', back: 'dana dikembalikan', self: 'pembelian sendiri', hold: 'ditahan: pembatalan atau pesanan berhenti' }, release: 'Lepaskan', payouts: 'Riwayat pencairan', pCols: ['Rincian', 'Tanggal', 'Jumlah', 'Transaksi PayPal'], noPay: 'Belum ada pencairan.',
    own: 'Aturan khusus mitra ini', ownRate: 'Komisi khusus (%), kosong = ikut program', note: 'Catatan (hanya Anda yang melihat)', reset: 'Tautan kata sandi baru', resetText: 'Kalau mitra lupa kata sandinya, buat tautan sekali pakai dan kirim lewat email. Berlaku 48 jam.', resetMake: 'Buat tautan', resetSend: 'Kirim lewat email', del: 'Hapus mitra dan datanya', delText: 'Hanya bisa untuk mitra tanpa penjualan.', delConfirm: 'Hapus mitra ini beserta datanya?', gone: 'Mitra dihapus.',
  },
  en: {
    title: 'Partners', intro: 'Partners share links to rubiy.de and receive a commission on the product price of the prints sold. NFTs and shipping do not count.', wait: 'Waiting for approval', active: 'Active partners', ready: 'Free for payout', later: 'Not free yet', paid: 'Paid out',
    list: 'All partners', none: 'No partners yet. The application page: {u}', cols: ['Partner', 'Code', 'State', 'Sales', 'Free for payout', 'Not free yet', ''], open: 'Open', st: { pending: 'Waiting', active: 'Active', blocked: 'On hold', rejected: 'Rejected' },
    set: 'Programme settings', sOpen: 'Accept new applications', sRate: 'Affiliate commission (% of the product price)', sHold: 'Commission is free after (days)', sRef: 'Partner link is remembered in the browser (days)', sFloor: 'Minimum left for Rubiy (% of the product price)', sNote: 'A commission is cut automatically where an order would leave less than this minimum after printing, VAT, shipping and PayPal. Changes apply to the next orders.', save: 'Save', saved: 'Saved.', bad: 'One of the entries is not valid.',
    back: '← All partners', data: 'Partner details', f: { email: 'E-mail', paypal: 'PayPal', company: 'Company', country: 'Country', web: 'Website', about: 'How they will recommend', at: 'Applied', link: 'Link', rate: 'Commission', clicks: 'Visits (this and last month)', lang: 'Language' }, waitText: 'Approve this partner if they fit. Then let them know by e-mail with the button below.', approve: 'Approve', reject: 'Reject', block: 'Put on hold', unblock: 'Activate again', mail: 'Tell them by e-mail', confirmReject: 'Reject this application?', confirmBlock: 'Put this partner on hold? New sales will no longer count.',
    pay: 'Payout', payNone: 'No commission is free for payout yet.', payHow: 'Send {a} to {p} with PayPal. Once it is sent, enter the transaction number here.', payNoteName: 'Note for PayPal: {n}', payTx: 'PayPal transaction number', payDone: 'Mark as paid', payConfirm: 'Have you sent {a} to {p}?', paySaved: 'Payout {n} recorded.', payChanged: 'Not recorded: the amount has changed. Please check again below.', payMoved: 'The partner changed this PayPal address on {d}. Please confirm it with them before you send money.', openPaypal: 'Open PayPal',
    sales: 'Sales', sCols: ['Date', 'Order', 'Product price', 'Commission', 'State', ''], noSales: 'No sales yet.', rs: { wait: 'free from {t}', ready: 'free', paid: 'paid out', back: 'refunded', self: 'own purchase', hold: 'held: withdrawal or stopped order' }, release: 'Release', payouts: 'Payouts so far', pCols: ['Statement', 'Date', 'Amount', 'PayPal transaction'], noPay: 'No payout yet.',
    own: 'Rules for this partner', ownRate: 'Own commission (%), empty = as the programme', note: 'Note (only you see it)', reset: 'Link for a new password', resetText: 'If the partner has forgotten the password, make a one-time link and send it by e-mail. It is valid for 48 hours.', resetMake: 'Make link', resetSend: 'Send by e-mail', del: 'Delete partner and data', delText: 'Only possible for a partner without sales.', delConfirm: 'Delete this partner and their data?', gone: 'Partner deleted.',
  },
  de: {
    title: 'Partner', intro: 'Partner teilen Links zu rubiy.de und erhalten eine Provision auf den Produktpreis der verkauften Drucke. NFTs und Versand zählen nicht mit.', wait: 'Warten auf Freigabe', active: 'Aktive Partner', ready: 'Zur Auszahlung frei', later: 'Noch nicht frei', paid: 'Ausgezahlt',
    list: 'Alle Partner', none: 'Noch keine Partner. Die Bewerbungsseite: {u}', cols: ['Partner', 'Code', 'Stand', 'Verkäufe', 'Zur Auszahlung frei', 'Noch nicht frei', ''], open: 'Öffnen', st: { pending: 'Wartet', active: 'Aktiv', blocked: 'Angehalten', rejected: 'Abgelehnt' },
    set: 'Einstellungen des Programms', sOpen: 'Neue Bewerbungen annehmen', sRate: 'Provision (% vom Produktpreis)', sHold: 'Provision wird frei nach (Tagen)', sRef: 'Partnerlink im Browser merken (Tage)', sFloor: 'Mindestrest für Rubiy (% vom Produktpreis)', sNote: 'Eine Provision wird automatisch gekürzt, wenn eine Bestellung nach Druck, MwSt., Versand und PayPal weniger als diesen Mindestrest übrig ließe. Änderungen gelten für die nächsten Bestellungen.', save: 'Speichern', saved: 'Gespeichert.', bad: 'Eine Angabe ist nicht gültig.',
    back: '← Alle Partner', data: 'Angaben des Partners', f: { email: 'E-Mail', paypal: 'PayPal', company: 'Firma', country: 'Land', web: 'Website', about: 'Geplante Empfehlung', at: 'Beworben', link: 'Link', rate: 'Provision', clicks: 'Besuche (dieser und letzter Monat)', lang: 'Sprache' }, waitText: 'Geben Sie den Partner frei, wenn er passt. Danach informieren Sie ihn mit dem Knopf unten per E-Mail.', approve: 'Freigeben', reject: 'Ablehnen', block: 'Anhalten', unblock: 'Wieder aktivieren', mail: 'Per E-Mail informieren', confirmReject: 'Diese Bewerbung ablehnen?', confirmBlock: 'Diesen Partner anhalten? Neue Verkäufe zählen dann nicht mehr.',
    pay: 'Auszahlung', payNone: 'Noch keine Provision zur Auszahlung frei.', payHow: 'Senden Sie {a} per PayPal an {p}. Tragen Sie danach hier die Transaktionsnummer ein.', payNoteName: 'Mitteilung für PayPal: {n}', payTx: 'PayPal-Transaktionsnummer', payDone: 'Als bezahlt eintragen', payConfirm: 'Haben Sie {a} an {p} gesendet?', paySaved: 'Auszahlung {n} eingetragen.', payChanged: 'Nicht eingetragen: Der Betrag hat sich geändert. Bitte unten neu prüfen.', payMoved: 'Der Partner hat diese PayPal-Adresse am {d} geändert. Bitte klären Sie das mit ihm, bevor Sie Geld senden.', openPaypal: 'PayPal öffnen',
    sales: 'Verkäufe', sCols: ['Datum', 'Bestellung', 'Produktpreis', 'Provision', 'Stand', ''], noSales: 'Noch keine Verkäufe.', rs: { wait: 'frei ab {t}', ready: 'frei', paid: 'ausgezahlt', back: 'erstattet', self: 'eigener Kauf', hold: 'angehalten: Widerruf oder gestoppte Bestellung' }, release: 'Freigeben', payouts: 'Bisherige Auszahlungen', pCols: ['Abrechnung', 'Datum', 'Betrag', 'PayPal-Transaktion'], noPay: 'Noch keine Auszahlung.',
    own: 'Regeln für diesen Partner', ownRate: 'Eigene Provision (%), leer = wie im Programm', note: 'Notiz (nur für Sie sichtbar)', reset: 'Link für ein neues Passwort', resetText: 'Hat der Partner sein Passwort vergessen, erzeugen Sie einen einmaligen Link und senden ihn per E-Mail. Er gilt 48 Stunden.', resetMake: 'Link erzeugen', resetSend: 'Per E-Mail senden', del: 'Partner und Daten löschen', delText: 'Nur bei Partnern ohne Verkäufe möglich.', delConfirm: 'Diesen Partner mit seinen Daten löschen?', gone: 'Partner gelöscht.',
  },
};
const tx = (lang) => T[lang] || T.en;
export const partnerWord = (lang) => tx(lang).title;
const pct = (r, lang) => new Intl.NumberFormat(intlOf(lang), { style: 'percent', maximumFractionDigits: 1 }).format(r);
const day = (iso, lang) => new Date(iso).toLocaleDateString(intlOf(lang), { dateStyle: 'medium', timeZone: 'Europe/Berlin' });
const td = (label, v, cls = '') => `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const head = (cols, nums = []) => `<thead><tr>${cols.map((c, i) => `<th${nums.includes(i) ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>`;
const mailto = (to, [subject, text], v) => `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(fill(text, v))}`;
const area = (env, p) => `${siteOf(env)}${p.lang === 'de' ? '' : `/${p.lang}`}`;

export async function partnersPage(env, url, lang) {
  const t = tx(lang), eur = eurOf(lang), cfg = await partnerConfig(env);
  const all = await allPartners(env);
  const rows = await Promise.all(all.map(async (p) => ({ p, b: balance(await ledgerOf(env, p.id)) })));
  const order = { pending: 0, active: 1, blocked: 2, rejected: 3 };
  rows.sort((a, b) => shopWaits(b.p) - shopWaits(a.p) || order[a.p.status] - order[b.p.status] || b.b.ready - a.b.ready);
  const sum = (k) => rows.reduce((n, r) => n + r.b[k], 0), n = (s) => all.filter((p) => p.status === s).length, c = t.cols, waits = all.filter((p) => p.status === 'pending' || shopWaits(p)).length;
  const page = `${siteOf(env)}/${lang === 'de' ? '' : `${lang}/`}partner`;
  const m = url.searchParams.get('m');
  const field = (name, label, val, attrs) => `<label class="field"><span>${esc(label)}</span><input name="${name}" type="number" value="${val}" required ${attrs}></label>`;
  return `${m && t[m] ? `<p class="admin-msg${m === 'bad' ? ' warn' : ''}">${esc(t[m])}</p>` : ''}<section class="admin-card"><h1>${esc(t.title)}</h1><p class="muted">${esc(t.intro)}</p>
<div class="kpis"><div class="${waits ? 'bad' : ''}"><span>${esc(t.wait)}</span><b>${waits}</b></div><div class="good"><span>${esc(t.active)}</span><b>${n('active')}</b></div><div class="hl"><span>${esc(t.ready)}</span><b>${eur(sum('ready'))}</b></div><div><span>${esc(t.later)}</span><b>${eur(sum('wait'))}</b></div><div><span>${esc(t.paid)}</span><b>${eur(sum('paid'))}</b></div></div></section>
<section class="admin-card"><h2>${esc(t.list)} (${all.length})</h2>${rows.length ? `<div class="table-wrap"><table class="admin-table stack">${head(c, [3, 4, 5])}<tbody>${rows.map(({ p, b }) => `<tr>${td(c[0], `<a href="/admin/mitra/${p.id}"><b>${esc(p.name)}</b></a>${p.company ? `<br><small>${esc(p.company)}</small>` : ''}${shopTag(p, lang)}`)}${td(c[1], `<code>${esc(p.code)}</code>`)}${td(c[2], `<span class="pill">${esc(t.st[p.status])}</span>`)}${td(c[3], b.rows.length, 'num')}${td(c[4], `<b>${eur(b.ready)}</b>`, 'num')}${td(c[5], eur(b.wait), 'num')}<td><a class="btn ghost" href="/admin/mitra/${p.id}">${esc(t.open)}</a></td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${fill(esc(t.none), { u: `<a href="${esc(page)}" target="_blank" rel="noopener">${esc(page.replace('https://', ''))}</a>` })}</p>`}</section>
<form class="admin-card" method="post" action="/admin/mitra"><h2>${esc(t.set)}</h2><input type="hidden" name="action" value="settings"><label class="check choice"><input type="checkbox" name="open" value="1"${cfg.affiliate.open ? ' checked' : ''}> <span>${esc(t.sOpen)}</span></label>
<div class="fields">${field('rate', t.sRate, +(cfg.affiliate.rate * 100).toFixed(1), 'min="0" max="50" step="0.5"')}${field('hold', t.sHold, cfg.holdDays, 'min="0" max="120" step="1"')}${field('ref', t.sRef, cfg.refDays, 'min="1" max="90" step="1"')}${field('floor', t.sFloor, +(cfg.floor * 100).toFixed(1), 'min="0" max="50" step="0.5"')}</div>
<p class="small muted">${esc(t.sNote)}</p><button class="btn gold">${esc(t.save)}</button></form>
${shopSettingsCard(env, cfg, lang)}`;
}

export async function partnerPage(env, pid, url, lang, { link = '' } = {}) {
  const p = await getPartner(env, pid);
  if (!p) return null;
  const t = tx(lang), eur = eurOf(lang), cfg = await partnerConfig(env);
  const [ledger, clicks] = await Promise.all([ledgerOf(env, pid), clicksOf(env, pid)]);
  const b = balance(ledger), f = t.f, m = url.searchParams.get('m'), nr = url.searchParams.get('nr') || '', at = `/admin/mitra/${pid}`;
  const msg = { saved: t.saved, bad: t.bad, paySaved: fill(t.paySaved, { n: nr }), payChanged: t.payChanged }[m];
  const kv = (rows) => `<dl class="kv">${rows.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const act = (action, label, cls = 'gold', confirm = '', extra = '') => `<form method="post" action="${at}"><input type="hidden" name="action" value="${action}">${extra}<button class="btn ${cls}"${confirm ? ` data-confirm="${esc(confirm)}"` : ''}>${esc(label)}</button></form>`;
  const money = eur(b.ready), web = `${area(env, p)}/partner/konto`, own = `${siteOf(env)}/?ref=${p.code}`;
  const land = (() => { try { return new Intl.DisplayNames([intlOf(lang)], { type: 'region' }).of(p.country); } catch { return p.country; } })();
  const actions = p.status === 'pending' ? `<p>${esc(t.waitText)}</p><div class="btn-row">${act('active', t.approve)}${act('rejected', t.reject, 'ghost', t.confirmReject)}</div>`
    : `<div class="btn-row">${p.status === 'active' ? `<a class="btn gold" href="${esc(mailto(p.email, pt(p.lang).mail.ok, { n: p.name, u: web }))}">${esc(t.mail)}</a>${act('blocked', t.block, 'ghost', t.confirmBlock)}` : act('active', p.status === 'rejected' ? t.approve : t.unblock)}</div>`;
  const moved = p.paypalAt && Date.now() - Date.parse(p.paypalAt) < 30 * 86400_000;
  const pay = b.ready > 0 ? `<p>${fill(esc(t.payHow), { a: `<b>${money}</b>`, p: `<code>${esc(p.paypal)}</code>` })}</p>${moved ? `<p class="warn">${esc(fill(t.payMoved, { d: day(p.paypalAt, lang) }))}</p>` : ''}<p class="small muted">${esc(fill(t.payNoteName, { n: `Rubiy ${p.code}` }))}</p>
<form method="post" action="${at}"><input type="hidden" name="action" value="payout"><input type="hidden" name="seen" value="${ledger.payouts.length}"><input type="hidden" name="amount" value="${b.ready}"><label class="field"><span>${esc(t.payTx)}</span><input name="tx" required minlength="6" maxlength="40" autocomplete="off"></label>
<div class="btn-row"><a class="btn ghost" href="https://www.paypal.com/myaccount/transfer/homepage/pay" target="_blank" rel="noopener">${esc(t.openPaypal)} ↗</a><button class="btn gold" data-confirm="${esc(fill(t.payConfirm, { a: money, p: p.paypal }))}">${esc(t.payDone)}</button></div></form>` : `<p class="muted">${esc(t.payNone)}</p>`;
  const c = t.sCols, y = t.pCols;
  const sales = b.rows.length ? `<div class="table-wrap"><table class="admin-table stack">${head(c, [2, 3])}<tbody>${b.rows.slice(0, 500).map((r) => `<tr>${td(c[0], esc(day(r.at, lang)))}${td(c[1], `<a href="/admin/bestellung/${esc(r.id)}"><code>${esc(r.id)}</code></a><br><small>${saleNo(r.no)}</small>`)}${td(c[2], eur(r.base), 'num')}${td(c[3], `<b>${eur(r.net)}</b>`, 'num')}${td(c[4], esc(fill(t.rs[r.state], { t: day(r.due, lang) })))}<td>${r.state === 'hold' ? act('release', t.release, 'ghost', '', `<input type="hidden" name="order" value="${esc(r.id)}">`) : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(t.noSales)}</p>`;
  const pays = b.payouts.length ? `<div class="table-wrap"><table class="admin-table stack">${head(y, [2])}<tbody>${b.payouts.map((x) => `<tr>${td(y[0], `<a href="${at}/${esc(x.no)}" target="_blank" rel="noopener"><b>${esc(x.no)}</b></a>`)}${td(y[1], esc(day(x.at, lang)))}${td(y[2], eur(x.total), 'num')}${td(y[3], `<code>${esc(x.tx)}</code>`)}</tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(t.noPay)}</p>`;
  return `<p><a href="/admin/mitra">${esc(t.back)}</a></p>${msg ? `<p class="admin-msg${m === 'bad' || m === 'payChanged' ? ' warn' : ''}">${esc(msg)}</p>` : ''}
<section class="admin-card"><h1>${esc(p.name)} <span class="pill">${esc(t.st[p.status])}</span></h1><div class="kpis"><div class="hl"><span>${esc(t.ready)}</span><b>${money}</b></div><div><span>${esc(t.later)}</span><b>${eur(b.wait)}</b></div><div class="good"><span>${esc(t.paid)}</span><b>${eur(b.paid)}</b></div><div><span>${esc(f.clicks)}</span><b>${clicks}</b></div></div>${actions}</section>
${shopCard(env, p, cfg, lang)}
<section class="admin-grid"><div class="admin-card"><h2>${esc(t.data)}</h2>${kv([[f.link, `<code>${esc(own)}</code>`], [f.rate, esc(pct(rateOf(p, cfg), lang))], [f.email, `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`], [f.paypal, `<code>${esc(p.paypal)}</code>`], [f.company, esc(p.company)], [f.country, esc(land)], [f.web, p.web ? `<a href="${esc(p.web)}" target="_blank" rel="noopener noreferrer nofollow">${esc(p.web)}</a>` : ''], [f.about, esc(p.about)], [f.lang, esc(META[p.lang]?.native || p.lang)], [f.at, esc(day(p.at, lang))]])}</div>
<div class="admin-card" id="pencairan"><h2>${esc(t.pay)}</h2>${pay}</div></section>
<section class="admin-card"><h2>${esc(t.sales)} (${b.rows.length})</h2>${sales}</section><section class="admin-card"><h2>${esc(t.payouts)}</h2>${pays}</section>
<section class="admin-grid"><form class="admin-card" method="post" action="${at}"><h2>${esc(t.own)}</h2><input type="hidden" name="action" value="adjust"><label class="field"><span>${esc(t.ownRate)}</span><input name="rate" type="number" min="0" max="50" step="0.5" value="${Number.isFinite(p.rate) ? +(p.rate * 100).toFixed(1) : ''}"></label><label class="field"><span>${esc(t.note)}</span><textarea name="note" rows="3" maxlength="1000">${esc(p.note || '')}</textarea></label><button class="btn gold">${esc(t.save)}</button></form>
<div class="admin-card" id="sandi"><h2>${esc(t.reset)}</h2><p class="small muted">${esc(t.resetText)}</p>${link ? `<p><code>${esc(link)}</code></p><p><a class="btn gold" href="${esc(mailto(p.email, pt(p.lang).mail.reset, { n: p.name, u: link }))}">${esc(t.resetSend)}</a></p>` : act('reset', t.resetMake, 'ghost')}
${b.rows.length ? '' : `<h3>${esc(t.del)}</h3><p class="small muted">${esc(t.delText)}</p>${act('delete', t.del, 'ghost', t.delConfirm)}`}</div></section>`;
}

/** Form posts of /admin/mitra. Answers { to } for a redirect, { html } for a page, null when the partner does not exist. */
export async function partnerAction(env, pid, form, url, lang) {
  const action = form.get('action');
  const num = (k) => { const s = String(form.get(k) ?? '').trim().replace(',', '.'); return s === '' ? null : Number(s); };
  if (!pid) {
    if (action === 'shop-settings') return { to: `/admin/mitra?m=${(await saveShopSettings(env, form)) ? 'saved' : 'bad'}` };
    if (action !== 'settings') return null;
    const v = { rate: num('rate') / 100, holdDays: num('hold'), refDays: num('ref'), floor: num('floor') / 100 };
    const have = (await getJSON(env.DATA, PARTNER_KEY)) || {}, next = partnerSettings({ ...have, affiliate: { open: form.get('open') === '1', rate: v.rate }, holdDays: v.holdDays, refDays: v.refDays, floor: v.floor });
    const fits = Math.abs(next.affiliate.rate - v.rate) < 1e-9 && next.holdDays === v.holdDays && next.refDays === v.refDays && Math.abs(next.floor - v.floor) < 1e-9;
    if (!fits || ['rate', 'hold', 'ref', 'floor'].some((k) => num(k) === null)) return { to: '/admin/mitra?m=bad' };
    const doc = { ...have, ...next, updated: new Date().toISOString() };
    await putJSON(env.DATA, PARTNER_KEY, doc);
    remember(PARTNER_KEY, doc);
    return { to: '/admin/mitra?m=saved' };
  }
  const p = await getPartner(env, pid), at = `/admin/mitra/${pid}`;
  if (!p) return null;
  if (['active', 'blocked', 'rejected'].includes(action)) { await publish(env, await decide(env, pid, action)); return { to: `${at}?m=saved` }; } // a stopped partner's shop closes with them
  if (/^shop-/.test(action || '')) return { to: `${at}?m=${(await shopAction(env, pid, action, form)) ? 'saved' : 'bad'}#toko` };
  if (action === 'payout') {
    const r = await recordPayout(env, pid, { seen: form.get('seen'), amount: form.get('amount'), tx: form.get('tx') });
    return { to: r.ok ? `${at}?m=paySaved&nr=${r.payout.no}` : `${at}?m=payChanged` };
  }
  if (action === 'release') { await release(env, pid, String(form.get('order') || '')); return { to: `${at}?m=saved` }; }
  if (action === 'adjust') {
    const rate = num('rate');
    if (rate !== null && !(rate >= 0 && rate <= 50)) return { to: `${at}?m=bad` };
    await adjust(env, pid, { rate: rate === null ? null : rate / 100, note: form.get('note') });
    return { to: `${at}?m=saved` };
  }
  if (action === 'reset') return { html: await partnerPage(env, pid, url, lang, { link: `${area(env, p)}${await resetLink(env, p)}` }) };
  if (action === 'delete') return { to: (await forget(env, pid)) ? '/admin/mitra?m=gone' : `${at}?m=bad` };
  return { to: at };
}
export async function partnerStatement(env, pid, no, lang) {
  const x = (await ledgerOf(env, pid)).payouts.find((y) => y.no === no);
  return x ? statement(x, lang, `/admin/mitra/${pid}`) : null;
}
