import { PORTFOLIO_DROP_CHOICES } from '../../core/alerts.js';
import { dataHealthCard, privacyCard } from './trust.js';
import { CHAINS } from '../../core/chains.js';
import { demoFetch } from '../../core/demo.js';
import { fetchJson, setFetch } from '../../core/http.js';
import { button, card, confirmDialog, copyText, modal, openExternal, saveTextFile } from '../components.js';
import { h } from '../dom.js';
import { getLanguage, LANGUAGES, setLanguage, t } from '../i18n.js';
import { createPinHash, isValidPin, verifyPin } from '../lock.js';
import { resetActivity } from './activity.js';
import { decryptBackup, encryptBackup, isEncryptedBackup, MIN_PASSWORD } from '../../core/backup.js';
import { applyTheme, exportData, importData, notify, persist, refresh, setDemo, showToast, state, syncNativePrefs, updateMoney } from '../store.js';
import { CURRENCIES } from '../../core/fx.js';
import { REPO_URL } from '../../core/update.js';

export { REPO_URL };
/** Donation addresses are added here once the owner publishes them. Leave empty to show the placeholder text. */
export const DONATION_ADDRESSES: { label: string; address: string }[] = [];

export function setAppVersion(v: string): void {
  state.appVersion = v;
}

function row(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h('div', { class: 'setting-row' }, h('div', { class: 'setting-text' }, h('div', { class: 'setting-label' }, label), hint ? h('div', { class: 'muted small' }, hint) : null), h('div', { class: 'setting-control' }, control));
}

function switchEl(checked: boolean, label: string, onChange: (v: boolean) => void): HTMLElement {
  return h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked, 'aria-label': label, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }), h('span', { class: 'slider' }));
}

function pinDialog(mode: 'set' | 'change'): void {
  const input = h('input', { class: 'input mono', type: 'password', inputmode: 'numeric', maxlength: 12, placeholder: t('settings.pinPlaceholder'), autocomplete: 'off', 'aria-label': t('settings.setPin') });
  const msg = h('div', { class: 'field-hint small neg' });
  const save = async () => {
    if (!isValidPin(input.value)) {
      msg.textContent = t('settings.pinInvalid');
      return;
    }
    const { hash, salt } = await createPinHash(input.value);
    state.settings.lockHash = hash;
    state.settings.lockSalt = salt;
    persist();
    m.close();
    showToast(t('settings.pinSaved'));
    notify();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void save());
  const m = modal(mode === 'set' ? t('settings.setPin') : t('settings.changePin'), [input, msg], [button(t('common.cancel'), () => m.close()), button(t('common.save'), () => void save(), 'primary')]);
}

function removePinDialog(): void {
  const input = h('input', { class: 'input mono', type: 'password', inputmode: 'numeric', maxlength: 12, placeholder: t('lock.placeholder'), autocomplete: 'off', 'aria-label': t('lock.placeholder') });
  const msg = h('div', { class: 'field-hint small neg' });
  const go = async () => {
    if (!state.settings.lockHash || !state.settings.lockSalt || !(await verifyPin(input.value, state.settings.lockHash, state.settings.lockSalt))) {
      msg.textContent = t('lock.wrong');
      return;
    }
    state.settings.lockHash = null;
    state.settings.lockSalt = null;
    persist();
    m.close();
    showToast(t('settings.pinRemoved'));
    notify();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void go());
  const m = modal(t('settings.removePin'), [input, msg], [button(t('common.cancel'), () => m.close()), button(t('settings.removePin'), () => void go(), 'danger')]);
}

const rpcBody = (method: string) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] });

