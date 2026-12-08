import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { evaluateAlerts, detectBalanceChanges, isPriceAlert, parsePrice } from '../dist/renderer/core/alerts.js';
import { CHAINS, DEFAULT_OFF_CHAINS, chainsForKind } from '../dist/renderer/core/chains.js';
import { activityToCsv, csvCell, holdingsToCsv, toCsv } from '../dist/renderer/core/csv.js';
import { demoFetch, DEMO_EVM, DEMO_WALLETS } from '../dist/renderer/core/demo.js';
import { fetchWalletHistory } from '../dist/renderer/core/history.js';
import { looksLikeEns, normalizeEnsName, resolveEns } from '../dist/renderer/core/ens.js';
import { formatAmount, formatMoney, formatMoneyPrice } from '../dist/renderer/core/format.js';
import { clearFxCache, fetchFiatRate, isCurrency } from '../dist/renderer/core/fx.js';
import { setFetch, setRetryDelay } from '../dist/renderer/core/http.js';
import { bytesToHex, keccak256, namehash } from '../dist/renderer/core/keccak.js';
import { COINS, DEFAULT_WATCHLIST, coinById, fetchBitcoinFees, fetchCoinPrices, fetchGas } from '../dist/renderer/core/market.js';
import { clearPriceCache } from '../dist/renderer/core/prices.js';
import { MAX_POINTS, addValuePoint, sanitizePoints } from '../dist/renderer/core/snapshots.js';
import { EVM_TOKENS } from '../dist/renderer/core/tokens.js';
import { isNewerVersion, parseVersion } from '../dist/renderer/core/update.js';
import { DAY_MS, daysLeft, dayKey, deadlineOf, isRequired, sanitizeTrack, shouldPrompt, trackFor } from '../dist/renderer/core/update-policy.js';

afterEach(() => {
  setRetryDelay(700);
  setFetch(null);
  clearPriceCache();
  clearFxCache();
});

const enc = (s) => new TextEncoder().encode(s);

