import { detectAddressKind } from '../../core/address.js';
import { addressUrl, CHAINS, chainsForKind } from '../../core/chains.js';
import { looksLikeEns, normalizeEnsName, resolveEns } from '../../core/ens.js';
import { fetchTokenMeta } from '../../core/evm.js';
import { setFetch } from '../../core/http.js';
import { shortAddress } from '../../core/format.js';
import { DEMO_WALLETS, demoFetch } from '../../core/demo.js';
import { button, card, confirmDialog, copyText, iconButton, modal, openExternal } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { resetActivity } from './activity.js';
import { manualCard } from './manual.js';
import { addCustomToken, addWallet, notify, refresh, removeCustomToken, removeWallet, renameWallet, setWalletGroup, showToast, state, walletGroups } from '../store.js';

const KIND_LABEL = { evm: 'EVM', solana: 'Solana', bitcoin: 'Bitcoin', tron: 'TRON', litecoin: 'Litecoin', dogecoin: 'Dogecoin', xrp: 'XRP' } as const;

function addWalletDialog(): void {
  const address = h('input', { class: 'input mono', type: 'text', placeholder: t('wallets.addressPlaceholder'), spellcheck: 'false', autocomplete: 'off', 'aria-label': t('wallets.address') });
  const label = h('input', { class: 'input', type: 'text', maxlength: 60, placeholder: t('wallets.labelPlaceholder'), 'aria-label': t('wallets.label') });
  const hint = h('div', { class: 'field-hint muted small' });

  const evmCount = chainsForKind('evm').filter((c) => !state.settings.disabledChains.includes(c.id)).length;
  const update = () => {
    const text = address.value.trim();
    const ens = looksLikeEns(text);
    const kind = text && !ens ? detectAddressKind(text) : null;
    hint.className = `field-hint small ${text && !ens && !kind ? 'neg' : 'muted'}`;
    if (!text) hint.textContent = t('wallets.ensHint');
    else if (ens) hint.textContent = normalizeEnsName(text) ? t('wallets.ensHint') : t('wallets.invalid');
    else if (!kind) hint.textContent = t('wallets.invalid');
    else if (kind === 'evm') hint.textContent = t('wallets.detected.evm', { n: evmCount });
    else hint.textContent = t(`wallets.detected.${kind}` as 'wallets.detected.solana');
  };
  update();
  address.addEventListener('input', update);

  let busy = false;
  const fail = (key: 'wallets.invalid' | 'wallets.duplicate' | 'wallets.ensNotFound' | 'wallets.ensFailed') => {
    hint.className = 'field-hint small neg';
    hint.textContent = t(key);
  };
  const submit = async () => {
    if (busy) return;
    let value = address.value.trim();
    let ens: string | undefined;
    if (looksLikeEns(value)) {
      const name = normalizeEnsName(value);
      if (!name) return fail('wallets.invalid');
      busy = true;
      hint.className = 'field-hint small muted';
      hint.textContent = t('wallets.ensLooking');
      try {
        setFetch(state.settings.demo ? demoFetch : null);
        const found = await resolveEns(name);
        if (!found) return fail('wallets.ensNotFound');
        value = found;
        ens = name;
      } catch {
        return fail('wallets.ensFailed');
      } finally {
        busy = false;
      }
    }
    const result = addWallet(value, label.value.trim() || ens || '', ens);
    if (!result.ok) return fail(result.reason === 'invalid' ? 'wallets.invalid' : 'wallets.duplicate');
    m.close();
    showToast(t('wallets.added'));
    resetActivity();
    void refresh();
  };
  address.addEventListener('keydown', (e) => e.key === 'Enter' && void submit());
  label.addEventListener('keydown', (e) => e.key === 'Enter' && void submit());

  const m = modal(
    t('wallets.add'),
    [h('label', { class: 'field' }, h('span', null, t('wallets.address')), address), hint, h('label', { class: 'field' }, h('span', null, t('wallets.label')), label), h('p', { class: 'muted small safe-note' }, t('wallets.readOnly'))],
    [button(t('common.cancel'), () => m.close()), button(t('common.add'), () => void submit(), 'primary', 'plus')],
  );
}