// One probe per data source. Every probe uses the same network path as the real app.
const SOURCES: { name: string; url: string; body?: string }[] = [
  { name: 'DefiLlama (prices)', url: 'https://coins.llama.fi/prices/current/coingecko:ethereum' },
  { name: 'Ethereum RPC', url: CHAINS[0]!.rpcUrls[0]!, body: rpcBody('eth_blockNumber') },
  { name: 'Solana RPC', url: CHAINS.find((c) => c.id === 'solana')!.rpcUrls[0]!, body: rpcBody('getHealth') },
  { name: 'mempool.space (Bitcoin)', url: 'https://mempool.space/api/blocks/tip/height' },
  { name: 'TronGrid', url: 'https://api.trongrid.io/wallet/getnowblock' },
  { name: 'litecoinspace.org (Litecoin)', url: 'https://litecoinspace.org/api/blocks/tip/height' },
  { name: 'BlockCypher (Dogecoin)', url: 'https://api.blockcypher.com/v1/doge/main' },
  { name: 'XRP Ledger', url: 'https://xrplcluster.com', body: JSON.stringify({ method: 'server_info', params: [{}] }) },
  { name: 'Blockscout (history)', url: 'https://eth.blockscout.com/api/v2/stats' },
  { name: 'Frankfurter (exchange rates)', url: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR' },
];

async function runDiagnostics(out: HTMLElement, btn: HTMLButtonElement): Promise<void> {
  btn.disabled = true;
  out.replaceChildren(h('div', { class: 'muted small' }, t('settings.diagnosticsRunning')));
  setFetch(state.settings.demo ? demoFetch : null);
  const rows = await Promise.all(
    SOURCES.map(async (s) => {
      let ok = true;
      try {
        if (!state.settings.demo) {
          await fetchJson(s.url, s.body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: s.body } : {}, 10000);
        }
      } catch {
        ok = false;
      }
      return h('div', { class: 'diag-row' }, h('span', null, s.name), h('span', { class: ok ? 'pos' : 'neg' }, ok ? t('settings.ok') : t('settings.failed')));
    }),
  );
  out.replaceChildren(...rows);
  btn.disabled = false;
}

