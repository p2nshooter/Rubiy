// /admin/autopost: the owner's switch, accounts, keys and log of the autopost engine (src/autopost.js).
import { esc } from './util.js';
import { putJSON } from './store.js';
import { loadIndex } from './catalog.js';
import { CHANNELS, FROM, TO, LANGS_POST, loadConfig, saveConfig, loadState, ROADS, creds, connected, compose, postNow, saveTokens, checkAll, pinApp, pinBack, pinConnect } from './autopost.js';

const WORDS = {
  id: { on: 'Autopost aktif', note: 'Jam posting {a}.00–{b}.00 waktu Berlin, satu posting tiap giliran.', lang: 'Bahasa posting', day: 'per hari', yes: 'tersambung', no: 'belum ada kunci', save: 'Simpan', now: 'Posting sekarang', sure: 'Posting sekarang ke akun asli?', keys: 'Kunci akun', keep: 'Kosongkan bila tidak diganti. Disimpan terenkripsi.', buffer: 'API key Buffer (TikTok, Pinterest)', meta: 'Token Meta (Halaman Facebook / Instagram)', threads: 'Token Threads', pin: 'Access token Pinterest (aplikasi developer)', check: 'Cek sambungan', preview: 'Contoh posting', log: 'Riwayat',
    road: 'Jalur Pinterest', roads: { auto: 'Dua jalur: developer dulu, Buffer sebagai cadangan', api: 'Developer Pinterest saja', buffer: 'Buffer saja' }, pinTitle: 'Pinterest: dua jalur', pinNote: 'Setiap pin dikirim sekali, lewat satu jalur. Bila Pinterest menolak aplikasi developer, pin yang sama berangkat lewat Buffer, lalu jalur developer dicoba lagi sehari kemudian.', r1: 'Jalur 1 · Developer Pinterest', r2: 'Jalur 2 · Buffer', app: 'App ID dan secret terpasang', noApp: 'App ID atau secret belum terpasang', token: 'tersambung', noToken: 'belum tersambung', renew: 'diperbarui sendiri, berlaku sampai {d}', fixed: 'token tidak bisa diperbarui sendiri: tekan tombol sambungkan agar awet', rest: 'ditolak Pinterest, sementara lewat Buffer sampai {d}', connect: 'Sambungkan Pinterest', back: 'Sebelum menekan tombol, daftarkan alamat ini sekali di developers.pinterest.com, aplikasi Anda, bagian Redirect URIs:' },
  en: { on: 'Autopost on', note: 'Posting hours {a}:00–{b}:00 Berlin time, one post per run.', lang: 'Language of the posts', day: 'a day', yes: 'connected', no: 'no key yet', save: 'Save', now: 'Post now', sure: 'Post to the real account now?', keys: 'Account keys', keep: 'Leave empty to keep. Stored encrypted.', buffer: 'Buffer API key (TikTok, Pinterest)', meta: 'Meta token (Facebook Page / Instagram)', threads: 'Threads token', pin: 'Pinterest access token (developer app)', check: 'Check connections', preview: 'Sample post', log: 'History',
    road: 'Pinterest road', roads: { auto: 'Two roads: developer first, Buffer as the spare', api: 'Pinterest developer only', buffer: 'Buffer only' }, pinTitle: 'Pinterest: two roads', pinNote: 'Every pin goes out once, by one road. When Pinterest refuses the developer app, the same pin goes through Buffer and the developer road is tried again a day later.', r1: 'Road 1 · Pinterest developer', r2: 'Road 2 · Buffer', app: 'App ID and secret in place', noApp: 'App ID or secret missing', token: 'connected', noToken: 'not connected', renew: 'renews itself, valid until {d}', fixed: 'this token cannot renew itself: press the connect button to make it last', rest: 'refused by Pinterest, through Buffer until {d}', connect: 'Connect Pinterest', back: 'Before you press the button, add this address once at developers.pinterest.com, your app, Redirect URIs:' },
};

