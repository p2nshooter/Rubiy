// Autopost (owner, 1 Jan 2027): the gallery's works go out on Rubiy's own accounts. Threads, Instagram and the Facebook
// Page go straight to Meta; TikTok (and Facebook while there is no Page token) goes through Buffer. Pinterest has two roads
// (owner, 2 Jan 2027): her own Pinterest developer app, and Buffer. One post per cron tick. Keys are Worker secrets or encrypted in R2 (autopost/keys.json), never in this repository.
import { getJSON, putJSON } from './store.js';
import { enc } from './util.js';
import { loadIndex, loadWork } from './catalog.js';
import { workTitle, workStory } from './worktext.js';
import { KIND_NAMES } from './printful.js';

const CONFIG = 'autopost/config.json', STATE = 'autopost/state.json', KEYS = 'autopost/keys.json';
const G = 'https://graph.facebook.com/v26.0', TH = 'https://graph.threads.net', BUF = 'https://api.buffer.com', PIN = 'https://api.pinterest.com/v5';
const HOUR = 3600_000, DAY = 24 * HOUR;
export const ROADS = ['auto', 'api', 'buffer']; // Pinterest: her app first and Buffer as the spare, or one of them alone
export const FROM = 9, TO = 21, LANGS_POST = ['en', 'de', 'fr', 'id']; // posting hours in Europe/Berlin

export const CHANNELS = {
  threads: { name: 'Threads', perDay: 3, tags: 1, max: 500 },
  instagram: { name: 'Instagram', perDay: 2, tags: 5, max: 2000 },
  facebook: { name: 'Facebook', perDay: 2, tags: 4, max: 2000 },
  pinterest: { name: 'Pinterest', perDay: 3, tags: 4, max: 500 },
  tiktok: { name: 'TikTok', perDay: 1, tags: 5, max: 2000 },
};

export async function loadConfig(env) {
  const c = (await getJSON(env.DATA, CONFIG)) || {};
  return { on: Boolean(c.on), lang: c.lang || 'en', road: ROADS.includes(c.road) ? c.road : 'auto', ch: Object.fromEntries(Object.entries(CHANNELS).map(([k, v]) => [k, { on: true, perDay: v.perDay, ...c.ch?.[k] }])) };
}
export const saveConfig = (env, cfg) => putJSON(env.DATA, CONFIG, cfg);
export const loadState = async (env) => ({ ch: {}, log: [], ...(await getJSON(env.DATA, STATE)) });

