// CSV export. Text cells that start with = + - @ (or a tab / carriage return) are prefixed with an apostrophe,
// so a spreadsheet can never run a token name as a formula ("CSV injection").

import { holdingPnl, type CostBasis } from './pnl.js';
import type { Activity, Holding } from './types.js';

export type Cell = string | number | null | undefined;

export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows to CSV text. Starts with a byte-order mark so Excel reads non-English text correctly. */
export function toCsv(rows: Cell[][]): string {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function holdingsToCsv(holdings: Holding[], chainName: (id: string) => string, currency = 'USD', rate = 1, basis: CostBasis = {}): string {
  const rows: Cell[][] = [['Asset', 'Name', 'Network', 'Type', 'Amount', `Price (${currency})`, '24h change (%)', `Value (${currency})`, `Average buy price (${currency})`, `Profit / loss (${currency})`, 'Profit / loss (%)', 'Contract']];
  for (const h of holdings) {
    const entry = h.priceKey ? basis[h.priceKey] : undefined;
    const p = holdingPnl(h, basis);
    rows.push([h.symbol, h.name, chainName(h.chainId), h.kind, h.amount, h.price === null ? null : h.price * rate, h.change24h, h.value === null ? null : h.value * rate, entry ? entry.price * rate : null, p ? p.pnl * rate : null, p ? Number(p.pct.toFixed(2)) : null, h.address]);
  }
  return toCsv(rows);
}

export function activityToCsv(items: Activity[], chainName: (id: string) => string): string {
  const rows: Cell[][] = [['Date (UTC)', 'Network', 'Direction', 'Description', 'Amount', 'Status', 'Transaction']];
  for (const a of items) {
    rows.push([a.timestamp === null ? null : new Date(a.timestamp).toISOString(), chainName(a.chainId), a.direction, a.title, a.amountText, a.status, a.hash]);
  }
  return toCsv(rows);
}
