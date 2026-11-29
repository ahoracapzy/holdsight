// Display currency. All prices come in US dollars; a free exchange-rate service (European Central Bank data) converts them.

import { fetchJson, firstSuccess } from './http.js';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'KRW', 'INR', 'TRY', 'BRL', 'CAD', 'AUD', 'CHF'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export function isCurrency(code: unknown): code is CurrencyCode {
  return typeof code === 'string' && (CURRENCIES as readonly string[]).includes(code);
}

interface RateResponse {
  rates?: Record<string, number>;
}

const TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; rate: number }>();

export function clearFxCache(): void {
  cache.clear();
}

/** How many units of `code` one US dollar buys. Returns null when the service is unreachable. */
export async function fetchFiatRate(code: CurrencyCode): Promise<number | null> {
  if (code === 'USD') return 1;
  const hit = cache.get(code);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rate;
  const urls = [`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${code}`, `https://api.frankfurter.app/latest?from=USD&to=${code}`];
  try {
    const data = await firstSuccess(urls, (url) => fetchJson<RateResponse>(url));
    const rate = data.rates?.[code];
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return null;
    cache.set(code, { at: Date.now(), rate });
    return rate;
  } catch {
    return null;
  }
}
