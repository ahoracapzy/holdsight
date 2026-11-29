// Number and text formatting helpers.

/** Convert an integer amount in base units to a JS number without losing the integer part. */
export function unitsToNumber(raw: bigint, decimals: number): number {
  if (raw === 0n) return 0;
  const negative = raw < 0n;
  const abs = negative ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = abs % base;
  const value = Number(whole) + Number(frac) / Number(base);
  return negative ? -value : value;
}

/** Parse a JSON-RPC hex quantity ("0x1a") into a bigint. Empty values become 0. */
export function hexToBigInt(hex: unknown): bigint {
  if (typeof hex !== 'string') return 0n;
  if (hex === '0x' || hex === '') return 0n;
  try {
    return BigInt(hex);
  } catch {
    return 0n;
  }
}

export function formatUsd(value: number | null | undefined, locale = 'en-US'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && Math.abs(value) < 0.01) return value < 0 ? '-<$0.01' : '<$0.01';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPrice(value: number | null | undefined, locale = 'en-US'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const digits = value >= 1 ? 2 : value >= 0.01 ? 4 : value >= 0.0001 ? 6 : 8;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  }).format(value);
}


export interface Money {
  /** ISO currency code to show, e.g. "EUR". */
  code: string;
  /** Units of that currency per US dollar. */
  rate: number;
}

const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

/** Format an amount given in US dollars in the chosen display currency. */
export function formatMoney(usd: number | null | undefined, money: Money, locale = 'en-US'): string {
  if (money.code === 'USD' || !Number.isFinite(money.rate) || money.rate <= 0) return formatUsd(usd, locale);
  if (usd === null || usd === undefined || !Number.isFinite(usd)) return '—';
  const value = usd * money.rate;
  const digits = ZERO_DECIMAL.has(money.code) ? 0 : 2;
  const nf = new Intl.NumberFormat(locale, { style: 'currency', currency: money.code, maximumFractionDigits: digits });
  if (digits > 0 && value !== 0 && Math.abs(value) < 0.01) return `${value < 0 ? '-' : ''}<${nf.format(0.01)}`;
  return nf.format(value);
}

/** Same as formatMoney, but with more decimals for small prices. */
export function formatMoneyPrice(usd: number | null | undefined, money: Money, locale = 'en-US'): string {
  if (money.code === 'USD' || !Number.isFinite(money.rate) || money.rate <= 0) return formatPrice(usd, locale);
  if (usd === null || usd === undefined || !Number.isFinite(usd)) return '—';
  const value = usd * money.rate;
  const abs = Math.abs(value);
  const base = ZERO_DECIMAL.has(money.code) ? 0 : 2;
  const digits = abs >= 1 ? base : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 8;
  return new Intl.NumberFormat(locale, { style: 'currency', currency: money.code, minimumFractionDigits: base, maximumFractionDigits: Math.max(base, digits) }).format(value);
}

export function formatAmount(value: number, locale = 'en-US'): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e15) return value.toExponential(2); // absurd amounts (spam tokens) stay readable
  if (abs < 1e-8) return `${value < 0 ? '-' : ''}<0.00000001`;
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.0001 ? 6 : 8;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
}

export function formatPercent(value: number | null | undefined, locale = 'en-US'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)}%`;
}

export function shortAddress(address: string, head = 6, tail = 4): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/** "2 hours ago" in the given language (uses the built-in Intl, so every UI language is covered). */
export function timeAgo(timestampMs: number, now = Date.now(), locale = 'en-US'): string {
  const seconds = Math.max(0, Math.round((now - timestampMs) / 1000));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'long' });
  if (seconds < 60) return rtf.format(0, 'second');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 30) return rtf.format(-days, 'day');
  return new Date(timestampMs).toISOString().slice(0, 10);
}

/**
 * Read a number a person typed. Accepts a dot or a comma as the decimal mark, thousands separators,
 * and Persian or Arabic-Indic digits. Returns null for anything else.
 */
export function parseDecimal(text: string): number | null {
  let s = text
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',')
    .replace(/[\s\u00A0']/g, '');
  if (!/^[0-9.,]+$/.test(s) || !/[0-9]/.test(s)) return null;
  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  if (dots > 0 && commas > 0) {
    // the mark that comes last is the decimal mark
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (commas > 0) {
    const last = s.length - s.lastIndexOf(',') - 1;
    const thousands = commas > 1 || (last === 3 && !s.startsWith('0') && s.indexOf(',') > 0);
    s = thousands ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (dots > 1) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
