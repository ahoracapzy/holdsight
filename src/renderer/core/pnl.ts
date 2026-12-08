// Profit and loss against the average price the user paid. Stored locally, per priced asset, in the currency the user paid in
// (US dollars unless another one was chosen).

import { isCurrency } from './fx.js';
import type { Holding } from './types.js';

export interface CostBasisEntry {
  /** Average price paid per unit, in `currency`. */
  price: number;
  /** Symbol at the time it was entered, for display only. */
  symbol: string;
  /** The currency the price is in. Missing means US dollars (everything saved before 1.4.0). */
  currency?: string;
}

/** How many units of a currency one US dollar buys, or null when it is not known (yet). */
export type RateOf = (code: string) => number | null;
/** Keyed by the asset's price key (e.g. "coingecko:ethereum"), so the same coin on several networks shares one entry. */
export type CostBasis = Record<string, CostBasisEntry>;

export const MAX_BASIS = 500;

export function sanitizeCostBasis(raw: unknown): CostBasis {
  const out: CostBasis = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_BASIS) break;
    const e = v as CostBasisEntry;
    if (key.length === 0 || key.length > 120 || !e || typeof e.price !== 'number' || !Number.isFinite(e.price) || e.price <= 0 || e.price > 1e12) continue;
    out[key] = { price: e.price, symbol: typeof e.symbol === 'string' ? e.symbol.slice(0, 20) : '', ...(typeof e.currency === 'string' && e.currency !== 'USD' && isCurrency(e.currency) ? { currency: e.currency } : {}) };
  }
  return out;
}

export interface Pnl {
  /** Cost, value and profit are in `currency` (the one the buy price was entered in). */
  cost: number;
  value: number;
  pnl: number;
  /** Percent of the cost, measured in `currency`. */
  pct: number;
  currency: string;
  /** The same numbers in US dollars at today's rate, for totals, sorting and the CSV file. */
  costUsd: number;
  valueUsd: number;
  pnlUsd: number;
  /** Average buy price per unit in US dollars at today's rate. */
  buyUsd: number;
}

function make(cost: number, value: number, currency = 'USD', rate = 1, unitPrice = 0): Pnl {
  return { cost, value, pnl: value - cost, pct: cost > 0 ? ((value - cost) / cost) * 100 : 0, currency, costUsd: cost / rate, valueUsd: value / rate, pnlUsd: (value - cost) / rate, buyUsd: unitPrice / rate };
}

/**
 * Profit or loss of one holding, or null when there is no buy price, no current value, or the buy price is in a currency whose
 * rate is not known yet. The result is measured in the currency of the buy price: someone who paid in Turkish lira sees lira.
 */
export function holdingPnl(h: Holding, basis: CostBasis, rateOf?: RateOf): Pnl | null {
  if (!h.priceKey || h.value === null) return null;
  const entry = basis[h.priceKey];
  if (!entry) return null;
  const currency = entry.currency ?? 'USD';
  const rate = currency === 'USD' ? 1 : (rateOf?.(currency) ?? null);
  if (rate === null || !(rate > 0)) return null;
  return make(h.amount * entry.price, h.value * rate, currency, rate, entry.price);
}

export interface PnlTotal extends Pnl {
  /** How many holdings are included. */
  count: number;
  /** Share of the portfolio's priced value that has a buy price (0..1). */
  coverage: number;
}

/** Total over every holding that has a buy price. Null when none has one. */
export function totalPnl(holdings: Holding[], basis: CostBasis, rateOf?: RateOf): PnlTotal | null {
  let cost = 0;
  let value = 0;
  let count = 0;
  let all = 0;
  for (const h of holdings) {
    if (h.value !== null) all += h.value;
    const p = holdingPnl(h, basis, rateOf);
    if (!p) continue;
    cost += p.costUsd;
    value += p.valueUsd;
    count++;
  }
  if (count === 0) return null;
  return { ...make(cost, value), count, coverage: all > 0 ? value / all : 0 };
}
