// Direct link dari Media Bahari (mediabahari.id/arah.json), hanya untuk rubiy.de: `a` mengalihkan, `m` = dihapus -> MAINTENANCE.
// Akun pembeli, status pesanan, pembayaran, portal mitra, admin, dan halaman hukum tidak pernah disentuh.
const SUMBER = 'https://mediabahari.id/arah.json';
const TETAP = /^\/(api|admin|ebay|privacy-policy|robots\.txt|img)(\/|$)/;
const TETAP_HALAMAN = /^\/(konto|bestellstatus|partner|zertifikat|impressum|datenschutz|widerruf|vertrag-widerrufen|agb)(\/|$)/;
const HALAMAN = '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>MAINTENANCE</title><body style="margin:0;min-height:100vh;display:flex;flex-direction:column;gap:24px;align-items:center;justify-content:center;font:700 28px system-ui,sans-serif;letter-spacing:.1em"><img src="/img/logo.png" alt="Rubiy" style="max-width:60vw;max-height:160px"><div>MAINTENANCE</div>';
let ingat = null;

async function baca(kini) {
  if (ingat && kini - ingat.cek < 30000) return ingat;
  try {
    const x = await (await fetch(SUMBER, { signal: AbortSignal.timeout(2000), cf: { cacheTtl: 30 } })).json();
    ingat = { cek: kini, ke: x.a?.['rubiy.de'] || '', hapus: Boolean(x.m?.includes('rubiy.de')) };
  } catch { ingat = { ke: '', hapus: false, ...ingat, cek: kini }; }
  return ingat;
}

export async function arah(request, path, rest) {
  const u = new URL(request.url);
  // request.cf hanya ada di Cloudflare: uji lokal tidak ikut membaca keadaan situs yang asli.
  if (!request.cf || !/^(www\.)?rubiy\.de$/.test(u.hostname) || !['GET', 'HEAD'].includes(request.method) || TETAP.test(path) || TETAP_HALAMAN.test(rest)) return null;
  const s = await baca(Date.now());
  if (s.hapus) return new Response(HALAMAN, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '3600' } });
  if (s.ke && !/(^|\.)rubiy\.de$/.test(new URL(s.ke).hostname)) return new Response(null, { status: 302, headers: { location: s.ke, 'cache-control': 'no-store' } });
  return null;
}
