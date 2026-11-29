// "Exchange and manual holdings": coins the user types in by hand. Shown on the Wallets page.

import { parseDecimal } from '../../core/format.js';
import { COINS, coinById, coinKey } from '../../core/market.js';
import { MAX_AMOUNT, MAX_MANUAL } from '../../core/manual.js';
import { avatar, button, card, confirmDialog, iconButton, modal } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { addManualHolding, notify, refresh, removeManualHolding, setCostBasis, showToast, state, updateManualHolding } from '../store.js';
import { formatAmount } from '../../core/format.js';

export function manualDialog(editId?: string): void {
  const editing = editId ? state.manual.find((m) => m.id === editId) : undefined;
  const coin = h('select', { class: 'input select', 'aria-label': t('manual.coin'), disabled: !!editing }, ...COINS.map((c) => h('option', { value: c.id, selected: editing ? c.id === editing.coinId : c.id === 'bitcoin' }, `${c.symbol} · ${c.name}`)));
  const amount = h('input', { class: 'input mono', type: 'text', inputmode: 'decimal', placeholder: '0.0', autocomplete: 'off', value: editing ? String(editing.amount) : '', 'aria-label': t('manual.amount') });
  const place = h('input', { class: 'input', type: 'text', maxlength: 40, placeholder: t('manual.placePlaceholder'), value: editing?.place ?? '', 'aria-label': t('manual.place') });
  const price = h('input', { class: 'input mono', type: 'text', inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off', 'aria-label': t('manual.buyPrice') });
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });

  const save = () => {
    const value = parseDecimal(amount.value);
    if (value === null || value <= 0 || value > MAX_AMOUNT) {
      msg.textContent = t('manual.invalidAmount');
      return;
    }
    if (editing) {
      if (!updateManualHolding(editing.id, value, place.value)) {
        msg.textContent = t('manual.invalidAmount');
        return;
      }
      showToast(t('manual.saved'));
    } else {
      let buy: number | null = null;
      if (price.value.trim() !== '') {
        buy = parseDecimal(price.value);
        if (buy === null || buy <= 0) {
          msg.textContent = t('manual.invalidPrice');
          return;
        }
      }
      if (state.manual.length >= MAX_MANUAL) {
        msg.textContent = t('manual.limit', { n: MAX_MANUAL });
        return;
      }
      const added = addManualHolding(coin.value, value, place.value);
      if (!added) {
        msg.textContent = t('manual.invalidAmount');
        return;
      }
      if (buy !== null) setCostBasis(coinKey(added.coinId), coinById(added.coinId)?.symbol ?? '', buy);
      showToast(t('manual.added'));
    }
    m.close();
    notify();
    void refresh();
  };
  for (const el of [amount, place, price]) {
    el.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    el.addEventListener('input', () => (msg.textContent = ''));
  }

  const body: HTMLElement[] = [h('label', { class: 'field' }, h('span', null, t('manual.coin')), coin), h('label', { class: 'field' }, h('span', null, t('manual.amount')), amount), h('label', { class: 'field' }, h('span', null, t('manual.place')), place)];
  if (!editing) body.push(h('label', { class: 'field' }, h('span', null, t('manual.buyPrice')), price));
  body.push(msg);
  const m = modal(editing ? t('manual.edit') : t('manual.add'), body, [button(t('common.cancel'), () => m.close()), button(t('common.save'), save, 'primary')]);
}

export function manualCard(): HTMLElement {
  const rows = state.manual.map((m) => {
    const coin = coinById(m.coinId);
    const symbol = coin?.symbol ?? m.coinId;
    return h(
      'li',
      { class: 'wallet-row' },
      h('div', { class: 'wallet-main asset-cell' }, avatar(symbol, 30), h('div', null, h('div', { class: 'wallet-name' }, `${formatAmount(m.amount)} ${symbol}`, m.place ? h('span', { class: 'badge kind' }, m.place) : null), h('div', { class: 'muted small' }, coin?.name ?? ''))),
      h(
        'div',
        { class: 'row-actions' },
        iconButton('sliders', t('manual.edit'), () => manualDialog(m.id)),
        iconButton('trash', t('manual.remove'), () => {
          void confirmDialog(t('manual.removeConfirm'), t('manual.remove')).then((ok) => {
            if (!ok) return;
            removeManualHolding(m.id);
            showToast(t('manual.removed'));
            notify();
            void refresh();
          });
        }),
      ),
    );
  });
  return card(
    t('manual.title'),
    [h('p', { class: 'muted small' }, t('manual.hint')), rows.length === 0 ? h('p', { class: 'muted small' }, t('manual.none')) : h('ul', { class: 'plain-list' }, ...rows)],
    button(t('manual.add'), () => manualDialog(), 'primary', 'plus'),
    'manual-card',
  );
}