// ── keys: AES-GCM with a key derived from the Worker's own random SIGNING_KEY ──
async function aes(env) {
  if (!env.SIGNING_KEY) throw new Error('SIGNING_KEY missing');
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`autopost|${env.SIGNING_KEY}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (u) => btoa(String.fromCharCode(...u));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function storedKeys(env) {
  const d = await getJSON(env.DATA, KEYS);
  if (!d) return {};
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, await aes(env), unb64(d.data)))); } catch { return {}; }
}
export async function saveKeys(env, patch) {
  const next = { ...(await storedKeys(env)), ...patch };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(env), enc.encode(JSON.stringify(next))));
  await putJSON(env.DATA, KEYS, { iv: b64(iv), data: b64(data) });
}
// A stored (refreshed) Threads token counts until the repository secret is replaced with a new one.
const seed = (env) => String(env.THREADS_TOKEN || '').slice(-12);
const pinSeed = (env) => String(env.PINTEREST_ACCESS_TOKEN || '').slice(-12);
export async function creds(env) {
  const k = await storedKeys(env);
  return {
    threads: (k.threads && k.threadsSeed === seed(env) ? k.threads : env.THREADS_TOKEN || k.threads) || '',
    threadsAt: k.threadsAt || 0,
    ig: k.ig || env.IG_TOKEN || '',
    fb: k.fb || '',
    buffer: [...new Set([k.buffer, env.BUFFER_API_KEY].filter(Boolean))],
    // the connection made with the button (it renews itself) or a pasted token counts until the secret is replaced
    pin: (k.pin && k.pinSeed === pinSeed(env) ? k.pin : env.PINTEREST_ACCESS_TOKEN || k.pin) || '',
    pinRefresh: k.pin && k.pinSeed === pinSeed(env) ? k.pinRefresh || '' : '',
    pinUntil: k.pinUntil || 0,
    pinTried: k.pinTried || 0,
  };
}
export const connected = (ch, k) => Boolean({ threads: k.threads, instagram: k.ig, facebook: k.fb || k.buffer.length, pinterest: k.pin || k.buffer.length, tiktok: k.buffer.length }[ch]);

// ── APIs ──
async function api(f, who, url, init) {
  let r;
  try { r = await f(url, init); } catch { throw new Error(`${who}: no answer`); }
  const j = await r.json().catch(() => ({}));
  const e = j.error || j.errors?.[0] || (r.ok ? null : j);
  if (!e) return j;
  const err = new Error(`${who}: ${String(e.error_user_msg || e.message || `HTTP ${r.status}`).slice(0, 200)}`);
  err.status = r.status;
  err.long = r.status === 401 || r.status === 403 || r.status === 429 || e.code === 190;
  throw err;
}
const form = (o) => ({ method: 'POST', body: new URLSearchParams(o) });
const q = (url, fields, token) => `${url}?${new URLSearchParams({ fields, access_token: token })}`;

// Threads and Instagram: make a media container, wait until Meta has fetched the picture, publish.
async function container({ f, sleep, pending }, who, root, user, edges, fields, params, token) {
  const id = pending || (await api(f, who, `${root}/${user}/${edges[0]}`, form({ ...params, access_token: token }))).id;
  for (let i = 0; ; i += 1) {
    const s = await api(f, who, q(`${root}/${id}`, fields, token));
    const state = s.status_code || s.status;
    if (state === 'FINISHED') break;
    if (state === 'ERROR' || state === 'EXPIRED') throw new Error(`${who}: picture refused ${String(s.error_message || '').slice(0, 150)}`);
    if (i === 4) return { pending: id };
    await sleep(3000);
  }
  const post = await api(f, who, `${root}/${user}/${edges[1]}`, form({ creation_id: id, access_token: token }));
  const link = await api(f, who, q(`${root}/${post.id}`, 'permalink', token)).catch(() => ({}));
  return { url: link.permalink || '' };
}

const gql = async (f, who, key, query, variables = {}) =>
  (await api(f, who, BUF, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) })).data || {};
export async function bufferChannels(f, who, key) {
  const org = (await gql(f, who, key, 'query { account { organizations { id } } }')).account?.organizations?.[0]?.id;
  if (!org) return { org, list: [] };
  const d = await gql(f, who, key, 'query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name service isDisconnected isLocked metadata { ... on PinterestMetadata { boards { serviceId name } } } } }', { o: org });
  return { org, list: (d.channels || []).filter((c) => !c.isDisconnected && !c.isLocked) };
}
export const rubiyBoard = (c) => (c.metadata?.boards || []).find((b) => /rubiy/i.test(b.name));
// Pinterest (owner, 2 Jan 2027): one board per product, in turn.
export const BOARDS = Object.fromEntries(Object.entries({ canvas: 'CANVAS PRINTS', 'framed-canvas': 'FRAMED CANVAS', poster: 'POSTERS', 'framed-poster': 'FRAMED PRINTS', acrylic: 'ACRYLIC BLOCKS', tapestry: 'WALL TAPESTRIES', clock: 'WALL CLOCKS', pillow: 'CUSHION COVERS', blanket: 'BLANKETS', tshirt: 'T-SHIRTS', hoodie: 'HOODIES', sweatshirt: 'SWEATSHIRTS', tote: 'TOTE BAGS', 'phone-case': 'PHONE CASES', mug: 'MUGS', bottle: 'BOTTLES', website: 'WEBSITE' }).map(([k, v]) => [k, `RUBIY ${v}`]));
const norm = (x) => String(x).toUpperCase().replace(/[^A-Z]/g, '');
export const boardOf = (c, kind) => (c.metadata?.boards || []).find((b) => norm(b.name) === norm(BOARDS[kind]));
function nextBoard(chan, turn) {
  const all = Object.keys(BOARDS);
  for (let i = 0; i < all.length; i += 1) {
    const n = (turn + i) % all.length, board = boardOf(chan, all[n]);
    if (board) return { board, kind: all[n], turn: (n + 1) % all.length };
  }
  return { board: rubiyBoard(chan) };
}
const blocked = (msg) => Object.assign(new Error(msg), { long: true });

// The first stored Buffer account that holds this network.
async function viaBuffer({ env, f, keys, lang, turn = 0 }, ch, p) {
  const who = CHANNELS[ch].name;
  for (const key of keys.buffer) {
    const { org, list } = await bufferChannels(f, who, key);
    const chan = list.find((c) => c.service === ch);
    if (!chan) continue;
    const pick = ch === 'pinterest' ? nextBoard(chan, turn) : {}, board = pick.board;
    if (pick.kind) p = await compose(env, ch, p.id, lang, pick.kind);
    if (ch === 'pinterest' && !board) throw blocked('Pinterest: create the RUBIY boards first');
    const up = await api(f, who, 'https://uploads.buffer.com/uploads/url', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'wait=25' }, body: JSON.stringify({ url: p.image, metadata: { filename: `${p.id}.jpg`, organizationId: org } }) });
    if (!up.id || up.status === 'processing') throw new Error(`${who}: Buffer is still fetching the picture`);
    const metadata = { pinterest: board && { boardServiceId: board.serviceId, title: p.title.slice(0, 98), url: p.url }, facebook: { type: 'post' }, tiktok: { isAiGenerated: true } }[ch];
    const res = (await gql(f, who, key, 'mutation($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id externalLink } } ... on MutationError { message } } }',
      { input: { channelId: chan.id, schedulingType: 'automatic', mode: 'shareNow', text: p.text, assets: [{ image: { id: up.id, metadata: { altText: p.title } } }], metadata: { [ch]: metadata } } })).createPost || {};
    if (!res.post?.id) throw new Error(`${who}: ${String(res.message || 'refused').slice(0, 180)}`);
    return { url: res.post.externalLink || '', turn: pick.turn, board: board?.name };
  }
  throw blocked(`${who}: no ${who} account in the stored Buffer account`);
}

// ── Pinterest, road 1: the owner's own developer app (API v5) ──
const pinAuth = (token) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });
const pinBoards = async (f, token) => ({ metadata: { boards: ((await api(f, 'Pinterest', `${PIN}/boards?page_size=250`, { headers: pinAuth(token) })).items || []).map((b) => ({ serviceId: b.id, name: b.name })) } });
async function viaPinterest({ env, f, keys, lang, turn = 0 }, p) {
  const pick = nextBoard(await pinBoards(f, keys.pin), turn);
  if (!pick.board) throw Object.assign(blocked('Pinterest: create the RUBIY boards first'), { status: 404 });
  if (pick.kind) p = await compose(env, 'pinterest', p.id, lang, pick.kind);
  const r = await api(f, 'Pinterest', `${PIN}/pins`, { method: 'POST', headers: pinAuth(keys.pin), body: JSON.stringify({ board_id: pick.board.serviceId, title: p.title.slice(0, 98), description: p.text, alt_text: p.title, link: p.url, media_source: { source_type: 'image_url', url: p.image } }) });
  return { url: `https://www.pinterest.com/pin/${encodeURIComponent(r.id)}/`, turn: pick.turn, board: pick.board.name };
}
// Both roads together: her app first. When Pinterest refuses it (an app on trial access may not publish, or the token has
// run out) the same pin goes out through Buffer, and the app is tried again a day later. No answer, or a fault on
// Pinterest's side, may still have made the pin: then nothing is sent a second time.
async function pinterest(c, p) {
  const own = c.keys.pin && c.road !== 'buffer', spare = c.keys.buffer.length && c.road !== 'api';
  let rest = c.rest;
  if (own && !(spare && rest > c.now)) {
    try { return { ...(await viaPinterest(c, p)), road: 'Developer', rest: 0 }; } catch (e) {
      if (!spare || !e.status || e.status >= 500) throw e;
      rest = c.now + DAY;
      console.log(`autopost: pinterest app refused (${e.status}), sent through Buffer`);
      c.why = e.message;
    }
  }
  if (!spare) throw blocked(c.road === 'api' ? 'Pinterest: the developer app is not connected' : 'Pinterest: no Buffer key');
  return { ...(await viaBuffer(c, 'pinterest', p)), road: 'Buffer', rest, why: c.why };
}

