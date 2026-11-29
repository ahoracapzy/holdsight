import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { base58Decode, detectAddressKind, isValidBech32Address, sha256, toHex, tronHexToBase58 } from '../dist/renderer/core/address.js';
import { CHAINS, addressUrl, chainsForKind, txUrl } from '../dist/renderer/core/chains.js';
import { DEMO_BITCOIN, DEMO_EVM, DEMO_SOLANA, DEMO_TRON, DEMO_WALLETS, demoFetch } from '../dist/renderer/core/demo.js';
import { balanceOfData, decodeAbiString, fetchEvmHoldings, fetchTokenMeta, tokensForChain } from '../dist/renderer/core/evm.js';
import { formatAmount, formatPercent, formatPrice, formatUsd, hexToBigInt, shortAddress, timeAgo, unitsToNumber } from '../dist/renderer/core/format.js';
import { fetchWalletHistory } from '../dist/renderer/core/history.js';
import { fetchJsonRetry, rpcBatch, rpcCall, setFetch, setRetryDelay } from '../dist/renderer/core/http.js';
import { allocationByAsset, allocationByChain, loadPortfolio, mergeHoldings, portfolioChange24h } from '../dist/renderer/core/portfolio.js';
import { clearPriceCache, fetchPriceChart, fetchPrices } from '../dist/renderer/core/prices.js';
import { EVM_TOKENS, TRON_TOKENS } from '../dist/renderer/core/tokens.js';

afterEach(() => {
  setRetryDelay(700);
  setFetch(null);
  clearPriceCache();
});

