// Profit and loss against the average price the user paid. Stored locally, in US dollars, per priced asset.

import type { Holding } from './types.js';

export interface CostBasisEntry {
  /** Average price paid per unit, in US dollars. */
  price: number;
  /** Symbol at the time it was entered, for display only. */
  symbol: string;
}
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
    out[key] = { price: e.price, symbol: typeof e.symbol === 'string' ? e.symbol.slice(0, 20) : '' };
  }
  return out;
}

export interface Pnl {
  cost: number;
  value: number;
  pnl: number;
  /** Percent of the cost. */
  pct: number;
}

function make(cost: number, value: number): Pnl {
  return { cost, value, pnl: value - cost, pct: cost > 0 ? ((value - cost) / cost) * 100 : 0 };
}

/** Profit or loss of one holding, or null when there is no buy price or no current value. */
export function holdingPnl(h: Holding, basis: CostBasis): Pnl | null {
  if (!h.priceKey || h.value === null) return null;
  const entry = basis[h.priceKey];
  if (!entry) return null;
  return make(h.amount * entry.price, h.value);
}

export interface PnlTotal extends Pnl {
  /** How many holdings are included. */
  count: number;
  /** Share of the portfolio's priced value that has a buy price (0..1). */
  coverage: number;
}

/** Total over every holding that has a buy price. Null when none has one. */
export function totalPnl(holdings: Holding[], basis: CostBasis): PnlTotal | null {
  let cost = 0;
  let value = 0;
  let count = 0;
  let all = 0;
  for (const h of holdings) {
    if (h.value !== null) all += h.value;
    const p = holdingPnl(h, basis);
    if (!p) continue;
    cost += p.cost;
    value += p.value;
    count++;
  }
  if (count === 0) return null;
  return { ...make(cost, value), count, coverage: all > 0 ? value / all : 0 };
}
