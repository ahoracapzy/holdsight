import { CHAINS, getChain, MANUAL_CHAIN_ID } from '../../core/chains.js';
import { holdingsToCsv } from '../../core/csv.js';
import { holdingPnl } from '../../core/pnl.js';
import type { Holding } from '../../core/types.js';
import { avatar, button, card, changeBadge, chainChip, emptyState, fmt, saveTextFile, scopedHoldings, sourceDialog } from '../components.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { navigate } from '../router.js';
import { hasNoData, notify, persist, rateOf, showToast, state } from '../store.js';
import { buyPriceDialog } from './pnl.js';

type KindFilter = 'all' | 'token' | 'native' | 'staked';

type SortKey = 'asset' | 'network' | 'amount' | 'price' | 'change' | 'value' | 'pnl';

// View-local filter and sort state survives re-renders.
const filters = { query: '', chain: 'all', kind: 'all' as KindFilter };
const sort: { key: SortKey; dir: 'asc' | 'desc' } = { key: 'value', dir: 'desc' };

function sortValue(x: Holding, key: SortKey): string | number | null {
  switch (key) {
    case 'asset':
      return x.symbol.toLowerCase();
    case 'network':
      return x.chainId === MANUAL_CHAIN_ID ? t('manual.chain').toLowerCase() : getChain(x.chainId).name.toLowerCase();
    case 'amount':
      return x.amount;
    case 'price':
      return x.price;
    case 'change':
      return x.change24h;
    case 'value':
      return x.value;
    case 'pnl':
      return holdingPnl(x, state.costBasis, rateOf)?.pnlUsd ?? null;
  }
}

/** Sort rows; rows without a value for the chosen column always go last. */
function sorted(list: Holding[]): Holding[] {
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    if (typeof x === 'string' && typeof y === 'string') return x.localeCompare(y) * dir;
    return ((x as number) - (y as number)) * dir;
  });
}

function head(): HTMLElement {
  const th = (key: SortKey, label: string, num = true) => {
    const active = sort.key === key;
    return h(
      'th',
      { class: num ? 'num' : '', 'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none' },
      h(
        'button',
        {
          class: `th-btn ${active ? 'active' : ''}`,
          type: 'button',
          onclick: () => {
            if (sort.key === key) sort.dir = sort.dir === 'asc' ? 'desc' : 'asc';
            else {
              sort.key = key;
              sort.dir = key === 'asset' || key === 'network' ? 'asc' : 'desc';
            }
            notify();
          },
        },
        label,
        active ? h('span', { class: 'sort-arrow', 'aria-hidden': 'true' }, sort.dir === 'asc' ? '▲' : '▼') : null,
      ),
    );
  };
  return h('thead', null, h('tr', null, th('asset', t('assets.asset'), false), th('network', t('assets.network'), false), th('amount', t('assets.amount')), th('price', t('assets.price')), th('change', t('assets.change')), th('value', t('assets.value')), th('pnl', t('pnl.column'))));
}

function pnlCell(x: Holding): HTMLElement {
  if (!x.priceKey || x.value === null) return h('td', { class: 'num muted' }, '—');
  const p = holdingPnl(x, state.costBasis, rateOf);
  const edit = h('button', { class: 'link-btn', type: 'button', title: p ? t('pnl.edit') : t('pnl.none'), 'aria-label': p ? t('pnl.edit') : t('pnl.set'), onclick: () => buyPriceDialog(x.priceKey!, x.symbol) }, p ? fmt.pct(p.pct) : t('pnl.set'));
  if (!p) return h('td', { class: 'num' }, edit);
  return h('td', { class: 'num' }, h('div', { class: p.pnl >= 0 ? 'pos strong' : 'neg strong' }, state.hidden ? '••••••' : `${p.pnl >= 0 ? '+' : '−'}${fmt.inCurrency(Math.abs(p.pnl), p.currency)}`), h('div', { class: 'small' }, edit));
}