describe('address validation', () => {
  it('computes SHA-256 correctly', () => {
    assert.equal(toHex(sha256(new TextEncoder().encode('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(toHex(sha256(new Uint8Array(0))), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    // 56 bytes forces a second padding block
    assert.equal(
      toHex(sha256(new TextEncoder().encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))),
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('detects each address family', () => {
    assert.equal(detectAddressKind(DEMO_EVM), 'evm');
    assert.equal(detectAddressKind('0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe'), 'evm');
    assert.equal(detectAddressKind('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'), 'bitcoin');
    assert.equal(detectAddressKind('3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy'), 'bitcoin');
    assert.equal(detectAddressKind('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'), 'bitcoin');
    assert.equal(detectAddressKind('BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4'), 'bitcoin');
    assert.equal(detectAddressKind('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0'), 'bitcoin');
    assert.equal(detectAddressKind('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), 'tron');
    assert.equal(detectAddressKind('So11111111111111111111111111111111111111112'), 'solana');
    assert.equal(detectAddressKind(DEMO_SOLANA), 'solana');
    assert.equal(detectAddressKind(DEMO_TRON), 'tron');
    assert.equal(detectAddressKind(`  ${DEMO_BITCOIN}  `), 'bitcoin');
  });

  it('rejects typos and garbage', () => {
    assert.equal(detectAddressKind(''), null);
    assert.equal(detectAddressKind('hello world'), null);
    assert.equal(detectAddressKind('0x123'), null);
    assert.equal(detectAddressKind('0xZZ0B295669a9FD93d5F28D9Ec85E40f4cb697BAe'), null);
    assert.equal(detectAddressKind('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb'), null); // bad base58 checksum
    assert.equal(detectAddressKind('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u'), null); // bad base58 checksum
    assert.equal(detectAddressKind('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx'), null); // bad bech32 checksum
    assert.equal(detectAddressKind('bc1QAR0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'), null); // mixed case
    assert.equal(detectAddressKind('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'), null); // testnet
  });

  it('round-trips TRON hex addresses', () => {
    assert.equal(tronHexToBase58('41a614f803b6fd780986a42c78ec9c7f77e6ded13c'), 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
    assert.equal(tronHexToBase58('not-hex'), null);
    assert.equal(base58Decode('0OIl'), null);
    assert.equal(isValidBech32Address('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'), true);
  });
});

describe('formatting', () => {
  it('converts base units without precision loss on the integer part', () => {
    assert.equal(unitsToNumber(1_500_000_000_000_000_000n, 18), 1.5);
    assert.equal(unitsToNumber(123_456_789_000_000_000_000_000n, 18), 123456.789);
    assert.equal(unitsToNumber(0n, 18), 0);
    assert.equal(unitsToNumber(42_150_000n, 8), 0.4215);
    assert.equal(unitsToNumber(1n, 18), 1e-18);
  });
  it('parses hex quantities defensively', () => {
    assert.equal(hexToBigInt('0x'), 0n);
    assert.equal(hexToBigInt('0xff'), 255n);
    assert.equal(hexToBigInt(undefined), 0n);
    assert.equal(hexToBigInt('zzz'), 0n);
  });
  it('formats money, amounts and percentages', () => {
    assert.equal(formatUsd(1234.5), '$1,234.50');
    assert.equal(formatUsd(0.004), '<$0.01');
    assert.equal(formatUsd(0), '$0.00');
    assert.equal(formatUsd(null), '—');
    assert.equal(formatPrice(0.00001234), '$0.00001234');
    assert.equal(formatAmount(0), '0');
    assert.equal(formatAmount(1234.56789), '1,234.57');
    assert.equal(formatPercent(3.456), '+3.46%');
    assert.equal(formatPercent(-1.2), '-1.2%');
    assert.equal(shortAddress('0x1234567890abcdef1234567890abcdef12345678'), '0x1234…5678');
    assert.equal(timeAgo(1000, 1000 + 30_000), 'now');
    assert.equal(timeAgo(0, 2 * 3600_000), '2 hours ago');
    assert.equal(timeAgo(0, 5 * 60_000), '5 minutes ago');
    assert.equal(timeAgo(0, 86_400_000 * 3, 'es'), 'hace 3 días');
    assert.equal(timeAgo(0, 86_400_000 * 90), '1970-01-01');
  });
});

describe('chains and tokens', () => {
  it('has consistent chain data', () => {
    const ids = new Set(CHAINS.map((c) => c.id));
    assert.equal(ids.size, CHAINS.length);
    for (const c of CHAINS) {
      assert.ok(c.rpcUrls.length > 0, c.id);
      assert.ok(c.rpcUrls.every((u) => u.startsWith('https://')), c.id);
      assert.ok(c.explorerAddress.includes('{address}') && c.explorerTx.includes('{hash}'), c.id);
    }
    assert.equal(chainsForKind("evm").length, 13);
    assert.equal(addressUrl(CHAINS[0], '0xabc'), 'https://etherscan.io/address/0xabc');
    assert.equal(txUrl(CHAINS[0], '0xdef'), 'https://etherscan.io/tx/0xdef');
  });
  it('has well-formed, unique token entries', () => {
    for (const [chainId, list] of Object.entries(EVM_TOKENS)) {
      assert.ok(CHAINS.some((c) => c.id === chainId), `unknown chain ${chainId}`);
      const seen = new Set();
      for (const t of list) {
        assert.match(t.address, /^0x[0-9a-fA-F]{40}$/, `${chainId} ${t.symbol}`);
        assert.ok(t.decimals >= 0 && t.decimals <= 24, `${chainId} ${t.symbol} decimals`);
        assert.ok(!seen.has(t.address.toLowerCase()), `duplicate ${chainId} ${t.symbol}`);
        seen.add(t.address.toLowerCase());
      }
    }
    for (const t of TRON_TOKENS) assert.equal(detectAddressKind(t.address), 'tron', t.symbol);
  });
  it('merges custom tokens without duplicating built-ins', () => {
    const eth = CHAINS.find((c) => c.id === 'ethereum');
    const usdt = EVM_TOKENS.ethereum[0];
    const list = tokensForChain(eth, [
      { chainId: 'ethereum', address: usdt.address.toLowerCase(), symbol: 'USDT', name: 'dup', decimals: 6 },
      { chainId: 'ethereum', address: '0x' + '9'.repeat(40), symbol: 'NEW', name: 'New', decimals: 9 },
      { chainId: 'base', address: '0x' + '8'.repeat(40), symbol: 'OTHER', name: 'Other chain', decimals: 9 },
    ]);
    assert.equal(list.length, EVM_TOKENS.ethereum.length + 1);
    assert.ok(list.some((t) => t.symbol === 'NEW'));
    assert.ok(!list.some((t) => t.symbol === 'OTHER'));
  });
});

describe('JSON-RPC layer', () => {
  it('falls back to the next endpoint', async () => {
    const calls = [];
    setFetch(async (url) => {
      calls.push(url);
      if (url.includes('bad')) return new Response('nope', { status: 500 });
      return Response.json({ jsonrpc: '2.0', id: 1, result: '0x10' });
    });
    assert.equal(await rpcCall(['https://bad.example', 'https://good.example'], 'eth_blockNumber', []), '0x10');
    assert.deepEqual(calls, ['https://bad.example', 'https://good.example']);
  });
  it('reports a JSON-RPC error object', async () => {
    setFetch(async () => Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'boom' } }));
    await assert.rejects(() => rpcCall(['https://x.example'], 'eth_call', []), /boom/);
  });
  it('times out hung requests', async () => {
    setFetch((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('x'), { name: 'AbortError' })))));
    // Use a tiny timeout through the public helper
    const { fetchJson } = await import('../dist/renderer/core/http.js');
    await assert.rejects(() => fetchJson('https://hang.example', {}, 20), /timed out/);
  });
  it('batches and keeps per-item errors, chunking large batches', async () => {
    const sizes = [];
    setFetch(async (_url, init) => {
      const req = JSON.parse(init.body);
      sizes.push(req.length);
      return Response.json(req.map((r) => (r.params[0] === 'fail' ? { id: r.id, error: { code: 1, message: 'nope' } } : { id: r.id, result: r.params[0] })).reverse());
    });
    const calls = Array.from({ length: 45 }, (_, i) => ({ method: 'm', params: [i === 7 ? 'fail' : `v${i}`] }));
    const out = await rpcBatch(['https://x.example'], calls, 20);
    assert.deepEqual(sizes, [20, 20, 5]);
    assert.equal(out.length, 45);
    assert.deepEqual(out[0], { ok: true, value: 'v0' });
    assert.deepEqual(out[7], { ok: false, error: 'nope' });
    assert.deepEqual(out[44], { ok: true, value: 'v44' });
  });
  it('moves on to the next endpoint when a node fails every item', async () => {
    const hosts = [];
    setFetch(async (url, init) => {
      hosts.push(url);
      const req = JSON.parse(init.body);
      if (url.includes('limited')) return Response.json(req.map((r) => ({ id: r.id, error: { code: 429, message: 'rate limited' } })));
      return Response.json(req.map((r) => ({ id: r.id, result: r.params[0] })));
    });
    const out = await rpcBatch(['https://limited.example', 'https://good.example'], [{ method: 'm', params: ['a'] }, { method: 'm', params: ['b'] }]);
    assert.deepEqual(out, [{ ok: true, value: 'a' }, { ok: true, value: 'b' }]);
    assert.deepEqual(hosts, ['https://limited.example', 'https://good.example']);
  });
  it('falls back to single calls when a node rejects batches', async () => {
    setFetch(async (_url, init) => {
      const req = JSON.parse(init.body);
      if (Array.isArray(req)) return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'batch not supported' } });
      return Response.json({ jsonrpc: '2.0', id: req.id, result: req.params[0] });
    });
    const out = await rpcBatch(['https://x.example'], [{ method: 'm', params: ['a'] }, { method: 'm', params: ['b'] }]);
    assert.deepEqual(out, [{ ok: true, value: 'a' }, { ok: true, value: 'b' }]);
  });
});

