import { card, emptyState, fmt, holdingRow, holdingsHead, scopedHoldings } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { state } from '../store.js';

export function stakingView(): HTMLElement {
  if (!state.snapshot) return h('div', { class: 'skeleton-wrap' }, h('div', { class: 'skeleton row-skel' }));
  // same "hide balances under $1" choice as on the Assets page, so a few cents of leftover tokens do not count as positions
  const staked = scopedHoldings().filter((x) => x.kind === 'staked' && !(state.settings.hideDust && x.value !== null && x.value < 1));
  if (staked.length === 0) return emptyState(t('staking.empty'), t('staking.emptyText'), []);

  const total = staked.reduce((s, x) => s + (x.value ?? 0), 0);
  const summary = h(
    'div',
    { class: 'grid-2' },
    h('div', { class: 'card stat-card' }, h('div', { class: 'stat-label' }, t('staking.total')), h('div', { class: 'hero-total small' }, fmt.usd(total))),
    h('div', { class: 'card stat-card' }, h('div', { class: 'stat-label' }, t('staking.positions')), h('div', { class: 'hero-total small' }, String(staked.length))),
  );

  return h(
    'div',
    { class: 'stack' },
    summary,
    card(null, [h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, holdingsHead(), h('tbody', null, ...staked.map((x) => holdingRow(x, true)))))]),
  );
}
