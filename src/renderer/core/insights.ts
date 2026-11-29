// Short, factual observations about the portfolio. Plain arithmetic, no advice and no predictions.

import { MANUAL_CHAIN_ID } from './chains.js';
import type { Holding } from './types.js';

export type InsightId = 'concentration' | 'unpriced' | 'mover' | 'manual';
export interface Insight {
  id: InsightId;
  level: 'info' | 'warn';
  params: Record<string, string | number>;
}

export const CONCENTRATION_INFO = 0.5;
export const CONCENTRATION_WARN = 0.7;

export function portfolioInsights(holdings: Holding[]): Insight[] {
  const out: Insight[] = [];
  const total = holdings.reduce((s, x) => s + (x.value ?? 0), 0);

  if (total > 0) {
    const bySymbol = new Map<string, number>();
    for (const x of holdings) bySymbol.set(x.symbol, (bySymbol.get(x.symbol) ?? 0) + (x.value ?? 0));
    const [symbol, value] = [...bySymbol.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const share = value / total;
    if (share >= CONCENTRATION_INFO) out.push({ id: 'concentration', level: share >= CONCENTRATION_WARN ? 'warn' : 'info', params: { symbol, pct: Math.round(share * 100) } });
  }

  const unpriced = holdings.filter((x) => x.value === null && x.amount > 0 && x.kind !== 'staked').length;
  if (unpriced > 0) out.push({ id: 'unpriced', level: 'info', params: { n: unpriced } });

  let best: { symbol: string; pct: number; usd: number } | null = null;
  for (const x of holdings) {
    if (x.value === null || x.change24h === null || x.change24h <= -100) continue;
    const before = x.value / (1 + x.change24h / 100);
    const usd = x.value - before;
    if (!best || Math.abs(usd) > Math.abs(best.usd)) best = { symbol: x.symbol, pct: x.change24h, usd };
  }
  if (best && total > 0 && Math.abs(best.usd) >= total * 0.005) out.push({ id: 'mover', level: 'info', params: { symbol: best.symbol, pct: Number(best.pct.toFixed(1)), usd: best.usd } });

  if (holdings.some((x) => x.chainId === MANUAL_CHAIN_ID)) out.push({ id: 'manual', level: 'info', params: {} });
  return out;
}
