// eBay "Marketplace Account Deletion" (eBay asks for it before it turns a production keyset on).
// GET ?challenge_code=…  → SHA-256(challenge_code + verification token + this address), hex: eBay checks it on "Save".
// POST = an eBay user closed their account. Rubiy stores no eBay user data, so there is nothing to delete: the notice is
// acknowledged and only its id is logged (no name, no user id). Before any eBay data is ever stored: check the
// x-ebay-signature header here and delete that user's data.
import { json, hex, enc } from './util.js';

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

// RuName "Auth accepted" / "Auth declined": eBay sends the seller's browser back here. No token is exchanged or stored
// yet; the code in the address is neither read nor logged.
export function ebayReturn(accepted) {
  const [title, text] = accepted
    ? ['eBay consent received', 'Thank you. Your eBay account is not connected to Rubiy yet. You can close this page.']
    : ['eBay access declined', 'Nothing was connected. You can close this page.'];
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Rubiy</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.25rem;text-align:center"><h1>${title}</h1><p>${text}</p><p><a href="/en">Back to rubiy.de</a></p>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}