describe('keccak-256 and ENS namehash', () => {
  it('matches the official test vectors', () => {
    assert.equal(bytesToHex(keccak256(new Uint8Array(0))), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
    assert.equal(bytesToHex(keccak256(enc('abc'))), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
    // exactly one block (136 bytes) and one byte more, to exercise the padding edge cases
    assert.equal(bytesToHex(keccak256(enc('a'.repeat(136)))).length, 64);
    assert.notEqual(bytesToHex(keccak256(enc('a'.repeat(135)))), bytesToHex(keccak256(enc('a'.repeat(136)))));
    assert.notEqual(bytesToHex(keccak256(enc('a'.repeat(136)))), bytesToHex(keccak256(enc('a'.repeat(137)))));
  });

  it('computes the namehash from EIP-137', () => {
    assert.equal(namehash(''), '0'.repeat(64));
    assert.equal(namehash('eth'), '93cdeb708b7545dc668eb9280176169d1c33cfd8ed6f04690a0bcc88a93fc4ae');
    assert.equal(namehash('foo.eth'), 'de9b09fd7c5f901e23a3f19fecc54828e9c848539801e86591bd9801b019f84f');
  });
});

describe('ENS names', () => {
  it('accepts plain .eth names and rejects everything else', () => {
    assert.equal(normalizeEnsName('  Vitalik.ETH '), 'vitalik.eth');
    assert.equal(normalizeEnsName('sub.name.eth'), 'sub.name.eth');
    for (const bad of ['', '.eth', 'a..eth', 'name.com', 'na me.eth', '-a.eth', 'a-.eth', 'ab--c.eth', 'münch.eth', 'a/b.eth', 'a'.repeat(64) + '.eth', 'a.b.c.d.e.f.eth']) assert.equal(normalizeEnsName(bad), null, bad);
    assert.equal(looksLikeEns('x.eth'), true);
    assert.equal(looksLikeEns('0xabc'), false);
  });

  it('resolves through two read-only node calls', async () => {
    setFetch(demoFetch);
    assert.equal(await resolveEns('demo.eth'), DEMO_EVM.toLowerCase());
    assert.equal(await resolveEns('Demo.ETH'), DEMO_EVM.toLowerCase());
    assert.equal(await resolveEns('nobody.eth'), null);
    assert.equal(await resolveEns('not-a-name'), null);
  });

  it('reports network failures instead of "not found"', async () => {
    setRetryDelay(0);
    setFetch(async () => new Response('down', { status: 503 }));
    await assert.rejects(() => resolveEns('demo.eth'));
  });
});

describe('currency', () => {
  it('formats dollars in the chosen currency and falls back to dollars without a rate', () => {
    assert.equal(formatMoney(100, { code: 'USD', rate: 1 }), '$100.00');
    assert.equal(formatMoney(100, { code: 'EUR', rate: 0.92 }), '€92.00');
    assert.equal(formatMoney(100, { code: 'EUR', rate: 0 }), '$100.00', 'rate unavailable: honest dollars');
    assert.equal(formatMoney(100, { code: 'JPY', rate: 150 }, 'en-US'), '¥15,000');
    assert.equal(formatMoney(null, { code: 'EUR', rate: 0.9 }), '—');
    assert.equal(formatMoney(0.001, { code: 'EUR', rate: 0.9 }), '<€0.01');
    assert.equal(formatMoneyPrice(0.5, { code: 'EUR', rate: 2 }), '€1.00');
    assert.equal(formatMoneyPrice(0.00002, { code: 'EUR', rate: 1 }), '€0.00002');
  });

  it('fetches an exchange rate and remembers it', async () => {
    let calls = 0;
    setFetch(async (url, init) => { calls++; return demoFetch(url, init); });
    assert.equal(await fetchFiatRate('USD'), 1);
    assert.equal(calls, 0);
    assert.equal(await fetchFiatRate('EUR'), 0.92);
    assert.equal(await fetchFiatRate('EUR'), 0.92);
    assert.equal(calls, 1, 'second lookup comes from the cache');
    assert.equal(isCurrency('EUR'), true);
    assert.equal(isCurrency('XYZ'), false);
  });

  it('returns null for broken answers instead of a wrong rate', async () => {
    setRetryDelay(0);
    for (const body of [{ rates: { EUR: 'x' } }, { rates: { EUR: -1 } }, { rates: {} }, {}]) {
      clearFxCache();
      setFetch(async () => new Response(JSON.stringify(body), { status: 200 }));
      assert.equal(await fetchFiatRate('EUR'), null, JSON.stringify(body));
    }
    clearFxCache();
    setFetch(async () => { throw new Error('offline'); });
    assert.equal(await fetchFiatRate('EUR'), null);
  });
});

describe('price alerts', () => {
  const alert = (over = {}) => ({ id: 'a', coinId: 'bitcoin', direction: 'above', target: 100, active: true, createdAt: 1, triggeredAt: null, ...over });

  it('fires once when the target is reached, then switches itself off', () => {
    const r1 = evaluateAlerts([alert()], () => 99);
    assert.equal(r1.fired.length, 0);
    const r2 = evaluateAlerts([alert()], () => 100, 5);
    assert.equal(r2.fired.length, 1);
    assert.equal(r2.alerts[0].active, false);
    assert.equal(r2.alerts[0].triggeredAt, 5);
    const r3 = evaluateAlerts(r2.alerts, () => 200);
    assert.equal(r3.fired.length, 0, 'does not fire again');
  });

  it('handles "below", missing prices and inactive alerts', () => {
    assert.equal(evaluateAlerts([alert({ direction: 'below', target: 50 })], () => 50).fired.length, 1);
    assert.equal(evaluateAlerts([alert({ direction: 'below', target: 50 })], () => 51).fired.length, 0);
    assert.equal(evaluateAlerts([alert()], () => null).fired.length, 0);
    assert.equal(evaluateAlerts([alert()], () => NaN).fired.length, 0);
    assert.equal(evaluateAlerts([alert({ active: false })], () => 1000).fired.length, 0);
  });

  it('validates alerts read from disk and typed prices', () => {
    assert.equal(isPriceAlert(alert()), true);
    for (const bad of [null, {}, alert({ target: 0 }), alert({ target: -1 }), alert({ target: Infinity }), alert({ direction: 'sideways' }), alert({ id: '' }), alert({ active: 'yes' })]) assert.equal(isPriceAlert(bad), false);
    assert.equal(parsePrice('1,234.5'), 1234.5);
    assert.equal(parsePrice(' 0.0000123 '), 0.0000123);
    for (const bad of ['', '0', '-5', 'abc', '1e5', '1.2.3', '1 000 abc', '0x10', 'Infinity']) assert.equal(parsePrice(bad), null, bad);
  });
});

describe('balance-change notifications', () => {
  const holding = (over) => ({ walletId: 'w1', chainId: 'ethereum', kind: 'token', symbol: 'USDC', name: 'USD Coin', address: '0xa', decimals: 6, amount: 100, priceKey: 'k', price: 1, value: 100, change24h: 0, ...over });
  const snap = (holdings, chains) => ({ fetchedAt: 1, totalUsd: 0, pricesIncomplete: false, holdings, chains: chains ?? [{ walletId: 'w1', chainId: 'ethereum', ok: true, warnings: [], holdings }] });

  it('reports received and sent amounts above the threshold', () => {
    const before = snap([holding()]);
    const received = detectBalanceChanges(before, snap([holding({ amount: 600, value: 600 })]));
    assert.equal(received.length, 1);
    assert.equal(received[0].delta, 500);
    assert.equal(received[0].usd, 500);
    const sent = detectBalanceChanges(before, snap([holding({ amount: 40 })]));
    assert.equal(sent[0].delta, -60);
    assert.deepEqual(detectBalanceChanges(before, snap([holding({ amount: 102 })])), [], 'under $5 is ignored');
  });

  it('never invents changes from missing data', () => {
    const before = snap([holding()]);
    assert.deepEqual(detectBalanceChanges(null, before), [], 'first load');
    // the network failed this time: no holdings and ok=false
    assert.deepEqual(detectBalanceChanges(before, snap([], [{ walletId: 'w1', chainId: 'ethereum', ok: false, warnings: [], holdings: [] }])), []);
    // a wallet added since the last refresh has no earlier result
    const added = snap([holding(), holding({ walletId: 'w2', amount: 9999 })], [
      { walletId: 'w1', chainId: 'ethereum', ok: true, warnings: [], holdings: [] },
      { walletId: 'w2', chainId: 'ethereum', ok: true, warnings: [], holdings: [] },
    ]);
    assert.deepEqual(detectBalanceChanges(before, added), []);
    // unpriced tokens have no threshold and are skipped
    assert.deepEqual(detectBalanceChanges(snap([holding({ price: null, value: null })]), snap([holding({ amount: 5000, price: null, value: null })])), []);
  });

  it('sees a token that appeared or disappeared on a healthy network', () => {
    const gone = detectBalanceChanges(snap([holding()]), snap([]));
    assert.equal(gone[0].delta, -100);
    const fresh = detectBalanceChanges(snap([]), snap([holding({ symbol: 'NEW', address: '0xb', amount: 50, value: 50 })]));
    assert.equal(fresh[0].symbol, 'NEW');
  });
});

describe('value history', () => {
  it('keeps one point per six hours and caps the list', () => {
    const H = 3600_000;
    let list = addValuePoint([], { t: 0, v: 10 });
    list = addValuePoint(list, { t: 1 * H, v: 11 });
    assert.deepEqual(list, [{ t: 1 * H, v: 11 }], 'closer than 6h replaces the last point');
    list = addValuePoint(list, { t: 8 * H, v: 12 });
    assert.equal(list.length, 2);
    let big = [];
    for (let i = 0; i < MAX_POINTS + 50; i++) big = addValuePoint(big, { t: i * 10 * H, v: i });
    assert.equal(big.length, MAX_POINTS);
    assert.equal(big.at(-1).v, MAX_POINTS + 49);
  });

  it('refuses nonsense and cleans data read from disk', () => {
    assert.deepEqual(addValuePoint([], { t: 1, v: NaN }), []);
    assert.deepEqual(addValuePoint([], { t: 1, v: -5 }), []);
    assert.deepEqual(sanitizePoints('x'), []);
    assert.deepEqual(sanitizePoints([{ t: 5, v: 1 }, { t: 2, v: 3 }, { t: 'a', v: 1 }, null, { t: 9, v: -1 }, { t: 1, v: Infinity }]), [{ t: 2, v: 3 }, { t: 5, v: 1 }]);
  });
});

describe('CSV export', () => {
  it('quotes properly and defuses spreadsheet formulas', () => {
    assert.equal(csvCell('plain'), 'plain');
    assert.equal(csvCell('a,b'), '"a,b"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell('line\nbreak'), '"line\nbreak"');
    for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd']) assert.ok(csvCell(evil).replace(/^"/, '').startsWith("'"), evil);
    assert.equal(csvCell(-5), '-5', 'real negative numbers stay numbers');
    assert.equal(csvCell(null), '');
    assert.equal(csvCell(NaN), '');
  });

  it('builds files Excel can open', () => {
    const csv = toCsv([['a', 'b'], [1, 'x,y']]);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.equal(csv, '\uFEFFa,b\r\n1,"x,y"\r\n');
  });

  it('exports holdings and activity', () => {
    const csv = holdingsToCsv([{ walletId: 'w', chainId: 'ethereum', kind: 'token', symbol: '=EVIL()', name: 'Evil, Inc', address: '0xabc', decimals: 18, amount: 1.5, priceKey: 'k', price: 2, value: 3, change24h: 1.2 }], () => 'Ethereum', 'EUR', 0.5);
    assert.ok(csv.startsWith('\uFEFF'));
    const lines = csv.slice(1).trim().split('\r\n');
    assert.equal(lines[0], 'Asset,Name,Network,Type,Amount,Price (EUR),24h change (%),Value (EUR),Average buy price (EUR),Profit / loss (EUR),Profit / loss (%),Contract');
    assert.equal(lines[1], "'=EVIL(),\"Evil, Inc\",Ethereum,token,1.5,1,1.2,1.5,,,,0xabc");
    const act = activityToCsv([{ chainId: 'ethereum', hash: '0x1', timestamp: Date.UTC(2026, 0, 2, 3, 4, 5), direction: 'in', title: 'Received', amountText: '+5 USDC', status: 'success', url: 'u' }], () => 'Ethereum');
    assert.ok(act.includes('2026-01-02T03:04:05.000Z,Ethereum,in,Received,\'+5 USDC,success,0x1'));
  });
});

describe('update check', () => {
  it('compares versions the way people expect', () => {
    assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3]);
    for (const bad of ['1.2', '1.2.3-beta', 'latest', '', '1.2.3.4', 'v1.2.x']) assert.equal(parseVersion(bad), null, bad);
    assert.equal(isNewerVersion('1.1.0', '1.0.0'), true);
    assert.equal(isNewerVersion('v1.10.0', '1.9.9'), true);
    assert.equal(isNewerVersion('1.0.0', '1.0.0'), false);
    assert.equal(isNewerVersion('0.9.9', '1.0.0'), false);
    assert.equal(isNewerVersion('garbage', '1.0.0'), false);
  });
});

describe('market data', () => {
  it('has a clean coin catalog', () => {
    const ids = COINS.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(new Set(COINS.map((c) => c.symbol)).size, COINS.length);
    for (const id of DEFAULT_WATCHLIST) assert.ok(coinById(id), id);
    for (const c of COINS) assert.match(c.id, /^[a-z0-9-]+$/);
  });

  it('loads watchlist prices, gas and Bitcoin fees', async () => {
    setFetch(demoFetch);
    const { prices, failed } = await fetchCoinPrices(['bitcoin', 'ethereum', 'ripple']);
    assert.equal(failed, false);
    assert.equal(prices.get('bitcoin').price, 98000);
    assert.equal(prices.get('ripple').price, 2.4);
    const gas = await fetchGas();
    const eth = gas.find((g) => g.chainId === 'ethereum');
    assert.equal(eth.gwei, 12.5);
    assert.ok(eth.transferUsd > 0 && eth.transferUsd < 5, `a plain ETH transfer at 12.5 gwei costs ${eth.transferUsd}`);
    assert.deepEqual(await fetchBitcoinFees(), { fast: 12, medium: 9, slow: 6 });
  });

  it('shows what is missing instead of failing', async () => {
    setRetryDelay(0);
    setFetch(async () => { throw new Error('offline'); });
    const gas = await fetchGas();
    assert.ok(gas.every((g) => g.gwei === null && g.transferUsd === null));
    assert.equal(await fetchBitcoinFees(), null);
    assert.equal((await fetchCoinPrices(['bitcoin'])).failed, true);
  });
});

describe('extra networks', () => {
  it('start switched off, so existing behaviour does not change', () => {
    assert.deepEqual(DEFAULT_OFF_CHAINS.sort(), ['blast', 'gnosis', 'linea', 'mantle', 'scroll', 'zksync']);
    assert.equal(chainsForKind('evm').length, 13);
    assert.equal(CHAINS.filter((c) => !c.defaultOff).length, 13); // 10 EVM and other networks plus Litecoin, Dogecoin and XRP (no wallets of those kinds exist yet, so nothing changes for anyone)
    for (const id of DEFAULT_OFF_CHAINS) {
      const c = CHAINS.find((x) => x.id === id);
      assert.ok(c.rpcUrls.length >= 2, `${id} has a fallback node`);
      assert.ok(c.rpcUrls.every((u) => u.startsWith('https://')));
      assert.ok(c.llamaChain && c.nativePriceKey.startsWith('coingecko:'));
    }
  });

  it('have well-formed token lists', () => {
    for (const [chain, list] of Object.entries(EVM_TOKENS)) {
      const seen = new Set();
      for (const tok of list) {
        assert.match(tok.address, /^0x[0-9a-fA-F]{40}$/, `${chain} ${tok.symbol}`);
        assert.ok(!seen.has(tok.address.toLowerCase()), `${chain} duplicate ${tok.symbol}`);
        seen.add(tok.address.toLowerCase());
        assert.ok(Number.isInteger(tok.decimals) && tok.decimals >= 0 && tok.decimals <= 36);
      }
    }
    for (const id of DEFAULT_OFF_CHAINS) assert.ok((EVM_TOKENS[id] ?? []).length >= 2, id);
  });
});

describe('amount formatting', () => {
  it('keeps absurd and tiny amounts readable', () => {
    assert.equal(formatAmount(2e31), '2.00e+31');
    assert.equal(formatAmount(1234.5678), '1,234.57');
    assert.equal(formatAmount(0.5), '0.5');
    assert.equal(formatAmount(1e-12), '<0.00000001');
    assert.equal(formatAmount(-1e-12), '-<0.00000001');
    assert.equal(formatAmount(0), '0');
  });
});

describe('history sources and spam', () => {
  const wallet = DEMO_WALLETS[0];

  it('uses Routescan for networks that have no Blockscout (Avalanche) and flags spam', async () => {
    setFetch(demoFetch);
    const res = await fetchWalletHistory(wallet, ['avalanche']);
    assert.deepEqual(res.unavailable, []);
    const received = res.items.find((i) => i.amountText === '+1.5 AVAX');
    assert.ok(received && !received.spam, 'a real incoming transfer is not spam');
    assert.equal(res.items.find((i) => i.amountText.startsWith('+0.000000000000000001') || i.amountText.startsWith('+<'))?.spam, true, 'dust is spam');
    const poison = res.items.find((i) => i.amountText.includes('CLAIM-REWARD.COM'));
    assert.equal(poison.spam, true);
    assert.equal(poison.unknownToken, true);
    assert.ok(poison.amountText.includes('e+'), 'absurd amount is shortened');
    const usdc = res.items.find((i) => i.amountText === '-25 USDC');
    assert.ok(usdc && !usdc.spam, 'money you sent is never spam');
  });

  it('falls back to Routescan when Blockscout refuses (HTTP 403)', async () => {
    setRetryDelay(0);
    setFetch(async (url, init) => {
      if (new URL(url).hostname.endsWith('blockscout.com')) return new Response('forbidden', { status: 403 });
      return demoFetch(url, init);
    });
    const res = await fetchWalletHistory(wallet, ['arbitrum']);
    assert.deepEqual(res.unavailable, []);
    assert.ok(res.items.length >= 3, 'history came from the second source');
  });

  it('reports networks that no source can serve, instead of an error text', async () => {
    setRetryDelay(0);
    setFetch(async (url, init) => {
      const host = new URL(url).hostname;
      if (host.endsWith('blockscout.com') || host === 'api.routescan.io') return new Response('forbidden', { status: 403 });
      return demoFetch(url, init);
    });
    const res = await fetchWalletHistory(wallet, ['polygon', 'arbitrum', 'bsc', 'ethereum', 'bitcoin']);
    assert.deepEqual([...res.unavailable].sort(), ['arbitrum', 'bsc', 'ethereum', 'polygon']);
    assert.deepEqual(res.warnings, []);
  });

  it('treats zero-value token transfers as spam in both directions, but never real money you sent', async () => {
    setFetch(async (url) => {
      const u = new URL(url);
      if (u.hostname !== 'api.routescan.io') return new Response('x', { status: 404 });
      const me = u.searchParams.get('address');
      const row = (hash, from, to, value) => ({ hash, timeStamp: '1700000000', from, to, value, tokenSymbol: 'ENS', tokenDecimal: '18', contractAddress: '0x' + '9'.repeat(40) });
      const other = '0x' + '5'.repeat(40);
      const body = u.searchParams.get('action') === 'tokentx'
        ? { status: '1', message: 'OK', result: [row('0x1', me, other, '0'), row('0x2', other, me, '0'), row('0x3', me, other, '5000000000000000000')] }
        : { status: '0', message: 'No transactions found', result: [] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const res = await fetchWalletHistory(wallet, ['avalanche']);
    const by = (hash) => res.items.find((i) => i.hash === hash);
    assert.equal(by('0x1').spam, true, 'zero "sent" transfer');
    assert.equal(by('0x2').spam, true, 'zero "received" transfer');
    assert.equal(by('0x3').spam, undefined, 'a real 5 ENS you sent stays visible');
  });

  it('marks tokens outside the built-in list', async () => {
    setFetch(demoFetch);
    const res = await fetchWalletHistory(wallet, ['ethereum']);
    assert.ok(res.items.some((i) => i.amountText === '+250 USDC' && !i.unknownToken), 'USDC is a known token');
  });
});

describe('update policy: daily reminder for ten days, then required', () => {
  const info = (over = {}) => ({ status: 'available', version: '1.2.0', notes: 'Fixes', graceDays: 10, page: 'https://github.com/ahoracapzy/holdsight/releases/tag/v1.2.0', canAutoInstall: true, ...over });
  const at = (day, hour = 12) => new Date(2026, 10, day, hour, 0, 0).getTime(); // local time, November 2026

  it('starts the clock the first time the update is seen', () => {
    const t = trackFor(null, info(), at(1));
    assert.equal(t.firstSeenAt, at(1));
    assert.equal(t.lastPromptDay, null);
    assert.equal(deadlineOf(t), at(1) + 10 * DAY_MS);
    assert.equal(isRequired(t, at(1)), false);
    assert.equal(daysLeft(t, at(1)), 10);
  });

  it('reminds once per calendar day, on each of the ten days', () => {
    let t = trackFor(null, info(), at(1));
    let reminders = 0;
    for (let day = 1; day <= 10; day++) {
      for (const hour of [8, 12, 20]) {
        const now = at(day, hour);
        t = trackFor(t, info(), now);
        if (shouldPrompt(t, now)) {
          reminders++;
          t.lastPromptDay = dayKey(now);
        }
      }
    }
    assert.equal(reminders, 10, 'one reminder on each of the ten days of the grace period');
    assert.equal(shouldPrompt(t, at(11, 9)), false, 'and none once the update is required');
    assert.equal(shouldPrompt(t, at(10, 23)), false, 'already reminded today');
  });

  it('becomes required exactly ten days after the first sighting, and stays required', () => {
    const t = trackFor(null, info(), at(1));
    assert.equal(isRequired(t, at(11) - 1), false);
    assert.equal(isRequired(t, at(11)), true);
    assert.equal(isRequired(t, at(30)), true);
    assert.equal(shouldPrompt(t, at(11)), false, 'no friendly reminder once it is required: the update screen takes over');
    assert.equal(daysLeft(t, at(20)), 0);
  });

  it('keeps the original clock when newer versions follow, but reminds again about the new one', () => {
    let t = trackFor(null, info(), at(1));
    t.lastPromptDay = dayKey(at(4));
    const next = trackFor(t, info({ version: '1.3.0' }), at(4));
    assert.equal(next.firstSeenAt, at(1), 'a stream of releases cannot keep postponing the deadline');
    assert.equal(next.lastPromptDay, null, 'a new version earns a fresh reminder today');
    assert.equal(next.version, '1.3.0');
    const same = trackFor(t, info(), at(4));
    assert.equal(same.lastPromptDay, dayKey(at(4)), 'same version: today\'s reminder is remembered');
  });

  it('lets a signed manifest shorten (or end) the grace period', () => {
    assert.equal(isRequired(trackFor(null, info({ graceDays: 0 }), at(1)), at(1)), true, 'critical fix: required at once');
    assert.equal(isRequired(trackFor(null, info({ graceDays: 3 }), at(1)), at(4)), true);
    assert.equal(isRequired(trackFor(null, info({ graceDays: 3 }), at(1)), at(3)), false);
  });

  it('ignores a clock that was set to the future when it was first stored', () => {
    const t = trackFor({ ...trackFor(null, info(), at(20)), version: '1.1.5' }, info(), at(2));
    assert.equal(t.firstSeenAt, at(2));
  });

  it('cleans data read from disk', () => {
    const good = trackFor(null, info(), at(1));
    assert.deepEqual(sanitizeTrack(JSON.parse(JSON.stringify(good))), good);
    for (const bad of [null, 'x', {}, { ...good, version: 'abc' }, { ...good, firstSeenAt: 'yesterday' }, { ...good, firstSeenAt: -5 }, { ...good, graceDays: NaN }]) assert.equal(sanitizeTrack(bad), null);
    assert.equal(sanitizeTrack({ ...good, graceDays: 9999 }).graceDays, 60);
    assert.equal(sanitizeTrack({ ...good, page: 'https://evil.example' }).page, 'https://github.com/ahoracapzy/holdsight/releases/latest');
    assert.equal(sanitizeTrack({ ...good, lastPromptDay: 'today' }).lastPromptDay, null);
    assert.equal(sanitizeTrack({ ...good, notes: 'x'.repeat(9000) }).notes.length, 1500);
    assert.equal(sanitizeTrack({ ...good, canAutoInstall: 'yes' }).canAutoInstall, false);
  });
});