export function settingsView(): HTMLElement {
  const s = state.settings;

  const language = h('select', { class: 'input select', 'aria-label': t('settings.language'), onchange: (e: Event) => {
    s.language = (e.target as HTMLSelectElement).value;
    setLanguage(s.language);
    persist();
    notify();
  } }, ...LANGUAGES.map((l) => h('option', { value: l.code, selected: l.code === getLanguage() }, l.name)));

  const autoRefresh = h('select', { class: 'input select', 'aria-label': t('settings.refresh'), onchange: (e: Event) => {
    s.autoRefreshMin = Number((e.target as HTMLSelectElement).value);
    persist();
    notify();
  } }, h('option', { value: 0, selected: s.autoRefreshMin === 0 }, t('settings.off')), ...[1, 5, 15, 30].map((n) => h('option', { value: n, selected: s.autoRefreshMin === n }, t('settings.everyMin', { n }))));

  const currency = h('select', { class: 'input select', 'aria-label': t('settings.currency'), onchange: (e: Event) => {
    s.currency = (e.target as HTMLSelectElement).value;
    persist();
    void updateMoney(true);
    notify();
  } }, ...CURRENCIES.map((c) => h('option', { value: c, selected: c === s.currency }, c)));

  const theme = h('select', { class: 'input select', 'aria-label': t('settings.theme'), onchange: (e: Event) => {
    const v = (e.target as HTMLSelectElement).value;
    if (v === 'system' || v === 'dark' || v === 'light') s.theme = v;
    persist();
    applyTheme();
    notify();
  } }, ...(['system', 'dark', 'light'] as const).map((v) => h('option', { value: v, selected: v === s.theme }, t(v === 'system' ? 'settings.themeSystem' : v === 'dark' ? 'settings.themeDark' : 'settings.themeLight'))));
  const general = card(t('settings.general'), [row(t('settings.language'), language), row(t('settings.theme'), theme), row(t('settings.currency'), currency), row(t('settings.refresh'), autoRefresh), row(t('settings.hideByDefault'), switchEl(s.hideByDefault, t('settings.hideByDefault'), (v) => {
    s.hideByDefault = v;
    persist();
  }))]);

  const networks = card(t('settings.networks'), [
    h('p', { class: 'muted small' }, t('settings.networksHint')),
    h('p', { class: 'muted small' }, t('settings.networksExtra')),
    h('div', { class: 'network-grid' }, ...CHAINS.map((c) => h('label', { class: 'check net-check' }, h('input', { type: 'checkbox', checked: !s.disabledChains.includes(c.id), onchange: (e: Event) => {
      const on = (e.target as HTMLInputElement).checked;
      s.disabledChains = on ? s.disabledChains.filter((x) => x !== c.id) : [...s.disabledChains, c.id];
      persist();
      resetActivity();
      void refresh();
    } }), h('i', { class: 'dot', style: `background:${c.color}` }), h('span', null, c.name)))),
  ]);

  const hasPin = s.lockHash !== null;
  const security = card(t('settings.security'), [
    row(t('settings.appLock'), h('div', { class: 'btn-row' }, hasPin ? button(t('settings.changePin'), () => pinDialog('change')) : button(t('settings.setPin'), () => pinDialog('set'), 'primary'), hasPin ? button(t('settings.removePin'), removePinDialog, 'danger') : null), t('settings.appLockHint')),
    hasPin
      ? row(t('settings.autoLock'), h('select', { class: 'input select', 'aria-label': t('settings.autoLock'), onchange: (e: Event) => {
          s.autoLockMin = Number((e.target as HTMLSelectElement).value);
          persist();
          notify();
        } }, h('option', { value: 0, selected: s.autoLockMin === 0 }, t('settings.off')), ...[5, 15, 30].map((n) => h('option', { value: n, selected: s.autoLockMin === n }, t('settings.afterMin', { n })))))
      : null,
    state.encrypted ? h('p', { class: 'muted small' }, t('settings.encrypted')) : null,
    h('p', { class: 'muted small safe-note' }, t('wallets.readOnly')),
  ]);

  const desktop = window.holdsight?.setPrefs !== undefined;
  const notifications = card(t('settings.notifications'), [
    row(t('settings.notifyBalance'), switchEl(s.notifyBalance, t('settings.notifyBalance'), (v) => {
      s.notifyBalance = v;
      persist();
    })),
    row(t('settings.portfolioDrop'), h('select', { class: 'input select', 'aria-label': t('settings.portfolioDrop'), onchange: (e: Event) => {
      s.portfolioDropPct = Number((e.target as HTMLSelectElement).value);
      persist();
      notify();
    } }, ...PORTFOLIO_DROP_CHOICES.map((n) => h('option', { value: n, selected: s.portfolioDropPct === n }, n === 0 ? t('settings.off') : t('settings.dropAtLeast', { n }))))),
    row(t('settings.weeklyDigest'), switchEl(s.weeklyDigest, t('settings.weeklyDigest'), (v) => {
      s.weeklyDigest = v;
      s.lastDigestAt = v ? Date.now() : 0;
      persist();
    })),
    desktop
      ? row(t('settings.background'), switchEl(s.background, t('settings.background'), (v) => {
          s.background = v;
          persist();
          syncNativePrefs();
        }), t('settings.backgroundHint'))
      : null,
    desktop
      ? row(t('settings.launchAtLogin'), switchEl(s.launchAtLogin, t('settings.launchAtLogin'), (v) => {
          s.launchAtLogin = v;
          persist();
          syncNativePrefs();
        }))
      : null,
  ]);

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden', onchange: async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) return showToast(t('settings.importFail'), 'error');
    let text = await file.text();
    (e.target as HTMLInputElement).value = '';
    if (isEncryptedBackup(text)) {
      const opened = await askBackupPassword(text);
      if (opened === null) return;
      text = opened;
    }
    const added = importData(text);
    if (added === null) return showToast(t('settings.importFail'), 'error');
    showToast(t('settings.importOk', { n: added }));
    resetActivity();
    void refresh();
    notify();
  } });
  const data = card(t('settings.data'), [
    row(t('settings.export'), button(t('settings.export'), () => {
      void saveTextFile('holdsight-wallets.json', exportData()).then((ok) => ok && showToast(t('common.saved')));
    })),
    row(t('backup.export'), button(t('backup.exportButton'), backupExportDialog), t('backup.hint')),
    row(t('settings.import'), h('div', null, fileInput, button(t('settings.import'), () => fileInput.click()))),
    row(t('settings.demo'), s.demo ? button(t('settings.demoOff'), () => {
      setDemo(false);
      resetActivity();
      void refresh();
    }, 'danger') : button(t('settings.demoOn'), () => {
      setDemo(true);
      resetActivity();
      void refresh();
    }), t('settings.demoHint')),
  ]);

  const diagOut = h('div', { class: 'diag' });
  const diagBtn = h('button', { class: 'btn ghost', type: 'button' }, t('settings.runDiagnostics'));
  diagBtn.addEventListener('click', () => void runDiagnostics(diagOut, diagBtn));
  const diagnostics = card(t('settings.diagnostics'), [h('p', { class: 'muted small' }, t('settings.diagnosticsHint')), diagBtn, diagOut]);

  const donate = card(t('settings.donate'), [
    h('p', { class: 'muted small' }, t('settings.donateText')),
    DONATION_ADDRESSES.length === 0
      ? h('p', { class: 'muted small' }, t('settings.donateSoon'))
      : h('ul', { class: 'plain-list' }, ...DONATION_ADDRESSES.map((d) => h('li', { class: 'wallet-row' }, h('div', { class: 'wallet-main' }, h('div', { class: 'wallet-name' }, d.label), h('div', { class: 'mono muted small' }, d.address)), button(t('wallets.copy'), () => {
          void copyText(d.address).then(() => showToast(t('wallets.copied')));
        })))),
  ]);

  const about = card(t('settings.about'), [
    h('p', null, h('strong', null, 'Holdsight'), ' · ', t('settings.version', { v: state.appVersion })),
    h('p', { class: 'muted small' }, t('settings.aboutText')),
    button(t('settings.github'), () => openExternal(REPO_URL), 'ghost', 'code'),
  ]);

  return h('div', { class: 'stack' }, general, networks, notifications, security, privacyCard(), dataHealthCard(), data, diagnostics, donate, about);
}

