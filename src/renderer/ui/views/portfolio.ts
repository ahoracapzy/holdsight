import { MANUAL_CHAIN_ID } from '../../core/chains.js';
import { mapLimit } from '../../core/http.js';
import { portfolioInsights, type Insight } from '../../core/insights.js';
import { allocationByAsset, allocationByChain, portfolioChange24h } from '../../core/portfolio.js';
import { totalPnl } from '../../core/pnl.js';
import { HISTORY_RANGES, pointsInRange, type HistoryRange } from '../../core/snapshots.js';
import { fetchPriceChart } from '../../core/prices.js';
import type { Holding } from '../../core/types.js';
import { areaChart, colorFor, donut } from '../charts.js';
import { avatar, button, card, changeBadge, chainChip, emptyState, fmt, scopedHoldings } from '../components.js';
import { h, type Child } from '../dom.js';
import { icon } from '../icons.js';
import { getLanguage, t } from '../i18n.js';
import { activeWallets, hasNoData, notify, rateOf, refresh, setDemo, state } from '../store.js';
import { navigate } from '../router.js';
import { manualDialog } from './manual.js';
import { addWalletDialog } from './wallets.js';

const STABLES = new Set(['USDT', 'USDC', 'DAI', 'BUSD', 'FDUSD', 'USDe', 'USDC.e', 'USDbC', 'TUSD']);

// ---- 30-day trend, computed from current holdings x historical prices ----
let trendKey = '';
let trendValues: number[] | null = null;
let trendFailed = false;

async function loadTrend(holdings: Holding[], key: string): Promise<void> {
  trendKey = key;
  trendValues = null;
  trendFailed = false;
  const top = holdings.filter((x) => x.priceKey && (x.value ?? 0) > 0).slice(0, 8);
  if (top.length === 0) return;
  try {
    const series = await mapLimit(top, 4, async (x) => ({ amount: x.amount, points: await fetchPriceChart(x.priceKey!, 30) }));
    if (trendKey !== key) return;
    const usable = series.filter((s) => s.points.length >= 7);
    if (usable.length === 0) throw new Error('no data');
    const n = Math.min(...usable.map((s) => s.points.length));
    trendValues = Array.from({ length: n }, (_, i) => usable.reduce((sum, s) => sum + s.amount * s.points[s.points.length - n + i]!.price, 0));
  } catch {
    if (trendKey === key) trendFailed = true;
  }
  if (trendKey === key) notify();
}

let historyRange: HistoryRange = '30d';
const RANGE_LABEL: Record<HistoryRange, 'dash.range7d' | 'dash.range30d' | 'dash.range90d' | 'dash.rangeAll'> = { '7d': 'dash.range7d', '30d': 'dash.range30d', '90d': 'dash.range90d', all: 'dash.rangeAll' };

function historyCard(): HTMLElement {
  const all = state.valueHistory;
  if (all.length < 2) return card(t('dash.history'), [h('p', { class: 'muted small' }, t('dash.historyEmpty'))]);
  const pts = pointsInRange(all, historyRange);
  const tabs = h('div', { class: 'tabs' }, ...HISTORY_RANGES.map((r) => h('button', { class: `tab ${historyRange === r ? 'active' : ''}`, type: 'button', onclick: () => {
    historyRange = r;
    notify();
  } }, t(RANGE_LABEL[r]))));
  if (pts.length < 2) return card(t('dash.history'), [h('p', { class: 'muted small' }, t('dash.rangeEmpty'))], tabs, 'history-card');
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const pct = first.v > 0 ? ((last.v - first.v) / first.v) * 100 : null;
  const lang = getLanguage() === 'ar' || getLanguage() === 'fa' ? `${getLanguage()}-u-nu-latn` : getLanguage();
  const date = new Date(first.t).toLocaleDateString(lang, { dateStyle: 'medium' });
  return card(
    t('dash.history'),
    [
      h('div', { class: 'trend' }, state.hidden ? h('div', { class: 'trend-hidden muted' }, icon('eye-off', 20)) : areaChart(pts.map((p) => p.v)), h('div', { class: 'muted small' }, pct === null ? t('dash.historyNote') : `${t('dash.historyChange', { pct: fmt.pct(pct), date })} · ${t('dash.historyNote')}`)),
    ],
    tabs,
    'history-card',
  );
}