describe('EVM balances', () => {
  it('encodes balanceOf calls', () => {
    assert.equal(balanceOfData('0xD3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0'), '0x70a08231' + '0'.repeat(24) + 'd3a0'.repeat(10));
  });
  it('decodes ABI strings and bytes32 symbols', () => {
    const dyn = '0x' + '20'.padStart(64, '0') + '3'.padStart(64, '0') + Buffer.from('ABC').toString('hex').padEnd(64, '0');
    assert.equal(decodeAbiString(dyn), 'ABC');
    assert.equal(decodeAbiString('0x' + Buffer.from('MKR').toString('hex').padEnd(64, '0')), 'MKR');
    assert.equal(decodeAbiString('0x'), '');
    assert.equal(decodeAbiString('0x' + 'f'.repeat(128)), '', 'garbage never throws');
    assert.equal(decodeAbiString('0x' + '40'.padStart(64, '0') + '0'.repeat(64)), '', 'offset past the end never throws');
    assert.equal(decodeAbiString('0x' + 'zz'.repeat(64)), '');
  });
  it('reads native and token balances, hides zeros and tags staked assets', async () => {
    setFetch(demoFetch);
    const eth = CHAINS.find((c) => c.id === 'ethereum');
    const holdings = await fetchEvmHoldings('w1', eth, DEMO_EVM, []);
    const bySymbol = Object.fromEntries(holdings.map((h) => [h.symbol, h]));
    assert.equal(bySymbol.ETH.amount, 2.5);
    assert.equal(bySymbol.ETH.kind, 'native');
    assert.equal(bySymbol.USDC.amount, 3250);
    assert.equal(bySymbol.wstETH.kind, 'staked');
    assert.equal(bySymbol.WBTC.amount, 0.15);
    assert.equal(bySymbol.USDT, undefined, 'zero balances are hidden');
    assert.equal(bySymbol.USDC.priceKey, 'ethereum:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48');
    assert.ok(holdings.every((h) => h.walletId === 'w1' && h.chainId === 'ethereum'));
  });
  it('fails the chain (not silently) when the native balance cannot be read', async () => {
    setFetch(async () => new Response('down', { status: 503 }));
    const eth = CHAINS.find((c) => c.id === 'ethereum');
    await assert.rejects(() => fetchEvmHoldings('w1', eth, DEMO_EVM, []), /Could not read balance/);
  });
  it('reads token metadata for custom tokens', async () => {
    const enc = (s) => '0x' + '20'.padStart(64, '0') + s.length.toString(16).padStart(64, '0') + Buffer.from(s).toString('hex').padEnd(64, '0');
    setFetch(async (_url, init) => {
      const { params } = JSON.parse(init.body);
      const data = params[0].data;
      const result = data === '0x313ce567' ? '0x' + '12'.padStart(64, '0') : data === '0x95d89b41' ? enc('TST') : enc('Test Token');
      return Response.json({ jsonrpc: '2.0', id: 1, result });
    });
    const meta = await fetchTokenMeta(CHAINS[0], '0x' + '9'.repeat(40));
    assert.deepEqual(meta, { symbol: 'TST', name: 'Test Token', decimals: 18 });
    setFetch(async () => Response.json({ jsonrpc: '2.0', id: 1, result: '0x' }));
    await assert.rejects(() => fetchTokenMeta(CHAINS[0], '0x' + '9'.repeat(40)), /not a standard ERC-20/);
  });
});

