// Shared UI building blocks.

import { getChain, MANUAL_CHAIN_ID } from '../core/chains.js';
import { DEMO_WALLETS } from '../core/demo.js';
import { formatAmount, formatMoney, formatMoneyPrice, formatPercent, timeAgo } from '../core/format.js';
import { mergeHoldings } from '../core/portfolio.js';
import type { Holding } from '../core/types.js';
import { h, type Child } from './dom.js';
import { icon } from './icons.js';
import { getLanguage, t } from './i18n.js';
import { scopeWalletIds, state } from './store.js';

const MASK = '••••••';

function locale(): string {
  return getLanguage() === 'ar' ? 'ar-u-nu-latn' : getLanguage();
}

/** `usd` and `price` take dollars and show them in the currency chosen in Settings. */
export const fmt = {
  usd: (v: number | null | undefined): string => (state.hidden ? MASK : formatMoney(v, state.money, locale())),
  price: (v: number | null | undefined): string => formatMoneyPrice(v, state.money, locale()),
  /** An amount that is already in the given currency (no conversion). */
  inCurrency: (v: number | null | undefined, code: string): string => (state.hidden ? MASK : formatMoney(v, { code, rate: 1 }, locale())),
  amount: (v: number): string => (state.hidden ? MASK : formatAmount(v, locale())),
  pct: (v: number | null | undefined): string => formatPercent(v, locale()),
  ago: (ts: number): string => timeAgo(ts, Date.now(), locale()),
};

/** Holdings for the selected wallet scope, with the same asset merged into one row. */
export function scopedHoldings(): Holding[] {
  const snap = state.snapshot;
  if (!snap) return [];
  // Only count wallets that still exist, so a removed wallet disappears at once, before the refresh finishes.
  const live = new Set((state.settings.demo ? DEMO_WALLETS : state.wallets).map((w) => w.id));
  if (!state.settings.demo && state.manual.length > 0) live.add('manual');
  const ids = scopeWalletIds();
  const list = snap.holdings.filter((x) => live.has(x.walletId) && (ids === null || ids.has(x.walletId)));
  return mergeHoldings(list);
}

function hueFor(text: string): number {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash % 360;
}

