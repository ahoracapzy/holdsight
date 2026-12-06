// Risk page: how the holdings you own today behaved, compared with Bitcoin and Ethereum.
// Numbers come from daily prices (DefiLlama) and the pure functions in core/risk.ts.

import { mapLimit } from '../../core/http.js';
import { fetchPriceChart } from '../../core/prices.js';
import { betaTo, concentration, constantHoldingsSeries, correlationTo, dailyReturns, riskSummary, stressImpact, type Leg, type RiskSummary } from '../../core/risk.js';
import type { Holding } from '../../core/types.js';
import { button, card, emptyState, fmt, scopedHoldings } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { notify, state } from '../store.js';

const TOP = 10;
const STRESS = [-10, -30, -50];

interface Result {
  days: number;
  used: number;
  coveragePct: number;
  you: RiskSummary;
  btc: RiskSummary | null;
  eth: RiskSummary | null;
  beta: number | null;
  corr: number | null;
}

let period: 30 | 90 = 90;
let loadedKey = '';
let loading = false;
let failed = false;
let result: Result | null = null;

async function load(holdings: Holding[], key: string): Promise<void> {
  loadedKey = key;
  loading = true;
  failed = false;
  result = null;
  const total = holdings.reduce((s, x) => s + (x.value ?? 0), 0);
  const top = [...holdings].sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, TOP);
  try {
    const [legsRaw, btc, eth] = await Promise.all([
      mapLimit(top, 4, async (x): Promise<Leg & { value: number }> => ({ amount: x.amount, value: x.value ?? 0, points: await fetchPriceChart(x.priceKey!, period).catch(() => []) })),
      fetchPriceChart('coingecko:bitcoin', period).catch(() => []),
      fetchPriceChart('coingecko:ethereum', period).catch(() => []),
    ]);
    if (loadedKey !== key) return;
    const usable = legsRaw.filter((l) => l.points.length >= 7);
    const values = constantHoldingsSeries(usable);
    if (values.length < 7) throw new Error('no data');
    const covered = usable.reduce((s, l) => s + l.value, 0);
    const youReturns = dailyReturns(values);
    const btcPrices = btc.map((p) => p.price);
    const ethPrices = eth.map((p) => p.price);
    const btcReturns = dailyReturns(btcPrices);
    result = {
      days: values.length,
      used: usable.length,
      coveragePct: total > 0 ? (covered / total) * 100 : 0,
      you: riskSummary(values),
      btc: btcPrices.length >= 7 ? riskSummary(btcPrices) : null,
      eth: ethPrices.length >= 7 ? riskSummary(ethPrices) : null,
      beta: betaTo(youReturns, btcReturns),
      corr: correlationTo(youReturns, btcReturns),
    };
  } catch {
    if (loadedKey === key) failed = true;
  }
  if (loadedKey === key) {
    loading = false;
    notify();
  }
}

// A number inside right-to-left text (Arabic, Persian) can lose its sign or its % position: keep each number in its own left-to-right island.
const ltr = (s: string): string => `\u2066${s}\u2069`;
const plain = (v: number | null): string => (v === null || !Number.isFinite(v) ? '—' : ltr(`${v.toFixed(1)}%`));
const signed = (v: number | null): string => (v === null || !Number.isFinite(v) ? '—' : ltr(fmt.pct(Number(v.toFixed(1)))));

function compareTable(r: Result): HTMLElement {
  const cols: [string, RiskSummary | null][] = [[t('risk.you'), r.you], ['Bitcoin', r.btc], ['Ethereum', r.eth]];
  const line = (label: string, pick: (s: RiskSummary) => string): HTMLElement =>
    h('tr', null, h('td', null, label), ...cols.map(([, s]) => h('td', { class: 'num' }, s ? pick(s) : '—')));
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table' },
      h('thead', null, h('tr', null, h('th', null, ''), ...cols.map(([name]) => h('th', { class: 'num' }, name)))),
      h(
        'tbody',
        null,
        line(t('risk.metricReturn'), (s) => signed(s.returnPct)),
        line(t('risk.metricVol'), (s) => plain(s.volatilityPct)),
        line(t('risk.metricDrawdown'), (s) => plain(s.maxDrawdownPct)),
        line(t('risk.metricBest'), (s) => signed(s.bestWorst?.best ?? null)),
        line(t('risk.metricWorst'), (s) => signed(s.bestWorst?.worst ?? null)),
      ),
    ),
  );
}

