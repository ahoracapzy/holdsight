// Dialog to set or clear the average buy price of an asset (US dollars, saved on this computer only).

import { parseDecimal } from '../../core/format.js';
import { button, modal } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { notify, setCostBasis, showToast, state } from '../store.js';

export function buyPriceDialog(priceKey: string, symbol: string): void {
  const existing = state.costBasis[priceKey];
  const input = h('input', { class: 'input mono', type: 'text', inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off', value: existing ? String(existing.price) : '', 'aria-label': t('pnl.price') });
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
  const save = () => {
    const price = parseDecimal(input.value);
    if (price === null || price <= 0 || !setCostBasis(priceKey, symbol, price)) {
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
  const m = modal(t('pnl.title', { symbol }), [h('p', { class: 'muted small' }, t('pnl.hint')), h('label', { class: 'field' }, h('span', null, t('pnl.price')), input), msg], footer);
}
