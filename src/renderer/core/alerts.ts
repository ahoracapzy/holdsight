// Price alerts and balance-change detection. Pure functions: easy to test, no network, no UI.

import type { ChainResult, Holding, PortfolioSnapshot } from './types.js';

export interface PriceAlert {
  id: string;
  /** CoinGecko id from the coin catalog. */
  coinId: string;
  direction: 'above' | 'below';
  /** Target price in US dollars. */
  target: number;
  active: boolean;
  createdAt: number;
  triggeredAt: number | null;
}

export interface FiredAlert {
  alert: PriceAlert;
  price: number;
}

/** Check every active alert against the latest prices. A fired alert switches itself off so it only notifies once. */
export function evaluateAlerts(alerts: PriceAlert[], priceOf: (coinId: string) => number | null, now = Date.now()): { alerts: PriceAlert[]; fired: FiredAlert[] } {
  const fired: FiredAlert[] = [];
  const next = alerts.map((alert) => {
    if (!alert.active) return alert;
    const price = priceOf(alert.coinId);
    if (price === null || !Number.isFinite(price)) return alert;
    const hit = alert.direction === 'above' ? price >= alert.target : price <= alert.target;
    if (!hit) return alert;
    fired.push({ alert, price });
    return { ...alert, active: false, triggeredAt: now };
  });
  return { alerts: next, fired };
}

/**
 * Portfolio alert: fires once when the 24-hour change of the whole portfolio falls to -pct percent or lower.
 * It arms itself again once the change recovers to half of that, so it never repeats while the portfolio hovers around the limit.
 */
export function portfolioAlertStep(change24h: number | null, pct: number, wasFired: boolean): { fire: boolean; fired: boolean } {
  if (!(pct > 0) || change24h === null || !Number.isFinite(change24h)) return { fire: false, fired: wasFired };
  if (change24h <= -pct) return { fire: !wasFired, fired: true };
  if (wasFired && change24h > -pct / 2) return { fire: false, fired: false };
  return { fire: false, fired: wasFired };
}

export const PORTFOLIO_DROP_CHOICES = [0, 5, 10, 15, 20, 30];

export function isPriceAlert(x: unknown): x is PriceAlert {
  const a = x as PriceAlert;
  return (
    !!a &&
    typeof a.id === 'string' &&
    a.id.length > 0 &&
    a.id.length <= 60 &&
    typeof a.coinId === 'string' &&
    (a.direction === 'above' || a.direction === 'below') &&
    typeof a.target === 'number' &&
    Number.isFinite(a.target) &&
    a.target > 0 &&
    typeof a.active === 'boolean' &&
    typeof a.createdAt === 'number' &&
    (a.triggeredAt === null || typeof a.triggeredAt === 'number')
  );
}

/** Parse a user-typed price like "1,234.5" or "0.0000123". Returns null for anything that is not a positive number. */
export function parsePrice(text: string): number | null {
  const clean = text.trim().replace(/[\s,_]/g, '');
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export interface BalanceChange {
  walletId: string;
  chainId: string;
  symbol: string;
  /** Positive = received, negative = sent. */
  delta: number;
  usd: number;
}

const key = (h: Holding): string => `${h.walletId}|${h.chainId}|${h.kind}|${h.address ?? 'native'}`;
const chainKey = (c: ChainResult): string => `${c.walletId}|${c.chainId}`;

/**
 * Compare two portfolio snapshots and list balances that moved by at least `minUsd`.
 * Only networks that answered in BOTH snapshots are compared, so a flaky node or a newly added wallet
 * can never look like "everything was sent" or "everything was received".
 */
export function detectBalanceChanges(prev: PortfolioSnapshot | null, next: PortfolioSnapshot, minUsd = 5): BalanceChange[] {
  if (!prev) return [];
  // Holdings typed in by hand are not on any network: they only change when the user edits them.
  const onChain = (h: Holding): boolean => h.walletId !== 'manual';
  const okBefore = new Set(prev.chains.filter((c) => c.ok).map(chainKey));
  const comparable = new Set(next.chains.filter((c) => c.ok && okBefore.has(chainKey(c))).map(chainKey));
  const before = new Map<string, Holding>();
  for (const h of prev.holdings) if (onChain(h) && comparable.has(`${h.walletId}|${h.chainId}`)) before.set(key(h), h);
  const after = new Map<string, Holding>();
  for (const h of next.holdings) if (onChain(h) && comparable.has(`${h.walletId}|${h.chainId}`)) after.set(key(h), h);

  const changes: BalanceChange[] = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const b = before.get(id);
    const a = after.get(id);
    const ref = a ?? b!;
    const price = a?.price ?? b?.price ?? null;
    if (price === null) continue; // without a price there is no sensible threshold
    const delta = (a?.amount ?? 0) - (b?.amount ?? 0);
    const usd = Math.abs(delta) * price;
    if (usd < minUsd) continue;
    changes.push({ walletId: ref.walletId, chainId: ref.chainId, symbol: ref.symbol, delta, usd });
  }
  return changes.sort((x, y) => y.usd - x.usd);
}