function stressCard(r: Result): HTMLElement {
  if (r.beta === null) return card(t('risk.stress'), [h('p', { class: 'muted small' }, t('risk.noBeta'))]);
  const beta = r.beta;
  return card(t('risk.stress'), [
    h(
      'ul',
      { class: 'plain-list' },
      ...STRESS.map((shock) => {
        const impact = stressImpact(beta, shock);
        return h('li', { class: 'risk-line' }, h('span', null, t('risk.stressRow', { shock: String(Math.abs(shock)) })), h('strong', { class: 'neg' }, t('risk.stressImpact', { pct: plain(impact) })));
      }),
    ),
    h('p', { class: 'muted small' }, t('risk.stressNote', { beta: beta.toFixed(2), corr: r.corr === null ? '—' : r.corr.toFixed(2) })),
  ]);
}

function concentrationCard(holdings: Holding[]): HTMLElement {
  const total = holdings.reduce((s, x) => s + (x.value ?? 0), 0);
  if (total <= 0) return card(t('risk.concentration'), [h('p', { class: 'muted small' }, t('dash.nothingYet'))]);
  const c = concentration(holdings.map((x) => (x.value ?? 0) / total));
  const label = c.effectiveCount >= 5 ? t('risk.spread') : c.effectiveCount >= 3 ? t('risk.mid') : t('risk.high');
  const body = state.hidden
    ? [h('p', { class: 'muted small' }, label)]
    : [h('div', { class: 'risk-line' }, h('span', null, t('risk.top')), h('strong', null, `${(c.top * 100).toFixed(1)}%`)), h('div', { class: 'risk-line' }, h('span', null, t('risk.effective', { n: c.effectiveCount.toFixed(1) })), h('strong', null, label))];
  return card(t('risk.concentration'), body);
}

export function riskView(): HTMLElement {
  const snap = state.snapshot;
  const holdings = scopedHoldings().filter((x) => x.priceKey && (x.value ?? 0) > 0 && x.amount > 0);
  if (!snap || holdings.length === 0) return emptyState(t('nav.risk'), t('dash.nothingYet'), []);

  const key = `${snap.fetchedAt}|${state.scope}|${period}|${state.settings.demo}`;
  if (loadedKey !== key) void load(holdings, key);

  const tabs = h(
    'div',
    { class: 'tabs' },
    ...([30, 90] as const).map((d) =>
      h('button', { class: `tab ${period === d ? 'active' : ''}`, type: 'button', onclick: () => {
        period = d;
        notify();
      } }, t(d === 30 ? 'dash.range30d' : 'dash.range90d')),
    ),
  );

  let overview: HTMLElement;
  if (result) {
    overview = card(t('risk.overview'), [h('p', { class: 'muted small' }, t('risk.coverage', { n: String(result.used), pct: String(Math.round(result.coveragePct)), days: String(result.days) })), compareTable(result)], tabs);
  } else if (failed) {
    overview = card(t('risk.overview'), [h('p', { class: 'muted center pad' }, t('risk.unavailable')), h('div', { class: 'btn-row' }, button(t('warn.retry'), () => {
      loadedKey = '';
      notify();
    }, 'ghost'))], tabs);
  } else {
    overview = card(t('risk.overview'), [h('div', { class: 'skeleton trend-skel' }), loading ? h('p', { class: 'muted small' }, t('top.loading')) : null], tabs);
  }

  return h('div', { class: 'stack' }, overview, result ? stressCard(result) : null, concentrationCard(holdings), h('p', { class: 'muted small safe-note' }, t('risk.disclaimer')));
}