describe('prices', () => {
  it('returns prices and 24h change, and caches', async () => {
    let requests = 0;
    setFetch(async (url, init) => {
      requests++;
      return demoFetch(url, init);
    });
    const first = await fetchPrices(['coingecko:ethereum', 'coingecko:bitcoin']);
    assert.equal(first.failed, false);
    assert.equal(first.prices.get('coingecko:ethereum').price, 3200);
    assert.equal(typeof first.prices.get('coingecko:bitcoin').change24h, 'number');
    const before = requests;
    await fetchPrices(['coingecko:ethereum']);
    assert.equal(requests, before, 'second lookup is served from cache');
  });
  it('reports failure without throwing and falls back to the second host', async () => {
    setFetch(async () => new Response('x', { status: 500 }));
    const res = await fetchPrices(['coingecko:ethereum']);
    assert.equal(res.failed, true);
    assert.equal(res.prices.size, 0);
    clearPriceCache();
    setFetch(async (url, init) => (url.startsWith('https://coins.llama.fi') ? new Response('x', { status: 500 }) : demoFetch(url, init)));
    assert.equal((await fetchPrices(['coingecko:ethereum'])).prices.get('coingecko:ethereum').price, 3200);
  });
  it('loads a price chart', async () => {
    setFetch(demoFetch);
    const chart = await fetchPriceChart('coingecko:ethereum', 7);
    assert.equal(chart.length, 7);
    assert.ok(chart.every((p) => p.price > 0 && p.t > 0));
  });
});

