// XRP balance from public XRP Ledger servers (JSON-RPC account_info, amounts in drops, 1 XRP = 1,000,000 drops).
// Only XRP itself is read: tokens issued on the XRP Ledger are not shown yet.

import { unitsToNumber } from './format.js';
import { makeHolding } from './holding.js';
import { fetchJson, firstSuccess } from './http.js';
import type { ChainInfo, Holding } from './types.js';

interface AccountInfoResponse {
  result?: { status?: string; error?: string; account_data?: { Balance?: string } };
}

export async function fetchXrpHoldings(walletId: string, chain: ChainInfo, address: string): Promise<Holding[]> {
  const body = JSON.stringify({ method: 'account_info', params: [{ account: address, ledger_index: 'validated' }] });
  const drops = await firstSuccess(chain.rpcUrls, async (url): Promise<bigint> => {
    const res = await fetchJson<AccountInfoResponse>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const result = res.result;
    if (result?.error === 'actNotFound') return 0n; // an address that was never funded: a real answer, not a failure
    const balance = result?.account_data?.Balance;
    if (result?.status !== 'success' || typeof balance !== 'string' || !/^[0-9]{1,20}$/.test(balance)) throw new Error(result?.error ?? 'Unexpected XRP Ledger answer');
    return BigInt(balance);
  });
  if (drops <= 0n) return [];
  return [
    makeHolding({
      walletId,
      chain,
      kind: 'native',
      symbol: chain.nativeSymbol,
      name: chain.name,
      address: null,
      decimals: chain.nativeDecimals,
      amount: unitsToNumber(drops, chain.nativeDecimals),
      priceKey: chain.nativePriceKey,
    }),
  ];
}
