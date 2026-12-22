// Buying a rubiy.de NFT (1/1, lazy mint on Base) with the visitor's own wallet (owner, 22 Dec 2026: „Pake lazy mint ya, gas
// di bayar pembeli, jaringan base eth & usdc“). The Worker fixes the price for this wallet (POST /api/nft/quote, valid 20
// minutes); the wallet then sends ONE transaction that pays the price in ETH or USDC and mints the work to the buyer – the
// buyer pays the network fee. USDC needs the wallet's permission first (approve). Afterwards the Worker reads the receipt
// from the chain (POST /api/nft/confirm). Nothing here can change a price: the contract only accepts the signed one.
const box = document.querySelector('[data-nft-buy]');
if (box) {
  const T = JSON.parse(box.dataset.t || '{}');
  const status = box.querySelector('.nft-status');
  const say = (key, kind = '') => {
    status.hidden = false;
    status.className = `nft-status ${kind}`.trim();
    status.textContent = T[key] || T.fail || '';
  };
  const eth = () => window.ethereum;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const big = (h) => BigInt(h && h !== '0x' ? h : '0x0');
  const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const word = (n) => BigInt(n).toString(16).padStart(64, '0');
  const ask = (method, params = []) => eth().request({ method, params });
  const read = (to, data) => ask('eth_call', [{ to, data }, 'latest']);
  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }
  async function receipt(tx) {
    for (let i = 0; i < 150; i += 1) { // Base makes a block every 2 seconds; give up after 5 minutes
      const rc = await ask('eth_getTransactionReceipt', [tx]).catch(() => null);
      if (rc) return rc;
      await wait(2000);
    }
    return null;
  }
  async function toChain() {
    const want = box.dataset.chain;
    if (String(await ask('eth_chainId')).toLowerCase() === want) return;
    say('network');
    try {
      await ask('wallet_switchEthereumChain', [{ chainId: want }]);
    } catch (e) {
      const code = e?.code ?? e?.data?.originalError?.code;
      if (code !== 4902) throw e;
      await ask('wallet_addEthereumChain', [{ chainId: want, chainName: box.dataset.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [box.dataset.rpc], blockExplorerUrls: [box.dataset.explorer] }]);
    }
  }
  function finished(tx, contract, token) {
    say('done', 'ok');
    box.querySelector('.nft-pay').hidden = true;
    box.querySelector('.nft-consent').hidden = true;
    const p = document.createElement('p');
    p.className = 'nft-links';
    const link = (href, text) => { const a = document.createElement('a'); a.href = href; a.textContent = text; if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } p.append(a, ' '); };
    link(`${box.dataset.explorer}/tx/${tx}`, `${new URL(box.dataset.explorer).host} ↗`);
    if (box.dataset.opensea) link(`${box.dataset.opensea}/${contract}/${token}`, 'OpenSea ↗');
    link(box.dataset.konto, `${T.mine || ''} →`);
    status.after(p);
  }
  let busy = false;
  box.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const currency = ev.submitter?.value === 'usdc' ? 'usdc' : 'eth';
    if (!box.querySelector('[name=consent]').checked) return say('consentNeed', 'warn');
    if (!eth()) { box.querySelector('.nft-nowallet').hidden = false; return; }
    busy = true;
    box.classList.add('busy');
    try {
      say('connect');
      const [from] = await ask('eth_requestAccounts');
      await toChain();
      say('quote');
      const q = await post('/api/nft/quote', { work: box.dataset.work, currency, to: from });
      if (q.status !== 200) return say({ SOLD: 'soldOut', PRICE_FEED: 'feed', NOT_DEPLOYED: 'soon', CHAIN: 'busy', UPDATING: 'updating' }[q.data.error] || 'fail', 'err');
      const d = q.data;
      const amount = BigInt(d.amount);
      if (currency === 'usdc') {
        if (big(await read(d.usdc, `0x70a08231${pad(from)}`)) < amount) return say('fundsUsdc', 'err'); // balanceOf
        if (big(await read(d.usdc, `0xdd62ed3e${pad(from)}${pad(d.contract)}`)) < amount) { // allowance
          say('approve');
          const atx = await ask('eth_sendTransaction', [{ from, to: d.usdc, data: `0x095ea7b3${pad(d.contract)}${word(amount)}` }]); // approve
          const arc = await receipt(atx);
          if (!arc || arc.status !== '0x1') return say('fail', 'err');
        }
      } else if (big(await ask('eth_getBalance', [from, 'latest'])) < amount) return say('fundsEth', 'err');
      say('confirm');
      const tx = await ask('eth_sendTransaction', [{ from, to: d.contract, data: d.data, value: d.value }]);
      say('sent');
      const rc = await receipt(tx);
      if (!rc || rc.status !== '0x1') return say('fail', 'err');
      for (let i = 0; i < 10; i += 1) { // the Worker notes the new owner at once (the cron would within 15 minutes)
        const c = await post('/api/nft/confirm', { tx }).catch(() => ({ status: 0 }));
        if (c.status !== 202) break;
        await wait(3000);
      }
      finished(tx, d.contract, d.token);
    } catch (e) {
      const code = e?.code ?? e?.data?.originalError?.code;
      say(code === 4001 || code === 'ACTION_REJECTED' ? 'rejected' : /insufficient funds/i.test(e?.message || '') ? 'fundsEth' : 'fail', 'err');
    } finally {
      busy = false;
      box.classList.remove('busy');
    }
  });
}