export function avatar(symbol: string, size = 34): HTMLElement {
  const hue = hueFor(symbol);
  return h(
    'span',
    {
      class: 'avatar',
      style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px;background:linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${(hue + 50) % 360} 70% 40%))`,
      'aria-hidden': 'true',
    },
    symbol.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase(),
  );
}

export function chainChip(chainId: string): HTMLElement {
  const chain = getChain(chainId);
  return h('span', { class: 'chip' }, h('i', { class: 'dot', style: `background:${chain.color}` }), chainId === MANUAL_CHAIN_ID ? t('manual.chain') : chain.name);
}

export function changeBadge(pct: number | null | undefined): HTMLElement {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return h('span', { class: 'muted' }, '—');
  return h('span', { class: pct >= 0 ? 'pos' : 'neg' }, fmt.pct(pct));
}

export function card(title: string | null, body: Child[], actions?: Child, className = ''): HTMLElement {
  return h(
    'section',
    { class: `card ${className}`.trim() },
    title || actions ? h('header', { class: 'card-head' }, title ? h('h3', null, title) : null, actions ? h('div', { class: 'card-actions' }, actions) : null) : null,
    ...body,
  );
}

export function emptyState(title: string, text: string, actions: Child[] = []): HTMLElement {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-art' }, icon('wallet', 34)), h('h2', null, title), h('p', null, text), h('div', { class: 'empty-actions' }, ...actions));
}

export function button(label: string, onClick: () => void, variant: 'primary' | 'ghost' | 'danger' = 'ghost', iconName?: string): HTMLButtonElement {
  return h('button', { class: `btn ${variant}`, type: 'button', onclick: onClick }, iconName ? icon(iconName, 16) : null, label);
}

export function iconButton(iconName: string, label: string, onClick: () => void): HTMLButtonElement {
  return h('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, onclick: onClick }, icon(iconName, 17));
}

export function openExternal(url: string): void {
  if (!/^https:\/\//i.test(url)) return;
  if (window.holdsight) void window.holdsight.openExternal(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/** Save a text file: a native "Save as" dialog in the desktop app, a normal download in a browser. Returns false if cancelled. */
export async function saveTextFile(name: string, content: string): Promise<boolean> {
  if (window.holdsight?.saveFile) return window.holdsight.saveFile(name, content);
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function copyText(text: string): Promise<void> {
  if (window.holdsight) await window.holdsight.copy(text);
  else await navigator.clipboard?.writeText(text);
}

/** "Where does this number come from?" for one holding. */
export function sourceDialog(x: Holding): void {
  const chain = getChain(x.chainId);
  const how =
    x.chainId === MANUAL_CHAIN_ID ? t('src.howManual') : chain.kind === 'evm' ? t('src.howEvm') : chain.kind === 'solana' ? t('src.howSolana') : chain.kind === 'bitcoin' ? t('src.howBitcoin') : chain.kind === 'tron' ? t('src.howTron') : t('src.howEvm');
  const line = (label: string, value: Child): HTMLElement => h('div', { class: 'src-line' }, h('div', { class: 'muted small' }, label), h('div', null, value));
  const body: Child[] = [
    line(t('src.balance'), `${fmt.amount(x.amount)} ${x.symbol} · ${how}`),
    line(t('src.price'), x.price === null ? t('src.noPrice') : t('src.priceFrom', { key: x.priceKey ?? '—', price: fmt.price(x.price), change: x.change24h === null ? '—' : fmt.pct(x.change24h) })),
    line(t('src.value'), x.value === null || x.price === null ? '—' : t('src.formula', { amount: fmt.amount(x.amount), price: fmt.price(x.price), value: fmt.usd(x.value) })),
  ];
  if (x.address) body.push(line(t('src.contract'), h('span', { class: 'mono small' }, x.address)));
  if (x.kind === 'staked') body.push(h('p', { class: 'muted small' }, t('src.staked')));
  const m = modal(`${x.symbol} · ${x.chainId === MANUAL_CHAIN_ID ? t('manual.chain') : chain.name}`, body, [button(t('common.close'), () => m.close())]);
}

/** Holding rows shared by the Assets and Staking tables. Click a row to see where its numbers come from. */
export function holdingRow(x: Holding, showKind = false): HTMLElement {
  return h(
    'tr',
    { class: 'clickable', tabindex: '0', title: t('src.title'), onclick: () => sourceDialog(x), onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && sourceDialog(x) },
    h('td', null, h('div', { class: 'asset-cell' }, avatar(x.symbol), h('div', null, h('div', { class: 'asset-symbol' }, x.symbol), h('div', { class: 'asset-name' }, x.name, showKind && x.note ? ` · ${x.note}` : '')))),
    h('td', null, chainChip(x.chainId)),
    h('td', { class: 'num' }, fmt.amount(x.amount)),
    h('td', { class: 'num' }, fmt.price(x.price)),
    h('td', { class: 'num' }, changeBadge(x.change24h)),
    h('td', { class: 'num strong' }, x.value === null ? h('span', { class: 'muted' }, '—') : fmt.usd(x.value)),
  );
}

export function holdingsHead(): HTMLElement {
  return h(
    'thead',
    null,
    h('tr', null, h('th', null, t('assets.asset')), h('th', null, t('assets.network')), h('th', { class: 'num' }, t('assets.amount')), h('th', { class: 'num' }, t('assets.price')), h('th', { class: 'num' }, t('assets.change')), h('th', { class: 'num' }, t('assets.value'))),
  );
}

export function modal(title: string, body: Child[], footer: Child[], onDismiss?: () => void): { close: () => void } {
  const previous = document.activeElement as HTMLElement | null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    previous?.focus?.();
    onDismiss?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  const overlay = h(
    'div',
    { class: 'overlay', onclick: (e: Event) => e.target === overlay && close() },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h3', null, title), h('div', { class: 'modal-body' }, ...body), h('div', { class: 'modal-foot' }, ...footer)),
  );
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  overlay.querySelector<HTMLElement>('input,button')?.focus();
  return { close };
}

export function confirmDialog(message: string, confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (value: boolean) => {
      if (done) return;
      done = true;
      m.close();
      resolve(value);
    };
    const m = modal(
      message,
      [],
      [button(t('common.cancel'), () => finish(false)), button(confirmLabel, () => finish(true), 'danger')],
      () => finish(false),
    );
  });
}
