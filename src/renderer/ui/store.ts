// App state, persistence and the actions that change it.

import { buildDigest, digestDue } from '../core/digest.js';
import { MAX_GOALS, evaluateGoals, sanitizeGoals, type Goal } from '../core/goals.js';
import { PORTFOLIO_DROP_CHOICES, detectBalanceChanges, evaluateAlerts, isPriceAlert, portfolioAlertStep, type PriceAlert } from '../core/alerts.js';
import { chainsForKind, CHAINS, DEFAULT_OFF_CHAINS } from '../core/chains.js';
import { DEMO_WALLETS, demoFetch } from '../core/demo.js';
import { fetchFiatRate, isCurrency, type CurrencyCode } from '../core/fx.js';
import { setFetch } from '../core/http.js';
import { DEFAULT_WATCHLIST, coinById, fetchCoinPrices } from '../core/market.js';
import { sanitizeSnapshotCache } from '../core/cache.js';
import { loadPortfolio, portfolioChange24h } from '../core/portfolio.js';
import { emptySnapshot, MAX_MANUAL, sanitizeManual, withManual, type ManualHolding } from '../core/manual.js';
import { sanitizeCostBasis, type CostBasis, MAX_BASIS } from '../core/pnl.js';
import { addValuePoint, sanitizePoints, type ValuePoint } from '../core/snapshots.js';
import { sanitizeTrack, type UpdateResult, type UpdateTrack } from '../core/update-policy.js';
import { clearFxCache } from '../core/fx.js';
import { clearPriceCache } from '../core/prices.js';
import type { CustomToken, PortfolioSnapshot, Wallet } from '../core/types.js';
import { detectAddressKind, normalizeAddress } from '../core/address.js';
import { formatAmount, formatPrice } from '../core/format.js';
import { setLanguage, t } from './i18n.js';

export interface Settings {
  language: string;
  hideByDefault: boolean;
  hideDust: boolean;
  hideUnpriced: boolean;
  autoRefreshMin: number;
  disabledChains: string[];
  lockHash: string | null;
  lockSalt: string | null;
  demo: boolean;
  /** Display currency (ISO code). Prices are converted from US dollars. */
  currency: string;
  /** Desktop notification when a wallet receives or sends funds. */
  notifyBalance: boolean;
  /** Desktop notification when the whole portfolio falls by this many percent in 24 hours (0 = off). */
  portfolioDropPct: number;
  /** Weekly summary notification (percentages only). */
  weeklyDigest: boolean;
  /** When the last weekly summary was shown (0 = never). */
  lastDigestAt: number;
  /** Keep running in the system tray when the window is closed. */
  background: boolean;
  launchAtLogin: boolean;
  /** Lock after this many idle minutes (0 = never). Only applies when a PIN is set. */
  autoLockMin: number;
  /** Activity: hide incoming spam (dust, zero-value, link-like tokens) and transfers of unknown tokens. */
  hideSpam: boolean;
  /** Colors: follow the system, or always dark or light. */
  theme: 'system' | 'dark' | 'light';
  /** App version that last ran, to tell the user when an update has just been installed. */
  lastVersion: string;
}

interface Persisted {
  version: 3;
  wallets: Wallet[];
  customTokens: CustomToken[];
  settings: Settings;
  alerts: PriceAlert[];
  watchlist: string[];
  valueHistory: ValuePoint[];
  updateTrack: UpdateTrack | null;
  manual: ManualHolding[];
  costBasis: CostBasis;
  goals: Goal[];
  /** Last loaded portfolio, shown at once on the next start. Never exported. */
  snapshot?: PortfolioSnapshot;
}

export type Route = 'portfolio' | 'assets' | 'staking' | 'activity' | 'market' | 'risk' | 'alerts' | 'wallets' | 'settings';
export const ROUTES: Route[] = ['portfolio', 'assets', 'staking', 'activity', 'market', 'risk', 'alerts', 'wallets', 'settings'];

