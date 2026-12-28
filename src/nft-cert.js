// Certificates for the owners of Rubiy NFTs (owner, 28 Dec 2026: „sertifikat kepemilikan NFT di rubiy.de … jadikan seluruhnya
// profesional“). Two printable pages for the wallet that holds the work right now, read on the contract:
//   the certificate of ownership (work, owner, date, number) and the NFT certificate (contract, token, network, mint).
// Every certificate has a number made from the work and the wallet with the shop's key, so it cannot be invented, and a QR
// code to /pruefen, where anyone sees whether the number is genuine and whether that wallet still owns the NFT.
import qrcode from 'qrcode-generator';
import { esc, hmac, same } from './util.js';
import { GALLERIES, gallery } from './galleries.js';
import { tokenOf, workOf } from './nft-config.js';
import { CHAINS, call, checksum, isAddress, rpc } from './eth.js';
import { chainOf, nftState } from './nft.js';
import { docPage, docDay, docPercent, mark } from './dokumen.js';
import { page, pre, siteOf, cdnOf, workTitle, WM } from './pages.js';
import { T } from './i18n.js';
import { nt } from './nft-text.js';
import { xt } from './nft-extra.js';

const hallNo = (slug) => GALLERIES.findIndex((g) => g.slug === slug) + 1;
const mac = async (env, id, wallet) => (await hmac(env.SIGNING_KEY, `zertifikat-v1|${id}|${wallet.toLowerCase()}`)).slice(0, 8).toUpperCase();

/** RZ-<hall>-<token>-<8 signs>, for one work and one wallet. */
export async function certNumber(env, id, wallet) {
  const t = tokenOf(id);
  return `RZ-${String(hallNo(t.slug)).padStart(2, '0')}-${String(t.n).padStart(4, '0')}-${await mac(env, id, wallet)}`;
}
/** The work a genuine number stands for, or null when number and wallet do not belong together. */
export async function certWork(env, number, wallet) {
  const m = /^RZ-(\d{2})-(\d{4})-([0-9A-F]{8})$/.exec(String(number || '').trim().toUpperCase());
  const g = m && GALLERIES[Number(m[1]) - 1];
  if (!g || !isAddress(wallet)) return null;
  const id = workOf(g.slug, Number(m[2]));
  return same(await mac(env, id, wallet), m[3]) ? id : null;
}
/** Does this wallet hold the work's NFT now? true, false, or null when the chain does not answer. */
export async function holdsNow(env, wallet, id) {
  const t = tokenOf(id), contract = t && (await nftState(env))?.contracts?.[t.slug]?.address;
  if (!contract) return null;
  const r = await rpc(chainOf(env), 'eth_call', [{ to: contract, data: call('balanceOf(address,uint256)', ['address', 'uint256'], [wallet, t.n]) }, 'latest']).catch(() => null);
  return /^0x[0-9a-f]+$/i.test(String(r || '')) ? BigInt(r) > 0n : null;
}

const qr = (text) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); };
const checkUrl = (env, number, wallet) => `${siteOf(env)}/pruefen?nr=${number}&w=${wallet}`;

/** The printable page. `d`: { holder, since, mintTx, contract }, kind 'own' | 'nft'. */
export async function certificatePage(env, lang, work, kind, d) {
  const x = xt(lang), n = nt(lang), g = gallery(work.gallery), t = tokenOf(work.id), chain = CHAINS[chainOf(env)];
  const number = await certNumber(env, work.id, d.holder), title = workTitle(work, lang), nft = kind === 'nft';
  const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const hall = `${T[lang].hall} ${g.hall} · ${g.name[lang] || g.name.en}`;
  const rows = nft
    ? [[n.chain, esc(chain.name)], [n.standard, 'ERC-1155'], [n.contract, link(`${chain.explorer}/address/${d.contract}`, d.contract)], [n.token, String(t.n)], [x.edition, '1/1'], [n.royalty, esc(docPercent(0.025, lang))], [x.mint, d.mintTx ? link(`${chain.explorer}/tx/${d.mintTx}`, d.mintTx) : ''], [x.owner, esc(d.holder)]]
    : [[x.owner, `<b>${esc(d.holder)}</b>`], [x.edition, 'NFT 1/1'], [x.artist, 'Rubiy'], [x.since, d.since ? esc(docDay(d.since, lang)) : '']];
  const body = `<div class="c-frame">${mark}<h1>${esc(nft ? x.cNft : x.cOwn)}</h1><p class="c-lead">${esc(nft ? x.nftText : x.ownText)}</p>
<img class="c-pic" src="/nft/${t.slug}/img/${t.n}.webp" alt="${esc(title)}" width="${work.w}" height="${work.h}"><p class="c-title">${esc(title)}</p><p class="c-sub">${esc(hall)}</p>
<dl class="c-kv">${[...rows, [x.number, `<b>${esc(number)}</b>`], [x.issued, esc(docDay(new Date().toISOString(), lang))]].filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd><bdi>${v}</bdi></dd>`).join('')}</dl>
<div class="c-bottom"><div class="c-qr">${qr(checkUrl(env, number, d.holder))}</div><p class="c-check">${esc(x.scan)}</p><div class="c-seal" aria-hidden="true">R</div></div></div>`;
  return docPage({ lang, title: `${nft ? x.cNft : x.cOwn} · ${title}`, body, kind: 'cert', print: x.print, back: { href: `${pre(lang)}/konto#nft`, label: x.back } });
}