const SEND = {
  threads: (c, p) => container(c, 'Threads', `${TH}/v1.0`, 'me', ['threads', 'threads_publish'], 'status,error_message', { media_type: 'IMAGE', image_url: p.image, text: p.text, alt_text: p.title }, c.keys.threads),
  instagram: (c, p) => container(c, 'Instagram', G, c.env.IG_USER_ID, ['media', 'media_publish'], 'status_code', { image_url: p.image, caption: p.text, alt_text: p.title }, c.keys.ig),
  async facebook(c, p) {
    if (!c.keys.fb) return viaBuffer(c, 'facebook', p);
    const r = await api(c.f, 'Facebook', `${G}/${c.env.FB_PAGE_ID}/photos`, form({ url: p.image, message: p.text, access_token: c.keys.fb }));
    return { url: `https://www.facebook.com/${r.post_id || r.id}` };
  },
  pinterest,
  tiktok: (c, p) => viaBuffer(c, 'tiktok', p),
};

// ── the post itself ──
const CTA = { en: 'Art print', de: 'Als Kunstdruck', fr: 'En tirage d’art', id: 'Cetak seninya' };
const TAGS = ['WallArt', 'ArtPrint', 'AIArt', 'HomeDecor', 'Rubiy'];
export async function compose(env, ch, id, lang, kind) {
  const work = await loadWork(env, id);
  if (!work) throw new Error(`work ${id} not found`);
  const site = String(env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '');
  const home = `${site}${lang === 'de' ? '' : `/${lang}`}`, web = kind === 'website';
  const word = KIND_NAMES[kind]?.[lang] || KIND_NAMES[kind]?.en;
  const url = web ? home : `${home}/werk/${id}`, title = web ? 'Rubiy – online art gallery' : [workTitle(work, lang), word].filter(Boolean).join(' – ');
  const tail = `${web ? 'Website' : word || CTA[lang] || CTA.en}: ${url}\n\n${TAGS.slice(0, CHANNELS[ch].tags).map((t) => `#${t}`).join(' ')}`;
  let head = `${title}\n\n${workStory(work, lang).split('\n')[0]}`;
  const room = CHANNELS[ch].max - tail.length - 2;
  if (head.length > room) head = `${head.slice(0, room - 1).trimEnd()}…`;
  return { id, url, title, text: `${head}\n\n${tail}`, image: `${site}/social/${id}.jpg` };
}