describe('full portfolio (demo network)', () => {
  it('loads every network, prices it and totals it', async () => {
    setFetch(demoFetch);
    const snap = await loadPortfolio({ wallets: DEMO_WALLETS, customTokens: [] });
    assert.equal(snap.chains.length, 7 + 3);
    assert.ok(snap.chains.every((c) => c.ok), JSON.stringify(snap.chains.filter((c) => !c.ok)));
    assert.equal(snap.pricesIncomplete, false);

    const find = (chainId, symbol, kind) => snap.holdings.find((h) => h.chainId === chainId && h.symbol === symbol && (!kind || h.kind === kind));
    assert.equal(find('ethereum', 'ETH').value, 2.5 * 3200);
    assert.equal(find('bitcoin', 'BTC').amount, 0.4215);
    assert.equal(find('solana', 'SOL', 'native').amount, 24);
    assert.equal(find('solana', 'SOL', 'staked').amount, 40);
    assert.equal(find('solana', 'JitoSOL').kind, 'staked');
    assert.equal(find('tron', 'TRX', 'native').amount, 15000);
    assert.equal(find('tron', 'TRX', 'staked').amount, 5000);
    assert.equal(find('tron', 'USDT').amount, 2200);
    assert.equal(find('avalanche', 'sAVAX').kind, 'staked');

    const sum = snap.holdings.reduce((s, h) => s + (h.value ?? 0), 0);
    assert.ok(Math.abs(snap.totalUsd - sum) < 1e-6);
    assert.ok(snap.totalUsd > 100_000 && snap.totalUsd < 200_000, `total ${snap.totalUsd}`);
    for (let i = 1; i < snap.holdings.length; i++) assert.ok((snap.holdings[i - 1].value ?? -1) >= (snap.holdings[i].value ?? -1), 'sorted by value');
  });

  it('isolates failures to one network and still totals the rest', async () => {
    setFetch(async (url, init) => (url.includes('base-rpc') || url.includes('mainnet.base.org') ? new Response('x', { status: 500 }) : demoFetch(url, init)));
    const snap = await loadPortfolio({ wallets: [DEMO_WALLETS[0]], customTokens: [] });
    const base = snap.chains.find((c) => c.chainId === 'base');
    assert.equal(base.ok, false);
    assert.match(base.error, /Could not read balance/);
    assert.ok(snap.chains.filter((c) => c.ok).length === 6);
    assert.ok(snap.totalUsd > 0);
  });

  it('respects enabled chains and custom tokens', async () => {
    setFetch(demoFetch);
    const snap = await loadPortfolio({ wallets: [DEMO_WALLETS[0]], customTokens: [], enabledChains: ['ethereum', 'base'] });
    assert.deepEqual(snap.chains.map((c) => c.chainId).sort(), ['base', 'ethereum']);
  });

  it('warns, but does not fail, when Solana native staking is refused', async () => {
    setFetch(async (url, init) => {
      if (init?.method === 'POST' && JSON.parse(init.body).method === 'getProgramAccounts') {
        return Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32010, message: 'scan aborted' } });
      }
      return demoFetch(url, init);
    });
    const snap = await loadPortfolio({ wallets: [DEMO_WALLETS[1]], customTokens: [] });
    const sol = snap.chains[0];
    assert.equal(sol.ok, true);
    assert.equal(sol.warnings.length, 1);
    assert.ok(!sol.holdings.some((h) => h.kind === 'staked' && h.symbol === 'SOL'));
    assert.ok(sol.holdings.some((h) => h.symbol === 'JitoSOL'));
  });

  it('keeps balances when prices are unavailable and flags it', async () => {
    setFetch(async (url, init) => (url.includes('llama.fi') ? new Response('x', { status: 500 }) : demoFetch(url, init)));
    const snap = await loadPortfolio({ wallets: [DEMO_WALLETS[2]], customTokens: [] });
    assert.equal(snap.pricesIncomplete, true);
    assert.equal(snap.holdings[0].value, null);
    assert.equal(snap.totalUsd, 0);
  });

  it('merges, allocates and computes 24h change', async () => {
    setFetch(demoFetch);
    const snap = await loadPortfolio({ wallets: DEMO_WALLETS, customTokens: [] });
    const merged = mergeHoldings([...snap.holdings, ...snap.holdings]);
    assert.equal(merged.length, snap.holdings.length);
    assert.ok(Math.abs(merged.reduce((s, h) => s + (h.value ?? 0), 0) - snap.totalUsd * 2) < 1e-6);
    const byChain = allocationByChain(snap.holdings);
    assert.ok(Math.abs(byChain.reduce((s, a) => s + a.share, 0) - 1) < 1e-9);
    const byAsset = allocationByAsset(snap.holdings);
    assert.ok(byAsset.length > 5);
    const change = portfolioChange24h(snap.holdings);
    assert.ok(change !== null && change > -10 && change < 10);
    assert.equal(portfolioChange24h([]), null);
  });
});