export async function autopostPage(env, lang, url) {
  const w = WORDS[lang] || WORDS.en;
  const [cfg, st, keys, index] = await Promise.all([loadConfig(env), loadState(env), creds(env), loadIndex(env)]);
  const last = index?.works?.at(-1);
  const sample = last ? await compose(env, 'instagram', last.id, cfg.lang).catch(() => null) : null;
  const msg = url.searchParams.get('m');
  const form = '<form class="admin-card" method="post" action="/admin/autopost">';
  const row = ([k, c]) => `<p><label><input type="checkbox" name="on_${k}"${cfg.ch[k].on ? ' checked' : ''}> <b>${c.name}</b></label> <input type="number" name="day_${k}" min="1" max="6" value="${cfg.ch[k].perDay}" style="width:4.5em"> ${esc(w.day)} · <span class="small muted">${esc(connected(k, keys) ? w.yes : w.no)}${st.ch[k]?.error ? ` · ${esc(st.ch[k].error)}` : ''}</span></p>`;
  const day = (ms) => new Date(ms).toISOString().slice(0, 10), pin = st.ch.pinterest || {};
  const roads = `${form}<h2>${esc(w.pinTitle)}</h2><p class="small muted">${esc(w.pinNote)}</p>
<dl class="kv"><dt>${esc(w.r1)}</dt><dd>${keys.pin ? '✅' : '–'} ${esc(keys.pin ? w.token : w.noToken)}${keys.pin ? `<br><span class="small muted">${esc(keys.pinRefresh ? w.renew.replace('{d}', day(keys.pinUntil)) : w.fixed)}</span>` : ''}${pin.rest > Date.now() ? `<br><span class="small warn">${esc(w.rest.replace('{d}', day(pin.rest)))}${pin.why ? ` (${esc(pin.why)})` : ''}</span>` : ''}<br><span class="small muted">${esc(pinApp(env) ? w.app : w.noApp)}</span></dd>
<dt>${esc(w.r2)}</dt><dd>${keys.buffer.length ? '✅' : '–'} ${esc(keys.buffer.length ? w.token : w.noToken)}</dd></dl>
<label class="field"><span>${esc(w.road)}</span><select name="road">${ROADS.map((r) => `<option value="${r}"${r === cfg.road ? ' selected' : ''}>${esc(w.roads[r])}</option>`).join('')}</select></label><button class="btn gold" name="action" value="road">${esc(w.save)}</button>
${pinApp(env) ? `<hr><p class="small">${esc(w.back)}<br><code>${esc(pinBack(env))}</code></p><button class="btn ghost" name="action" value="pin-connect" formnovalidate>${esc(w.connect)}</button>` : ''}</form>`;
  const key = (n) => `<label class="field"><span>${esc(w[n])}</span><input type="password" name="${n}" autocomplete="new-password" maxlength="600"></label>`;
  return `${msg ? `<p class="admin-notice" role="status">${esc(msg)}</p>` : ''}
${form}<p><label><input type="checkbox" name="on"${cfg.on ? ' checked' : ''}> <b>${esc(w.on)}</b></label></p><p class="small muted">${esc(w.note.replace('{a}', FROM).replace('{b}', TO))}</p>
<label class="field"><span>${esc(w.lang)}</span><select name="lang">${LANGS_POST.map((l) => `<option value="${l}"${l === cfg.lang ? ' selected' : ''}>${l.toUpperCase()}</option>`).join('')}</select></label>
${Object.entries(CHANNELS).map(row).join('')}<button class="btn gold" name="action" value="settings">${esc(w.save)}</button></form>
${form}<h2>${esc(w.now)}</h2><input type="hidden" name="action" value="post">${Object.entries(CHANNELS).filter(([k]) => connected(k, keys)).map(([k, c]) => `<button class="btn ghost" name="ch" value="${k}" data-confirm="${esc(w.sure)}">${c.name}</button> `).join('')}</form>
${roads}
${form}<h2>${esc(w.keys)}</h2><p class="small muted">${esc(w.keep)}</p>${key('buffer')}${key('meta')}${key('threads')}${key('pin')}<button class="btn gold" name="action" value="keys">${esc(w.save)}</button> <button class="btn ghost" name="action" value="check" formnovalidate>${esc(w.check)}</button>
${(st.check || []).map(([n, ok, t]) => `<p>${ok ? '✅' : '❌'} <b>${esc(n)}</b> ${esc(t)}</p>`).join('')}</form>
${sample ? `<div class="admin-card"><h2>${esc(w.preview)}</h2><img src="/social/${esc(sample.id)}.jpg" alt="" style="max-width:240px;width:100%"><p style="white-space:pre-wrap">${esc(sample.text)}</p></div>` : ''}
<div class="admin-card"><h2>${esc(w.log)}</h2>${st.log.map((l) => `<p class="small">${l.ok ? '✅' : '❌'} ${esc(l.at.slice(0, 16).replace('T', ' '))} UTC · ${esc(CHANNELS[l.ch]?.name)} · ${esc(l.id)} ${l.url.startsWith('https://') ? `<a href="${esc(l.url)}" target="_blank" rel="noopener">↗</a>` : ''} ${esc(l.msg)}</p>`).join('') || '<p class="small muted">–</p>'}</div>`;
}

// Returns where to go next (redirect after every post, so a reload does not repeat it).
export async function autopostSave(env, f) {
  const get = (k) => String(f.get(k) || '').trim();
  const back = (m) => `/admin/autopost?m=${encodeURIComponent(String(m).slice(0, 300))}`;
  const action = get('action');
  if (action === 'settings') {
    const ch = Object.fromEntries(Object.keys(CHANNELS).map((k) => [k, { on: f.has(`on_${k}`), perDay: Math.min(6, Math.max(1, Math.round(Number(get(`day_${k}`))) || CHANNELS[k].perDay)) }]));
    await saveConfig(env, { ...(await loadConfig(env)), on: f.has('on'), lang: LANGS_POST.includes(get('lang')) ? get('lang') : 'en', ch });
    return back('OK ✓');
  }
  if (action === 'road') {
    await saveConfig(env, { ...(await loadConfig(env)), road: ROADS.includes(get('road')) ? get('road') : 'auto' });
    return back('OK ✓');
  }
  if (action === 'pin-connect') return pinApp(env) ? pinConnect(env) : back('Pinterest: PINTEREST_APP_ID / PINTEREST_APP_SECRET');
  if (action === 'post') { const r = await postNow(env, get('ch')); return back(`${r.ok ? '✅' : '❌'} ${r.msg}`); }
  if (action === 'keys' || action === 'check') {
    const bad = action === 'keys' ? await saveTokens(env, { buffer: get('buffer'), meta: get('meta'), threads: get('threads'), pin: get('pin') }) : '';
    const check = await checkAll(env);
    await new Promise((r) => setTimeout(r, 1100)); // R2 takes one write a second per key
    await putJSON(env.DATA, 'autopost/state.json', { ...(await loadState(env)), check });
    return back(bad || 'OK ✓');
  }
  return back('?');
}
