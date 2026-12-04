// Goals: "reach $100,000" or "hold 1 BTC". Pure functions.

import type { Holding } from './types.js';

export interface Goal {
  id: string;
  kind: 'value' | 'coin';
  /** Coin symbol for kind "coin" (upper case), null for a portfolio value goal in US dollars. */
  symbol: string | null;
  target: number;
  createdAt: number;
  reachedAt: number | null;
}

export const MAX_GOALS = 20;

export function isGoal(x: unknown): x is Goal {
  const g = x as Goal;
  return (
    !!g &&
    typeof g.id === 'string' &&
    g.id.length > 0 &&
    g.id.length <= 60 &&
    (g.kind === 'value' || g.kind === 'coin') &&
    (g.kind === 'value' ? g.symbol === null : typeof g.symbol === 'string' && /^[A-Z0-9._-]{1,20}$/.test(g.symbol)) &&
    typeof g.target === 'number' &&
    Number.isFinite(g.target) &&
    g.target > 0 &&
    typeof g.createdAt === 'number' &&
    (g.reachedAt === null || typeof g.reachedAt === 'number')
  );
}

export function sanitizeGoals(raw: unknown): Goal[] {
  return Array.isArray(raw) ? raw.filter(isGoal).slice(0, MAX_GOALS) : [];
}

export interface GoalProgress {
  goal: Goal;
  current: number;
  /** 0 to 100. */
  pct: number;
  reached: boolean;
}

/** Progress of every goal, plus the goals that were reached for the first time just now. Reaching a goal is remembered: it stays reached. */
export function evaluateGoals(goals: Goal[], holdings: Holding[], now = Date.now()): { goals: Goal[]; progress: GoalProgress[]; newlyReached: Goal[] } {
  const total = holdings.reduce((s, h) => s + (h.value ?? 0), 0);
  const newlyReached: Goal[] = [];
  const next: Goal[] = [];
  const progress: GoalProgress[] = [];
  for (const g of goals) {
    const current = g.kind === 'value' ? total : holdings.filter((h) => h.symbol.toUpperCase() === g.symbol).reduce((s, h) => s + h.amount, 0);
    const hit = current >= g.target;
    let updated = g;
    if (hit && g.reachedAt === null) {
      updated = { ...g, reachedAt: now };
      newlyReached.push(updated);
    }
    next.push(updated);
    progress.push({ goal: updated, current, pct: Math.max(0, Math.min(100, (current / g.target) * 100)), reached: updated.reachedAt !== null });
  }
  return { goals: next, progress, newlyReached };
}