/** /pruefen – anyone checks a certificate: number and wallet, by hand or from the QR code. */
export async function checkPage(env, lang, url, loadWork) {
  const x = xt(lang), p = pre(lang), chain = CHAINS[chainOf(env)];
  const nr = String(url.searchParams.get('nr') || '').trim().toUpperCase().slice(0, 30), w = String(url.searchParams.get('w') || '').trim().slice(0, 42);
  let result = '';
  if (nr || w) {
    const id = await certWork(env, nr, w);
    const work = id && (await loadWork(env, id));
    if (!work) result = `<div class="status-card sad cert-result" role="status"><p class="status-now">✕ ${esc(x.vBad)}</p><p>${esc(x.vBadText)}</p></div>`;
    else {
      const holds = await holdsNow(env, w, id), wallet = checksum(w), g = gallery(work.gallery);
      const [head, text] = holds === null ? [x.vWait, x.vWaitText] : holds ? [x.vOk, x.vOkText] : [x.vMoved, x.vMovedText];
      result = `<div class="status-card cert-result${holds === false ? ' sad' : ''}" role="status"><a href="${p}/nft/${esc(id)}"><img src="${cdnOf(env)}/t/${esc(id)}.webp?${WM}" alt="" width="${work.w}" height="${work.h}"></a>
<div><p class="status-now">${holds ? '✓' : holds === null ? '◆' : '↺'} ${esc(head)}</p><p>${esc(text)}</p><dl class="cert-kv"><dt>${esc(x.work)}</dt><dd><a href="${p}/nft/${esc(id)}">${esc(workTitle(work, lang))}</a><br><small>${esc(T[lang].hall)} ${g.hall} · ${esc(g.name[lang])} · NFT 1/1</small></dd>
<dt>${esc(x.number)}</dt><dd>${esc(nr)}</dd><dt>${esc(x.owner)}</dt><dd><a href="${chain.explorer}/address/${wallet}" target="_blank" rel="noopener">${wallet}</a></dd></dl></div></div>`;
    }
  }
  const body = `<section class="narrow cert-check"><p class="kicker">NFT · Base</p><h1 class="display">${esc(x.vTitle)}</h1><p>${esc(x.vLead)}</p>${result}
<form class="lookup" method="get" action="${p}/pruefen"><label class="field"><span>${esc(x.number)}</span><input name="nr" required value="${esc(nr)}" placeholder="RZ-07-0012-9F3A17C2" pattern="[Rr][Zz]-\\d{2}-\\d{4}-[0-9A-Fa-f]{8}" autocomplete="off" autocapitalize="characters"></label>
<label class="field"><span>${esc(x.owner)}</span><input name="w" required value="${esc(w)}" placeholder="0x…" pattern="0x[0-9a-fA-F]{40}" autocomplete="off"></label><button class="btn gold">${esc(x.vGo)}</button></form></section>`;
  return page(env, lang, { path: '/pruefen', title: `${x.vTitle} · Rubiy`, description: x.vLead, body, active: 'nft', ...(nr || w ? { extraHead: '<meta name="robots" content="noindex">' } : {}) });
}