function assetRow(x: Holding): HTMLElement {
  const sub = x.kind === 'staked' || x.chainId === MANUAL_CHAIN_ID ? `${x.name}${x.note ? ` · ${x.note}` : ''}` : x.name;
  return h(
    'tr',
    null,
    h('td', null, h('div', { class: 'asset-cell clickable', tabindex: '0', title: t('src.title'), onclick: () => sourceDialog(x), onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && sourceDialog(x) }, avatar(x.symbol), h('div', null, h('div', { class: 'asset-symbol' }, x.symbol), h('div', { class: 'asset-name' }, sub)))),
    h('td', null, chainChip(x.chainId)),
    h('td', { class: 'num' }, fmt.amount(x.amount)),
    h('td', { class: 'num' }, fmt.price(x.price)),
    h('td', { class: 'num' }, changeBadge(x.change24h)),
    h('td', { class: 'num strong' }, x.value === null ? h('span', { class: 'muted' }, '—') : fmt.usd(x.value)),
    pnlCell(x),
  );
}

export function assetsView(): HTMLElement {
  if (!state.snapshot) return h('div', { class: 'skeleton-wrap' }, h('div', { class: 'skeleton row-skel' }), h('div', { class: 'skeleton row-skel' }));
  if (hasNoData()) {
    return emptyState(t('empty.title'), t('empty.text'), []);
  }

  const all = scopedHoldings();
  const query = filters.query.trim().toLowerCase();
  const visible = all.filter((x) => {
    if (filters.chain !== 'all' && x.chainId !== filters.chain) return false;
    if (filters.kind !== 'all' && x.kind !== filters.kind) return false;
    if (query && !`${x.symbol} ${x.name}`.toLowerCase().includes(query)) return false;
    if (state.settings.hideUnpriced && x.value === null) return false;
    if (state.settings.hideDust && x.value !== null && x.value < 1) return false;
    return true;
  });
  const hiddenCount = all.length - visible.length;

  const search = h('input', {
    class: 'input search',
    type: 'search',
    placeholder: t('assets.search'),
    value: filters.query,
    'aria-label': t('assets.search'),
    oninput: (e: Event) => {
      filters.query = (e.target as HTMLInputElement).value;
      notify(); // the app shell restores focus and caret after re-rendering
    },
  });

  const chainSelect = h(
    'select',
    {
      class: 'input select',
      'aria-label': t('assets.network'),
      onchange: (e: Event) => {
        filters.chain = (e.target as HTMLSelectElement).value;
        notify();
      },
    },
    h('option', { value: 'all', selected: filters.chain === 'all' }, t('assets.allNetworks')),
    ...CHAINS.map((c) => h('option', { value: c.id, selected: filters.chain === c.id }, c.name)),
  );

  const tabs = (['all', 'token', 'native', 'staked'] as KindFilter[]).map((k) =>
    h(
      'button',
      {
        class: `tab ${filters.kind === k ? 'active' : ''}`,
        type: 'button',
        onclick: () => {
          filters.kind = k;
          notify();
        },
      },
      k === 'all' ? t('assets.all') : k === 'token' ? t('assets.tokens') : k === 'native' ? t('assets.native') : t('assets.staked'),
    ),
  );

  const toggle = (label: string, checked: boolean, onChange: (v: boolean) => void) =>
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }), h('span', null, label));

  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h('div', { class: 'search-wrap' }, icon('search', 16), search),
    chainSelect,
    h('div', { class: 'tabs' }, ...tabs),
    button(t('common.exportCsv'), () => {
      const rate = state.money.rate > 0 ? state.money.rate : 1;
      const code = state.money.rate > 0 ? state.money.code : 'USD';
      const csv = holdingsToCsv(sorted(visible), (id) => (id === MANUAL_CHAIN_ID ? t('manual.chain') : getChain(id).name), code, rate, state.costBasis, rateOf);
      void saveTextFile('holdsight-assets.csv', csv).then((ok) => ok && showToast(t('common.saved')));
    }, 'ghost'),
  );
  const toggles = h(
    'div',
    { class: 'toggles' },
    toggle(t('assets.hideDust'), state.settings.hideDust, (v) => {
      state.settings.hideDust = v;
      persist();
      notify();
    }),
    toggle(t('assets.hideUnpriced'), state.settings.hideUnpriced, (v) => {
      state.settings.hideUnpriced = v;
      persist();
      notify();
    }),
    hiddenCount > 0 ? h('span', { class: 'muted small' }, t('assets.hiddenCount', { n: hiddenCount })) : null,
  );

  const table =
    visible.length === 0
      ? h('p', { class: 'muted center pad' }, t('assets.none'))
      : h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, head(), h('tbody', null, ...sorted(visible).map((x) => assetRow(x)))));

  return h('div', { class: 'stack' }, card(null, [toolbar, toggles]), card(null, [table]));
}

export { navigate };
