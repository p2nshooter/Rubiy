// eBay "Marketplace Account Deletion" (eBay asks for it before it turns a production keyset on).
// GET ?challenge_code=…  → SHA-256(challenge_code + verification token + this address), hex: eBay checks it on "Save".
// POST = an eBay user closed their account. Rubiy stores no buyer data (only the owner's own token, below), so there is nothing to delete: the notice is
// acknowledged and only its id is logged (no name, no user id). Before any buyer data is ever stored: check the
// x-ebay-signature header here and delete that user's data.
import { json, hex, enc, esc } from './util.js';
import { getJSON, putJSON } from './store.js';

export const EBAY_PATH = '/api/ebay/account-deletion';

export async function ebayDeletion(request, env) {
  if (request.method === 'GET') {
    const code = new URL(request.url).searchParams.get('challenge_code');
    if (!code) return json({ error: 'NO_CHALLENGE' }, 400);
    if (!env.EBAY_VERIFICATION_TOKEN) return json({ error: 'NOT_CONFIGURED' }, 503);
    const endpoint = `${(env.SITE_URL || 'https://rubiy.de').replace(/\/$/, '')}${EBAY_PATH}`; // exactly as typed into eBay
    const hash = await crypto.subtle.digest('SHA-256', enc.encode(code + env.EBAY_VERIFICATION_TOKEN + endpoint));
    return json({ challengeResponse: hex(hash) });
  }
  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    console.log(`ebay account deletion ${String(body?.notification?.notificationId || '?').slice(0, 80)}: no eBay data stored`);
    return json({ ok: true });
  }
  return json({ error: 'METHOD' }, 405, { allow: 'GET, POST' });
}

// OAuth: the owner starts at /admin/ebay, eBay sends the browser back to the RuName's "accepted" address
// (/api/ebay/callback). Only a state issued to the signed-in owner is accepted (30 minutes). Stored: the owner's
// refresh token in the private bucket. Codes and tokens are never logged or shown.
const SITES = {
  production: { auth: 'https://auth.ebay.com', api: 'https://api.ebay.com', runame: 'EBAY_RUNAME' },
  sandbox: { auth: 'https://auth.sandbox.ebay.com', api: 'https://api.sandbox.ebay.com', runame: 'EBAY_RUNAME_SANDBOX' },
};
const SCOPES = ['', '/sell.inventory', '/sell.account', '/sell.fulfillment'].map((s) => `https://api.ebay.com/oauth/api_scope${s}`).join(' ');
const stateFile = (s) => `private/ebay-state/${s}.json`;
const tokenFile = (mode) => `private/ebay-${mode}.json`;

function keys(env, mode) {
  const up = mode.toUpperCase();
  const k = { id: env[`EBAY_CLIENT_ID_${up}`], secret: env[`EBAY_CLIENT_SECRET_${up}`], runame: env[SITES[mode].runame] };
  return k.id && k.secret && k.runame ? k : null;
}

const page = (title, text, status = 200, link = '<a href="/en">Back to rubiy.de</a>') =>
  new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Rubiy</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.25rem;text-align:center"><h1>${title}</h1><p>${text}</p><p>${link}</p>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

export const ebayDeclined = () => page('eBay access declined', 'Nothing was connected. You can close this page.');

