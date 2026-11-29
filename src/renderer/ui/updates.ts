// Everything people see about updates: the top-bar button, the once-a-day window, the install screen and the
// "update required" screen. The checking, downloading and signature verification happen in the desktop shell.

import { dayKey, deadlineOf, isRequired, shouldPrompt, trackFor, type UpdateResult, type UpdateTrack } from '../core/update-policy.js';
import { isNewerVersion } from '../core/update.js';
import { button, iconButton, modal, openExternal } from './components.js';
import { h } from './dom.js';
import { getLanguage, t } from './i18n.js';
import { notify, persist, showToast, state } from './store.js';

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
export const UPDATE_CHECK_INTERVAL_MS = CHECK_EVERY_MS;

export function updatesSupported(): boolean {
  return typeof window.holdsight?.update?.check === 'function';
}

/** The remembered update, if it is still newer than the version that is running. */
export function pendingTrack(): UpdateTrack | null {
  const track = state.updateTrack;
  return track && isNewerVersion(track.version, state.appVersion) ? track : null;
}

export function isUpdateRequired(now = Date.now()): boolean {
  const track = pendingTrack();
  return updatesSupported() && track !== null && isRequired(track, now);
}

/** True while the full-window update screen has to be shown instead of the app. */
export function updateScreenActive(): boolean {
  return state.updateUi.phase === 'downloading' || state.updateUi.phase === 'installing' || state.updateUi.phase === 'error' || isUpdateRequired();
}

/** After an update the remembered version equals the running one: forget it. */
export function forgetInstalledUpdate(): void {
  if (state.updateTrack && !pendingTrack()) {
    state.updateTrack = null;
    persist();
  }
}

let checking = false;

/** Ask the desktop shell whether a (signed) update exists and decide what to show. `manual` = the person pressed the button. */
export async function runUpdateCheck(manual: boolean): Promise<void> {
  const api = window.holdsight?.update;
  if (!api || checking || state.updateUi.phase !== 'idle') return;
  checking = true;
  try {
    let result: UpdateResult;
    try {
      result = await api.check();
    } catch {
      result = { status: 'error', reason: 'network' };
    }
    const now = Date.now();
    if (result.status === 'available') {
      const track = trackFor(state.updateTrack, result, now);
      const remind = !isRequired(track, now) && (manual || shouldPrompt(track, now));
      if (remind) track.lastPromptDay = dayKey(now);
      state.updateTrack = track;
      persist();
      notify();
      if (remind) showUpdateDialog();
    } else if (result.status === 'none' || result.status === 'disabled') {
      // nothing newer is published (or this build cannot verify updates): nobody can be held back by an old reminder
      if (state.updateTrack) {
        state.updateTrack = null;
        persist();
        notify();
      }
      if (manual) showToast(result.status === 'none' ? t('update.upToDate', { v: state.appVersion }) : t('update.unavailable'), result.status === 'none' ? 'ok' : 'error');
    } else if (manual) {
      showToast(t('update.checkFailed'), 'error');
    }
  } finally {
    checking = false;
  }
}

function formatDay(ms: number): string {
  const lang = getLanguage() === 'ar' || getLanguage() === 'fa' ? `${getLanguage()}-u-nu-latn` : getLanguage();
  return new Date(ms).toLocaleDateString(lang, { dateStyle: 'long' });
}

/** The once-a-day window (also opened by the top-bar button). */
export function showUpdateDialog(): void {
  const track = pendingTrack();
  if (!track || isUpdateRequired()) return;
  const m = modal(
    t('update.available', { v: track.version }),
    [
      track.notes ? h('p', { class: 'update-notes' }, track.notes) : null,
      h('p', { class: 'muted small' }, track.canAutoInstall ? t('update.autoNote') : t('update.manualNote')),
      h('p', { class: 'small' }, t('update.deadline', { date: formatDay(deadlineOf(track)) })),
    ],
    [
      button(t('update.later'), () => m.close()),
      button(track.canAutoInstall ? t('update.now') : t('update.get'), () => {
        m.close();
        void startInstall();
      }, 'primary', 'download'),
    ],
  );
}

let stopListening: (() => void) | null = null;
let stuckTimer: ReturnType<typeof setTimeout> | null = null;