const berlin = (d, o) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', ...o }).format(d);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function postNow(env, ch, { f = fetch, sleep = wait, now = new Date() } = {}) {
  const [cfg, st, keys, index] = await Promise.all([loadConfig(env), loadState(env), creds(env), loadIndex(env)]);
  if (!SEND[ch] || !connected(ch, keys)) return { ok: false, msg: 'not connected' };
  const s = (st.ch[ch] ||= {}), done = s.done || [];
  const works = index?.works || [], left = works.filter((w) => !done.includes(w.id)), pool = left.length ? left : works;
  const id = s.pending?.work || pool[Math.floor(Math.random() * pool.length)]?.id;
  if (!id) return { ok: false, msg: 'no works yet' };
  s.last = +now;
  await putJSON(env.DATA, STATE, st); // claimed first: an overlapping run does not post again
  let res, error = '';
  try {
    res = await SEND[ch]({ env, f, sleep, keys, pending: s.pending?.container, lang: cfg.lang, turn: s.turn, road: cfg.road, rest: s.rest || 0, now: +now }, await compose(env, ch, id, cfg.lang));
  } catch (e) {
    error = e.message;
    s.wait = +now + (e.long ? 6 : 1) * HOUR;
    delete s.pending;
  }
  if (res?.pending) s.pending = { work: id, container: res.pending };
  else {
    if (!error) {
      const day = berlin(now);
      delete s.pending; delete s.wait;
      if (res.turn !== undefined) s.turn = res.turn;
      if (res.road) Object.assign(s, { rest: res.rest || 0, why: res.why || (res.rest ? s.why : '') || '' });
      s.done = [...done, id].slice(-1000);
      s.n = s.day === day ? s.n + 1 : 1; s.day = day;
    }
    st.log = [{ at: now.toISOString(), ch, id, ok: !error, url: res?.url || '', msg: error || [res?.road, res?.board].filter(Boolean).join(' · ') }, ...st.log].slice(0, 30);
  }
  s.error = error;
  await putJSON(env.DATA, STATE, st);
  return { ok: !error, msg: error || (res?.pending ? 'waiting for the picture' : res?.url || 'sent') };
}

// Long-lived Threads tokens last 60 days: renewed once a week.
async function refreshThreads(env, keys, f, now) {
  if (!keys.threads || +now - keys.threadsAt < 7 * 24 * HOUR) return;
  const r = await api(f, 'Threads', `${TH}/refresh_access_token?${new URLSearchParams({ grant_type: 'th_refresh_token', access_token: keys.threads })}`).catch(() => null);
  await saveKeys(env, r?.access_token ? { threads: r.access_token, threadsSeed: seed(env), threadsAt: +now } : { threadsAt: +now - 6 * 24 * HOUR });
}

