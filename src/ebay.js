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
