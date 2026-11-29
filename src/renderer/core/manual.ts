// Holdings the user types in by hand: coins on an exchange, on a hardware wallet that is not tracked, and so on.
// They are priced like everything else but never touch the network except for the price lookup.

import { MANUAL_CHAIN_ID } from './chains.js';
import { coinById, coinKey, fetchCoinPrices } from './market.js';
import type { Holding, PortfolioSnapshot } from './types.js';

export const MANUAL_WALLET_ID = 'manual';
export const MAX_MANUAL = 200;
export const MAX_AMOUNT = 1e15;

export interface ManualHolding {
  id: string;
  /** CoinGecko id from the app's coin catalog. */
  coinId: string;
  amount: number;
  /** Where the coins are, for example "Binance" or "Ledger". Free text. */
  place: string;
  addedAt: number;
}

export function isManualHolding(x: unknown): x is ManualHolding {
  const m = x as ManualHolding;
  return (
    !!m &&
    typeof m.id === 'string' &&
    m.id.length > 0 &&
    m.id.length <= 60 &&
    typeof m.coinId === 'string' &&
    !!coinById(m.coinId) &&
    typeof m.amount === 'number' &&
    Number.isFinite(m.amount) &&
    m.amount > 0 &&
    m.amount <= MAX_AMOUNT
  );
}

/** Clean untrusted data (from disk or an import file). */
export function sanitizeManual(raw: unknown): ManualHolding[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ManualHolding[] = [];
  for (const m of raw) {
    if (!isManualHolding(m) || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push({
      id: m.id,
      coinId: m.coinId,
      amount: m.amount,
      place: typeof m.place === 'string' ? m.place.trim().slice(0, 40) : '',
      addedAt: typeof m.addedAt === 'number' && Number.isFinite(m.addedAt) ? m.addedAt : 0,
    });
    if (out.length >= MAX_MANUAL) break;
  }
  return out;
}

/** Turn manual entries into priced holdings. A failed price lookup leaves the value empty (and flags the snapshot). */
export async function manualToHoldings(list: ManualHolding[]): Promise<{ holdings: Holding[]; failed: boolean }> {
  if (list.length === 0) return { holdings: [], failed: false };
  const { prices, failed } = await fetchCoinPrices([...new Set(list.map((m) => m.coinId))]);
  const holdings: Holding[] = [];
  for (const m of list) {
    const coin = coinById(m.coinId);
    if (!coin) continue;
    const info = prices.get(m.coinId);
    holdings.push({
      walletId: MANUAL_WALLET_ID,
      chainId: MANUAL_CHAIN_ID,
      kind: 'native',
      symbol: coin.symbol,
      name: coin.name,
      address: null,
      decimals: 8,
      amount: m.amount,
      priceKey: coinKey(m.coinId),
      price: info ? info.price : null,
      change24h: info ? info.change24h : null,
      value: info ? m.amount * info.price : null,
      ...(m.place ? { note: m.place } : {}),
    });
  }
  return { holdings, failed };
}

/** Add manual holdings to a snapshot that holds the wallets' balances. */
export async function withManual(snapshot: PortfolioSnapshot, list: ManualHolding[]): Promise<PortfolioSnapshot> {
  if (list.length === 0) return snapshot;
  const { holdings, failed } = await manualToHoldings(list);
  const all = [...snapshot.holdings, ...holdings].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const added = holdings.reduce((s, x) => s + (x.value ?? 0), 0);
  return { ...snapshot, holdings: all, totalUsd: snapshot.totalUsd + added, pricesIncomplete: snapshot.pricesIncomplete || failed };
}

export function emptySnapshot(): PortfolioSnapshot {
  return { fetchedAt: Date.now(), totalUsd: 0, holdings: [], chains: [], pricesIncomplete: false };
}