describe('history (demo network)', () => {
  it('merges history across networks, newest first', async () => {
    setFetch(demoFetch);
    const evm = await fetchWalletHistory(DEMO_WALLETS[0], ['ethereum', 'bsc']);
    assert.ok(evm.items.length >= 3);
    assert.deepEqual(evm.unavailable, ['bsc'], 'BNB Chain has no key-less history source: it is reported, not hidden');
    for (let i = 1; i < evm.items.length; i++) assert.ok((evm.items[i - 1].timestamp ?? 0) >= (evm.items[i].timestamp ?? 0));
    const received = evm.items.find((i) => i.amountText.includes('USDC'));
    assert.equal(received.direction, 'in');
    assert.equal(received.amountText, '+250 USDC');
    const sent = evm.items.find((i) => i.amountText.includes('ETH'));
    assert.equal(sent.amountText, '-0.5 ETH');
    assert.ok(evm.items.some((i) => i.title === 'Contract: swapExactTokensForTokens'));

    const btc = await fetchWalletHistory(DEMO_WALLETS[2], ['bitcoin']);
    assert.equal(btc.items[0].amountText, '+0.12 BTC');
    assert.equal(btc.items[1].amountText, '-0.3 BTC');

    const trx = await fetchWalletHistory(DEMO_WALLETS[3], ['tron']);
    assert.equal(trx.items[0].amountText, '+150 USDT');

    const sol = await fetchWalletHistory(DEMO_WALLETS[1], ['solana']);
    assert.equal(sol.items.length, 2);
  });
  it('retries when a free explorer says "too many requests", then succeeds', async () => {
    setRetryDelay(0);
    let calls = 0;
    setFetch(async () => (++calls < 3 ? new Response('slow down', { status: 429 }) : Response.json({ ok: true })));
    assert.deepEqual(await fetchJsonRetry('https://example.org/x'), { ok: true });
    assert.equal(calls, 3);
  });
  it('gives up after the retries and never retries real errors', async () => {
    setRetryDelay(0);
    let calls = 0;
    setFetch(async () => (calls++, new Response('x', { status: 429 })));
    await assert.rejects(() => fetchJsonRetry('https://example.org/x'), /HTTP 429/);
    assert.equal(calls, 3);
    calls = 0;
    setFetch(async () => (calls++, new Response('x', { status: 404 })));
    await assert.rejects(() => fetchJsonRetry('https://example.org/x'), /HTTP 404/);
    assert.equal(calls, 1);
  });
  it('reports a failing network as unavailable', async () => {
    setFetch(async () => new Response('x', { status: 500 }));
    const res = await fetchWalletHistory(DEMO_WALLETS[2], ['bitcoin']);
    assert.equal(res.items.length, 0);
    assert.deepEqual(res.unavailable, ['bitcoin']);
  });
});
