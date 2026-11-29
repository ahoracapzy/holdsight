// Prices from DefiLlama's free, key-less coins API.

import { fetchJson, firstSuccess } from './http.js';

const HOSTS = ['https://coins.llama.fi', 'https://api.llama.fi'];
const CHUNK = 30;
const TTL_MS = 60_000;

export interface PriceInfo {
  price: number;
  change24h: number | null;
}

interface PriceResponse {
  coins?: Record<string, { price?: number }>;
}
interface PercentResponse {
  coins?: Record<string, number>;
}

const cache = new Map<string, { at: number; info: PriceInfo }>();

export function clearPriceCache(): void {
  cache.clear();
}

function pick<T>(map: Record<string, T> | undefined, key: string): T | undefined {
  if (!map) return undefined;
  if (key in map) return map[key];
  const lower = key.toLowerCase();
  for (const k of Object.keys(map)) if (k.toLowerCase() === lower) return map[k];
  return undefined;
}

async function fetchChunk(keys: string[]): Promise<Map<string, PriceInfo>> {
  const list = keys.join(',');
  const priceData = await firstSuccess(HOSTS, (host) => fetchJson<PriceResponse>(`${host}/prices/current/${list}`));
  // 24h change is a nice-to-have; failure here never blocks prices.
  let pct: PercentResponse | null = null;
  try {
    pct = await firstSuccess(HOSTS, (host) => fetchJson<PercentResponse>(`${host}/percentage/${list}?period=24h`));
  } catch {
    pct = null;
  }
  const out = new Map<string, PriceInfo>();
  for (const key of keys) {
    const entry = pick(priceData.coins, key);
    if (!entry || typeof entry.price !== 'number' || !Number.isFinite(entry.price)) continue;
    const change = pct ? pick(pct.coins, key) : undefined;
    out.set(key, { price: entry.price, change24h: typeof change === 'number' && Number.isFinite(change) ? change : null });
  }
  return out;
}

/** Look up prices for DefiLlama keys like "ethereum:0x…" or "coingecko:bitcoin". */
export async function fetchPrices(keys: string[]): Promise<{ prices: Map<string, PriceInfo>; failed: boolean }> {
  const unique = [...new Set(keys)];
  const prices = new Map<string, PriceInfo>();
  const missing: string[] = [];
  const now = Date.now();
  for (const key of unique) {
    const hit = cache.get(key);
    if (hit && now - hit.at < TTL_MS) prices.set(key, hit.info);
    else missing.push(key);
  }
  let failed = false;
  for (let i = 0; i < missing.length; i += CHUNK) {
    const chunk = missing.slice(i, i + CHUNK);
    try {
      const got = await fetchChunk(chunk);
      for (const [key, info] of got) {
        prices.set(key, info);
        cache.set(key, { at: now, info });
      }
    } catch {
      failed = true;
    }
  }
  return { prices, failed };
}

export interface ChartPoint {
  t: number;
  price: number;
}

/** Daily price history for one key. `days` points ending now. */
export async function fetchPriceChart(key: string, days = 30): Promise<ChartPoint[]> {
  const data = await firstSuccess(HOSTS, (host) =>
    fetchJson<{ coins?: Record<string, { prices?: { timestamp: number; price: number }[] }> }>(
      `${host}/chart/${key}?span=${days}&period=1d&searchWidth=600`,
    ),
  );
  const series = pick(data.coins, key)?.prices ?? [];
  return series.map((p) => ({ t: p.timestamp * 1000, price: p.price })).filter((p) => Number.isFinite(p.price));
}
