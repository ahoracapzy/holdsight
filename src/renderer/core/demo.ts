// Demo Mode: a fake network that answers every request the data layer makes, with made-up numbers.
// It lets people explore the app without a wallet, and lets the test-suite exercise the real code paths offline.
// Nothing here is real market data.

import { CHAINS } from './chains.js';
import { namehash } from './keccak.js';
import type { FetchLike } from './http.js';
import { EVM_TOKENS } from './tokens.js';
import type { Wallet } from './types.js';

export const DEMO_EVM = '0xD3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0';
export const DEMO_SOLANA = 't45kYhVdVpTk5UxirScKYqs4rhuTFN6E1aDvb31x2km';
export const DEMO_BITCOIN = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
export const DEMO_TRON = 'TQiBwkXtUUNygicvHJVVDCDKyVFr2YNTey';

export const DEMO_WALLETS: Wallet[] = [
  { id: 'demo-evm', label: 'Demo · EVM', address: DEMO_EVM, kind: 'evm', addedAt: 0 },
  { id: 'demo-sol', label: 'Demo · Solana', address: DEMO_SOLANA, kind: 'solana', addedAt: 0 },
  { id: 'demo-btc', label: 'Demo · Bitcoin', address: DEMO_BITCOIN, kind: 'bitcoin', addedAt: 0 },
  { id: 'demo-trx', label: 'Demo · TRON', address: DEMO_TRON, kind: 'tron', addedAt: 0 },
];

// Native and token amounts per chain (symbol -> amount). Token symbols must exist in tokens.ts.
const NATIVE: Record<string, number> = {
  ethereum: 2.5,
  arbitrum: 0.8,
  base: 0.3,
  optimism: 0.5,
  polygon: 450,
  bsc: 3.2,
  avalanche: 12,
};
const TOKENS: Record<string, Record<string, number>> = {
  ethereum: { USDC: 3250, wstETH: 1.2, WBTC: 0.15, LINK: 120, AAVE: 4.5 },
  arbitrum: { USDC: 500, ARB: 1500, wstETH: 0.4 },
  base: { USDC: 1200, cbETH: 0.25 },
  polygon: { USDT: 800 },
  bsc: { CAKE: 250, USDT: 400 },
  avalanche: { sAVAX: 4 },
};

const PRICES: Record<string, number> = {
  'coingecko:ethereum': 3200,
  'coingecko:bitcoin': 98000,
  'coingecko:solana': 180,
  'coingecko:binancecoin': 620,
  'coingecko:polygon-ecosystem-token': 0.45,
  'coingecko:avalanche-2': 38,
  'coingecko:tron': 0.24,
  'coingecko:ripple': 2.4,
  'coingecko:cardano': 0.75,
  'coingecko:dogecoin': 0.2,
  'coingecko:chainlink': 18,
  'coingecko:litecoin': 105,
  'coingecko:sui': 3.6,
  'coingecko:uniswap': 9,
  'coingecko:aave': 280,
};
const DEMO_ENS = 'demo.eth';
const ENS_REGISTRY = '0x00000000000c2e074ec69a0dfb2997ba6c7d2e1e';
const DEMO_RESOLVER = '0x' + 'ab'.repeat(20);
const FX: Record<string, number> = { EUR: 0.92, GBP: 0.79, JPY: 150, CNY: 7.2, KRW: 1350, INR: 83, TRY: 33, BRL: 5.1, CAD: 1.36, AUD: 1.52, CHF: 0.88 };
const word = (hexAddress: string) => '0x' + hexAddress.replace(/^0x/, '').padStart(64, '0');
const SYMBOL_PRICE: Record<string, number> = {
  USDC: 1,
  USDT: 1,
  DAI: 1,
  wstETH: 3780,
  cbETH: 3400,
  WBTC: 98000,
  LINK: 15,
  AAVE: 210,
  ARB: 0.55,
  CAKE: 2.4,
  sAVAX: 44,
  JitoSOL: 202,
  JUP: 0.8,
};

