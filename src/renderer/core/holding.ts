import type { ChainInfo, Holding, HoldingKind } from './types.js';

interface HoldingInit {
  walletId: string;
  chain: ChainInfo;
  kind: HoldingKind;
  symbol: string;
  name: string;
  address: string | null;
  decimals: number;
  amount: number;
  priceKey: string | null;
  note?: string;
}

/** Build a holding with price fields empty; prices are filled in once for the whole portfolio. */
export function makeHolding(init: HoldingInit): Holding {
  return {
    walletId: init.walletId,
    chainId: init.chain.id,
    kind: init.kind,
    symbol: init.symbol,
    name: init.name,
    address: init.address,
    decimals: init.decimals,
    amount: init.amount,
    priceKey: init.priceKey,
    price: null,
    value: null,
    change24h: null,
    ...(init.note ? { note: init.note } : {}),
  };
}

export function tokenPriceKey(chain: ChainInfo, address: string): string | null {
  if (!chain.llamaChain) return null;
  return `${chain.llamaChain}:${chain.kind === 'evm' ? address.toLowerCase() : address}`;
}