function renameDialog(id: string, current: string, group: string): void {
  const input = h('input', { class: 'input', type: 'text', maxlength: 60, value: current, 'aria-label': t('wallets.rename') });
  const groupInput = h('input', { class: 'input', type: 'text', maxlength: 30, value: group, list: 'wallet-groups', placeholder: t('wallets.groupPlaceholder'), 'aria-label': t('wallets.group') });
  const save = () => {
    renameWallet(id, input.value);
    setWalletGroup(id, groupInput.value);
    m.close();
    notify();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  groupInput.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  const list = h('datalist', { id: 'wallet-groups' }, ...walletGroups().map((g) => h('option', { value: g })));
  const m = modal(
    t('wallets.rename'),
    [h('label', { class: 'field' }, h('span', null, t('wallets.label')), input), h('label', { class: 'field' }, h('span', null, t('wallets.group')), groupInput), list],
    [button(t('common.cancel'), () => m.close()), button(t('common.save'), save, 'primary')],
  );
}

function walletRow(id: string, name: string, address: string, kind: keyof typeof KIND_LABEL, demo: boolean, group = ''): HTMLElement {
  const explorerChain = chainsForKind(kind)[0]!;
  return h(
    'li',
    { class: 'wallet-row' },
    h('div', { class: 'wallet-main' }, h('div', { class: 'wallet-name' }, name, h('span', { class: 'badge kind' }, KIND_LABEL[kind]), group ? h('span', { class: 'badge' }, group) : null), h('div', { class: 'mono muted small', title: address }, shortAddress(address, 10, 8))),
    h(
      'div',
      { class: 'row-actions' },
      iconButton('copy', t('wallets.copy'), () => {
        void copyText(address).then(() => showToast(t('wallets.copied')));
      }),
      iconButton('external', t('wallets.explorer'), () => openExternal(addressUrl(explorerChain, address))),
      kind === 'evm' ? iconButton('shield', t('wallets.approvals'), () => openExternal(`https://revoke.cash/address/${address}`)) : null,
      demo ? null : iconButton('sliders', t('wallets.rename'), () => renameDialog(id, name, group)),
      demo
        ? null
        : iconButton('trash', t('wallets.remove'), () => {
            void confirmDialog(t('wallets.removeConfirm'), t('wallets.remove')).then((ok) => {
              if (!ok) return;
              removeWallet(id);
              showToast(t('wallets.removed'));
              resetActivity();
              void refresh();
            });
          }),
    ),
  );
}

function customTokensCard(): HTMLElement {
  const evmChains = CHAINS.filter((c) => c.kind === 'evm');
  const chainSelect = h('select', { class: 'input select', 'aria-label': t('wallets.network') }, ...evmChains.map((c) => h('option', { value: c.id }, c.name)));
  const contract = h('input', { class: 'input mono', type: 'text', placeholder: '0x…', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('wallets.contract') });
  const status = h('div', { class: 'field-hint small muted' });
  let busy = false;

  const add = async () => {
    if (busy) return;
    const address = contract.value.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
      status.className = 'field-hint small neg';
      status.textContent = t('wallets.tokenInvalid');
      return;
    }
    const chain = evmChains.find((c) => c.id === chainSelect.value)!;
    busy = true;
    status.className = 'field-hint small muted';
    status.textContent = t('top.loading');
    try {
      setFetch(state.settings.demo ? (await import('../../core/demo.js')).demoFetch : null);
      const meta = await fetchTokenMeta(chain, address);
      if (!addCustomToken({ chainId: chain.id, address, ...meta })) {
        status.className = 'field-hint small neg';
        status.textContent = t('wallets.tokenExists');
        return;
      }
      contract.value = '';
      showToast(t('wallets.tokenAdded', { symbol: meta.symbol }));
      void refresh();
      notify();
    } catch (err) {
      status.className = 'field-hint small neg';
      status.textContent = err instanceof Error ? err.message : t('common.error');
    } finally {
      busy = false;
    }
  };

  const list =
    state.customTokens.length === 0
      ? h('p', { class: 'muted small' }, t('wallets.noCustom'))
      : h(
          'ul',
          { class: 'plain-list' },
          ...state.customTokens.map((c) =>
            h('li', { class: 'wallet-row' }, h('div', { class: 'wallet-main' }, h('div', { class: 'wallet-name' }, c.symbol, h('span', { class: 'badge kind' }, CHAINS.find((x) => x.id === c.chainId)?.name ?? c.chainId)), h('div', { class: 'mono muted small' }, shortAddress(c.address, 10, 8))), iconButton('trash', t('wallets.remove'), () => {
              removeCustomToken(c.chainId, c.address);
              showToast(t('wallets.tokenRemoved'));
              void refresh();
              notify();
            })),
          ),
        );

  return card(t('wallets.customTokens'), [h('p', { class: 'muted small' }, t('wallets.customTokensHint')), h('div', { class: 'inline-form' }, chainSelect, contract, button(t('wallets.lookup'), () => void add(), 'primary', 'plus')), status, list]);
}

export function walletsView(): HTMLElement {
  const demo = state.settings.demo;
  const items = demo
    ? DEMO_WALLETS.map((w) => walletRow(w.id, w.label, w.address, w.kind, true))
    : state.wallets.map((w) => walletRow(w.id, w.label, w.address, w.kind, false, w.group ?? ''));

  return h(
    'div',
    { class: 'stack' },
    card(
      null,
      [items.length === 0 ? h('p', { class: 'muted center pad' }, t('wallets.none')) : h('ul', { class: 'plain-list' }, ...items), h('p', { class: 'muted small safe-note' }, t('wallets.readOnly'))],
      demo ? null : button(t('wallets.add'), addWalletDialog, 'primary', 'plus'),
      'wallets-card',
    ),
    demo ? null : manualCard(),
    customTokensCard(),
  );
}

export { addWalletDialog };
