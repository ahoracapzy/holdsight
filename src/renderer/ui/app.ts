// App shell: sidebar, top bar, view switching, lock screen, toasts and auto-refresh.

import { shortAddress } from '../core/format.js';
import { avatar, button, fmt, iconButton, openExternal } from './components.js';
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { verifyPin } from './lock.js';
import { routeFromHash, navigate } from './router.js';
import { activeWallets, allWallets, applyTheme, checkAlerts, loadState, persist, showToast, lockNow, notify, refresh, ROUTES, state, subscribe, syncNativePrefs, updateMoney, walletGroups, type Route } from './store.js';
import { activityView, resetActivity } from './views/activity.js';
import { alertsView } from './views/alerts.js';
import { assetsView } from './views/assets.js';
import { marketView, resetMarket } from './views/market.js';
import { UPDATE_CHECK_INTERVAL_MS, forgetInstalledUpdate, isUpdateRequired, runUpdateCheck, updateButton, updateScreen, updateScreenActive } from './updates.js';
import { portfolioView } from './views/portfolio.js';
import { riskView } from './views/risk.js';
import { setAppVersion, settingsView } from './views/settings.js';
import { stakingView } from './views/staking.js';
import { walletsView } from './views/wallets.js';

const NAV: Record<Route, { icon: string; key: 'nav.portfolio' | 'nav.assets' | 'nav.staking' | 'nav.activity' | 'nav.market' | 'nav.risk' | 'nav.alerts' | 'nav.wallets' | 'nav.settings' }> = {
  portfolio: { icon: 'pie', key: 'nav.portfolio' },
  assets: { icon: 'grid', key: 'nav.assets' },
  staking: { icon: 'layers', key: 'nav.staking' },
  activity: { icon: 'clock', key: 'nav.activity' },
  market: { icon: 'trending', key: 'nav.market' },
  risk: { icon: 'activity', key: 'nav.risk' },
  alerts: { icon: 'bell', key: 'nav.alerts' },
  wallets: { icon: 'wallet', key: 'nav.wallets' },
  settings: { icon: 'sliders', key: 'nav.settings' },
};

const VIEWS: Record<Route, () => HTMLElement> = {
  portfolio: portfolioView,
  assets: assetsView,
  staking: stakingView,
  activity: activityView,
  market: marketView,
  risk: riskView,
  alerts: alertsView,
  wallets: walletsView,
  settings: settingsView,
};

const DATA_ROUTES: Route[] = ['portfolio', 'assets', 'staking'];
// pages that follow the wallet / group selector in the top bar
const SCOPED_ROUTES: Route[] = [...DATA_ROUTES, 'activity', 'risk'];

function logo(size = 34): HTMLElement {
  const img = h('img', { src: 'assets/logo.svg', width: size, height: size, alt: '', class: 'logo' });
  return img;
}

function sidebar(): HTMLElement {
  return h(
    'aside',
    { class: 'sidebar' },
    h('div', { class: 'brand' }, logo(38), h('div', null, h('div', { class: 'brand-name' }, t('app.name')), h('div', { class: 'brand-sub' }, `v${state.appVersion}`))),
    h(
      'nav',
      { class: 'nav', 'aria-label': 'Main' },
      ...ROUTES.map((r) =>
        h('a', { class: `nav-item ${state.route === r ? 'active' : ''}`, href: `#/${r}`, 'aria-current': state.route === r ? 'page' : null }, icon(NAV[r].icon, 18), h('span', null, t(NAV[r].key))),
      ),
    ),
    state.settings.lockHash !== null ? h('button', { class: 'nav-item lock-btn', type: 'button', onclick: lockNow }, icon('lock', 18), h('span', null, t('nav.lock'))) : null,
    h('div', { class: 'side-foot muted small' }, icon('shield', 14), h('span', null, t('app.tagline'))),
  );
}

