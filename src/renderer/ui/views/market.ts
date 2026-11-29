// Market page: a watchlist of coins and the current cost of a transfer on each network.

import { getChain } from '../../core/chains.js';
import { demoFetch } from '../../core/demo.js';
import { setFetch } from '../../core/http.js';
import { COINS, coinById, fetchBitcoinFees, fetchCoinPrices, fetchGas, type BitcoinFees, type GasInfo } from '../../core/market.js';
import type { PriceInfo } from '../../core/prices.js';
import { avatar, button, card, changeBadge, chainChip, fmt, iconButton, modal } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { addToWatchlist, notify, removeFromWatchlist, showToast, state } from '../store.js';

interface Loaded {
  key: string;
  prices: Map<string, PriceInfo>;
  failed: boolean;
  gas: GasInfo[];
  btc: BitcoinFees | null;
  at: number;
}

let loaded: Loaded | null = null;
let loadingKey: string | null = null;

/** Forget cached data so the next visit loads fresh numbers. */
export function resetMarket(): void {
  loaded = null;
  loadingKey = null;
}

async function load(key: string): Promise<void> {
  loadingKey = key;
  setFetch(state.settings.demo ? demoFetch : null);
  const [coins, gas, btc] = await Promise.all([fetchCoinPrices(state.watchlist).catch(() => ({ prices: new Map<string, PriceInfo>(), failed: true })), fetchGas().catch(() => [] as GasInfo[]), fetchBitcoinFees()]);
  if (loadingKey !== key) return;
  loaded = { key, prices: coins.prices, failed: coins.failed, gas, btc, at: Date.now() };
  loadingKey = null;
  notify();
}

function addCoinDialog(): void {
  const available = COINS.filter((c) => !state.watchlist.includes(c.id));
  const select = h('select', { class: 'input select', 'aria-label': t('market.pickCoin') }, ...available.map((c) => h('option', { value: c.id }, `${c.name} (${c.symbol})`)));
  const m = modal(
    t('market.addCoin'),
    [h('label', { class: 'field' }, h('span', null, t('market.coin')), select)],
    [
      button(t('common.cancel'), () => m.close()),
      button(
        t('common.add'),
        () => {
          if (select.value && addToWatchlist(select.value)) {
            resetMarket();
            m.close();
            notify();
          } else showToast(t('common.error'), 'error');
        },
        'primary',
        'plus',
      ),
    ],
  );
}

export function marketView(): HTMLElement {
  const key = `${state.settings.demo}|${state.watchlist.join(',')}`;
  const stale = loaded !== null && Date.now() - loaded.at > 120_000;
  if ((loaded?.key !== key || stale) && loadingKey !== key) void load(key);
  const data = loaded && loaded.key === key ? loaded : null;

  const rows = state.watchlist.map((id) => {
    const coin = coinById(id);
    if (!coin) return null;
    const info = data?.prices.get(id);
    return h(
      'tr',
      null,
      h('td', null, h('div', { class: 'asset-cell' }, avatar(coin.symbol), h('div', null, h('div', { class: 'asset-symbol' }, coin.symbol), h('div', { class: 'asset-name' }, coin.name)))),
      h('td', { class: 'num' }, data ? (info ? fmt.price(info.price) : h('span', { class: 'muted' }, '—')) : h('span', { class: 'skeleton inline-skel' })),
      h('td', { class: 'num' }, info ? changeBadge(info.change24h) : h('span', { class: 'muted' }, '—')),
      h('td', { class: 'num' }, iconButton('trash', t('wallets.remove'), () => {
        removeFromWatchlist(id);
        resetMarket();
        notify();
      })),
    );
  });

  const watchlist = card(
    t('market.watchlist'),
    [
      state.watchlist.length === 0
        ? h('p', { class: 'muted center pad' }, t('market.empty'))
        : h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, t('market.coin')), h('th', { class: 'num' }, t('assets.price')), h('th', { class: 'num' }, t('assets.change')), h('th', null))), h('tbody', null, ...rows))),
      data?.failed ? h('p', { class: 'muted small' }, t('warn.prices')) : null,
    ],
    button(t('market.addCoin'), addCoinDialog, 'ghost', 'plus'),
  );

  const feeRows: HTMLElement[] = [];
  if (data) {
    for (const g of data.gas) {
      feeRows.push(
        h(
          'li',
          { class: 'fee-row' },
          chainChip(g.chainId),
          h('span', { class: 'grow' }),
          g.gwei === null ? h('span', { class: 'muted' }, t('market.unavailable')) : h('span', { class: 'strong' }, `${g.gwei < 1 ? g.gwei.toFixed(3) : g.gwei.toFixed(1)} gwei`),
          g.transferUsd !== null ? h('span', { class: 'muted small fee-cost' }, t('market.transfer', { cost: fmt.price(g.transferUsd) })) : null,
        ),
      );
    }
    if (data.btc) {
      const b = data.btc;
      feeRows.push(
        h('li', { class: 'fee-row' }, chainChip('bitcoin'), h('span', { class: 'grow' }), h('span', { class: 'strong' }, `${t('market.fast')} ${b.fast} · ${t('market.medium')} ${b.medium} · ${t('market.slow')} ${b.slow}`), h('span', { class: 'muted small fee-cost' }, 'sat/vB')),
      );
    }
  }
  const fees = card(t('market.fees'), [
    h('p', { class: 'muted small' }, t('market.feesHint')),
    !data ? h('div', { class: 'skeleton row-skel' }) : feeRows.length === 0 ? h('p', { class: 'muted center pad' }, t('market.unavailable')) : h('ul', { class: 'plain-list fee-list' }, ...feeRows),
  ]);

  return h('div', { class: 'stack' }, watchlist, fees);
}

export { getChain };
