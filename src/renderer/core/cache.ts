// The last loaded portfolio is kept on disk (in the same, encrypted file as everything else) so the app can show it
// the instant it opens, while fresh data loads in the background. Data from disk is never trusted: it is rebuilt field by field.

import type { Holding, HoldingKind, PortfolioSnapshot } from './types.js';

const KINDS: readonly HoldingKind[] = ['native', 'token', 'staked'];
export const MAX_CACHED_HOLDINGS = 2000;

const str = (x: unknown, max: number): string | null => (typeof x === 'string' && x.length <= max ? x : null);
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export function sanitizeSnapshotCache(raw: unknown): PortfolioSnapshot | null {
  const s = raw as PortfolioSnapshot;
  if (!s || typeof s !== 'object' || !Array.isArray(s.holdings)) return null;
  const fetchedAt = num(s.fetchedAt);
  if (fetchedAt === null || fetchedAt <= 0 || fetchedAt > Date.now() + 86_400_000) return null;
  const holdings: Holding[] = [];
  for (const h of s.holdings.slice(0, MAX_CACHED_HOLDINGS)) {
    if (!h || typeof h !== 'object') continue;
    const walletId = str(h.walletId, 80);
    const chainId = str(h.chainId, 40);
    const symbol = str(h.symbol, 60);
    const name = str(h.name, 160);
    const amount = num(h.amount);
    const decimals = num(h.decimals);
    if (walletId === null || chainId === null || symbol === null || name === null || amount === null || amount < 0 || decimals === null || !KINDS.includes(h.kind)) continue;
    const address = h.address === null ? null : str(h.address, 120);
    const priceKey = h.priceKey === null ? null : str(h.priceKey, 120);
    const out: Holding = { walletId, chainId, kind: h.kind, symbol, name, address, decimals, amount, priceKey, price: h.price === null ? null : num(h.price), value: h.value === null ? null : num(h.value), change24h: h.change24h === null ? null : num(h.change24h) };
    const note = str(h.note, 80);
    if (note) out.note = note;
    holdings.push(out);
  }
  // Nothing about network health is cached: a cached snapshot can never trigger "money moved" alerts or "network failed" notices.
  return { fetchedAt, totalUsd: holdings.reduce((sum, h) => sum + (h.value ?? 0), 0), holdings, chains: [], pricesIncomplete: false };
}