function topbar(): HTMLElement {
  const wallets = allWallets();
  const scope = h(
    'select',
    {
      class: 'input select scope',
      'aria-label': t('top.allWallets'),
      onchange: (e: Event) => {
        state.scope = (e.target as HTMLSelectElement).value;
        notify();
      },
    },
    h('option', { value: 'all', selected: state.scope === 'all' }, t('top.allWallets')),
    ...walletGroups().map((g) => h('option', { value: `g:${g}`, selected: state.scope === `g:${g}` }, `${t('wallets.group')}: ${g}`)),
    ...wallets.map((w) => h('option', { value: w.id, selected: state.scope === w.id }, `${w.label} · ${shortAddress(w.address, 6, 4)}`)),
  );
  const updated = state.snapshot ? t('top.updated', { time: fmt.ago(state.snapshot.fetchedAt) }) : t('top.neverUpdated');
  return h(
    'header',
    { class: 'topbar' },
    h('h1', { class: 'page-title' }, t(NAV[state.route].key)),
    state.settings.demo ? h('span', { class: 'demo-badge' }, t('top.demoBadge')) : null,
    h('div', { class: 'top-spacer' }),
    wallets.length > 1 && SCOPED_ROUTES.includes(state.route) ? scope : null,
    h('span', { class: 'muted small updated' }, state.loading ? t('top.loading') : updated),
    h(
      'button',
      { class: `icon-btn ${state.loading ? 'spin' : ''}`, type: 'button', title: t('top.refresh'), 'aria-label': t('top.refresh'), disabled: state.loading, onclick: () => {
        resetActivity();
        resetMarket();
        void refresh();
      } },
      icon('refresh', 17),
    ),
    iconButton(state.hidden ? 'eye-off' : 'eye', state.hidden ? t('top.show') : t('top.hide'), () => {
      state.hidden = !state.hidden;
      notify();
    }),
    updateButton(),
  );
}

function banners(): HTMLElement | null {
  const snap = state.snapshot;
  if (!snap || !DATA_ROUTES.includes(state.route)) return null;
  const failed = snap.chains.filter((c) => !c.ok).length;
  const warnings = snap.chains.flatMap((c) => c.warnings);
  const notes: HTMLElement[] = [];
  if (failed > 0) notes.push(h('div', { class: 'notice' }, icon('alert', 16), h('span', null, t('warn.chains', { n: failed })), button(t('warn.retry'), () => void refresh(), 'ghost')));
  if (snap.pricesIncomplete) notes.push(h('div', { class: 'notice' }, icon('alert', 16), h('span', null, t('warn.prices'))));
  if (warnings.length > 0) notes.push(h('div', { class: 'notice' }, icon('alert', 16), h('span', null, t('warn.partial', { text: [...new Set(warnings)].join(' ') }))));
  return notes.length ? h('div', { class: 'banners' }, ...notes) : null;
}

function lockScreen(): HTMLElement {
  const input = h('input', { class: 'input mono pin', type: 'password', inputmode: 'numeric', maxlength: 12, placeholder: t('lock.placeholder'), autocomplete: 'off', 'aria-label': t('lock.placeholder') });
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
  let failures = 0;
  let busy = false;
  const go = async () => {
    if (busy || !state.settings.lockHash || !state.settings.lockSalt) return;
    busy = true;
    const ok = await verifyPin(input.value, state.settings.lockHash, state.settings.lockSalt);
    if (ok) {
      state.locked = false;
      notify();
      void refresh();
      return;
    }
    failures++;
    msg.textContent = t('lock.wrong');
    input.value = '';
    // Slow down repeated guesses.
    await new Promise((r) => setTimeout(r, Math.min(4000, 400 * failures)));
    busy = false;
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void go());
  queueMicrotask(() => input.focus());
  return h('div', { class: 'lock' }, h('div', { class: 'lock-card' }, logo(64), h('h2', null, t('lock.title')), input, msg, button(t('lock.unlock'), () => void go(), 'primary', 'lock')));
}

let lastSignature = '';