const SOL_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL_JITO = 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn';
const SOL_JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const TRON_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function chainByRpc(url: string) {
  return CHAINS.find((c) => c.rpcUrls.some((r) => url.startsWith(r)));
}

function hex(n: bigint): string {
  return '0x' + n.toString(16);
}

function evmCall(chainId: string, method: string, params: unknown[]): unknown {
  if (method === 'eth_getBalance') {
    const chain = CHAINS.find((c) => c.id === chainId)!;
    const amount = NATIVE[chainId] ?? 0;
    return hex(BigInt(Math.round(amount * 1e6)) * 10n ** BigInt(chain.nativeDecimals - 6));
  }
  if (method === 'eth_gasPrice') return hex(BigInt(Math.round(chainId === 'ethereum' ? 12.5e9 : chainId === 'bsc' ? 1e9 : 0.1e9)));
  if (method === 'eth_call') {
    const call = params[0] as { to: string; data?: string };
    const to = String(call.to).toLowerCase();
    // ENS lookups (only "demo.eth" exists in demo mode)
    const data = String(call.data ?? '').toLowerCase();
    if (to === ENS_REGISTRY && data.startsWith('0x0178b8bf')) return data.endsWith(namehash(DEMO_ENS)) ? word(DEMO_RESOLVER) : word('0x0');
    if (to === DEMO_RESOLVER && data.startsWith('0x3b3b57de')) return data.endsWith(namehash(DEMO_ENS)) ? word(DEMO_EVM) : word('0x0');
    const token = (EVM_TOKENS[chainId] ?? []).find((t) => t.address.toLowerCase() === to);
    const amount = token ? (TOKENS[chainId]?.[token.symbol] ?? 0) : 0;
    const raw = token ? BigInt(Math.round(amount * 1e6)) * 10n ** BigInt(Math.max(0, token.decimals - 6)) : 0n;
    return '0x' + raw.toString(16).padStart(64, '0');
  }
  throw new Error(`demo: unsupported EVM method ${method}`);
}

