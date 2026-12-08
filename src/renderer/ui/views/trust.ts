// "Trust" cards in Settings: data health (what loaded, what did not) and the privacy report (which servers see what).

import { getChain } from '../../core/chains.js';
import { dataHealth, STALE_AFTER_MS } from '../../core/health.js';
import { contactedHosts } from '../../core/http.js';
import { DATA_SOURCES, sourceOfHost, type DataSource } from '../../core/privacy.js';
import { card, fmt } from '../components.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { state } from '../store.js';

export function dataHealthCard(): HTMLElement {
  const snap = state.snapshot;
  if (!snap) return card(t('health.title'), [h('p', { class: 'muted small' }, t('health.unknown'))]);
  const d = dataHealth(snap);
  const levelText = { good: t('health.good'), warn: t('health.warn'), bad: t('health.bad'), unknown: t('health.unknown') }[d.level];
  const pill = h('span', { class: `pill ${d.level === 'good' ? 'pill-pos' : d.level === 'unknown' ? '' : 'pill-neg'}` }, levelText);
  const label = (id: string): string => state.wallets.find((w) => w.id === id)?.label ?? (id === 'manual' ? t('manual.chain') : id);
  const lines: HTMLElement[] = [h('li', { class: 'muted small' }, t('top.updated', { time: fmt.ago(snap.fetchedAt) }))];
  if (d.manualOnly) lines.push(h('li', { class: 'small' }, t('health.manualOnly')));
  if (d.rows.length > 0) lines.push(h('li', { class: 'small' }, t('health.checks', { ok: String(d.rows.length - d.failed), total: String(d.rows.length) })));
  for (const r of d.rows.filter((x) => !x.ok).slice(0, 8)) lines.push(h('li', { class: 'small neg' }, `${label(r.walletId)} · ${getChain(r.chainId).name}: ${r.error ?? ''}`));
  if (d.unpriced.length > 0) lines.push(h('li', { class: 'small' }, t('health.unpriced', { list: [...new Set(d.unpriced.map((x) => x.symbol))].slice(0, 8).join(', ') })));
  if (d.ageMs > STALE_AFTER_MS) lines.push(h('li', { class: 'small' }, t('health.stale')));
  return card(t('health.title'), [h('div', { class: 'risk-line' }, pill), h('ul', { class: 'plain-list' }, ...lines)]);
}

const SRC_LABEL: Record<DataSource['id'], () => string> = {
  prices: () => t('privacy.src.prices'),
  fx: () => t('privacy.src.fx'),
  evm: () => t('privacy.src.evm'),
  solana: () => t('privacy.src.solana'),
  bitcoin: () => t('privacy.src.bitcoin'),
  tron: () => t('privacy.src.tron'),
  more: () => t('privacy.src.more'),
  history: () => t('privacy.src.history'),
};

const SEES: Record<DataSource['sees'], () => string> = {
  address: () => t('privacy.sees.address'),
  coins: () => t('privacy.sees.coins'),
  currency: () => t('privacy.sees.currency'),
};

export function privacyCard(): HTMLElement {
  const contacted = contactedHosts();
  const countFor = (id: DataSource['id']): number => contacted.filter((c) => sourceOfHost(c.host)?.id === id).reduce((s, c) => s + c.count, 0);
  const items = DATA_SOURCES.map((s) => {
    const n = countFor(s.id);
    const hosts = s.hosts.length > 3 ? `${s.hosts.slice(0, 3).join(', ')} +${s.hosts.length - 3}` : s.hosts.join(', ');
    return h(
      'li',
      { class: 'privacy-item' },
      h('div', { class: 'risk-line' }, h('strong', null, SRC_LABEL[s.id]()), h('span', { class: 'muted small' }, n > 0 ? t('privacy.contacted', { n: String(n) }) : t('privacy.notContacted'))),
      h('div', { class: 'mono muted small' }, hosts),
      h('div', { class: `small ${s.sees === 'address' ? 'warn-text' : 'muted'}` }, SEES[s.sees]()),
    );
  });
  return card(t('privacy.title'), [h('p', { class: 'muted small' }, t('privacy.intro')), h('ul', { class: 'plain-list' }, ...items), h('p', { class: 'small' }, t('privacy.never')), h('p', { class: 'muted small' }, t('privacy.tip'))]);
}
