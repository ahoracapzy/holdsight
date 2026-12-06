// "Data health": which parts of the portfolio were loaded, which were not, and how fresh the prices are.

import { MANUAL_CHAIN_ID } from './chains.js';
import type { PortfolioSnapshot } from './types.js';

export interface HealthRow {
  walletId: string;
  chainId: string;
  ok: boolean;
  error: string | null;
  warnings: number;
}

export interface DataHealth {
  /** One row per wallet and network that was asked in the last refresh. Empty when the numbers come from the saved copy of the last session. */
  rows: HealthRow[];
  failed: number;
  unpriced: { symbol: string; chainId: string }[];
  ageMs: number;
  /** Everything in the portfolio was typed in by hand, so there are no networks to check. */
  manualOnly: boolean;
  level: 'good' | 'warn' | 'bad' | 'unknown';
}

export const STALE_AFTER_MS = 30 * 60_000;

export function dataHealth(snap: PortfolioSnapshot, now = Date.now()): DataHealth {
  const rows: HealthRow[] = snap.chains.map((c) => ({ walletId: c.walletId, chainId: c.chainId, ok: c.ok, error: c.ok ? null : (c.error ?? 'error').slice(0, 160), warnings: c.warnings.length }));
  const failed = rows.filter((r) => !r.ok).length;
  const unpriced = snap.holdings.filter((h) => h.amount > 0 && h.price === null).map((h) => ({ symbol: h.symbol, chainId: h.chainId }));
  const ageMs = Math.max(0, now - snap.fetchedAt);
  const manualOnly = rows.length === 0 && snap.holdings.length > 0 && snap.holdings.every((h) => h.chainId === MANUAL_CHAIN_ID);
  let level: DataHealth['level'];
  if (rows.length === 0 && !manualOnly) level = 'unknown';
  else if (rows.length > 0 && failed === rows.length) level = 'bad';
  else if (failed > 0 || snap.pricesIncomplete || unpriced.length > 0 || ageMs > STALE_AFTER_MS) level = 'warn';
  else level = 'good';
  return { rows, failed, unpriced, ageMs, manualOnly, level };
}
