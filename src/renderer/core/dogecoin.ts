// Dogecoin balance from BlockCypher's free, key-less API (amounts in koinu, 1 DOGE = 100,000,000 koinu).

import { unitsToNumber } from './format.js';
import { makeHolding } from './holding.js';
import { fetchJson, firstSuccess } from './http.js';
import type { ChainInfo, Holding } from './types.js';

interface BalanceResponse {
  final_balance?: number;
  error?: string;
}

export async function fetchDogecoinHoldings(walletId: string, chain: ChainInfo, address: string): Promise<Holding[]> {
  const data = await firstSuccess(chain.rpcUrls, async (base) => {
    const res = await fetchJson<BalanceResponse>(`${base}/addrs/${address}/balance`);
    if (typeof res.final_balance !== 'number' || !Number.isFinite(res.final_balance)) throw new Error(res.error ?? 'Unexpected Dogecoin answer');
    return res;
  });
  const total = BigInt(Math.round(data.final_balance!));
  if (total <= 0n) return [];
  return [
    makeHolding({
      walletId,
      chain,
      kind: 'native',
      symbol: chain.nativeSymbol,
      name: chain.name,
      address: null,
      decimals: chain.nativeDecimals,
      amount: unitsToNumber(total, chain.nativeDecimals),
      priceKey: chain.nativePriceKey,
    }),
  ];
}
