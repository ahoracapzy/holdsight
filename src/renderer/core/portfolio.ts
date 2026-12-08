// Orchestrates everything: fetch balances for every wallet on every network, then price them in one pass.

import { fetchBitcoinHoldings } from './bitcoin.js';
import { fetchDogecoinHoldings } from './dogecoin.js';
import { fetchXrpHoldings } from './xrp.js';
import { chainsForKind, getChain, MANUAL_CHAIN_ID } from './chains.js';
import { fetchEvmHoldings } from './evm.js';
import { mapLimit } from './http.js';
import { fetchPrices } from './prices.js';
import { fetchSolanaHoldings } from './solana.js';
import { fetchTronHoldings } from './tron.js';
import type { ChainInfo, ChainResult, CustomToken, Holding, PortfolioSnapshot, Wallet } from './types.js';

export interface PortfolioInput {
  wallets: Wallet[];
  customTokens: CustomToken[];
  /** Chain ids to query. Defaults to every network that is on by default (the extra networks start switched off). */
  enabledChains?: string[];
}

async function loadOne(wallet: Wallet, chain: ChainInfo, custom: CustomToken[]): Promise<ChainResult> {
  const base = { walletId: wallet.id, chainId: chain.id };
  try {
    let holdings: Holding[];
    let warnings: string[] = [];
    switch (chain.kind) {
      case 'evm':
        holdings = await fetchEvmHoldings(wallet.id, chain, wallet.address, custom);
        break;
      case 'solana': {
        const res = await fetchSolanaHoldings(wallet.id, chain, wallet.address);
        holdings = res.holdings;
        warnings = res.warnings;
        break;
      }
      case 'bitcoin':
      case 'litecoin':
        holdings = await fetchBitcoinHoldings(wallet.id, chain, wallet.address);
        break;
      case 'dogecoin':
        holdings = await fetchDogecoinHoldings(wallet.id, chain, wallet.address);
        break;
      case 'xrp':
        holdings = await fetchXrpHoldings(wallet.id, chain, wallet.address);
        break;
      case 'tron':
        holdings = await fetchTronHoldings(wallet.id, chain, wallet.address);
        break;
    }
    return { ...base, ok: true, warnings, holdings };
  } catch (err) {
    return { ...base, ok: false, error: err instanceof Error ? err.message : String(err), warnings: [], holdings: [] };
  }
}

export async function loadPortfolio(input: PortfolioInput): Promise<PortfolioSnapshot> {
  const enabled = new Set(input.enabledChains ?? chainsForKindAll());
  const jobs: { wallet: Wallet; chain: ChainInfo }[] = [];
  for (const wallet of input.wallets) {
    for (const chain of chainsForKind(wallet.kind)) {
      if (enabled.has(chain.id)) jobs.push({ wallet, chain });
    }
  }

  const chains = await mapLimit(jobs, 4, ({ wallet, chain }) => loadOne(wallet, chain, input.customTokens));
  const holdings = chains.flatMap((c) => c.holdings);

  const keys = holdings.map((h) => h.priceKey).filter((k): k is string => k !== null);
  const { prices, failed } = await fetchPrices(keys);
  let total = 0;
  for (const h of holdings) {
    const info = h.priceKey ? prices.get(h.priceKey) : undefined;
    if (info) {
      h.price = info.price;
      h.change24h = info.change24h;
      h.value = h.amount * info.price;
      total += h.value;
    }
  }
  holdings.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));

  return { fetchedAt: Date.now(), totalUsd: total, holdings, chains, pricesIncomplete: failed };
}

function chainsForKindAll(): string[] {
  return (['evm', 'solana', 'bitcoin', 'tron', 'litecoin', 'dogecoin', 'xrp'] as const).flatMap((k) => chainsForKind(k).filter((c) => !c.defaultOff).map((c) => c.id));
}

/** Combine the same asset held in several wallets or places into one row. */
export function mergeHoldings(holdings: Holding[]): Holding[] {
  const map = new Map<string, Holding>();
  for (const h of holdings) {
    const key = `${h.chainId}|${h.kind}|${h.address ?? (h.chainId === MANUAL_CHAIN_ID ? (h.priceKey ?? h.symbol) : 'native')}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...h });
    } else {
      prev.amount += h.amount;
      prev.value = prev.value === null && h.value === null ? null : (prev.value ?? 0) + (h.value ?? 0);
    }
  }
  return [...map.values()].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
}

export interface Allocation {
  key: string;
  label: string;
  value: number;
  share: number;
  color?: string;
}

/** Value per network, largest first. */
export function allocationByChain(holdings: Holding[]): Allocation[] {
  const totals = new Map<string, number>();
  for (const h of holdings) totals.set(h.chainId, (totals.get(h.chainId) ?? 0) + (h.value ?? 0));
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  return [...totals.entries()]
    .filter(([, v]) => v > 0)
    .map(([id, value]) => ({ key: id, label: getChain(id).name, value, share: sum > 0 ? value / sum : 0, color: getChain(id).color }))
    .sort((a, b) => b.value - a.value);
}

/** Value per asset symbol, largest first. */
export function allocationByAsset(holdings: Holding[]): Allocation[] {
  const totals = new Map<string, number>();
  for (const h of holdings) totals.set(h.symbol, (totals.get(h.symbol) ?? 0) + (h.value ?? 0));
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  return [...totals.entries()]
    .filter(([, v]) => v > 0)
    .map(([symbol, value]) => ({ key: symbol, label: symbol, value, share: sum > 0 ? value / sum : 0 }))
    .sort((a, b) => b.value - a.value);
}

/** Weighted 24h change of the priced part of the portfolio, in percent. */
export function portfolioChange24h(holdings: Holding[]): number | null {
  let now = 0;
  let before = 0;
  for (const h of holdings) {
    if (h.value === null || h.change24h === null) continue;
    now += h.value;
    before += h.value / (1 + h.change24h / 100);
  }
  if (before <= 0) return null;
  return ((now - before) / before) * 100;
}