export { confirmDialog };

/** Ask for a password to make an encrypted backup, then offer the file for saving. */
function backupExportDialog(): void {
  const a = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'aria-label': t('backup.password') });
  const b = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'aria-label': t('backup.confirm') });
  const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
  const go = async () => {
    if (a.value.length < MIN_PASSWORD) return void (msg.textContent = t('backup.tooShort'));
    if (a.value !== b.value) return void (msg.textContent = t('backup.mismatch'));
    msg.textContent = t('backup.working');
    const file = await encryptBackup(exportData(), a.value);
    m.close();
    void saveTextFile('holdsight-backup.json', file).then((ok) => ok && showToast(t('common.saved')));
  };
  b.addEventListener('keydown', (e) => e.key === 'Enter' && void go());
  for (const el of [a, b]) el.addEventListener('input', () => (msg.textContent = ''));
  const m = modal(t('backup.title'), [h('label', { class: 'field' }, h('span', null, t('backup.password')), a), h('label', { class: 'field' }, h('span', null, t('backup.confirm')), b), msg], [button(t('common.cancel'), () => m.close()), button(t('common.save'), () => void go(), 'primary')]);
}

/** Resolves with the readable text, or null when the person cancels. */
function askBackupPassword(file: string): Promise<string | null> {
  return new Promise((resolve) => {
    const pw = h('input', { class: 'input', type: 'password', autocomplete: 'off', 'aria-label': t('backup.importPassword') });
    const msg = h('div', { class: 'field-hint small neg', role: 'alert' });
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const go = async () => {
      const plain = await decryptBackup(file, pw.value);
      if (plain === null) return void (msg.textContent = t('backup.wrong'));
      m.close();
      finish(plain);
    };
    pw.addEventListener('keydown', (e) => e.key === 'Enter' && void go());
    const m = modal(t('backup.importTitle'), [h('label', { class: 'field' }, h('span', null, t('backup.importPassword')), pw), msg], [button(t('common.cancel'), () => { m.close(); finish(null); }), button(t('settings.import'), () => void go(), 'primary')]);
  });
}