/** Remember which field has focus (and the caret), so re-rendering never interrupts typing. */
function captureFocus(root: HTMLElement): (() => void) | null {
  const el = document.activeElement;
  if (!el || !root.contains(el) || !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return null;
  const label = el.getAttribute('aria-label');
  const placeholder = el.getAttribute('placeholder');
  const tag = el.tagName;
  const start = el instanceof HTMLSelectElement ? null : el.selectionStart;
  const end = el instanceof HTMLSelectElement ? null : el.selectionEnd;
  return () => {
    const candidates = Array.from(root.querySelectorAll<HTMLElement>(tag.toLowerCase()));
    const next = candidates.find((c) => (label !== null && c.getAttribute('aria-label') === label) || (label === null && placeholder !== null && c.getAttribute('placeholder') === placeholder));
    if (!next) return;
    next.focus({ preventScroll: true });
    if (start !== null && end !== null && next instanceof HTMLInputElement) {
      try {
        next.setSelectionRange(start, end);
      } catch {
        /* input types without selection support */
      }
    }
  };
}

function render(root: HTMLElement): void {
  // an installing or required update comes before everything else: nothing in the app can be used until it is done
  if (updateScreenActive()) {
    mount(root, updateScreen(logo(64)));
    return;
  }
  if (state.locked) {
    const restoreLock = captureFocus(root);
    mount(root, lockScreen());
    restoreLock?.();
    return;
  }
  const main = root.querySelector<HTMLElement>('.content');
  const scrollTop = main?.scrollTop ?? 0;
  const restoreFocus = captureFocus(root);
  const view = VIEWS[state.route]();
  const content = h('main', { class: 'content', id: 'content' }, banners(), view);
  mount(root, h('div', { class: 'shell' }, sidebar(), h('div', { class: 'main-col' }, topbar(), content)), state.toast ? h('div', { class: `toast ${state.toast.kind}`, role: 'status' }, state.toast.text) : null);
  const next = root.querySelector<HTMLElement>('.content');
  if (next && lastSignature === state.route) next.scrollTop = scrollTop;
  lastSignature = state.route;
  restoreFocus?.();
}

function typingNow(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && (el as HTMLInputElement).type !== 'checkbox';
}

export async function boot(root: HTMLElement): Promise<void> {
  try {
    const info = await window.holdsight?.info();
    if (info) {
      setAppVersion(info.version);
      state.encrypted = info.encrypted === true;
    }
  } catch {
    /* running in a browser */
  }
  await loadState();
  applyTheme();
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => state.settings.theme === 'system' && applyTheme());
  forgetInstalledUpdate();
  state.route = routeFromHash();

  let queued = false;
  subscribe(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      render(root);
    });
  });
  window.addEventListener('hashchange', () => {
    state.route = routeFromHash();
    notify();
  });
  if (!location.hash) navigate('portfolio');

  render(root);
  if (state.settings.lastVersion && state.settings.lastVersion !== state.appVersion) showToast(t('update.justUpdated', { v: state.appVersion }));
  if (state.settings.lastVersion !== state.appVersion) {
    state.settings.lastVersion = state.appVersion;
    persist();
  }
  if (!state.locked) void refresh();
  syncNativePrefs();
  void updateMoney(true);
  void runUpdateCheck(false);
  setInterval(() => void runUpdateCheck(false), UPDATE_CHECK_INTERVAL_MS);
  void checkAlerts();

  // Lock automatically after a period without use (only when a PIN is set).
  let lastActive = Date.now();
  const touch = () => {
    lastActive = Date.now();
  };
  for (const name of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(name, touch, { passive: true });
  // when the grace period ends while the app is open, the update screen has to appear at that moment
  let wasRequired = isUpdateRequired();
  setInterval(() => {
    const required = isUpdateRequired();
    if (required !== wasRequired) {
      wasRequired = required;
      notify();
    }
    const min = state.settings.autoLockMin;
    if (min > 0 && state.settings.lockHash !== null && !state.locked && Date.now() - lastActive >= min * 60_000) lockNow();
  }, 15_000);
  // Price alerts are checked every two minutes while the app runs, even when the window is hidden.
  setInterval(() => void checkAlerts(), 120_000);

  // Auto-refresh. Never interrupts typing, and pauses while locked.
  setInterval(() => {
    const min = state.settings.autoRefreshMin;
    if (!min || state.locked || state.loading || !state.snapshot || typingNow()) return;
    if (Date.now() - state.snapshot.fetchedAt >= min * 60_000) void refresh();
  }, 30_000);
  // Keep "Updated 2m ago" fresh.
  setInterval(() => {
    if (!state.locked && !typingNow() && state.snapshot) notify();
  }, 60_000);
}

export { activeWallets, avatar, fmt };
