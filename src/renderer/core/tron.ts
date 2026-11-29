// TRON: TRX balance, staked TRX (Stake 2.0) and the main TRC-20 tokens, from TronGrid (key-less, rate-limited).

import { unitsToNumber } from './format.js';
import { makeHolding, tokenPriceKey } from './holding.js';
import { fetchJson, firstSuccess } from './http.js';
import { TRON_TOKENS } from './tokens.js';
import type { ChainInfo, Holding } from './types.js';

interface TronAccount {
  balance?: number;
  trc20?: Record<string, string>[];
  frozenV2?: { type?: string; amount?: number }[];
  delegated_frozenV2_balance_for_bandwidth?: number;
  account_resource?: { delegated_frozenV2_balance_for_energy?: number };
}

interface TronAccountResponse {
  data?: TronAccount[];
  success?: boolean;
}

export async function fetchTronHoldings(walletId: string, chain: ChainInfo, address: string): Promise<Holding[]> {
  const res = await firstSuccess(chain.rpcUrls, (base) => fetchJson<TronAccountResponse>(`${base}/v1/accounts/${address}`));
  const account = res.data?.[0];
  if (!account) return []; // address exists but was never activated on-chain: nothing to show
  const holdings: Holding[] = [];

  if ((account.balance ?? 0) > 0) {
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: 'native',
        symbol: 'TRX',
        name: 'TRON',
        address: null,
        decimals: 6,
        amount: unitsToNumber(BigInt(account.balance!), 6),
        priceKey: chain.nativePriceKey,
      }),
    );
  }

  const frozen = (account.frozenV2 ?? []).reduce((sum, f) => sum + (f.amount ?? 0), 0);
  const delegated =
    (account.delegated_frozenV2_balance_for_bandwidth ?? 0) +
    (account.account_resource?.delegated_frozenV2_balance_for_energy ?? 0);
  const staked = frozen + delegated;
  if (staked > 0) {
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: 'staked',
        symbol: 'TRX',
        name: 'Staked TRX',
        address: null,
        decimals: 6,
        amount: unitsToNumber(BigInt(staked), 6),
        priceKey: chain.nativePriceKey,
        note: 'Frozen for bandwidth / energy',
      }),
    );
  }

  const balances = new Map<string, string>();
  for (const entry of account.trc20 ?? []) for (const [contract, value] of Object.entries(entry)) balances.set(contract, value);
  for (const token of TRON_TOKENS) {
    const raw = balances.get(token.address);
    if (!raw || !/^\d+$/.test(raw) || BigInt(raw) <= 0n) continue;
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: 'token',
        symbol: token.symbol,
        name: token.name,
        address: token.address,
        decimals: token.decimals,
        amount: unitsToNumber(BigInt(raw), token.decimals),
        priceKey: tokenPriceKey(chain, token.address),
      }),
    );
  }
  return holdings;
}
