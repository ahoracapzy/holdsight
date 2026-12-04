// Tiny HTTP + JSON-RPC layer with timeouts, endpoint fallback and an injectable fetch.
// The injectable fetch lets Demo Mode and the unit tests run the real code paths without a network.

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

let fetchImpl: FetchLike | null = null;

/** Replace the fetch used by the whole data layer. Pass null to restore the real one. */
export function setFetch(fn: FetchLike | null): void {
  fetchImpl = fn;
}

/** Network bridge exposed by the desktop app's secure preload script (no CORS limits, honors system proxy). */
type NativeFetch = (url: string, init: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; body: string }>;

function nativeFetch(): NativeFetch | null {
  const bridge = (globalThis as { holdsight?: { fetch?: NativeFetch } }).holdsight;
  return typeof bridge?.fetch === 'function' ? bridge.fetch : null;
}

function currentFetch(): FetchLike {
  if (fetchImpl) return fetchImpl;
  const native = nativeFetch();
  if (native) {
    return async (input, init) => {
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, key) => {
        headers[key] = value;
      });
      const signal = init?.signal ?? undefined;
      if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      const aborted = new Promise<never>((_, reject) => {
        signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true });
      });
      const result = await Promise.race([
        native(input, { method: init?.method ?? 'GET', headers, ...(typeof init?.body === 'string' ? { body: init.body } : {}) }),
        aborted,
      ]);
      // Statuses without a body (204, 304) cannot carry text in a Response.
      return new Response(result.status === 204 || result.status === 304 ? null : result.body, { status: result.status });
    };
  }
  return (input, init) => globalThis.fetch(input, init);
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const contacted = new Map<string, { count: number; last: number }>();

/** The servers the app really talked to since it started (not counted in Demo Mode or in tests). Used by the privacy report. */
export function contactedHosts(): { host: string; count: number; last: number }[] {
  return [...contacted.entries()].map(([host, v]) => ({ host, ...v })).sort((a, b) => b.count - a.count);
}

function recordContact(url: string): void {
  if (fetchImpl) return;
  try {
    const host = new URL(url).hostname.toLowerCase();
    const prev = contacted.get(host);
    contacted.set(host, { count: (prev?.count ?? 0) + 1, last: Date.now() });
  } catch {
    /* not a URL: nothing to record */
  }
}

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 12000): Promise<T> {
  recordContact(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await currentFetch()(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw new Error('Request timed out');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

let retryDelayMs = 700;

/** Change the pause between retries (the unit tests set it to 0). */
export function setRetryDelay(ms: number): void {
  retryDelayMs = ms;
}

/** Like fetchJson, but tries again after a short pause when a free public service says "too many requests" or is briefly down. */
export async function fetchJsonRetry<T>(url: string, init: RequestInit = {}, timeoutMs = 12000, retries = 2): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchJson<T>(url, init, timeoutMs);
    } catch (err) {
      const transient = err instanceof HttpError && (err.status === 429 || err.status === 502 || err.status === 503 || err.status === 504);
      if (!transient || attempt >= retries) throw err;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }
}

/** Try each base URL in order and return the first successful result. */
export async function firstSuccess<T>(urls: string[], run: (url: string) => Promise<T>): Promise<T> {
  let lastError: unknown = new Error('No endpoints configured');
  for (const url of urls) {
    try {
      return await run(url);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

interface RpcResponse<T> {
  id: number;
  result?: T;
  error?: { code: number; message: string };
}

export async function rpcCall<T>(urls: string[], method: string, params: unknown[]): Promise<T> {
  return firstSuccess(urls, async (url) => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
    const data = await fetchJson<RpcResponse<T>>(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    if (data.error) throw new Error(data.error.message || `RPC error ${data.error.code}`);
    return data.result as T;
  });
}

export interface RpcCallSpec {
  method: string;
  params: unknown[];
}

export type RpcBatchItem<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Send many calls in one JSON-RPC batch. Each item succeeds or fails on its own.
 * If a node rejects batches, the calls are sent one by one against the same endpoint list.
 */
export async function rpcBatch<T>(urls: string[], calls: RpcCallSpec[], chunkSize = 20): Promise<RpcBatchItem<T>[]> {
  const results: RpcBatchItem<T>[] = new Array(calls.length);
  for (let start = 0; start < calls.length; start += chunkSize) {
    const slice = calls.slice(start, start + chunkSize);
    let items: RpcBatchItem<T>[];
    try {
      items = await firstSuccess(urls, async (url) => {
        const body = JSON.stringify(slice.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c.method, params: c.params })));
        const data = await fetchJson<RpcResponse<T>[] | RpcResponse<T>>(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        });
        if (!Array.isArray(data)) throw new Error('Batch not supported');
        const byId = new Map<number, RpcResponse<T>>();
        for (const entry of data) byId.set(entry.id, entry);
        const parsed = slice.map((_, i): RpcBatchItem<T> => {
          const entry = byId.get(i);
          if (!entry) return { ok: false, error: 'Missing response' };
          if (entry.error) return { ok: false, error: entry.error.message };
          return { ok: true, value: entry.result as T };
        });
        // A node that answers every item with an error (rate limit, blocked method) is treated as down,
        // so the next endpoint gets a chance.
        const firstFailure = parsed.find((p) => !p.ok);
        if (parsed.length > 0 && parsed.every((p) => !p.ok)) throw new Error(firstFailure && !firstFailure.ok ? firstFailure.error : 'Batch failed');
        return parsed;
      });
    } catch {
      items = await Promise.all(
        slice.map(async (c): Promise<RpcBatchItem<T>> => {
          try {
            return { ok: true, value: await rpcCall<T>(urls, c.method, c.params) };
          } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
    }
    items.forEach((item, i) => {
      results[start + i] = item;
    });
  }
  return results;
}

/** Run async jobs with a concurrency limit. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
