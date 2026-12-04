// Risk and performance numbers from daily prices. Pure functions: no network, no UI.
// Everything is computed from the CURRENT holdings priced over the past days ("what did what I hold now do?"),
// so a deposit or a withdrawal never looks like a gain or a loss.

export interface PricePoint {
  t: number;
  price: number;
}

export interface Leg {
  amount: number;
  points: PricePoint[];
}

/** Value of today's holdings on each past day, aligned from the most recent day. Legs with fewer than `minPoints` days are left out. */
export function constantHoldingsSeries(legs: Leg[], minPoints = 7): number[] {
  const usable = legs.filter((l) => l.amount > 0 && l.points.length >= minPoints);
  if (usable.length === 0) return [];
  const n = Math.min(...usable.map((l) => l.points.length));
  return Array.from({ length: n }, (_, i) => usable.reduce((sum, l) => sum + l.amount * l.points[l.points.length - n + i]!.price, 0));
}

/** Simple daily returns (0.01 = +1%). Days after a zero or missing value are skipped. */
export function dailyReturns(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const prev = values[i - 1]!;
    const cur = values[i]!;
    if (prev > 0 && Number.isFinite(prev) && Number.isFinite(cur)) out.push(cur / prev - 1);
  }
  return out;
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Annualised volatility in percent (crypto trades every day, so 365 days). Needs at least 5 returns. */
export function annualVolatility(returns: number[]): number | null {
  if (returns.length < 5) return null;
  const m = mean(returns);
  const variance = returns.reduce((s, r) => s + (r - m) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(365) * 100;
}

/** Largest fall from a peak to a later low, in percent (a negative number, 0 when it never fell). */
export function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v > peak) peak = v;
    if (peak > 0) worst = Math.min(worst, (v / peak - 1) * 100);
  }
  return worst;
}

/** Change from the first to the last value, in percent. */
export function totalReturnPct(values: number[]): number | null {
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined || !(first > 0)) return null;
  return (last / first - 1) * 100;
}

export function bestWorstDay(returns: number[]): { best: number; worst: number } | null {
  if (returns.length === 0) return null;
  return { best: Math.max(...returns) * 100, worst: Math.min(...returns) * 100 };
}

function alignedFromEnd(a: number[], b: number[]): [number[], number[]] {
  const n = Math.min(a.length, b.length);
  return [a.slice(a.length - n), b.slice(b.length - n)];
}

/** Beta of the portfolio against a benchmark: how many percent it moves when the benchmark moves 1%. Null with fewer than 10 shared days. */
export function betaTo(portfolio: number[], benchmark: number[]): number | null {
  const [p, b] = alignedFromEnd(portfolio, benchmark);
  if (p.length < 10) return null;
  const mp = mean(p);
  const mb = mean(b);
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < p.length; i++) {
    cov += (p[i]! - mp) * (b[i]! - mb);
    varB += (b[i]! - mb) ** 2;
  }
  return varB > 0 ? cov / varB : null;
}

export function correlationTo(portfolio: number[], benchmark: number[]): number | null {
  const [p, b] = alignedFromEnd(portfolio, benchmark);
  if (p.length < 10) return null;
  const mp = mean(p);
  const mb = mean(b);
  let cov = 0;
  let vp = 0;
  let vb = 0;
  for (let i = 0; i < p.length; i++) {
    cov += (p[i]! - mp) * (b[i]! - mb);
    vp += (p[i]! - mp) ** 2;
    vb += (b[i]! - mb) ** 2;
  }
  return vp > 0 && vb > 0 ? cov / Math.sqrt(vp * vb) : null;
}

/** Concentration of the portfolio. `shares` are fractions that add up to about 1. */
export function concentration(shares: number[]): { hhi: number; effectiveCount: number; top: number } {
  const clean = shares.filter((s) => s > 0 && Number.isFinite(s));
  const hhi = clean.reduce((s, x) => s + x * x, 0);
  return { hhi, effectiveCount: hhi > 0 ? 1 / hhi : 0, top: clean.length ? Math.max(...clean) : 0 };
}

/** Rough effect on the portfolio if the benchmark moves by `shockPct` percent. A portfolio can never lose more than 100%. */
export function stressImpact(beta: number, shockPct: number): number {
  return Math.max(-100, beta * shockPct);
}

export interface RiskSummary {
  days: number;
  returnPct: number | null;
  volatilityPct: number | null;
  maxDrawdownPct: number;
  bestWorst: { best: number; worst: number } | null;
}

export function riskSummary(values: number[]): RiskSummary {
  const rets = dailyReturns(values);
  return {
    days: values.length,
    returnPct: totalReturnPct(values),
    volatilityPct: annualVolatility(rets),
    maxDrawdownPct: maxDrawdown(values),
    bestWorst: bestWorstDay(rets),
  };
}
