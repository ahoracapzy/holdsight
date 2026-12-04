// Alerts page: price alerts that send a desktop notification.

import { parsePrice } from '../../core/alerts.js';
import { evaluateGoals } from '../../core/goals.js';
import { formatPrice } from '../../core/format.js';
import { COINS, coinById } from '../../core/market.js';
import { avatar, button, card, fmt, iconButton, modal } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { addAlert, addGoal, checkAlerts, notify, rearmAlert, removeAlert, removeGoal, showToast, state } from '../store.js';

function newAlertDialog(): void {
  const coin = h('select', { class: 'input select', 'aria-label': t('market.coin') }, ...COINS.map((c) => h('option', { value: c.id }, `${c.name} (${c.symbol})`)));
  const direction = h('select', { class: 'input select', 'aria-label': t('alerts.when') }, h('option', { value: 'above' }, t('alerts.above')), h('option', { value: 'below' }, t('alerts.below')));
  const target = h('input', { class: 'input mono', type: 'text', inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off', 'aria-label': t('alerts.target') });
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
  const save = () => {
    const price = parsePrice(target.value);
    if (price === null) {
      msg.textContent = t('alerts.invalid');
      return;
    }
    if (!addAlert(coin.value, direction.value as 'above' | 'below', price)) {
      msg.textContent = t('common.error');
      return;
    }
    m.close();
    notify();
    void checkAlerts();
  };
  target.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  const m = modal(
    t('alerts.new'),
    [
      h('label', { class: 'field' }, h('span', null, t('market.coin')), coin),
      h('label', { class: 'field' }, h('span', null, t('alerts.when')), direction),
      h('label', { class: 'field' }, h('span', null, t('alerts.target')), target),
      msg,
    ],
    [button(t('common.cancel'), () => m.close()), button(t('common.save'), save, 'primary', 'plus')],
  );
}

function newGoalDialog(): void {
  const kind = h('select', { class: 'input select', 'aria-label': t('goals.kind') }, h('option', { value: 'value' }, t('goals.kindValue')), h('option', { value: 'coin' }, t('goals.kindCoin')));
  const symbol = h('input', { class: 'input mono', type: 'text', maxlength: 20, placeholder: 'BTC', autocomplete: 'off', 'aria-label': t('goals.symbol') });
  const target = h('input', { class: 'input mono', type: 'text', inputmode: 'decimal', placeholder: '0', autocomplete: 'off', 'aria-label': t('alerts.target') });
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
  const save = () => {
    const amount = parsePrice(target.value);
    if (amount === null || (kind.value === 'coin' && !symbol.value.trim())) {
      msg.textContent = t('goals.invalid');
      return;
    }
    if (!addGoal(kind.value as 'value' | 'coin', kind.value === 'coin' ? symbol.value : null, amount)) {
      msg.textContent = t('goals.invalid');
      return;
    }
    m.close();
    notify();
  };
  target.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  const m = modal(
    t('goals.add'),
    [h('label', { class: 'field' }, h('span', null, t('goals.kind')), kind), h('label', { class: 'field' }, h('span', null, t('goals.symbol')), symbol), h('label', { class: 'field' }, h('span', null, t('alerts.target')), target), msg],
    [button(t('common.cancel'), () => m.close()), button(t('common.save'), save, 'primary', 'plus')],
  );
}

function goalsCard(): HTMLElement {
  const { progress } = evaluateGoals(state.goals, state.snapshot?.holdings ?? []);
  const items = progress.map(({ goal, current, pct, reached }) => {
    const target = goal.kind === 'value' ? `$${goal.target.toLocaleString('en-US')}` : fmt.amount(goal.target);
    const text = goal.kind === 'value' ? t('goals.ruleValue', { target }) : t('goals.ruleCoin', { target, symbol: goal.symbol ?? '' });
    const now = state.hidden ? '••••••' : goal.kind === 'value' ? `$${Math.round(current).toLocaleString('en-US')}` : fmt.amount(current);
    return h(
      'li',
      { class: 'wallet-row goal-row' },
      h('div', { class: 'wallet-main' }, h('div', { class: 'wallet-name' }, text, reached ? h('span', { class: 'badge kind' }, t('goals.reached')) : null), h('div', { class: 'goal-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${pct.toFixed(1)}%` })), h('div', { class: 'muted small' }, `${pct.toFixed(0)}% · ${now}`)),
      h('div', { class: 'row-actions' }, iconButton('trash', t('wallets.remove'), () => {
        removeGoal(goal.id);
        notify();
      })),
    );
  });
  return card(t('goals.title'), [state.goals.length === 0 ? h('p', { class: 'muted center pad' }, t('goals.empty')) : h('ul', { class: 'plain-list' }, ...items)], button(t('goals.add'), newGoalDialog, 'ghost', 'plus'));
}

export function alertsView(): HTMLElement {
  const items = state.alerts.map((a) => {
    const c = coinById(a.coinId);
    const symbol = c?.symbol ?? a.coinId;
    const text = t(a.direction === 'above' ? 'alerts.ruleAbove' : 'alerts.ruleBelow', { coin: symbol, price: formatPrice(a.target) });
    return h(
      'li',
      { class: 'wallet-row alert-row' },
      avatar(symbol),
      h('div', { class: 'wallet-main' }, h('div', { class: 'wallet-name' }, text), h('div', { class: 'muted small' }, a.active ? t('alerts.active') : t('alerts.triggered', { time: new Date(a.triggeredAt ?? a.createdAt).toLocaleString(document.documentElement.lang || 'en') }))),
      a.active ? null : button(t('alerts.rearm'), () => {
        rearmAlert(a.id);
        notify();
        void checkAlerts();
      }),
      iconButton('trash', t('wallets.remove'), () => {
        removeAlert(a.id);
        notify();
      }),
    );
  });

  const list = card(
    t('nav.alerts'),
    [state.alerts.length === 0 ? h('p', { class: 'muted center pad' }, t('alerts.none')) : h('ul', { class: 'plain-list' }, ...items), h('p', { class: 'muted small safe-note' }, t('alerts.note'))],
    button(t('alerts.new'), newAlertDialog, 'primary', 'plus'),
  );

  const test = card(t('settings.notifications'), [
    h('div', { class: 'btn-row' }, button(t('alerts.test'), () => {
      void (window.holdsight?.notify?.(t('app.name'), t('alerts.testBody')) ?? Promise.resolve(false)).then((ok) => showToast(ok ? t('alerts.testBody') : t('alerts.unsupported'), ok ? 'ok' : 'error'));
    }, 'ghost', 'bell')),
  ]);
  return h('div', { class: 'stack' }, list, goalsCard(), test);
}
