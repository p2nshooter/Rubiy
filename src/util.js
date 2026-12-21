// Small helpers shared by the Worker modules.
import { META } from './langs.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });

export const enc = new TextEncoder();
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const keys = new Map();
async function hmacKey(secret) {
  if (!keys.has(secret)) keys.set(secret, crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  return keys.get(secret);
}
export async function hmac(secret, msg) {
  return hex(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(msg)));
}

// Constant-time comparison of two strings of hex/base64 characters.
export function same(a, b) {
  a = String(a ?? '');
  b = String(b ?? '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// Signed, expiring tokens: sig = HMAC(SIGNING_KEY, purpose|subject|expiry)
export async function sign(env, purpose, subject, expiry = 0) {
  if (!env.SIGNING_KEY) throw new Error('SIGNING_KEY missing');
  return (await hmac(env.SIGNING_KEY, `${purpose}|${subject}|${expiry}`)).slice(0, 40);
}
export async function verify(env, purpose, subject, sig, expiry = 0) {
  if (!env.SIGNING_KEY || !sig) return false;
  if (expiry && Number(expiry) < Date.now() / 1000) return false;
  return same(await sign(env, purpose, subject, expiry), sig);
}

// Readable order numbers: RB-<date>-<6 chars>; no ambiguous characters.
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function orderId(now = new Date()) {
  const r = crypto.getRandomValues(new Uint8Array(6));
  const tail = [...r].map((b) => ALPHA[b % ALPHA.length]).join('');
  return `RB-${now.toISOString().slice(2, 10).replace(/-/g, '')}-${tail}`;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function money(value, lang = 'de') {
  const loc = META[lang]?.intl || 'de-DE';
  return new Intl.NumberFormat(loc, { style: 'currency', currency: 'EUR' }).format(value);
}

export const cm = (inch) => Math.round(inch * 2.54 * 10) / 10;

export async function readJSON(request, max = 20_000) {
  const t = await request.text();
  if (t.length > max) throw new Error('too large');
  return t ? JSON.parse(t) : {};
}

// Append-only event log (one object per event, no hot keys).
export async function log(env, kind, data) {
  try {
    const now = new Date().toISOString();
    const rnd = hex(crypto.getRandomValues(new Uint8Array(4)));
    await env.DATA.put(`log/${now.slice(0, 10)}/${now}-${kind}-${rnd}.json`, JSON.stringify({ at: now, kind, ...data }));
  } catch {
    /* logging never breaks a request */
  }
}