function setPhase(phase: 'idle' | 'downloading' | 'installing' | 'error', reason: string | null = null): void {
  state.updateUi = { phase, pct: phase === 'downloading' ? state.updateUi.pct : 0, reason };
  notify();
}

/** Download, verify and install. On Windows the app closes itself and comes back updated. Elsewhere the download page opens. */
export async function startInstall(): Promise<void> {
  const track = pendingTrack();
  const api = window.holdsight?.update;
  if (!track || !api) return;
  if (!track.canAutoInstall) {
    openExternal(track.page);
    return;
  }
  state.updateUi = { phase: 'downloading', pct: 0, reason: null };
  notify();
  stopListening?.();
  stopListening = api.onProgress((pct) => {
    if (state.updateUi.phase !== 'downloading') return;
    state.updateUi = { phase: 'downloading', pct: Math.max(0, Math.min(100, Math.round(pct))), reason: null };
    notify();
  });
  let result: { ok: boolean; reason?: string };
  try {
    result = await api.install();
  } catch {
    result = { ok: false, reason: 'download' };
  }
  stopListening?.();
  stopListening = null;
  if (result.ok) {
    setPhase('installing');
    // The app should close by itself within seconds. If it somehow does not, never leave people staring at a spinner.
    if (stuckTimer) clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => setPhase('error', 'launch'), 60_000);
  } else {
    setPhase('error', result.reason ?? 'download');
  }
}

/** Leave the error screen (only possible while the update is still optional). */
function dismissError(): void {
  setPhase('idle');
}

export function updateButton(): HTMLButtonElement | null {
  if (!updatesSupported()) return null;
  const track = pendingTrack();
  const label = track ? t('update.available', { v: track.version }) : t('update.check');
  const btn = iconButton('download', label, () => {
    if (pendingTrack()) showUpdateDialog();
    else void runUpdateCheck(true);
  });
  btn.classList.add('update-btn');
  if (track) btn.classList.add('has-update');
  return btn;
}

/** The full-window screen: required update, progress, or an error. Nothing else in the app can be used while it shows. */
export function updateScreen(logo: HTMLElement): HTMLElement {
  const track = pendingTrack();
  const phase = state.updateUi.phase;
  const required = isUpdateRequired();
  const version = track?.version ?? '';

  const title = phase === 'installing' ? t('update.installing') : phase === 'downloading' ? t('update.downloadingTitle') : phase === 'error' ? t('update.failed') : t('update.requiredTitle');
  const body: (HTMLElement | null)[] = [];

  if (phase === 'downloading') {
    body.push(
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(state.updateUi.pct), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('div', { class: 'progress-bar', style: `width:${state.updateUi.pct}%` })),
      h('p', { class: 'muted small' }, t('update.downloading', { pct: state.updateUi.pct })),
    );
  } else if (phase === 'installing') {
    body.push(h('div', { class: 'progress indeterminate' }, h('div', { class: 'progress-bar' })), h('p', { class: 'muted small' }, t('update.restartNote')));
  } else if (phase === 'error') {
    body.push(h('p', { class: 'neg small', role: 'alert' }, state.updateUi.reason === 'integrity' ? t('update.integrity') : t('update.failedText')));
    body.push(
      h(
        'div',
        { class: 'btn-col' },
        button(t('common.retry'), () => void startInstall(), 'primary', 'refresh'),
        track ? button(t('update.get'), () => openExternal(track.page), 'ghost') : null,
        required ? null : button(t('common.close'), dismissError, 'ghost'),
      ),
    );
  } else {
    body.push(
      h('p', { class: 'muted small' }, t('update.requiredText', { v: version })),
      track?.notes ? h('p', { class: 'update-notes' }, track.notes) : null,
      h('p', { class: 'muted small' }, track?.canAutoInstall ? t('update.autoNote') : t('update.manualNote')),
      h('div', { class: 'btn-col' }, button(track?.canAutoInstall ? t('update.now') : t('update.get'), () => void startInstall(), 'primary', 'download')),
    );
  }
  return h('div', { class: 'lock update-screen' }, h('div', { class: 'lock-card' }, logo, h('h2', null, title), ...body));
}
