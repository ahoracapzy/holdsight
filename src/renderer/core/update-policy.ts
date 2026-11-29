// When to remind people about an update, and when it becomes required. Pure functions, no clock of their own.
//
// The owner's rule: from the first time a user sees a new version, a window appears once a day for the grace period
// (10 days unless the signed manifest says otherwise). After that the app only works with the update.

export const DAY_MS = 86_400_000;

/** What the desktop shell reports after it verified the signed manifest. */
export interface AvailableUpdate {
  status: 'available';
  version: string;
  notes: string;
  graceDays: number;
  page: string;
  canAutoInstall: boolean;
}

export type UpdateResult = AvailableUpdate | { status: 'none' } | { status: 'disabled' } | { status: 'error'; reason: string };

/** What the app remembers (on this computer) about an update it has been told about. */
export interface UpdateTrack {
  version: string;
  /** When this user first saw an update. Kept across newer versions so a stream of releases never restarts the clock. */
  firstSeenAt: number;
  /** Local calendar day (YYYY-MM-DD) of the last reminder window. */
  lastPromptDay: string | null;
  graceDays: number;
  notes: string;
  page: string;
  canAutoInstall: boolean;
}

/** Local calendar day, so "once a day" follows the user's own midnight. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function trackFor(previous: UpdateTrack | null, info: AvailableUpdate, now: number): UpdateTrack {
  const sameVersion = previous?.version === info.version;
  return {
    version: info.version,
    firstSeenAt: previous && previous.firstSeenAt <= now ? previous.firstSeenAt : now,
    lastPromptDay: sameVersion ? previous.lastPromptDay : null, // a new version earns a fresh reminder today
    graceDays: info.graceDays,
    notes: info.notes,
    page: info.page,
    canAutoInstall: info.canAutoInstall,
  };
}

export function deadlineOf(track: UpdateTrack): number {
  return track.firstSeenAt + track.graceDays * DAY_MS;
}

export function isRequired(track: UpdateTrack, now: number): boolean {
  return now >= deadlineOf(track);
}

/** Show the reminder window? Once per local day, never when the update is already required. */
export function shouldPrompt(track: UpdateTrack, now: number): boolean {
  return !isRequired(track, now) && track.lastPromptDay !== dayKey(now);
}

export function daysLeft(track: UpdateTrack, now: number): number {
  return Math.max(0, Math.ceil((deadlineOf(track) - now) / DAY_MS));
}

/** Clean data read from disk. */
export function sanitizeTrack(raw: unknown): UpdateTrack | null {
  const t = raw as UpdateTrack;
  if (!t || typeof t !== 'object') return null;
  if (typeof t.version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(t.version)) return null;
  if (typeof t.firstSeenAt !== 'number' || !Number.isFinite(t.firstSeenAt) || t.firstSeenAt <= 0) return null;
  if (typeof t.graceDays !== 'number' || !Number.isFinite(t.graceDays)) return null;
  return {
    version: t.version,
    firstSeenAt: t.firstSeenAt,
    lastPromptDay: typeof t.lastPromptDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.lastPromptDay) ? t.lastPromptDay : null,
    graceDays: Math.min(60, Math.max(0, Math.round(t.graceDays))),
    notes: typeof t.notes === 'string' ? t.notes.slice(0, 1500) : '',
    page: typeof t.page === 'string' && /^https:\/\/github\.com\/ahoracapzy\/holdsight\/releases/.test(t.page) ? t.page : 'https://github.com/ahoracapzy/holdsight/releases/latest',
    canAutoInstall: t.canAutoInstall === true,
  };
}
