// Bitcoin and Litecoin balances from mempool.space / Blockstream / litecoinspace.org (the same Esplora-style API, key-less).

import { unitsToNumber } from './format.js';
import { makeHolding } from './holding.js';
import { fetchJson, firstSuccess } from './http.js';
import type { ChainInfo, Holding } from './types.js';

interface Stats {
  funded_txo_sum: number;
  spent_txo_sum: number;
}
interface AddressResponse {
  chain_stats: Stats;
  mempool_stats: Stats;
}

export async function fetchBitcoinHoldings(walletId: string, chain: ChainInfo, address: string): Promise<Holding[]> {
  const data = await firstSuccess(chain.rpcUrls, (base) => fetchJson<AddressResponse>(`${base}/address/${address}`));
  const confirmed = BigInt(data.chain_stats.funded_txo_sum) - BigInt(data.chain_stats.spent_txo_sum);
  const pending = BigInt(data.mempool_stats.funded_txo_sum) - BigInt(data.mempool_stats.spent_txo_sum);
  const total = confirmed + pending;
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
      ...(pending !== 0n ? { note: 'Includes unconfirmed transactions' } : {}),
    }),
  ];
}