export interface AppState {
  wallets: Wallet[];
  customTokens: CustomToken[];
  settings: Settings;
  snapshot: PortfolioSnapshot | null;
  loading: boolean;
  /** "all", a wallet id, or "g:<group name>". */
  scope: string;
  route: Route;
  hidden: boolean;
  locked: boolean;
  toast: { text: string; kind: 'ok' | 'error' } | null;
  alerts: PriceAlert[];
  /** Holdings typed in by hand (exchanges, offline wallets). */
  manual: ManualHolding[];
  /** Average buy prices for profit and loss. */
  costBasis: CostBasis;
  /** Goals such as "reach $100,000" or "hold 1 BTC". */
  goals: Goal[];
  /** CoinGecko ids shown on the Market page. */
  watchlist: string[];
  /** Total portfolio value over time (saved on this computer). */
  valueHistory: ValuePoint[];
  /** Display currency and its rate; a rate of 0 means "not available, show US dollars". */
  money: { code: string; rate: number };
  /** Exchange rates (units per US dollar) of the currencies buy prices were entered in. Not saved. */
  rates: Record<string, number>;
  /** What the app remembers about an update it was told about (first seen, last reminder, grace period). */
  updateTrack: UpdateTrack | null;
  /** The update window / screen: nothing happening, or downloading and installing. */
  updateUi: { phase: 'idle' | 'checking' | 'downloading' | 'installing' | 'error'; pct: number; reason: string | null };
  appVersion: string;
  /** True when the desktop app stores its data encrypted with the operating system. */
  encrypted: boolean;
}

declare global {
  interface Window {
    holdsight?: {
      store: { load(): Promise<string | null>; save(data: string): Promise<void> };
      openExternal(url: string): Promise<void>;
      copy(text: string): Promise<void>;
      info(): Promise<{ version: string; platform: string; encrypted?: boolean }>;
      notify?(title: string, body: string): Promise<boolean>;
      saveFile?(name: string, content: string): Promise<boolean>;
      setPrefs?(prefs: { background: boolean; launchAtLogin: boolean }): Promise<void>;
      update?: {
        check(): Promise<UpdateResult>;
        install(): Promise<{ ok: boolean; reason?: string }>;
        onProgress(callback: (percent: number) => void): () => void;
      };
    };
  }
}

const LS_KEY = 'holdsight-state';

export const state: AppState = {
  wallets: [],
  customTokens: [],
  settings: {
    language: 'en',
    hideByDefault: false,
    hideDust: true,
    hideUnpriced: true,
    autoRefreshMin: 5,
    disabledChains: [...DEFAULT_OFF_CHAINS],
    lockHash: null,
    lockSalt: null,
    demo: false,
    currency: 'USD',
    notifyBalance: true,
    portfolioDropPct: 0,
    weeklyDigest: false,
    lastDigestAt: 0,
    background: false,
    launchAtLogin: false,
    autoLockMin: 0,
    hideSpam: true,
    theme: 'system',
    lastVersion: '',
  },
  snapshot: null,
  loading: false,
  scope: 'all',
  route: 'portfolio',
  hidden: false,
  locked: false,
  toast: null,
  alerts: [],
  manual: [],
  costBasis: {},
  goals: [],
  watchlist: [...DEFAULT_WATCHLIST],
  valueHistory: [],
  money: { code: 'USD', rate: 1 },
  rates: {},
  updateTrack: null,
  updateUi: { phase: 'idle', pct: 0, reason: null },
  appVersion: '1.4.0',
  encrypted: false,
};

type Listener = () => void;
const listeners = new Set<Listener>();
export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function notify(): void {
  listeners.forEach((fn) => fn());
}

// ---------- persistence ----------

async function readRaw(): Promise<string | null> {
  if (window.holdsight) return window.holdsight.store.load();
  try {
    return localStorage.getItem(LS_KEY);
  } catch {
    return null;
  }
}

async function writeRaw(data: string): Promise<void> {
  if (window.holdsight) return window.holdsight.store.save(data);
  try {
    localStorage.setItem(LS_KEY, data);
  } catch {
    /* storage unavailable: keep working in memory */
  }
}

