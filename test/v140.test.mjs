import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, describe, it } from 'node:test';

import { detectAddressKind } from '../dist/renderer/core/address.js';
import { CHAINS, chainsForKind } from '../dist/renderer/core/chains.js';
import { fetchDogecoinHoldings } from '../dist/renderer/core/dogecoin.js';
import { setFetch, setRetryDelay } from '../dist/renderer/core/http.js';
import { loadPortfolio } from '../dist/renderer/core/portfolio.js';
import { fetchBitcoinHoldings } from '../dist/renderer/core/bitcoin.js';
import { fetchXrpHoldings } from '../dist/renderer/core/xrp.js';

setRetryDelay(0);
after(() => setFetch(null));

// ---------- helpers that build valid addresses ----------
const sha = (b) => createHash('sha256').update(b).digest();
const BTC58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const XRP58 = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';
function base58check(version, alphabet = BTC58, hash = Buffer.alloc(20, 7)) {
  const payload = Buffer.concat([Buffer.from([version]), hash]);
  const full = Buffer.concat([payload, sha(sha(payload)).subarray(0, 4)]);
  let n = BigInt('0x' + full.toString('hex'));
  let out = '';
  while (n > 0n) {
    out = alphabet[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const byte of full) {
    if (byte === 0) out = alphabet[0] + out;
    else break;
  }
  return out;
}
// BIP-173 bech32 (version 0 witness program)
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const polymod = (values) => {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0;
};
function bech32(hrp, program) {
  const bits = [];
  let acc = 0;
  let nbits = 0;
  for (const b of program) {
    acc = (acc << 8) | b;
    nbits += 8;
    while (nbits >= 5) {
      bits.push((acc >> (nbits - 5)) & 31);
      nbits -= 5;
    }
  }
  if (nbits > 0) bits.push((acc << (5 - nbits)) & 31);
  const data = [0, ...bits];
  const hrpExp = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const mod = polymod([...hrpExp, ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >> (5 * (5 - i))) & 31);
  return hrp + '1' + [...data, ...checksum].map((d) => CHARSET[d]).join('');
}

describe('address detection for Litecoin, Dogecoin and XRP (1.4.0)', () => {
  it('recognises Litecoin in all three formats', () => {
    const legacy = base58check(0x30);
    const p2sh = base58check(0x32);
    assert.match(legacy, /^L/);
    assert.match(p2sh, /^M/);
    assert.equal(detectAddressKind(legacy), 'litecoin');
    assert.equal(detectAddressKind(p2sh), 'litecoin');
    const segwit = bech32('ltc', Buffer.alloc(20, 9));
    assert.match(segwit, /^ltc1q/);
    assert.equal(detectAddressKind(segwit), 'litecoin');
    assert.equal(detectAddressKind(segwit.toUpperCase()), 'litecoin');
    assert.equal(detectAddressKind(legacy.slice(0, -1) + (legacy.endsWith('a') ? 'b' : 'a')), null, 'a typo is refused');
    assert.equal(detectAddressKind(bech32('bc', Buffer.alloc(20, 9))), 'bitcoin', 'bc1 stays Bitcoin');
  });

  it('recognises Dogecoin', () => {
    assert.equal(detectAddressKind('DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3e'), 'dogecoin');
    const p2sh = base58check(0x16);
    assert.match(p2sh, /^[9A]/);
    assert.equal(detectAddressKind(p2sh), 'dogecoin');
    assert.equal(detectAddressKind('DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3f'), null);
  });

  it('recognises XRP addresses (their own Base58 alphabet) and rejects look-alikes', () => {
    assert.equal(detectAddressKind('rG1QQv2nh2gr7RCZ1P8YYcBUKCCN633jCn'), 'xrp');
    assert.equal(detectAddressKind('rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh'), 'xrp');
    const made = base58check(0x00, XRP58);
    assert.match(made, /^r/);
    assert.equal(detectAddressKind(made), 'xrp');
    assert.equal(detectAddressKind('rG1QQv2nh2gr7RCZ1P8YYcBUKCCN633jCx'), null, 'a typo is refused');
    assert.equal(detectAddressKind('rG1QQv2nh2gr7RCZ1P8YYcBUKCCN633jC'), null, 'too short');
  });

  it('does not change how the other networks are recognised', () => {
    assert.equal(detectAddressKind('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'), 'bitcoin');
    assert.equal(detectAddressKind(base58check(0x05)), 'bitcoin');
    assert.equal(detectAddressKind(base58check(0x41)), 'tron');
    assert.equal(detectAddressKind('0x52908400098527886E0F7030069857D2E4169EE7'), 'evm');
    assert.equal(detectAddressKind('So11111111111111111111111111111111111111112'), 'solana');
    assert.equal(detectAddressKind('hello'), null);
  });
});

describe('Litecoin, Dogecoin and XRP balances (1.4.0)', () => {
  const ltc = chainsForKind('litecoin')[0];
  const doge = chainsForKind('dogecoin')[0];
  const xrp = chainsForKind('xrp')[0];
  const ltcAddr = base58check(0x30);
  const xrpAddr = 'rG1QQv2nh2gr7RCZ1P8YYcBUKCCN633jCn';

  it('has one network for each, with the data the app needs', () => {
    for (const c of [ltc, doge, xrp]) {
      assert.ok(c, 'network exists');
      assert.ok(c.rpcUrls.every((u) => u.startsWith('https://')));
      assert.ok(c.nativePriceKey.startsWith('coingecko:'));
      assert.ok(!c.defaultOff);
      assert.ok(CHAINS.indexOf(c) >= 0);
    }
    assert.equal(ltc.nativeDecimals, 8);
    assert.equal(doge.nativeDecimals, 8);
    assert.equal(xrp.nativeDecimals, 6);
  });

  it('reads Litecoin like Bitcoin and names it correctly', async () => {
    setFetch(async (url) => {
      assert.ok(String(url).startsWith(`https://litecoinspace.org/api/address/${ltcAddr}`), String(url));
      return Response.json({ chain_stats: { funded_txo_sum: 350000000, spent_txo_sum: 100000000 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 50000000 } });
    });
    const [h] = await fetchBitcoinHoldings('w', ltc, ltcAddr);
    assert.equal(h.symbol, 'LTC');
    assert.equal(h.name, 'Litecoin');
    assert.equal(h.amount, 2);
    assert.equal(h.priceKey, 'coingecko:litecoin');
  });

  it('reads Dogecoin from BlockCypher and fails loudly on a broken answer', async () => {
    setFetch(async (url) => {
      assert.equal(String(url), 'https://api.blockcypher.com/v1/doge/main/addrs/DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3e/balance');
      return Response.json({ final_balance: 1234500000000 });
    });
    const [h] = await fetchDogecoinHoldings('w', doge, 'DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3e');
    assert.equal(h.symbol, 'DOGE');
    assert.equal(h.amount, 12345);
    setFetch(async () => Response.json({ final_balance: 0 }));
    assert.deepEqual(await fetchDogecoinHoldings('w', doge, 'DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3e'), []);
    setFetch(async () => Response.json({ error: 'Rate limit hit' }));
    await assert.rejects(fetchDogecoinHoldings('w', doge, 'DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3e'), /Rate limit hit/);
  });

  it('reads XRP in drops, treats an unfunded address as empty, and falls back to the next server', async () => {
    const seen = [];
    setFetch(async (url, init) => {
      seen.push(String(url));
      const body = JSON.parse(init.body);
      assert.equal(body.method, 'account_info');
      assert.equal(body.params[0].account, xrpAddr);
      assert.equal(body.params[0].ledger_index, 'validated');
      return Response.json({ result: { status: 'success', account_data: { Balance: '25500000' } } });
    });
    const [h] = await fetchXrpHoldings('w', xrp, xrpAddr);
    assert.equal(h.symbol, 'XRP');
    assert.equal(h.amount, 25.5);
    assert.deepEqual(seen, ['https://xrplcluster.com']);

    setFetch(async () => Response.json({ result: { status: 'error', error: 'actNotFound' } }));
    assert.deepEqual(await fetchXrpHoldings('w', xrp, xrpAddr), [], 'a never-funded address is not an error');

    let calls = 0;
    setFetch(async () => (++calls === 1 ? new Response('down', { status: 500 }) : Response.json({ result: { status: 'success', account_data: { Balance: '1000000' } } })));
    assert.equal((await fetchXrpHoldings('w', xrp, xrpAddr))[0].amount, 1);

    setFetch(async () => Response.json({ result: { status: 'error', error: 'slowDown' } }));
    await assert.rejects(fetchXrpHoldings('w', xrp, xrpAddr), /slowDown/);
    setFetch(async () => Response.json({ result: { status: 'success', account_data: { Balance: 'oops' } } }));
    await assert.rejects(fetchXrpHoldings('w', xrp, xrpAddr));
  });

  it('loads a mixed portfolio, prices it, and isolates a failing network', async () => {
    const prices = { 'coingecko:litecoin': 80, 'coingecko:dogecoin': 0.25, 'coingecko:ripple': 2 };
    setFetch(async (url, init) => {
      const u = new URL(String(url));
      if (u.hostname === 'litecoinspace.org') return Response.json({ chain_stats: { funded_txo_sum: 100000000, spent_txo_sum: 0 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 } });
      if (u.hostname === 'api.blockcypher.com') return new Response('too many requests', { status: 429 });
      if (u.hostname === 'xrplcluster.com') return Response.json({ result: { status: 'success', account_data: { Balance: '10000000' } } });
      if (u.hostname.endsWith('llama.fi')) {
        const keys = decodeURIComponent(u.pathname.split('/').pop()).split(',');
        const coins = {};
        for (const k of keys) if (k in prices) coins[k] = u.pathname.startsWith('/percentage') ? 1.5 : { price: prices[k] };
        return Response.json({ coins });
      }
      throw new Error('unexpected ' + url + init);
    });
    const snap = await loadPortfolio({
      wallets: [
        { id: 'a', label: 'ltc', address: ltcAddr, kind: 'litecoin' },
        { id: 'b', label: 'doge', address: 'DTnt7VZqR5ofHhAxZuDy4m3PhSjKFXpw3e', kind: 'dogecoin' },
        { id: 'c', label: 'xrp', address: xrpAddr, kind: 'xrp' },
      ],
      customTokens: [],
    });
    const byChain = Object.fromEntries(snap.chains.map((c) => [c.chainId, c]));
    assert.equal(byChain.litecoin.ok, true);
    assert.equal(byChain.xrp.ok, true);
    assert.equal(byChain.dogecoin.ok, false, 'Dogecoin failed (rate limit) but the others still loaded');
    assert.equal(snap.holdings.length, 2);
    assert.equal(Number(snap.totalUsd.toFixed(2)), 80 + 20);
  });
});

import { holdingPnl, sanitizeCostBasis, totalPnl } from '../dist/renderer/core/pnl.js';
import { holdingsToCsv } from '../dist/renderer/core/csv.js';

describe('profit and loss in the currency you paid in (1.4.0)', () => {
  const btc = (o = {}) => ({ walletId: 'm', chainId: 'manual', kind: 'native', symbol: 'BTC', name: 'Bitcoin', address: null, decimals: 8, amount: 0.1, priceKey: 'coingecko:bitcoin', price: 100000, value: 10000, change24h: null, ...o });
  const rates = { TRY: 40, EUR: 0.9 };
  const rateOf = (code) => (code === 'USD' ? 1 : (rates[code] ?? null));

  it('keeps dollars working exactly as before', () => {
    const p = holdingPnl(btc(), { 'coingecko:bitcoin': { price: 80000, symbol: 'BTC' } });
    assert.equal(p.currency, 'USD');
    assert.equal(p.cost, 8000);
    assert.equal(p.pnl, 2000);
    assert.equal(p.pct, 25);
    assert.equal(p.pnlUsd, 2000);
  });

  it('measures lira buy prices in lira, so the exchange rate of the day does not hide what you really gained', () => {
    // paid 3,000,000 lira per bitcoin; today 1 BTC = $100,000 = 4,000,000 lira at 40 lira per dollar
    const p = holdingPnl(btc(), { 'coingecko:bitcoin': { price: 3000000, symbol: 'BTC', currency: 'TRY' } }, rateOf);
    assert.equal(p.currency, 'TRY');
    assert.equal(p.cost, 300000);
    assert.equal(p.value, 400000);
    assert.equal(p.pnl, 100000);
    assert.ok(Math.abs(p.pct - 33.3333) < 0.001);
    assert.equal(p.pnlUsd, 2500);
    assert.equal(p.buyUsd, 75000);
  });

  it('says nothing instead of guessing when the rate of that currency is not known yet', () => {
    assert.equal(holdingPnl(btc(), { 'coingecko:bitcoin': { price: 3000000, symbol: 'BTC', currency: 'TRY' } }), null);
    assert.equal(holdingPnl(btc(), { 'coingecko:bitcoin': { price: 3000000, symbol: 'BTC', currency: 'TRY' } }, () => null), null);
  });

  it('adds up mixed currencies in dollars', () => {
    const basis = { 'coingecko:bitcoin': { price: 3000000, symbol: 'BTC', currency: 'TRY' }, 'coingecko:ethereum': { price: 1000, symbol: 'ETH' } };
    const eth = btc({ symbol: 'ETH', priceKey: 'coingecko:ethereum', amount: 2, price: 1500, value: 3000 });
    const total = totalPnl([btc(), eth], basis, rateOf);
    assert.equal(total.count, 2);
    assert.equal(total.cost, 7500 + 2000);
    assert.equal(total.value, 10000 + 3000);
    assert.equal(total.pnl, 3500);
  });

  it('cleans currencies read from disk', () => {
    const clean = sanitizeCostBasis({ a: { price: 5, symbol: 'A', currency: 'TRY' }, b: { price: 5, symbol: 'B', currency: 'USD' }, c: { price: 5, symbol: 'C', currency: 'XXX' }, d: { price: 5, symbol: 'D' } });
    assert.equal(clean.a.currency, 'TRY');
    assert.equal(clean.b.currency, undefined, 'dollars are the default and are not stored');
    assert.equal(clean.c.currency, undefined, 'unknown currencies are dropped');
    assert.equal(clean.d.currency, undefined);
  });

  it('writes the CSV in the displayed currency from the dollar equivalents', () => {
    const basis = { 'coingecko:bitcoin': { price: 3000000, symbol: 'BTC', currency: 'TRY' } };
    const csv = holdingsToCsv([btc()], () => 'Manual', 'EUR', 0.9, basis, rateOf);
    const row = csv.split('\n')[1].split(',');
    assert.equal(Number(row[8]), 75000 * 0.9, 'average buy price in euro');
    assert.equal(Number(row[9]), 2500 * 0.9, 'profit in euro');
  });
});
