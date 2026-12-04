// Weekly summary notification. Percentages only, so nothing private is shown on the desktop.

import type { ValuePoint } from './snapshots.js';
import type { Holding } from './types.js';

export const DIGEST_EVERY_MS = 7 * 24 * 3600_000;

export interface Digest {
  /** Change of the portfolio value over about 7 days, in percent. Null without enough history. */
  change7dPct: number | null;
  /** The priced holding with the biggest 24-hour move among the ones that matter (at least 1% of the portfolio). */
  top: { symbol: string; movePct: number } | null;
}

export function buildDigest(holdings: Holding[], history: ValuePoint[], now = Date.now()): Digest {
  const total = holdings.reduce((s, h) => s + (h.value ?? 0), 0);
  let change7dPct: number | null = null;
  const target = now - 7 * 24 * 3600_000;
  // the closest saved point, at most 2 days away from "7 days ago"
  let best: ValuePoint | null = null;
  for (const p of history) if (Math.abs(p.t - target) <= 2 * 24 * 3600_000 && (best === null || Math.abs(p.t - target) < Math.abs(best.t - target))) best = p;
  if (best && best.v > 0 && total > 0) change7dPct = (total / best.v - 1) * 100;
  let top: Digest['top'] = null;
  for (const h of holdings) {
    if (h.change24h === null || (h.value ?? 0) < total * 0.01) continue;
    if (top === null || Math.abs(h.change24h) > Math.abs(top.movePct)) top = { symbol: h.symbol, movePct: h.change24h };
  }
  return { change7dPct, top };
}

/** True when a summary is due. `lastAt` 0 means "never": the caller should then just remember the time and not notify. */
export function digestDue(enabled: boolean, lastAt: number, now = Date.now()): boolean {
  return enabled && lastAt > 0 && now - lastAt >= DIGEST_EVERY_MS;
}