// Read-only: the newest orders, shown to the owner and not stored; no buyer data is shown.
async function orders(env, mode, saved) {
  const k = keys(env, mode), api = SITES[mode].api;
  const t = await (await fetch(`${api}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${k.id}:${k.secret}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved.refresh_token, scope: SCOPES }),
  })).json();
  if (!t.access_token) throw new Error(t.error || 'no token');
  const r = await fetch(`${api}/sell/fulfillment/v1/order?limit=20`, { headers: { authorization: `Bearer ${t.access_token}` } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).orders || [];
}

async function ordersPage(env, mode) {
  const back = '<a href="/admin/ebay">Back</a>';
  const saved = await getJSON(env.DATA, tokenFile(mode));
  if (!saved || !keys(env, mode)) return page('eBay orders', `${mode} is not connected.`, 409, back);
  try {
    const rows = (await orders(env, mode, saved)).map((o) => esc([o.creationDate?.slice(0, 10), o.orderId, `${o.pricingSummary?.total?.value} ${o.pricingSummary?.total?.currency}`, o.orderFulfillmentStatus,
      (o.lineItems || []).map((l) => `${l.quantity}× ${l.title}`).join(', ')].join(' · ')));
    return page(`eBay orders (${mode})`, rows.join('<br><br>') || 'No orders in the last 90 days.', 200, back);
  } catch (e) {
    return page('eBay orders', `eBay did not answer (${esc(e.message)}). If this stays, connect again.`, 502, back);
  }
}

// Behind the admin sign-in. Without ?env= the status, with it the way to eBay's consent page.
export async function ebayAdmin(url, env) {
  const list = url.searchParams.get('orders') || '';
  if (Object.hasOwn(SITES, list)) return ordersPage(env, list);
  const mode = url.searchParams.get('env') || '';
  if (!Object.hasOwn(SITES, mode)) {
    const rows = await Promise.all(Object.keys(SITES).map(async (m) => {
      const t = await getJSON(env.DATA, tokenFile(m));
      const s = !keys(env, m) ? 'keys missing' : t ? `connected since ${t.connected.slice(0, 10)}` : 'not connected';
      return `<b>${m}</b>: ${s} · <a href="/admin/ebay?env=${m}">connect</a>${t ? ` · <a href="/admin/ebay?orders=${m}">orders</a>` : ''}`;
    }));
    return page('eBay', rows.join('<br><br>'), 200, '<a href="/admin">Back to admin</a>');
  }
  const k = keys(env, mode);
  if (!k) return page('eBay not configured', `Client ID, client secret or RuName for ${mode} is missing.`, 503);
  const state = hex(crypto.getRandomValues(new Uint8Array(24)));
  await putJSON(env.DATA, stateFile(state), { mode, exp: Date.now() + 1_800_000 });
  const q = new URLSearchParams({ client_id: k.id, redirect_uri: k.runame, response_type: 'code', scope: SCOPES, state });
  return new Response(null, { status: 302, headers: { location: `${SITES[mode].auth}/oauth2/authorize?${String(q).replace(/\+/g, '%20')}`, 'cache-control': 'no-store' } });
}

export async function ebayCallback(url, env) {
  const code = url.searchParams.get('code'), state = url.searchParams.get('state') || '';
  const p = /^[0-9a-f]{48}$/.test(state) ? await getJSON(env.DATA, stateFile(state)) : null;
  const admin = '<a href="/admin/ebay">Open the eBay page in the admin</a>';
  // A reload or a second request: the code works only once, so it is not sent to eBay again.
  if (p?.done) return page('eBay sign-in already received', 'See the status on the eBay page in the admin.', 200, admin);
  const why = !code ? 'eBay sent no sign-in code.'
    : !state ? 'eBay sent no state: this sign-in did not start at the connect button in the Rubiy admin.'
      : !p ? 'This sign-in does not belong to a connect button pressed in the Rubiy admin.'
        : p.exp < Date.now() ? 'The sign-in took longer than 30 minutes.' : '';
  if (why) {
    console.log(`ebay callback refused: ${why}`);
    return page('eBay not connected', why, 400, admin);
  }
  await putJSON(env.DATA, stateFile(state), { ...p, done: true });
  const k = keys(env, p.mode);
  const r = await fetch(`${SITES[p.mode].api}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${k.id}:${k.secret}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: k.runame }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.refresh_token) {
    const why = String(d.error || r.status).replace(/[^\w ]/g, '');
    await env.DATA.delete(stateFile(state));
    console.log(`ebay connect ${p.mode} failed: ${r.status} ${why}`);
    return page('eBay not connected', `eBay refused the sign-in (${why}).`, 502);
  }
  await putJSON(env.DATA, tokenFile(p.mode), { refresh_token: d.refresh_token, expires: Date.now() + d.refresh_token_expires_in * 1000, connected: new Date().toISOString() });
  return page('eBay connected', `Your eBay ${p.mode} account is now connected to Rubiy.`, 200, admin);
}
