// Market data that does not depend on a wallet: a coin catalog for the watchlist and alerts, and current network fees.

import { getChain } from './chains.js';
import { fetchJson, mapLimit, rpcCall } from './http.js';
import { hexToBigInt } from './format.js';
import { fetchPrices, type PriceInfo } from './prices.js';

export interface CoinDef {
  /** CoinGecko id, also the key used for prices ("coingecko:<id>"). */
  id: string;
  symbol: string;
  name: string;
}

/** Well-known coins offered in the watchlist and in price alerts. Prices come from DefiLlama. */
export const COINS: CoinDef[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { id: 'solana', symbol: 'SOL', name: 'Solana' },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP' },
  { id: 'cardano', symbol: 'ADA', name: 'Cardano' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  { id: 'tron', symbol: 'TRX', name: 'TRON' },
  { id: 'the-open-network', symbol: 'TON', name: 'Toncoin' },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche' },
  { id: 'chainlink', symbol: 'LINK', name: 'Chainlink' },
  { id: 'polkadot', symbol: 'DOT', name: 'Polkadot' },
  { id: 'litecoin', symbol: 'LTC', name: 'Litecoin' },
  { id: 'bitcoin-cash', symbol: 'BCH', name: 'Bitcoin Cash' },
  { id: 'stellar', symbol: 'XLM', name: 'Stellar' },
  { id: 'sui', symbol: 'SUI', name: 'Sui' },
  { id: 'near', symbol: 'NEAR', name: 'NEAR Protocol' },
  { id: 'aptos', symbol: 'APT', name: 'Aptos' },
  { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos' },
  { id: 'uniswap', symbol: 'UNI', name: 'Uniswap' },
  { id: 'aave', symbol: 'AAVE', name: 'Aave' },
  { id: 'arbitrum', symbol: 'ARB', name: 'Arbitrum' },
  { id: 'optimism', symbol: 'OP', name: 'Optimism' },
  { id: 'polygon-ecosystem-token', symbol: 'POL', name: 'Polygon' },
  { id: 'monero', symbol: 'XMR', name: 'Monero' },
  { id: 'internet-computer', symbol: 'ICP', name: 'Internet Computer' },
  { id: 'hedera-hashgraph', symbol: 'HBAR', name: 'Hedera' },
  { id: 'shiba-inu', symbol: 'SHIB', name: 'Shiba Inu' },
  { id: 'pepe', symbol: 'PEPE', name: 'Pepe' },
  { id: 'lido-dao', symbol: 'LDO', name: 'Lido DAO' },
  { id: 'tether', symbol: 'USDT', name: 'Tether' },
  { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin' },
  { id: 'dai', symbol: 'DAI', name: 'Dai' },
  { id: 'wrapped-bitcoin', symbol: 'WBTC', name: 'Wrapped Bitcoin' },
  { id: 'ethereum-classic', symbol: 'ETC', name: 'Ethereum Classic' },
  { id: 'cronos', symbol: 'CRO', name: 'Cronos' },
  { id: 'filecoin', symbol: 'FIL', name: 'Filecoin' },
  { id: 'kaspa', symbol: 'KAS', name: 'Kaspa' },
  { id: 'injective-protocol', symbol: 'INJ', name: 'Injective' },
  { id: 'render-token', symbol: 'RENDER', name: 'Render' },
  { id: 'the-graph', symbol: 'GRT', name: 'The Graph' },
  { id: 'maker', symbol: 'MKR', name: 'Maker' },
  { id: 'curve-dao-token', symbol: 'CRV', name: 'Curve DAO' },
  { id: 'pancakeswap-token', symbol: 'CAKE', name: 'PancakeSwap' },
  { id: 'sushi', symbol: 'SUSHI', name: 'SushiSwap' },
  { id: '1inch', symbol: '1INCH', name: '1inch' },
  { id: 'compound-governance-token', symbol: 'COMP', name: 'Compound' },
  { id: 'algorand', symbol: 'ALGO', name: 'Algorand' },
  { id: 'vechain', symbol: 'VET', name: 'VeChain' },
  { id: 'eos', symbol: 'EOS', name: 'EOS' },
  { id: 'tezos', symbol: 'XTZ', name: 'Tezos' },
  { id: 'flow', symbol: 'FLOW', name: 'Flow' },
  { id: 'decentraland', symbol: 'MANA', name: 'Decentraland' },
  { id: 'the-sandbox', symbol: 'SAND', name: 'The Sandbox' },
  { id: 'apecoin', symbol: 'APE', name: 'ApeCoin' },
  { id: 'gala', symbol: 'GALA', name: 'Gala' },
  { id: 'bonk', symbol: 'BONK', name: 'Bonk' },
  { id: 'dogwifcoin', symbol: 'WIF', name: 'dogwifhat' },
  { id: 'floki', symbol: 'FLOKI', name: 'FLOKI' },
  { id: 'jupiter-exchange-solana', symbol: 'JUP', name: 'Jupiter' },
  { id: 'raydium', symbol: 'RAY', name: 'Raydium' },
  { id: 'celestia', symbol: 'TIA', name: 'Celestia' },
  { id: 'sei-network', symbol: 'SEI', name: 'Sei' },
  { id: 'mantle', symbol: 'MNT', name: 'Mantle' },
  { id: 'thorchain', symbol: 'RUNE', name: 'THORChain' },
  { id: 'pendle', symbol: 'PENDLE', name: 'Pendle' },
  { id: 'chiliz', symbol: 'CHZ', name: 'Chiliz' },
  { id: 'zcash', symbol: 'ZEC', name: 'Zcash' },
  { id: 'dash', symbol: 'DASH', name: 'Dash' },
  { id: 'neo', symbol: 'NEO', name: 'Neo' },
  { id: 'iota', symbol: 'IOTA', name: 'IOTA' },
  { id: 'kava', symbol: 'KAVA', name: 'Kava' },
  { id: 'mina-protocol', symbol: 'MINA', name: 'Mina' },
  { id: 'blockstack', symbol: 'STX', name: 'Stacks' },
  { id: 'gnosis', symbol: 'GNO', name: 'Gnosis' },
  { id: 'okb', symbol: 'OKB', name: 'OKB' },
  { id: 'leo-token', symbol: 'LEO', name: 'UNUS SED LEO' },
];

export const DEFAULT_WATCHLIST = ['bitcoin', 'ethereum', 'solana', 'binancecoin'];

export function coinById(id: string): CoinDef | undefined {
  return COINS.find((c) => c.id === id);
}

export function coinKey(id: string): string {
  return `coingecko:${id}`;
}

export async function fetchCoinPrices(ids: string[]): Promise<{ prices: Map<string, PriceInfo>; failed: boolean }> {
  const res = await fetchPrices(ids.map(coinKey));
  const prices = new Map<string, PriceInfo>();
  for (const id of ids) {
    const info = res.prices.get(coinKey(id));
    if (info) prices.set(id, info);
  }
  return { prices, failed: res.failed };
}

export interface GasInfo {
  chainId: string;
  /** Current gas price in gwei, or null when the node did not answer. */
  gwei: number | null;
  /** Rough cost in US dollars of a plain coin transfer (21,000 gas). */
  transferUsd: number | null;
}

const GAS_CHAINS = ['ethereum', 'bsc', 'polygon', 'arbitrum', 'optimism', 'base', 'avalanche'];

export async function fetchGas(): Promise<GasInfo[]> {
  const chains = GAS_CHAINS.map(getChain);
  const gwei = await mapLimit(chains, 4, async (chain) => {
    try {
      const wei = hexToBigInt(await rpcCall<string>(chain.rpcUrls, 'eth_gasPrice', []));
      return wei > 0n ? Number(wei) / 1e9 : null;
    } catch {
      return null;
    }
  });
  let prices = new Map<string, PriceInfo>();
  try {
    prices = (await fetchPrices(chains.map((c) => c.nativePriceKey))).prices;
  } catch {
    /* fees are still useful without a dollar estimate */
  }
  return chains.map((chain, i) => {
    const g = gwei[i] ?? null;
    const price = prices.get(chain.nativePriceKey)?.price;
    return { chainId: chain.id, gwei: g, transferUsd: g !== null && price !== undefined ? ((g * 21_000) / 1e9) * price : null };
  });
}

export interface BitcoinFees {
  /** sat/vB for roughly the next block, half an hour and an hour. */
  fast: number;
  medium: number;
  slow: number;
}

export async function fetchBitcoinFees(): Promise<BitcoinFees | null> {
  try {
    const base = getChain('bitcoin').rpcUrls[0]!;
    const d = await fetchJson<{ fastestFee?: number; halfHourFee?: number; hourFee?: number }>(`${base}/v1/fees/recommended`);
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
    if (!ok(d.fastestFee) || !ok(d.halfHourFee) || !ok(d.hourFee)) return null;
    return { fast: d.fastestFee, medium: d.halfHourFee, slow: d.hourFee };
  } catch {
    return null;
  }
}
