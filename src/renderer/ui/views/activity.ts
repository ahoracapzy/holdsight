import { addressUrl, chainsForKind, getChain } from '../../core/chains.js';
import { fetchWalletHistory } from '../../core/history.js';
import { setFetch } from '../../core/http.js';
import { demoFetch } from '../../core/demo.js';
import type { Activity, Wallet } from '../../core/types.js';
import { activityToCsv } from '../../core/csv.js';
import { button, card, chainChip, emptyState, fmt, openExternal, saveTextFile } from '../components.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { allWallets, notify, persist, showToast, state } from '../store.js';

interface Loaded {
  key: string;
  items: Activity[];
  warnings: string[];
  unavailable: string[];
}

let selectedWallet: string | null = null;
let chainFilter = 'all';
let loaded: Loaded | null = null;
let loadingKey: string | null = null;

/** Spam filter: incoming dust and look-alike tokens, and incoming transfers of tokens the app does not know. Money you sent is never hidden. */
function isHidden(a: Activity): boolean {
  return state.settings.hideSpam && (a.spam === true || (a.unknownToken === true && a.direction === 'in'));
}

function titleFor(a: Activity): string {
  if (a.title === 'Received') return t('activity.in');
  if (a.title === 'Sent') return t('activity.out');
  if (a.title === 'Self transfer') return t('activity.self');
  if (a.title === 'Token transfer') return t('activity.token');
  return a.title;
}

async function load(wallet: Wallet, key: string): Promise<void> {
  loadingKey = key;
  setFetch(state.settings.demo ? demoFetch : null);
  const chains = chainsForKind(wallet.kind)
    .filter((c) => !state.settings.disabledChains.includes(c.id))
    .map((c) => c.id);
  const res = await fetchWalletHistory(wallet, chains);
  if (loadingKey !== key) return;
  loaded = { key, items: res.items, warnings: res.warnings, unavailable: res.unavailable };
  loadingKey = null;
  notify();
}

export function resetActivity(): void {
  loaded = null;
  loadingKey = null;
}

export function activityView(): HTMLElement {
  const wallets = allWallets();
  if (wallets.length === 0) return emptyState(t('activity.pickWallet'), t('empty.text'), []);

  const scoped = state.scope !== 'all' && !state.scope.startsWith('g:') ? state.scope : null;
  if (scoped) selectedWallet = scoped;
  if (!selectedWallet || !wallets.some((w) => w.id === selectedWallet)) selectedWallet = wallets[0]!.id;
  const wallet = wallets.find((w) => w.id === selectedWallet)!;
  const key = `${wallet.id}|${state.settings.demo}|${state.settings.disabledChains.join(',')}`;
  if (loaded?.key !== key && loadingKey !== key) void load(wallet, key);

  const walletSelect = h(
    'select',
    {
      class: 'input select',
      'aria-label': t('activity.wallet'),
      onchange: (e: Event) => {
        selectedWallet = (e.target as HTMLSelectElement).value;
        chainFilter = 'all';
        notify();
      },
    },
    ...wallets.map((w) => h('option', { value: w.id, selected: w.id === wallet.id }, w.label)),
  );
  const chainSelect = h(
    'select',
    {
      class: 'input select',
      'aria-label': t('assets.network'),
      onchange: (e: Event) => {
        chainFilter = (e.target as HTMLSelectElement).value;
        notify();
      },
    },
    h('option', { value: 'all', selected: chainFilter === 'all' }, t('activity.allNetworks')),
    ...chainsForKind(wallet.kind).map((c) => h('option', { value: c.id, selected: chainFilter === c.id }, c.name)),
  );
  const inChain = loaded && loaded.key === key ? loaded.items.filter((a) => chainFilter === 'all' || a.chainId === chainFilter) : [];
  const shown = inChain.filter((a) => !isHidden(a));
  const exportBtn = shown.length > 0 ? button(t('common.exportCsv'), () => void saveTextFile('holdsight-activity.csv', activityToCsv(shown, (id) => getChain(id).name)).then((ok) => ok && showToast(t('common.saved'))), 'ghost') : null;
  const spamToggle = h(
    'label',
    { class: 'check' },
    h('input', {
      type: 'checkbox',
      checked: state.settings.hideSpam,
      onchange: (e: Event) => {
        state.settings.hideSpam = (e.target as HTMLInputElement).checked;
        persist();
        notify();
      },
    }),
    h('span', null, t('activity.hideSpam')),
  );
  const toolbar = h('div', { class: 'toolbar' }, scoped ? null : walletSelect, wallet.kind === 'evm' || wallet.kind === 'solana' ? chainSelect : null, spamToggle, h('span', { class: 'muted small grow' }, inChain.length - shown.length > 0 ? t('activity.hiddenCount', { n: inChain.length - shown.length }) : ''), exportBtn);

  let body: HTMLElement;
  if (!loaded || loaded.key !== key) {
    body = h('div', { class: 'skeleton-wrap' }, h('div', { class: 'skeleton row-skel' }), h('div', { class: 'skeleton row-skel' }), h('div', { class: 'skeleton row-skel' }));
  } else {
    const items = shown;
    const missing = loaded.unavailable.filter((id) => chainFilter === 'all' || chainFilter === id);
    body = h(
      'div',
      null,
      missing.length > 0
        ? h(
            'div',
            { class: 'notice' },
            icon('alert', 16),
            h(
              'span',
              null,
              t('activity.unavailable'),
              ' ',
              ...missing.map((id) => {
                const chain = getChain(id);
                return h('button', { class: 'btn ghost small-btn', type: 'button', onclick: () => openExternal(addressUrl(chain, wallet.address)) }, chain.name, ' ', icon('external', 12));
              }),
            ),
          )
        : null,
      loaded.warnings.length > 0 ? h('div', { class: 'notice' }, icon('alert', 16), h('span', null, loaded.warnings.join(' '))) : null,
      items.length === 0 ? h('p', { class: 'muted center pad' }, t('activity.empty')) : h('ul', { class: 'activity-list' }, ...items.map(row)),
    );
  }
  return h('div', { class: 'stack' }, card(null, [toolbar]), card(null, [body]));
}

function row(a: Activity): HTMLElement {
  const dirIcon = a.direction === 'in' ? 'arrow-down-left' : a.direction === 'out' ? 'arrow-up-right' : a.direction === 'self' ? 'repeat' : 'code';
  const statusText = a.status === 'failed' ? t('activity.failed') : a.status === 'pending' ? t('activity.pending') : '';
  return h(
    'li',
    { class: 'activity-row' },
    h('span', { class: `act-icon ${a.direction}` }, icon(dirIcon, 16)),
    h('div', { class: 'act-main' }, h('div', { class: 'act-title' }, titleFor(a), statusText ? h('span', { class: `badge ${a.status}` }, statusText) : null), h('div', { class: 'act-sub muted small' }, chainChip(a.chainId), a.timestamp ? h('span', { title: new Date(a.timestamp).toLocaleString() }, fmt.ago(a.timestamp)) : null)),
    h('div', { class: `act-amount ${a.direction}` }, state.hidden && a.amountText ? '••••••' : a.amountText),
    h('button', { class: 'icon-btn', type: 'button', title: t('activity.open'), 'aria-label': t('activity.open'), onclick: () => openExternal(a.url) }, icon('external', 16)),
  );
}

export { getChain };
