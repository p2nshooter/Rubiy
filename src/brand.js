// Brand shops (white label; owner, 28 Dec 2026: „bikin whitelabel dengan keuntungan sampe 70% dari harga di rubiy.de tidak
// termasuk NFT“). A partner's own shop runs in this same Worker at <address>.rubiy.de: the partner's name, logo, colour, texts
// and price factor, without NFTs, accounts, partner pages or /admin. The seller is always the operator of the main shop: the
// legal pages keep the operator's name, and every page says who sells and ships.
//
//   brand/<slug>.json        what the public shop needs, and nothing else about the partner (written by src/brand-partner.js)
//   brand/pictures.json      which works already have the neutral pictures (written by scripts/netral.mjs)
//   partners/shop/<slug>     which partner an address belongs to; created once, so it is never given twice
import { cached } from './store.js';
import { esc } from './util.js';
import { bt } from './brand-text.js';
import { partnerConfig } from './partner-config.js';

export const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
// Names in use, or that a visitor would take for the main shop itself or a technical address.
export const TAKEN = 'www cdn demo rubiy admin api app apps mail email smtp imap pop ftp ns ns1 ns2 dev test staging beta shop store toko blog help support status static assets img images media files pay paypal checkout login konto account mitra partner partners affiliate white-label nft crypto wallet printify printful cloudflare'.split(' ');
export const NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&+!’'–-]{1,39}$/u;
export const COLOR = /^#[0-9a-f]{6}$/i;

const trim = (u) => String(u || '').replace(/\/$/, '');
const siteUrl = (env) => new URL(env.MAIN_URL || env.SITE_URL || 'https://rubiy.de');
export const shopHost = (env, slug) => `${slug}.${siteUrl(env).hostname}`;
export const shopUrl = (env, slug) => `https://${shopHost(env, slug)}`;

/** The first label of a host below the main address, '' for the main shop itself (and for hosts that are not ours at all). */
export function slugOf(env, host) {
  const main = siteUrl(env).hostname;
  return host.endsWith(`.${main}`) ? host.slice(0, -main.length - 1) : '';
}

/** The brand behind an address: { slug, name, tagline, about, color, logo, k, open, … }, or null. */
export async function brandOf(env, slug, lang = 'en') {
  if (slug === 'demo') {
    if (!(await partnerConfig(env)).shop.demo) return null;
    const b = bt(lang).b;
    return { slug, name: b.demoName, tagline: b.demoTag, about: '', color: '#7fb4c9', logo: '', k: 1, open: true, demo: true };
  }
  if (!SLUG.test(slug) || TAKEN.includes(slug)) return null;
  return cached(env.DATA, `brand/${slug}.json`, 30_000).catch(() => null);
}

/** The Worker's environment as a brand shop sees it: its own address, its pictures, its prices. */
export async function brandEnv(env, brand) {
  const pics = await cached(env.DATA, 'brand/pictures.json', 5 * 60_000).catch(() => null);
  const cdn = trim(env.CDN_URL || 'https://cdn.rubiy.de');
  return { ...env, MAIN_URL: trim(env.SITE_URL || 'https://rubiy.de'), SITE_URL: shopUrl(env, brand.slug), CDN_URL: pics?.until ? `${cdn}/n` : cdn, BRAND: { ...brand, pics } };
}
/** Only works whose neutral pictures exist are shown in a brand shop; a new work follows with the next run of scripts/netral.mjs. */
export function brandIndex(env, index) {
  const p = env.BRAND?.pics;
  if (!index?.works || !p?.until) return index;
  const skip = new Set(p.skip || []);
  return { ...index, works: index.works.filter((w) => String(w.created || '') <= p.until && !skip.has(w.id)) };
}

// ---------- Colour ----------
// One colour from the partner becomes the shop's three metal tones. Its lightness is kept in a range that stays readable on the
// dark walls, whatever was picked.
export function tones(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt((COLOR.test(hex || '') ? hex : '#c8a45d').slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const css = (li, sa = s) => `hsl(${Math.round(h * 60)} ${Math.round(Math.min(.85, sa) * 100)}% ${Math.round(li * 100)}%)`;
  const base = Math.min(.72, Math.max(.55, l));
  return { gold: css(base), gold2: css(Math.min(.88, base + .16)), gold3: css(base - .2), wash: css(.4, s * .8) };
}
export function brandStyle(brand) {
  const t = tones(brand.color);
  return `<style>:root{--gold:${t.gold};--gold2:${t.gold2};--gold3:${t.gold3};--ruby:${t.gold3};--ruby2:${t.gold}}.hall,.card,.hall-head,.wall-grid,.work,.configurator,.filters a{--hall:var(--gold)!important}</style>`;
}
export const logoUrl = (env, brand) => (brand.logo && /^brand\/[a-z0-9-]+\.(webp|png|jpg)$/.test(brand.logo) ? `${trim(env.CDN_URL || 'https://cdn.rubiy.de').replace(/\/n$/, '')}/${brand.logo}` : '');
/** The browser-tab icon of a brand without a logo: its first letter in its own colour. */
export const letterIcon = (brand) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b0a09"/><text x="32" y="44" text-anchor="middle" font-family="Georgia,serif" font-size="38" fill="${tones(brand.color).gold2}">${esc([...brand.name][0].toUpperCase())}</text></svg>`)}`;

// ---------- The name in the shop's texts ----------
// Everything between KEEP[0] and KEEP[1] keeps the operator's name (legal pages, the seller line of the footer).
export const KEEP = ['<!--asli-->', '<!--/asli-->'];
export const keep = (html) => `${KEEP[0]}${html}${KEEP[1]}`;
const STUDIO = [[/Rubiy-Studios?/g, 'Studios'], [/Rubiy (studio|स्टूडियो)/g, '$1'], [/(studio|estudio|estúdio|atelier) Rubiy/g, '$1'], [/ Rubiy のアトリエ/g, 'アトリエ'], [/ Rubiy 工作室/g, '工作室'], [/Rubiy 아틀리에/g, '아틀리에']];
/** Plain text with the brand's name in place of the main shop's. „The Rubiy studio“ becomes „the studio“: the brand did not paint. */
export function renamed(text, brand, host, put = (s) => s) {
  let s = String(text);
  for (const [a, b] of STUDIO) s = s.replace(a, b);
  return s.replace(/\bRubiy(?![\w-]*\.(?:css|js))/g, () => put(brand.name)).replace(/\bRUBIY\b/g, () => put(brand.name.toUpperCase())).replace(/(?<![\w.@/-])rubiy\.de\b(?!\/)/g, () => put(host));
}
const inJson = (s) => JSON.stringify(s).slice(1, -1).replace(/</g, '\\u003c');
export function dress(html, brand, host) {
  return html.split(/(<!--asli-->[\s\S]*?<!--\/asli-->|<script type="application\/(?:ld\+)?json"[^>]*>[\s\S]*?<\/script>)/).map((part) => {
    if (part.startsWith(KEEP[0])) return part.slice(KEEP[0].length, -KEEP[1].length);
    return part.startsWith('<script type="application/') ? renamed(part, brand, host, inJson) : renamed(part, brand, host, esc);
  }).join('');
}
