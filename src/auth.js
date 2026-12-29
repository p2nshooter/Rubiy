// Owner sign-in for /admin: e-mail + password (Worker secrets ADMIN_EMAIL and ADMIN_PASSWORD, never in the code or the
// repository) plus a time-based one-time code (TOTP, RFC 6238) from any authenticator app. The first successful
// password sign-in shows the app key once and asks for a code to confirm it; from then on every sign-in needs the code.
// Failed attempts are counted per IP (hashed): 5 failures lock that IP for 15 minutes.
// Recovery: the access key in R2 (private/admin-key.txt, readable only in the owner's Cloudflare dashboard) still works.
import { getJSON, putJSON } from './store.js';
import { enc, hex, same, sign, verify } from './util.js';

const TOTP_FILE = 'private/admin-totp.json';
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(bytes) {
  let bits = 0;
  let val = 0;
  let out = '';
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

export function unbase32(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let val = 0;
  const out = [];
  for (const ch of clean) {
    val = (val << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

// RFC 6238 / 4226: HMAC-SHA1, 30-second steps, 6 digits.
export async function totp(secretB32, step) {
  const key = await crypto.subtle.importKey('raw', unbase32(secretB32), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new ArrayBuffer(8);
  const dv = new DataView(msg);
  dv.setUint32(0, Math.floor(step / 2 ** 32));
  dv.setUint32(4, step >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[19] & 15;
  const n = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000;
  return String(n).padStart(6, '0');
}

// One step of clock drift either way; a code is accepted only once (replay guard via lastStep).
export async function checkCode(secretB32, code, lastStep = 0, now = Date.now()) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return 0;
  const t = Math.floor(now / 30_000);
  for (const s of [t, t - 1, t + 1]) {
    if (s <= lastStep) continue;
    if (same(await totp(secretB32, s), c)) return s;
  }
  return 0;
}

const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(String(s))));

export function passwordReady(env) {
  return Boolean(env.ADMIN_EMAIL && env.ADMIN_PASSWORD);
}

// Constant-time comparison on hashes, so the lengths of the secrets do not leak.
export async function checkPassword(env, email, password) {
  if (!passwordReady(env)) return false;
  const [a, b, c, d] = await Promise.all([
    sha(String(email || '').trim().toLowerCase()), sha(String(env.ADMIN_EMAIL).trim().toLowerCase()),
    sha(String(password || '')), sha(String(env.ADMIN_PASSWORD)),
  ]);
  return same(a, b) & same(c, d) ? true : false;
}

// ---------- brute-force guard ----------
// `scope` keeps the counters of other sign-ins (partners) apart, so a partner's typing error never locks the owner out.
async function ipKey(env, request, scope = '') {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  return `auth/fail/${scope}${(await sha(`${env.SIGNING_KEY || ''}|${ip}`)).slice(0, 24)}.json`;
}
export async function locked(env, request, scope) {
  const d = await getJSON(env.DATA, await ipKey(env, request, scope));
  return Boolean(d && d.until && Date.parse(d.until) > Date.now());
}
export async function failed(env, request, scope) {
  const k = await ipKey(env, request, scope);
  const d = (await getJSON(env.DATA, k)) || { n: 0, since: new Date().toISOString() };
  const fresh = Date.now() - Date.parse(d.since) < 15 * 60_000;
  const n = fresh ? d.n + 1 : 1;
  await putJSON(env.DATA, k, { n, since: fresh ? d.since : new Date().toISOString(), until: n >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null });
}
export async function cleared(env, request, scope) {
  await env.DATA.delete(await ipKey(env, request, scope)).catch(() => null);
}

// ---------- second factor ----------
export const totpState = (env) => getJSON(env.DATA, TOTP_FILE);

export async function newTotpSecret(env) {
  const cur = await totpState(env);
  if (cur?.confirmed) return cur;
  const secret = base32(crypto.getRandomValues(new Uint8Array(20)));
  const doc = { secret, confirmed: false, created: new Date().toISOString(), lastStep: 0 };
  await putJSON(env.DATA, TOTP_FILE, doc);
  return doc;
}

export async function confirmTotp(env, code) {
  const cur = await totpState(env);
  if (!cur?.secret) return false;
  const step = await checkCode(cur.secret, code, cur.lastStep || 0);
  if (!step) return false;
  await putJSON(env.DATA, TOTP_FILE, { ...cur, confirmed: true, confirmedAt: cur.confirmedAt || new Date().toISOString(), lastStep: step });
  return true;
}

export const otpauth = (secret, account) => `otpauth://totp/${encodeURIComponent(`Rubiy Admin:${account || 'owner'}`)}?secret=${secret}&issuer=Rubiy&algorithm=SHA1&digits=6&period=30`;

// A short-lived signed ticket between the password step and the code step.
export async function ticket(env) {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${exp}.${await sign(env, 'admin-2fa', 'pending', exp)}`;
}
export async function ticketOk(env, t) {
  const [exp, sig] = String(t || '').split('.');
  return verify(env, 'admin-2fa', 'pending', sig, exp);
}