/** A group name: trimmed, 1 to 30 characters, no ":" so it cannot clash with the scope format. */
export function cleanGroup(name: string): string {
  return name.replace(/[:\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
}

function isWallet(w: unknown): w is Wallet {
  const x = w as Wallet;
  return !!x && typeof x.id === 'string' && typeof x.address === 'string' && typeof x.label === 'string' && detectAddressKind(x.address) === x.kind;
}

function isCustomToken(c: unknown): c is CustomToken {
  const x = c as CustomToken;
  return (
    !!x &&
    typeof x.chainId === 'string' &&
    CHAINS.some((ch) => ch.id === x.chainId && ch.kind === 'evm') &&
    /^0x[0-9a-fA-F]{40}$/.test(x.address) &&
    typeof x.symbol === 'string' &&
    Number.isInteger(x.decimals) &&
    x.decimals >= 0 &&
    x.decimals <= 36
  );
}

export interface ParsedData {
  version: number;
  wallets: Wallet[];
  customTokens: CustomToken[];
  settings?: Partial<Settings>;
  alerts: PriceAlert[];
  watchlist: string[];
  valueHistory: ValuePoint[];
  updateTrack: UpdateTrack | null;
  manual: ManualHolding[];
  costBasis: CostBasis;
  goals: Goal[];
  snapshot: PortfolioSnapshot | null;
}

/** Validate untrusted JSON (from disk or an import file) before it touches the app. */
export function parseData(raw: string): ParsedData | null {
  try {
    const data = JSON.parse(raw) as Partial<Persisted>;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return {
      version: typeof data.version === 'number' ? data.version : 1,
      wallets: Array.isArray(data.wallets)
        ? data.wallets.filter(isWallet).map((w) => ({
            id: w.id,
            label: String(w.label).slice(0, 60),
            address: w.address,
            kind: w.kind,
            addedAt: typeof w.addedAt === 'number' && Number.isFinite(w.addedAt) ? w.addedAt : 0,
            ...(typeof w.ens === 'string' && /^[a-z0-9.-]{1,255}$/.test(w.ens) ? { ens: w.ens } : {}),
            ...(typeof w.group === 'string' && cleanGroup(w.group) ? { group: cleanGroup(w.group) } : {}),
          }))
        : [],
      customTokens: Array.isArray(data.customTokens) ? data.customTokens.filter(isCustomToken) : [],
      ...(data.settings && typeof data.settings === 'object' ? { settings: data.settings as Partial<Settings> } : {}),
      alerts: Array.isArray(data.alerts) ? data.alerts.filter(isPriceAlert).filter((a) => coinById(a.coinId)).slice(0, 100) : [],
      watchlist: Array.isArray(data.watchlist) ? [...new Set(data.watchlist.filter((id): id is string => typeof id === 'string' && !!coinById(id)))].slice(0, 50) : [...DEFAULT_WATCHLIST],
      valueHistory: sanitizePoints(data.valueHistory),
      updateTrack: sanitizeTrack(data.updateTrack),
      manual: sanitizeManual(data.manual),
      costBasis: sanitizeCostBasis(data.costBasis),
      goals: sanitizeGoals(data.goals),
      snapshot: sanitizeSnapshotCache(data.snapshot),
    };
  } catch {
    return null;
  }
}

export async function loadState(): Promise<void> {
  const raw = await readRaw();
  const parsed = raw ? parseData(raw) : null;
  if (parsed) {
    state.wallets = parsed.wallets;
    state.customTokens = parsed.customTokens;
    state.alerts = parsed.alerts;
    state.watchlist = parsed.watchlist;
    state.valueHistory = parsed.valueHistory;
    state.updateTrack = parsed.updateTrack;
    state.manual = parsed.manual;
    state.costBasis = parsed.costBasis;
    state.goals = parsed.goals;
    state.snapshot = parsed.snapshot; // shown immediately; refresh() replaces it with fresh data
    if (parsed.settings) {
      const s = parsed.settings;
      state.settings = {
        ...state.settings,
        ...(typeof s.language === 'string' ? { language: s.language } : {}),
        ...(typeof s.hideByDefault === 'boolean' ? { hideByDefault: s.hideByDefault } : {}),
        ...(typeof s.hideDust === 'boolean' ? { hideDust: s.hideDust } : {}),
        ...(typeof s.hideUnpriced === 'boolean' ? { hideUnpriced: s.hideUnpriced } : {}),
        ...(typeof s.autoRefreshMin === 'number' && [0, 1, 5, 15, 30].includes(s.autoRefreshMin) ? { autoRefreshMin: s.autoRefreshMin } : {}),
        ...(Array.isArray(s.disabledChains) ? { disabledChains: s.disabledChains.filter((c) => CHAINS.some((ch) => ch.id === c)) } : {}),
        ...(typeof s.lockHash === 'string' && typeof s.lockSalt === 'string' ? { lockHash: s.lockHash, lockSalt: s.lockSalt } : {}),
        ...(isCurrency(s.currency) ? { currency: s.currency } : {}),
        ...(typeof s.notifyBalance === 'boolean' ? { notifyBalance: s.notifyBalance } : {}),
        ...(typeof s.portfolioDropPct === 'number' && PORTFOLIO_DROP_CHOICES.includes(s.portfolioDropPct) ? { portfolioDropPct: s.portfolioDropPct } : {}),
        ...(typeof s.weeklyDigest === 'boolean' ? { weeklyDigest: s.weeklyDigest } : {}),
        ...(typeof s.lastDigestAt === 'number' && Number.isFinite(s.lastDigestAt) && s.lastDigestAt >= 0 ? { lastDigestAt: s.lastDigestAt } : {}),
        ...(typeof s.background === 'boolean' ? { background: s.background } : {}),
        ...(typeof s.launchAtLogin === 'boolean' ? { launchAtLogin: s.launchAtLogin } : {}),
        ...(typeof s.autoLockMin === 'number' && [0, 5, 15, 30].includes(s.autoLockMin) ? { autoLockMin: s.autoLockMin } : {}),
        ...(typeof s.hideSpam === 'boolean' ? { hideSpam: s.hideSpam } : {}),
        ...(s.theme === 'system' || s.theme === 'dark' || s.theme === 'light' ? { theme: s.theme } : {}),
        ...(typeof s.lastVersion === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s.lastVersion) ? { lastVersion: s.lastVersion } : {}),
        demo: false, // demo mode never survives a restart
      };
    }
    // Files from version 1 knew nothing about the extra networks: keep them off so nothing changes for existing users.
    if (parsed.version < 2) state.settings.disabledChains = [...new Set([...state.settings.disabledChains, ...DEFAULT_OFF_CHAINS])];
  } else {
    state.settings.language = 'en'; // English is the default; people pick their language in Settings
  }
  setLanguage(state.settings.language);
  state.hidden = state.settings.hideByDefault;
  state.locked = state.settings.lockHash !== null;
}

let savePending = false;
/** Save now. Several calls in the same moment are merged into one write, but nothing is ever delayed. */
export function persist(): void {
  if (savePending) return;
  savePending = true;
  queueMicrotask(() => {
    savePending = false;
    const data: Persisted = {
      version: 3,
      wallets: state.wallets,
      customTokens: state.customTokens,
      settings: { ...state.settings, demo: false },
      alerts: state.alerts,
      watchlist: state.watchlist,
      valueHistory: state.valueHistory,
      updateTrack: state.updateTrack,
      manual: state.manual,
      costBasis: state.costBasis,
      goals: state.goals,
      ...(!state.settings.demo && state.snapshot ? { snapshot: { ...state.snapshot, chains: [] } } : {}),
    };
    void writeRaw(JSON.stringify(data)).catch(() => {
      showToast(t('common.error'), 'error');
    });
  });
}

// ---------- appearance ----------

/** Set the page colors: the chosen theme, or the system's when the choice is "system". */
export function applyTheme(): void {
  const wanted = state.settings.theme;
  const light = wanted === 'light' || (wanted === 'system' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
}

// ---------- derived data ----------

/** True when there is nothing to show: no wallet and no manual holding (and not in demo mode). */
export function hasNoData(): boolean {
  return !state.settings.demo && state.wallets.length === 0 && state.manual.length === 0;
}

/** True when the wallet belongs to the selected scope ("all", one wallet, or one group). */
export function inScope(w: Wallet, scope = state.scope): boolean {
  return scope === 'all' || w.id === scope || (scope.startsWith('g:') && w.group === scope.slice(2));
}

/** Wallet ids of the selected scope, or null for "all". */
export function scopeWalletIds(): Set<string> | null {
  if (state.scope === 'all') return null;
  return new Set(allWallets().filter((w) => inScope(w)).map((w) => w.id));
}

/** The group names in use, sorted. */
export function walletGroups(): string[] {
  return [...new Set(allWallets().map((w) => w.group).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b));
}

export function activeWallets(): Wallet[] {
  const list = state.settings.demo ? DEMO_WALLETS : state.wallets;
  return list.filter((w) => inScope(w));
}

export function allWallets(): Wallet[] {
  return state.settings.demo ? DEMO_WALLETS : state.wallets;
}

export function enabledChainIds(): string[] {
  return CHAINS.filter((c) => !state.settings.disabledChains.includes(c.id)).map((c) => c.id);
}

// ---------- actions ----------

let refreshToken = 0;

export async function refresh(): Promise<void> {
  const wallets = allWallets();
  const manual = state.settings.demo ? [] : state.manual;
  const token = ++refreshToken;
  if (wallets.length === 0 && manual.length === 0) {
    state.snapshot = null;
    state.loading = false;
    notify();
    return;
  }
  state.loading = true;
  notify();
  setFetch(state.settings.demo ? demoFetch : null);
  try {
    const previous = state.snapshot;
    const chainData = wallets.length > 0 ? await loadPortfolio({ wallets, customTokens: state.customTokens, enabledChains: enabledChainIds() }) : emptySnapshot();
    const snapshot = await withManual(chainData, manual);
    if (token !== refreshToken) return; // a newer refresh is running
    state.snapshot = snapshot;
    if (!state.settings.demo) {
      afterRefresh(previous, snapshot);
      persist(); // keep the newest portfolio for an instant start next time
    }
    void updateMoney(false);
  } catch {
    if (token === refreshToken) showToast(t('common.error'), 'error');
  } finally {
    if (token === refreshToken) {
      state.loading = false;
      notify();
    }
  }
}

/** True while the portfolio-drop alert has already fired and the portfolio has not recovered yet. */
let portfolioDropFired = false;

/** Things that happen after a successful refresh: value history and "money moved" notifications. */
function afterRefresh(previous: PortfolioSnapshot | null, snapshot: PortfolioSnapshot): void {
  const complete = snapshot.chains.every((c) => c.ok) && !snapshot.pricesIncomplete;
  if (complete) {
    state.valueHistory = addValuePoint(state.valueHistory, { t: snapshot.fetchedAt, v: snapshot.totalUsd });
    persist();
  }
  if (complete && !state.settings.demo) {
    const change = portfolioChange24h(snapshot.holdings);
    const step = portfolioAlertStep(change, state.settings.portfolioDropPct, portfolioDropFired);
    portfolioDropFired = step.fired;
    if (step.fire && change !== null) {
      const private_ = state.hidden || state.locked;
      void desktopNotify(private_ ? t('alerts.balanceChanged') : t('app.name'), private_ ? t('alerts.openApp') : t('alerts.portfolioDown', { pct: Math.abs(change).toFixed(1) }));
    }
    const goalCheck = evaluateGoals(state.goals, snapshot.holdings);
    if (goalCheck.newlyReached.length > 0) {
      state.goals = goalCheck.goals;
      persist();
      const private_ = state.hidden || state.locked;
      for (const g of goalCheck.newlyReached.slice(0, 3)) {
        const text = g.kind === 'value' ? `$${g.target.toLocaleString('en-US')}` : `${formatAmount(g.target)} ${g.symbol}`;
        void desktopNotify(private_ ? t('alerts.balanceChanged') : t('app.name'), private_ ? t('alerts.openApp') : t('goals.reachedBody', { goal: text }));
      }
    }
    if (state.settings.weeklyDigest) {
      const now = Date.now();
      if (state.settings.lastDigestAt === 0) {
        state.settings.lastDigestAt = now;
        persist();
      } else if (digestDue(true, state.settings.lastDigestAt, now)) {
        state.settings.lastDigestAt = now;
        persist();
        const d = buildDigest(snapshot.holdings, state.valueHistory, now);
        const sign = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}%`;
        const private_ = state.hidden || state.locked;
        const body = d.change7dPct === null ? t('digest.noChange') : t('digest.body', { pct: sign(d.change7dPct) });
        const top = d.top ? t('digest.top', { symbol: d.top.symbol, move: sign(d.top.movePct) }) : '';
        void desktopNotify(private_ ? t('alerts.balanceChanged') : t('digest.title'), private_ ? t('alerts.openApp') : top ? `${body} ${top}` : body);
      }
    }
  }
  if (!state.settings.notifyBalance) return;
  const changes = detectBalanceChanges(previous, snapshot);
  if (changes.length === 0) return;
  const private_ = state.hidden || state.locked;
  const label = (id: string) => state.wallets.find((w) => w.id === id)?.label ?? '';
  const lines = changes.slice(0, 3);
  for (const c of lines) {
    const amount = formatAmount(Math.abs(c.delta));
    void desktopNotify(
      private_ ? t('alerts.balanceChanged') : label(c.walletId) || t('alerts.balanceChanged'),
      private_ ? t('alerts.openApp') : t(c.delta > 0 ? 'alerts.received' : 'alerts.sent', { amount, symbol: c.symbol }),
    );
  }
  if (changes.length > lines.length) void desktopNotify(t('alerts.balanceChanged'), t('alerts.more', { n: changes.length - lines.length }));
}

/** Show a desktop notification. Returns false in a plain browser or when the system blocks it. */
export async function desktopNotify(title: string, body: string): Promise<boolean> {
  try {
    return (await window.holdsight?.notify?.(title, body)) ?? false;
  } catch {
    return false;
  }
}

// ---------- alerts ----------

let checkingAlerts = false;

/** Look up prices for every active alert and fire the ones that reached their target. Not used in demo mode. */
export async function checkAlerts(): Promise<void> {
  if (checkingAlerts || state.settings.demo) return;
  const active = state.alerts.filter((a) => a.active);
  if (active.length === 0) return;
  checkingAlerts = true;
  try {
    setFetch(null);
    const { prices } = await fetchCoinPrices([...new Set(active.map((a) => a.coinId))]);
    const result = evaluateAlerts(state.alerts, (id) => prices.get(id)?.price ?? null);
    if (result.fired.length === 0) return;
    state.alerts = result.alerts;
    persist();
    for (const { alert, price } of result.fired) {
      const coin = coinById(alert.coinId);
      const text = t(alert.direction === 'above' ? 'alerts.ruleAbove' : 'alerts.ruleBelow', { coin: coin?.symbol ?? alert.coinId, price: formatPrice(alert.target) });
      const body = t('alerts.now', { price: formatPrice(price) });
      showToast(`${text} · ${body}`);
      void desktopNotify(text, body);
    }
    notify();
  } catch {
    /* try again at the next check */
  } finally {
    checkingAlerts = false;
  }
}

export function addAlert(coinId: string, direction: 'above' | 'below', target: number): PriceAlert | null {
  if (!coinById(coinId) || !Number.isFinite(target) || target <= 0 || state.alerts.length >= 100) return null;
  const alert: PriceAlert = { id: `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, coinId, direction, target, active: true, createdAt: Date.now(), triggeredAt: null };
  state.alerts = [alert, ...state.alerts];
  persist();
  return alert;
}

export function removeAlert(id: string): void {
  state.alerts = state.alerts.filter((a) => a.id !== id);
  persist();
}

export function rearmAlert(id: string): void {
  state.alerts = state.alerts.map((a) => (a.id === id ? { ...a, active: true, triggeredAt: null } : a));
  persist();
}

// ---------- watchlist ----------

export function addToWatchlist(id: string): boolean {
  if (!coinById(id) || state.watchlist.includes(id) || state.watchlist.length >= 50) return false;
  state.watchlist = [...state.watchlist, id];
  persist();
  return true;
}

export function removeFromWatchlist(id: string): void {
  state.watchlist = state.watchlist.filter((x) => x !== id);
  persist();
}

// ---------- currency, updates, desktop preferences, lock ----------

/** Fetch the exchange rate for the chosen display currency. `announce` shows a message when it fails. */
/** Rate of a currency (units per US dollar) if it is known right now. */
export function rateOf(code: string): number | null {
  if (code === 'USD') return 1;
  if (state.money.code === code && state.money.rate > 0) return state.money.rate;
  return state.rates[code] ?? null;
}

/** Load the rates of the currencies the buy prices were entered in (profit and loss is measured in those). */
export async function ensureRates(): Promise<void> {
  const need = new Set<string>();
  for (const e of Object.values(state.costBasis)) if (e.currency && e.currency !== 'USD' && isCurrency(e.currency)) need.add(e.currency);
  if (need.size === 0) return;
  setFetch(state.settings.demo ? demoFetch : null);
  let changed = false;
  for (const code of need) {
    const rate = await fetchFiatRate(code as CurrencyCode);
    if (rate !== null && state.rates[code] !== rate) {
      state.rates = { ...state.rates, [code]: rate };
      changed = true;
    }
  }
  if (changed) notify();
}

export async function updateMoney(announce: boolean): Promise<void> {
  void ensureRates();
  const code = state.settings.currency;
  if (code === 'USD' || !isCurrency(code)) {
    state.money = { code: 'USD', rate: 1 };
    notify();
    return;
  }
  setFetch(state.settings.demo ? demoFetch : null);
  const rate = await fetchFiatRate(code);
  if (state.settings.currency !== code) return; // the user picked another currency meanwhile
  state.money = { code, rate: rate ?? 0 };
  if (rate === null && announce) showToast(t('settings.currencyFail'), 'error');
  notify();
}

/** Tell the desktop shell about tray and start-with-computer choices. */
export function syncNativePrefs(): void {
  void window.holdsight?.setPrefs?.({ background: state.settings.background, launchAtLogin: state.settings.launchAtLogin })?.catch(() => undefined);
}

export function lockNow(): void {
  if (state.settings.lockHash === null) return;
  state.locked = true;
  notify();
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function showToast(text: string, kind: 'ok' | 'error' = 'ok'): void {
  state.toast = { text, kind };
  notify();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = null;
    notify();
  }, 3200);
}

export function addWallet(address: string, label: string, ens?: string): { ok: true; wallet: Wallet } | { ok: false; reason: 'invalid' | 'duplicate' } {
  const kind = detectAddressKind(address);
  if (!kind) return { ok: false, reason: 'invalid' };
  const clean = address.trim();
  const key = normalizeAddress(clean, kind);
  if (state.wallets.some((w) => normalizeAddress(w.address, w.kind) === key)) return { ok: false, reason: 'duplicate' };
  const wallet: Wallet = {
    id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    label: label.trim().slice(0, 60) || t('wallets.defaultName', { n: state.wallets.length + 1 }),
    address: clean,
    kind,
    addedAt: Date.now(),
    ...(ens ? { ens } : {}),
  };
  state.wallets = [...state.wallets, wallet];
  persist();
  return { ok: true, wallet };
}

export function removeWallet(id: string): void {
  state.wallets = state.wallets.filter((w) => w.id !== id);
  if (state.scope === id) state.scope = 'all';
  fixScope();
  persist();
}

/** Back to "all" when the selected wallet or group no longer exists. */
function fixScope(): void {
  if (state.scope.startsWith('g:') && !state.wallets.some((w) => w.group === state.scope.slice(2))) state.scope = 'all';
}

export function setWalletGroup(id: string, group: string): void {
  const clean = cleanGroup(group);
  state.wallets = state.wallets.map((w) => {
    if (w.id !== id) return w;
    const { group: _old, ...rest } = w;
    return clean ? { ...rest, group: clean } : rest;
  });
  fixScope();
  persist();
}

export function addGoal(kind: Goal['kind'], symbol: string | null, target: number): boolean {
  if (state.goals.length >= MAX_GOALS || !(target > 0) || !Number.isFinite(target)) return false;
  const goal: Goal = { id: `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, kind, symbol: kind === 'coin' ? (symbol ?? '').trim().toUpperCase() : null, target, createdAt: Date.now(), reachedAt: null };
  if (kind === 'coin' && !/^[A-Z0-9._-]{1,20}$/.test(goal.symbol ?? '')) return false;
  state.goals = [...state.goals, goal];
  persist();
  return true;
}

export function removeGoal(id: string): void {
  state.goals = state.goals.filter((g) => g.id !== id);
  persist();
}

export function renameWallet(id: string, label: string): void {
  state.wallets = state.wallets.map((w) => (w.id === id ? { ...w, label: label.trim().slice(0, 60) || w.label } : w));
  persist();
}

export function addCustomToken(token: CustomToken): boolean {
  const exists = state.customTokens.some((c) => c.chainId === token.chainId && c.address.toLowerCase() === token.address.toLowerCase());
  if (exists) return false;
  state.customTokens = [...state.customTokens, token];
  persist();
  return true;
}

export function removeCustomToken(chainId: string, address: string): void {
  state.customTokens = state.customTokens.filter((c) => !(c.chainId === chainId && c.address.toLowerCase() === address.toLowerCase()));
  persist();
}

// ---------- manual holdings and buy prices ----------

export function addManualHolding(coinId: string, amount: number, place: string): ManualHolding | null {
  if (!coinById(coinId) || !Number.isFinite(amount) || amount <= 0 || state.manual.length >= MAX_MANUAL) return null;
  const entry: ManualHolding = { id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, coinId, amount, place: place.trim().slice(0, 40), addedAt: Date.now() };
  const clean = sanitizeManual([entry]);
  if (clean.length === 0) return null;
  state.manual = [...state.manual, clean[0]!];
  persist();
  return clean[0]!;
}

export function updateManualHolding(id: string, amount: number, place: string): boolean {
  const idx = state.manual.findIndex((m) => m.id === id);
  if (idx < 0 || !Number.isFinite(amount) || amount <= 0) return false;
  const next = sanitizeManual([{ ...state.manual[idx]!, amount, place }]);
  if (next.length === 0) return false;
  state.manual = state.manual.map((m) => (m.id === id ? next[0]! : m));
  persist();
  return true;
}

export function removeManualHolding(id: string): void {
  state.manual = state.manual.filter((m) => m.id !== id);
  persist();
}

/** Set the average buy price (in the given currency, US dollars by default) for an asset, or clear it with null. */
export function setCostBasis(priceKey: string, symbol: string, usdPrice: number | null, currency = 'USD'): boolean {
  if (!priceKey || priceKey.length > 120) return false;
  if (usdPrice === null) {
    const { [priceKey]: _gone, ...rest } = state.costBasis;
    state.costBasis = rest;
    persist();
    return true;
  }
  if (!Number.isFinite(usdPrice) || usdPrice <= 0 || usdPrice > 1e12) return false;
  if (!(priceKey in state.costBasis) && Object.keys(state.costBasis).length >= MAX_BASIS) return false;
  if (currency !== 'USD' && !isCurrency(currency)) return false;
  state.costBasis = { ...state.costBasis, [priceKey]: { price: usdPrice, symbol: symbol.slice(0, 20), ...(currency !== 'USD' ? { currency } : {}) } };
  persist();
  void ensureRates();
  return true;
}

export function setDemo(on: boolean): void {
  state.settings.demo = on;
  clearPriceCache();
  clearFxCache();
  state.scope = 'all';
  state.snapshot = null;
}

export function exportData(): string {
  const data: Persisted = {
    version: 3,
    wallets: state.wallets,
    customTokens: state.customTokens,
    settings: { ...state.settings, lockHash: null, lockSalt: null, demo: false },
    alerts: [],
    watchlist: state.watchlist,
    valueHistory: [],
    updateTrack: null,
    manual: state.manual,
    costBasis: state.costBasis,
    goals: state.goals,
  };
  return JSON.stringify(data, null, 2);
}

/** Merge wallets and tokens from an export file. Returns how many wallets were new. */
export function importData(raw: string): number | null {
  const parsed = parseData(raw);
  if (!parsed) return null;
  let added = 0;
  for (const w of parsed.wallets) {
    const kind = detectAddressKind(w.address)!;
    const key = normalizeAddress(w.address, kind);
    if (state.wallets.some((x) => normalizeAddress(x.address, x.kind) === key)) continue;
    state.wallets.push({ ...w, id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}` });
    added++;
  }
  for (const c of parsed.customTokens) addCustomToken(c);
  for (const m of parsed.manual) {
    if (state.manual.length >= MAX_MANUAL) break;
    if (!state.manual.some((x) => x.id === m.id)) {
      state.manual = [...state.manual, m];
      added++;
    }
  }
  for (const [key, entry] of Object.entries(parsed.costBasis)) if (!(key in state.costBasis)) state.costBasis = { ...state.costBasis, [key]: entry };
  for (const g of parsed.goals) if (state.goals.length < MAX_GOALS && !state.goals.some((x) => x.id === g.id)) state.goals = [...state.goals, g];
  persist();
  return added;
}

export function chainCountForWallet(w: Wallet): number {
  return chainsForKind(w.kind).filter((c) => !state.settings.disabledChains.includes(c.id)).length;
}
