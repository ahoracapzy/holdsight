// Dialog to set or clear the average buy price of an asset (in the currency the user paid in, saved on this computer only).

import { CURRENCIES } from '../../core/fx.js';
import { parseDecimal } from '../../core/format.js';
import { button, modal } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { notify, setCostBasis, showToast, state } from '../store.js';

export function buyPriceDialog(priceKey: string, symbol: string): void {
  const existing = state.costBasis[priceKey];
  const input = h('input', { class: 'input mono', type: 'text', inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off', value: existing ? String(existing.price) : '', 'aria-label': t('pnl.price') });
  // the currency the price was paid in: the one saved before, else the one shown in the app
  const start = existing?.currency ?? (CURRENCIES.some((c) => c === state.settings.currency) ? state.settings.currency : 'USD');
  const currency = h('select', { class: 'input select', 'aria-label': t('settings.currency') }, ...CURRENCIES.map((c) => h('option', { value: c, selected: c === start }, c)));
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
  const save = () => {
    const price = parseDecimal(input.value);
    if (price === null || price <= 0 || !setCostBasis(priceKey, symbol, price, currency.value)) {
      msg.textContent = t('pnl.invalid');
      return;
    }
    m.close();
    showToast(t('pnl.saved'));
    notify();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  input.addEventListener('input', () => (msg.textContent = ''));
  const footer = [button(t('common.cancel'), () => m.close())];
  if (existing) {
    footer.push(
      button(t('pnl.clear'), () => {
        setCostBasis(priceKey, symbol, null);
        m.close();
        showToast(t('pnl.cleared'));
        notify();
      }, 'danger'),
    );
  }
  footer.push(button(t('common.save'), save, 'primary'));
  const m = modal(t('pnl.title', { symbol }), [h('p', { class: 'muted small' }, t('pnl.hint')), h('label', { class: 'field' }, h('span', null, t('settings.currency')), currency), h('label', { class: 'field' }, h('span', null, t('pnl.price')), input), msg], footer);
}