function solanaCall(method: string, params: unknown[]): unknown {
  const owner = String(params[0]);
  const isDemo = owner === DEMO_SOLANA;
  switch (method) {
    case 'getBalance':
      return { value: isDemo ? 24_000_000_000 : 0 };
    case 'getTokenAccountsByOwner': {
      const program = (params[1] as { programId: string }).programId;
      if (!isDemo || program !== 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') return { value: [] };
      const acct = (mint: string, amount: string, decimals: number) => ({
        account: { data: { parsed: { info: { mint, tokenAmount: { amount, decimals } } } } },
      });
      return {
        value: [acct(SOL_USDC, '1800000000', 6), acct(SOL_JITO, '6400000000', 9), acct(SOL_JUP, '900000000', 6)],
      };
    }
    case 'getProgramAccounts': {
      // The owner is inside the memcmp filter here, not the first parameter.
      const filters = (params[1] as { filters?: { memcmp?: { bytes?: string } }[] }).filters ?? [];
      return filters.some((f) => f.memcmp?.bytes === DEMO_SOLANA)
        ? [{ account: { lamports: 40_002_282_880, data: { parsed: { info: { stake: { delegation: { stake: '40000000000' } } } } } } }]
        : [];
    }
    case 'getSignaturesForAddress':
      return isDemo
        ? [
            { signature: '5Demo1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111aa', blockTime: Math.floor(Date.now() / 1000) - 3600, err: null },
            { signature: '5Demo2222222222222222222222222222222222222222222222222222222222222222222222222222222222222222bb', blockTime: Math.floor(Date.now() / 1000) - 86400, err: null },
          ]
        : [];
    default:
      throw new Error(`demo: unsupported Solana method ${method}`);
  }
}

function handleRpc(url: string, body: unknown): unknown {
  const chain = chainByRpc(url);
  if (!chain) throw new Error(`demo: unknown RPC ${url}`);
  const run = (req: { id: number; method: string; params: unknown[] }) => ({
    jsonrpc: '2.0',
    id: req.id,
    result: chain.kind === 'solana' ? solanaCall(req.method, req.params) : evmCall(chain.id, req.method, req.params),
  });
  return Array.isArray(body) ? body.map(run) : run(body as { id: number; method: string; params: unknown[] });
}

function priceFor(key: string): number | undefined {
  if (key in PRICES) return PRICES[key];
  const address = key.split(':')[1] ?? '';
  for (const [chainId, list] of Object.entries(EVM_TOKENS)) {
    const token = list.find((t) => t.address.toLowerCase() === address.toLowerCase());
    if (token && key.startsWith(CHAINS.find((c) => c.id === chainId)!.llamaChain! + ':')) return SYMBOL_PRICE[token.symbol] ?? 1;
  }
  if (address === SOL_USDC || address === TRON_USDT) return 1;
  if (address === SOL_JITO) return SYMBOL_PRICE.JitoSOL;
  if (address === SOL_JUP) return SYMBOL_PRICE.JUP;
  return undefined;
}

function changeFor(key: string): number {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Math.round((((h % 1000) / 1000) * 12 - 5) * 100) / 100; // -5% .. +7%
}

export const demoFetch: FetchLike = async (input, init) => {
  const url = new URL(input);
  const method = (init?.method ?? 'GET').toUpperCase();

  // --- JSON-RPC (EVM, Solana) ---
  if (method === 'POST') {
    const body = JSON.parse(String(init?.body ?? 'null'));
    return json(handleRpc(input, body));
  }

  // --- Prices ---
  if (url.hostname.endsWith('llama.fi')) {
    const parts = url.pathname.split('/').filter(Boolean);
    const kind = parts[0];
    const keys = decodeURIComponent(parts[parts.length - 1] ?? '').split(',');
    if (kind === 'prices') {
      const coins: Record<string, { price: number }> = {};
      for (const k of keys) {
        const p = priceFor(k);
        if (p !== undefined) coins[k] = { price: p };
      }
      return json({ coins });
    }
    if (kind === 'percentage') {
      const coins: Record<string, number> = {};
      for (const k of keys) coins[k] = changeFor(k);
      return json({ coins });
    }
    if (kind === 'chart') {
      const key = keys[0]!;
      const base = priceFor(key) ?? 1;
      const days = Number(url.searchParams.get('span') ?? 30);
      const now = Math.floor(Date.now() / 1000);
      const prices = Array.from({ length: days }, (_, i) => ({
        timestamp: now - (days - 1 - i) * 86400,
        price: base * (1 + Math.sin(i / 3) * 0.04 + (i - days / 2) * 0.0015),
      }));
      return json({ coins: { [key]: { prices } } });
    }
  }

  // --- Routescan (key-less Etherscan-compatible explorer API) ---
  if (url.hostname === 'api.routescan.io') {
    const chain = Number(/evm\/(\d+)\/etherscan/.exec(url.pathname)?.[1]);
    if (![1, 10, 42161, 43114, 5000, 81457].includes(chain)) return json({ status: '0', message: 'NOTOK', result: 'Invalid chain id' });
    const me = (url.searchParams.get('address') ?? '').toLowerCase();
    const now = Math.floor(Date.now() / 1000);
    const hash = (n: string) => '0x' + n.repeat(32);
    const other = (n: string) => '0x' + n.repeat(20);
    const action = url.searchParams.get('action');
    if (action === 'txlist') {
      return json({
        status: '1',
        message: 'OK',
        result: [
          { hash: hash('a1'), timeStamp: String(now - 3600), from: other('11'), to: me, value: '1500000000000000000', isError: '0', functionName: '' },
          { hash: hash('a2'), timeStamp: String(now - 7200), from: other('22'), to: me, value: '1', isError: '0', functionName: '' },
        ],
      });
    }
    if (action === 'tokentx') {
      return json({
        status: '1',
        message: 'OK',
        result: [
          { hash: hash('b1'), timeStamp: String(now - 5400), from: me, to: other('33'), value: '25000000', tokenSymbol: 'USDC', tokenDecimal: '6', contractAddress: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e' },
          { hash: hash('b2'), timeStamp: String(now - 9000), from: other('44'), to: me, value: '1000000000000000000000000000000000', tokenSymbol: 'CLAIM-REWARD.COM', tokenDecimal: '18', contractAddress: other('55') },
        ],
      });
    }
    return json({ status: '0', message: 'NOTOK', result: 'Unsupported action' });
  }

  // --- Exchange rates ---
  if (url.hostname.startsWith('api.frankfurter.')) {
    const sym = (url.searchParams.get('symbols') ?? url.searchParams.get('to') ?? '').toUpperCase();
    return FX[sym] ? json({ base: 'USD', rates: { [sym]: FX[sym] } }) : json({ message: 'not found' }, 404);
  }

  // --- Bitcoin (Esplora) ---
  if (url.hostname === 'mempool.space' || url.hostname === 'blockstream.info') {
    if (url.pathname.endsWith('/fees/recommended')) return json({ fastestFee: 12, halfHourFee: 9, hourFee: 6, economyFee: 3, minimumFee: 1 });
    if (url.pathname.endsWith('/txs')) {
      const now = Math.floor(Date.now() / 1000);
      return json([
        { txid: 'a'.repeat(64), status: { confirmed: true, block_time: now - 7200 }, vin: [{ prevout: { scriptpubkey_address: 'someone', value: 50_000_000 } }], vout: [{ scriptpubkey_address: DEMO_BITCOIN, value: 12_000_000 }] },
        { txid: 'b'.repeat(64), status: { confirmed: true, block_time: now - 172800 }, vin: [{ prevout: { scriptpubkey_address: DEMO_BITCOIN, value: 30_000_000 } }], vout: [{ scriptpubkey_address: 'someone-else', value: 29_990_000 }] },
      ]);
    }
    return json({
      chain_stats: { funded_txo_sum: 100_000_000, spent_txo_sum: 57_850_000 },
      mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 },
    });
  }

  // --- TRON ---
  if (url.hostname === 'api.trongrid.io') {
    if (url.pathname.endsWith('/transactions/trc20')) {
      return json({
        data: [{ transaction_id: 'c'.repeat(64), block_timestamp: Date.now() - 5_400_000, from: 'TSomeoneElse', to: DEMO_TRON, value: '150000000', token_info: { symbol: 'USDT', decimals: 6 } }],
      });
    }
    if (url.pathname.endsWith('/transactions')) return json({ data: [] });
    return json({
      data: [
        {
          balance: 15_000_000_000,
          frozenV2: [{ amount: 5_000_000_000 }, { type: 'ENERGY', amount: 0 }],
          trc20: [{ [TRON_USDT]: '2200000000' }],
        },
      ],
      success: true,
    });
  }

  // --- Blockscout (EVM history) ---
  if (url.hostname.endsWith('blockscout.com')) {
    const now = Date.now();
    if (url.pathname.endsWith('/token-transfers')) {
      return json({
        items: [
          { transaction_hash: '0x' + '1'.repeat(64), timestamp: new Date(now - 3_600_000).toISOString(), from: { hash: '0xaaaa' }, to: { hash: DEMO_EVM }, token: { symbol: 'USDC', decimals: '6' }, total: { value: '250000000', decimals: '6' } },
        ],
      });
    }
    return json({
      items: [
        { hash: '0x' + '2'.repeat(64), timestamp: new Date(now - 86_400_000).toISOString(), from: { hash: DEMO_EVM }, to: { hash: '0xbbbb' }, value: '500000000000000000', status: 'ok', method: null },
        { hash: '0x' + '3'.repeat(64), timestamp: new Date(now - 172_800_000).toISOString(), from: { hash: DEMO_EVM }, to: { hash: '0xcccc' }, value: '0', status: 'ok', method: 'swapExactTokensForTokens' },
      ],
    });
  }

  return json({ error: 'demo: unknown endpoint ' + input }, 404);
};
