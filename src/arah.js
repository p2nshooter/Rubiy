// Tombol Nyalakan/Matikan pemilik untuk rubiy.de (menu Direct link di Media Bahari, mediabahari.id/arah.json). Menyala = toko normal.
// Mati = pengunjung dibuka ke tujuan yang ditulis pemilik (`a`) atau melihat tulisan maintenance pemilik (`m`, `mt`).
// Akun pembeli, status pesanan, pembayaran, portal mitra, admin, dan halaman hukum tidak pernah disentuh.
const SUMBER = 'https://mediabahari.id/arah.json';
const TETAP = /^\/(api|admin|ebay|privacy-policy|robots\.txt|img)(\/|$)/;
const TETAP_HALAMAN = /^\/(konto|bestellstatus|partner|zertifikat|impressum|datenschutz|widerruf|vertrag-widerrufen|agb)(\/|$)/;
const SEGAR = 5000; // ms: perubahan tombol terasa dalam hitungan detik
const aman = (v, n) => String(v || '').slice(0, n).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const halamanTutup = (mt = {}) => `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${aman(mt.j, 80) || 'Maintenance'}</title><body style="margin:0;min-height:100vh;box-sizing:border-box;padding:28px;display:flex;flex-direction:column;gap:18px;align-items:center;justify-content:center;text-align:center;background:#fbfaf7;color:#1d2430;font:17px/1.65 system-ui,sans-serif"><img src="/img/logo.png" alt="Rubiy" style="max-width:60vw;max-height:130px"><h1 style="margin:0;font-size:clamp(24px,6vw,36px);line-height:1.25">${aman(mt.j, 80) || 'Maintenance'}</h1><p style="margin:0;max-width:34em;color:#4d5768">${aman(mt.t, 400)}</p>`;
let ingat = null;

async function baca(kini) {
  if (ingat && kini - ingat.cek < SEGAR) return ingat;
  try {
    const x = await (await fetch(`${SUMBER}?s=${Math.floor(kini / SEGAR)}`, { signal: AbortSignal.timeout(2000) })).json();
    ingat = { cek: kini, ke: x.a?.['rubiy.de'] || '', tutup: Boolean(x.m?.includes('rubiy.de')), mt: x.mt };
  } catch { ingat = { ke: '', tutup: false, ...ingat, cek: kini }; }
  return ingat;
}

export async function arah(request, path, rest) {
  const u = new URL(request.url);
  // request.cf hanya ada di Cloudflare: uji lokal tidak ikut membaca keadaan situs yang asli.
  if (!request.cf || !/^(www\.)?rubiy\.de$/.test(u.hostname) || !['GET', 'HEAD'].includes(request.method) || TETAP.test(path) || TETAP_HALAMAN.test(rest)) return null;
  const s = await baca(Date.now());
  if (s.tutup) return new Response(halamanTutup(s.mt), { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '3600' } });
  if (s.ke && !/(^|\.)rubiy\.de$/.test(new URL(s.ke).hostname)) return new Response(null, { status: 302, headers: { location: s.ke, 'cache-control': 'no-store' } });
  return null;
}