function insightText(i: Insight): string {
  switch (i.id) {
    case 'concentration':
      return t('insights.concentration', { symbol: String(i.params.symbol), pct: Number(i.params.pct) });
    case 'unpriced':
      return t('insights.unpriced', { n: Number(i.params.n) });
    case 'mover':
      return t('insights.mover', { symbol: String(i.params.symbol), pct: fmt.pct(Number(i.params.pct)), usd: fmt.usd(Math.abs(Number(i.params.usd))) });
    case 'manual':
      return t('insights.manual');
  }
}

function insightsCard(holdings: Holding[]): HTMLElement | null {
  const list = portfolioInsights(holdings);
  if (list.length === 0) return null;
  return card(t('insights.title'), [h('ul', { class: 'insights' }, ...list.map((i) => h('li', { class: `insight ${i.level}` }, icon(i.level === 'warn' ? 'alert' : 'shield', 15), h('span', null, insightText(i)))))], undefined, 'insights-card');
}

function statTile(label: string, value: string, hint?: string): HTMLElement {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), hint ? h('div', { class: 'stat-hint' }, hint) : null);
}

export function portfolioView(): HTMLElement {
  const wallets = activeWallets();
  const snap = state.snapshot;

  if (hasNoData()) {
    return emptyState(t('empty.title'), t('empty.text'), [
      button(t('empty.add'), () => {
        navigate('wallets');
        addWalletDialog();
      }, 'primary', 'plus'),
      button(t('empty.manual'), () => {
        navigate('wallets');
        manualDialog();
      }, 'ghost'),
      button(t('empty.demo'), () => {
        setDemo(true);
        void refresh();
      }, 'ghost'),
    ]);
  }
  if (!snap) {
    return h('div', { class: 'skeleton-wrap' }, h('div', { class: 'skeleton hero-skel' }), h('div', { class: 'skeleton row-skel' }), h('div', { class: 'skeleton row-skel' }));
  }

  const holdings = scopedHoldings();
  const total = holdings.reduce((s, x) => s + (x.value ?? 0), 0);
  const change = portfolioChange24h(holdings);
  const byChain = allocationByChain(holdings);
  const byAsset = allocationByAsset(holdings);
  const stakedValue = holdings.filter((x) => x.kind === 'staked').reduce((s, x) => s + (x.value ?? 0), 0);
  const stableValue = holdings.filter((x) => STABLES.has(x.symbol)).reduce((s, x) => s + (x.value ?? 0), 0);
  // Networks that really hold something (manual holdings are not a network).
  const activeNetworks = byChain.filter((a) => a.key !== MANUAL_CHAIN_ID).length;

  const pnl = totalPnl(holdings, state.costBasis, rateOf);
  const key = `${snap.fetchedAt}|${state.scope}`;
  if (trendKey !== key) void loadTrend(holdings, key);

  const trendBox =
    trendValues && trendValues.length > 1
      ? h('div', { class: 'trend' }, h('div', { class: 'trend-title' }, h('span', null, t('dash.trend')), h('span', { class: 'muted small' }, t('dash.trendNote'))), state.hidden ? h('div', { class: 'trend-hidden muted' }, icon('eye-off', 20)) : areaChart(trendValues))
      : h('div', { class: 'trend' }, h('div', { class: 'trend-title' }, h('span', null, t('dash.trend'))), trendFailed ? h('div', { class: 'muted small trend-empty' }, t('dash.trendUnavailable')) : h('div', { class: 'skeleton trend-skel' }));

  const hero = h(
    'section',
    { class: 'card hero' },
    h(
      'div',
      { class: 'hero-main' },
      h('div', { class: 'hero-label' }, t('dash.totalBalance')),
      h('div', { class: 'hero-total' }, fmt.usd(total)),
      h('div', { class: 'hero-meta' }, change === null ? null : h('span', { class: `pill ${change >= 0 ? 'pill-pos' : 'pill-neg'}` }, changeBadgeText(change), h('em', null, ' 24h')), pnl === null ? null : h('span', { class: `pill ${pnl.pnl >= 0 ? 'pill-pos' : 'pill-neg'}`, title: t('pnl.totalHint', { amount: state.hidden ? '••••••' : `${pnl.pnl >= 0 ? '+' : '−'}${fmt.usd(Math.abs(pnl.pnl))}`, n: pnl.count, pct: Math.round(pnl.coverage * 100) }) }, `${t('pnl.total')} ${state.hidden ? '' : fmt.pct(pnl.pct)}`.trim()), h('span', { class: 'muted' }, wallets.length === 0 || activeNetworks === 0 ? t('dash.manualOnly') : activeNetworks === 1 ? t('dash.acrossOne') : t('dash.across', { n: activeNetworks }))),
    ),
    trendBox,
  );

  if (holdings.length === 0) {
    return h('div', { class: 'stack' }, hero, card(null, [h('p', { class: 'muted center pad' }, t('dash.nothingYet'))]));
  }

  const networkCard = card(t('dash.byNetwork'), [
    h(
      'div',
      { class: 'donut-row' },
      h('div', { class: 'donut-wrap' }, state.hidden ? donut([]) : donut(byChain), h('div', { class: 'donut-center' }, h('strong', null, String(activeNetworks)), h('span', null, t('dash.networks')))),
      h('ul', { class: 'legend' }, ...byChain.slice(0, 6).map((a, i) => h('li', null, h('i', { class: 'dot', style: `background:${colorFor(i, a.color)}` }), h('span', { class: 'legend-name' }, a.label), h('span', { class: 'legend-val' }, `${(a.share * 100).toFixed(a.share < 0.1 ? 1 : 0)}%`)))),
    ),
  ]);

  const assetCard = card(t('dash.byAsset'), [
    h(
      'ul',
      { class: 'bars' },
      ...byAsset.slice(0, 6).map((a, i) =>
        h('li', null, h('div', { class: 'bar-top' }, h('span', null, a.label), h('span', { class: 'muted' }, `${(a.share * 100).toFixed(a.share < 0.1 ? 1 : 0)}%`)), h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${Math.max(2, a.share * 100)}%;background:${colorFor(i)}` }))),
      ),
    ),
  ]);

  const statsCard = card(null, [
    h('div', { class: 'stats' }, statTile(t('dash.staked'), fmt.usd(stakedValue)), statTile(t('dash.stablecoins'), fmt.usd(stableValue)), statTile(t('dash.wallets'), String(wallets.length)), statTile(t('dash.networks'), String(activeNetworks))),
  ]);

  const top = holdings.slice(0, 8);
  const topCard = card(
    t('dash.topHoldings'),
    [
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'table compact' },
          h('tbody', null, ...top.map((x) => h('tr', null, h('td', null, h('div', { class: 'asset-cell' }, avatar(x.symbol, 30), h('div', null, h('div', { class: 'asset-symbol' }, x.symbol), h('div', { class: 'asset-name' }, x.name)))), h('td', null, chainChip(x.chainId)), h('td', { class: 'num muted' }, fmt.amount(x.amount)), h('td', { class: 'num' }, changeBadge(x.change24h)), h('td', { class: 'num strong' }, x.value === null ? h('span', { class: 'muted' }, '—') : fmt.usd(x.value))))),
        ),
      ),
    ],
    button(t('dash.viewAll'), () => navigate('assets'), 'ghost'),
  );

  const history = !state.settings.demo && state.scope === 'all' ? historyCard() : null;
  return h('div', { class: 'stack' }, hero, insightsCard(holdings), history, h('div', { class: 'grid-3' }, networkCard, assetCard, statsCard), topCard);
}

function changeBadgeText(pct: number): Child {
  return fmt.pct(pct);
}
