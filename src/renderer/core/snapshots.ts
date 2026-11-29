// Portfolio value history: one point per few hours, kept on this computer only.

export interface ValuePoint {
  /** Milliseconds since epoch. */
  t: number;
  /** Total value in US dollars. */
  v: number;
}

export const MIN_GAP_MS = 6 * 60 * 60 * 1000;
export const MAX_POINTS = 1000;

/** Add a point. Points closer than six hours replace the previous one, so the list stays small. */
export function addValuePoint(list: ValuePoint[], point: ValuePoint, minGapMs = MIN_GAP_MS, max = MAX_POINTS): ValuePoint[] {
  if (!Number.isFinite(point.v) || point.v < 0 || !Number.isFinite(point.t)) return list;
  const last = list[list.length - 1];
  const next = last && point.t - last.t < minGapMs ? [...list.slice(0, -1), point] : [...list, point];
  return next.length > max ? next.slice(next.length - max) : next;
}

export function isValuePoint(x: unknown): x is ValuePoint {
  const p = x as ValuePoint;
  return !!p && typeof p.t === 'number' && Number.isFinite(p.t) && typeof p.v === 'number' && Number.isFinite(p.v) && p.v >= 0;
}

/** Clean untrusted data from disk: valid points only, sorted by time, capped. */
export function sanitizePoints(raw: unknown): ValuePoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValuePoint)
    .map((p) => ({ t: p.t, v: p.v }))
    .sort((a, b) => a.t - b.t)
    .slice(-MAX_POINTS);
}

export type HistoryRange = '7d' | '30d' | '90d' | 'all';
export const HISTORY_RANGES: HistoryRange[] = ['7d', '30d', '90d', 'all'];
const DAY = 24 * 60 * 60 * 1000;

/** Points inside the chosen window (always at least the newest point, so a short history still draws). */
export function pointsInRange(list: ValuePoint[], range: HistoryRange, now = Date.now()): ValuePoint[] {
  if (range === 'all') return list;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const cut = now - days * DAY;
  return list.filter((p) => p.t >= cut);
}