// ── the Pinterest connection: consent page, callback, renewal ──
const PIN_STATE = 'autopost/pin-state.json', SCOPE = 'boards:read,boards:write,pins:read,pins:write,user_accounts:read';
export const pinApp = (env) => Boolean(env.PINTEREST_APP_ID && env.PINTEREST_APP_SECRET);
export const pinBack = (env) => `${String(env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '')}/pinterest/callback`;
const pinToken = (f, env, body) => api(f, 'Pinterest', `${PIN}/oauth/token`, { method: 'POST', headers: { authorization: `Basic ${btoa(`${env.PINTEREST_APP_ID}:${env.PINTEREST_APP_SECRET}`)}`, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
const pinKeep = (env, t, now) => ({ pin: t.access_token, pinSeed: pinSeed(env), ...(t.refresh_token && { pinRefresh: t.refresh_token }), pinUntil: now + (Number(t.expires_in) || 30 * 86400) * 1000 });

// The address of Pinterest's consent page. Only a state made here, for the signed-in owner, is accepted back (30 minutes, once).
export async function pinConnect(env, now = Date.now()) {
  const state = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join('');
  await putJSON(env.DATA, PIN_STATE, { state, until: now + HOUR / 2 });
  return `https://www.pinterest.com/oauth/?${new URLSearchParams({ client_id: env.PINTEREST_APP_ID, redirect_uri: pinBack(env), response_type: 'code', scope: SCOPE, state })}`;
}
export async function pinCallback(env, url, f = fetch, now = Date.now()) {
  const get = (k) => url.searchParams.get(k) || '', want = await getJSON(env.DATA, PIN_STATE);
  if (!want?.state || want.state !== get('state') || want.until < now) return 'Pinterest: press the connect button again (the sign-in was too old or not started here)';
  await putJSON(env.DATA, PIN_STATE, {});
  if (!get('code')) return 'Pinterest: the permission was not given';
  try {
    const t = await pinToken(f, env, { grant_type: 'authorization_code', code: get('code'), redirect_uri: pinBack(env), continuous_refresh: 'true' });
    await saveKeys(env, pinKeep(env, t, now));
    await wake(env);
    return 'Pinterest ✓';
  } catch (e) { return e.message; }
}
// A Pinterest token lasts 30 days: renewed five days before its end, at most one try a day.
async function refreshPinterest(env, keys, f, now) {
  if (!keys.pinRefresh || !pinApp(env) || keys.pinUntil - now > 5 * DAY || now - keys.pinTried < DAY) return;
  const t = await pinToken(f, env, { grant_type: 'refresh_token', refresh_token: keys.pinRefresh }).catch(() => null);
  await saveKeys(env, t?.access_token ? { ...pinKeep(env, t, now), pinTried: now } : { pinTried: now });
}

export async function autopostTick(env, opt = {}) {
  const now = opt.now || new Date(), cfg = await loadConfig(env);
  if (!cfg.on) return 'off';
  const hour = Number(berlin(now, { hour: '2-digit', hourCycle: 'h23' }));
  if (hour < FROM || hour >= TO) return 'night';
  const [keys, st] = await Promise.all([creds(env), loadState(env)]);
  await refreshThreads(env, keys, opt.f || fetch, now);
  await refreshPinterest(env, keys, opt.f || fetch, +now);
  const day = berlin(now);
  const due = Object.keys(CHANNELS).filter((ch) => {
    const c = cfg.ch[ch], s = st.ch[ch] || {};
    if (!c.on || !connected(ch, keys) || s.wait > +now) return false;
    return Boolean(s.pending) || ((s.day === day ? s.n : 0) < c.perDay && +now - (s.last || 0) >= ((TO - FROM) / c.perDay) * HOUR - 300_000);
  }).sort((a, b) => (st.ch[a]?.last || 0) - (st.ch[b]?.last || 0));
  return due.length ? postNow(env, due[0], opt) : 'nothing due';
}

// ── connections ──
async function pageToken(env, token, f) {
  const direct = await api(f, 'Facebook', q(`${G}/${env.FB_PAGE_ID}`, 'access_token', token)).catch(() => null);
  if (direct?.access_token) return direct.access_token;
  const list = await api(f, 'Facebook', q(`${G}/me/accounts`, 'id,access_token', token)).catch(() => null);
  return list?.data?.find((p) => p.id === env.FB_PAGE_ID)?.access_token || '';
}
// One Meta token may serve Instagram, the Facebook Page or both: keep it for whatever it can do.
// A repaired connection is tried again at once.
async function wake(env) {
  const st = await loadState(env);
  for (const s of Object.values(st.ch)) { delete s.wait; delete s.rest; }
  await putJSON(env.DATA, STATE, st);
}
export async function saveTokens(env, { buffer, meta, threads, pin }, f = fetch) {
  const patch = {}, bad = [];
  if (buffer) await bufferChannels(f, 'Buffer', buffer).then(() => { patch.buffer = buffer; }, (e) => bad.push(e.message));
  if (threads) await api(f, 'Threads', q(`${TH}/v1.0/me`, 'username', threads)).then(() => Object.assign(patch, { threads, threadsSeed: seed(env), threadsAt: 0 }), (e) => bad.push(e.message));
  if (pin) await api(f, 'Pinterest', `${PIN}/user_account`, { headers: pinAuth(pin) }).then(() => Object.assign(patch, { pin, pinSeed: pinSeed(env), pinRefresh: '', pinUntil: 0 }), (e) => bad.push(e.message));
  if (meta) {
    const ig = await api(f, 'Instagram', q(`${G}/${env.IG_USER_ID}`, 'username', meta)).catch(() => null);
    const fb = await pageToken(env, meta, f);
    if (ig?.username) patch.ig = meta;
    if (fb) patch.fb = fb;
    if (!ig?.username && !fb) bad.push('Meta: this token reaches neither @rubiyofficial nor the Page Rubiy Official');
  }
  if (Object.keys(patch).length) await saveKeys(env, patch);
  await wake(env);
  return bad.join(' · ');
}
const boardReport = (c) => {
  const miss = Object.keys(BOARDS).filter((k) => !boardOf(c, k)), all = Object.keys(BOARDS).length;
  return ` (boards ${all - miss.length}/${all}${miss.length ? `, ✗ ${miss.map((k) => BOARDS[k]).join(', ')}` : ' ✓'})`;
};
export async function checkAll(env, f = fetch) {
  const k = await creds(env), out = [];
  const t = async (name, fn) => { try { out.push([name, true, await fn()]); } catch (e) { out.push([name, false, e.message]); } };
  const need = (x, msg = 'no key stored') => { if (!x) throw new Error(msg); };
  await t('Threads', async () => { need(k.threads); return `@${(await api(f, 'Threads', q(`${TH}/v1.0/me`, 'username', k.threads))).username}`; });
  await t('Instagram', async () => { need(k.ig); return `@${(await api(f, 'Instagram', q(`${G}/${env.IG_USER_ID}`, 'username', k.ig))).username}`; });
  let found;
  const inBuffer = () => (found ||= Promise.all(k.buffer.map((key) => bufferChannels(f, 'Buffer', key))).then((all) => all.flatMap((a) => a.list)));
  await t('Facebook', async () => {
    if (k.fb) return (await api(f, 'Facebook', q(`${G}/${env.FB_PAGE_ID}`, 'name', k.fb))).name;
    const page = (await inBuffer()).find((c) => c.service === 'facebook');
    need(page, 'no Page token (or connect the Page in Buffer)');
    return `${page.name} (Buffer)`;
  });
  await t('Pinterest Developer', async () => {
    need(k.pin, pinApp(env) ? 'app ready, press the connect button' : 'no key stored');
    const who = await api(f, 'Pinterest', `${PIN}/user_account`, { headers: pinAuth(k.pin) });
    return `@${who.username}${boardReport(await pinBoards(f, k.pin))}`;
  });
  await t('Buffer', async () => {
    need(k.buffer.length);
    return (await inBuffer()).map((c) => `${c.service}: ${c.name}${c.service === 'pinterest' ? boardReport(c) : ''}`).join(', ') || '–';
  });
  return out;
}

// GET /social/<id>.jpg: the watermarked picture as a 4:5 JPEG, which every network accepts.
export async function socialImage(env, id) {
  const obj = await env.ART?.get(`w/${id}.webp`);
  if (!obj) return new Response('Not found', { status: 404 });
  try {
    const out = await env.IMAGES.input(obj.body).transform({ width: 1080, height: 1350, fit: 'pad', background: '#0d0b09' }).output({ format: 'image/jpeg', quality: 88 });
    return new Response(out.response().body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' } });
  } catch (e) {
    console.log(`social image ${id}: ${e.message}`);
    return Response.redirect(`${String(env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/$/, '')}/og/${id}.jpg?wm=2`, 302);
  }
}
