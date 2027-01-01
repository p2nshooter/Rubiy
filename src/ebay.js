// eBay "Marketplace Account Deletion" (eBay asks for it before it turns a production keyset on).
// GET ?challenge_code=…  → SHA-256(challenge_code + verification token + this address), hex: eBay checks it on "Save".
// POST = an eBay user closed their account. Rubiy stores no buyer data (only the owner's own token, below), so there is nothing to delete: the notice is
// acknowledged and only its id is logged (no name, no user id). Before any buyer data is ever stored: check the
// x-ebay-signature header here and delete that user's data.
import { json, hex, enc, same } from './util.js';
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
// (/api/ebay/callback). Only a state issued to the signed-in owner is accepted (once, 10 minutes). Stored: the owner's
// refresh token in the private bucket. Codes and tokens are never logged or shown.
const SITES = {
  production: { auth: 'https://auth.ebay.com', api: 'https://api.ebay.com', runame: 'EBAY_RUNAME' },
  sandbox: { auth: 'https://auth.sandbox.ebay.com', api: 'https://api.sandbox.ebay.com', runame: 'EBAY_RUNAME_SANDBOX' },
};
const SCOPES = ['', '/sell.inventory', '/sell.account', '/sell.fulfillment'].map((s) => `https://api.ebay.com/oauth/api_scope${s}`).join(' ');
const STATE = 'private/ebay-state.json';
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

// Behind the admin sign-in. Without ?env= the status, with it the way to eBay's consent page.
export async function ebayAdmin(url, env) {
  const mode = url.searchParams.get('env') || '';
  if (!Object.hasOwn(SITES, mode)) {
    const rows = await Promise.all(Object.keys(SITES).map(async (m) => {
      const t = await getJSON(env.DATA, tokenFile(m));
      const s = !keys(env, m) ? 'keys missing' : t ? `connected since ${t.connected.slice(0, 10)}` : 'not connected';
      return `<b>${m}</b>: ${s} · <a href="/admin/ebay?env=${m}">connect</a>`;
    }));
    return page('eBay', rows.join('<br><br>'), 200, '<a href="/admin">Back to admin</a>');
  }
  const k = keys(env, mode);
  if (!k) return page('eBay not configured', `Client ID, client secret or RuName for ${mode} is missing.`, 503);
  const state = hex(crypto.getRandomValues(new Uint8Array(24)));
  await putJSON(env.DATA, STATE, { state, mode, exp: Date.now() + 600_000 });
  const q = new URLSearchParams({ client_id: k.id, redirect_uri: k.runame, response_type: 'code', scope: SCOPES, state });
  return new Response(null, { status: 302, headers: { location: `${SITES[mode].auth}/oauth2/authorize?${String(q).replace(/\+/g, '%20')}`, 'cache-control': 'no-store' } });
}

export async function ebayCallback(url, env) {
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const p = code && state ? await getJSON(env.DATA, STATE) : null;
  if (!p || p.exp < Date.now() || !same(state, p.state)) return page('eBay not connected', 'This sign-in was not started from the Rubiy admin, or it is older than 10 minutes. Start again at /admin/ebay.', 400);
  await env.DATA.delete(STATE);
  const k = keys(env, p.mode);
  const r = await fetch(`${SITES[p.mode].api}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${k.id}:${k.secret}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: k.runame }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.refresh_token) {
    const why = String(d.error || r.status).replace(/[^\w ]/g, '');
    console.log(`ebay connect ${p.mode} failed: ${r.status} ${why}`);
    return page('eBay not connected', `eBay refused the sign-in (${why}).`, 502);
  }
  await putJSON(env.DATA, tokenFile(p.mode), { refresh_token: d.refresh_token, expires: Date.now() + d.refresh_token_expires_in * 1000, connected: new Date().toISOString() });
  return page('eBay connected', `Your eBay ${p.mode} account is now connected to Rubiy.`);
}
