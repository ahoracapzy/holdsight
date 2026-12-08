// Shared types for Holdsight. Pure data shapes, no logic.

export type ChainKind = 'evm' | 'solana' | 'bitcoin' | 'tron' | 'litecoin' | 'dogecoin' | 'xrp';
export type HoldingKind = 'native' | 'token' | 'staked';

export interface ChainInfo {
  id: string;
  name: string;
  short: string;
  kind: ChainKind;
  /** Brand color used for chips and charts. */
  color: string;
  nativeSymbol: string;
  nativeDecimals: number;
  /** DefiLlama price key for the native coin, e.g. "coingecko:ethereum". */
  nativePriceKey: string;
  /** DefiLlama chain prefix for token price keys, e.g. "ethereum". */
  llamaChain: string | null;
  /** Public, key-less JSON-RPC endpoints (EVM and Solana). Tried in order. */
  rpcUrls: string[];
  /** URL templates. `{address}` and `{hash}` are replaced. */
  explorerAddress: string;
  explorerTx: string;
  /** Host of a public Blockscout instance used for history (EVM only). */
  blockscoutHost?: string;
  /** Extra networks start switched off; the user can turn them on in Settings. */
  defaultOff?: boolean;
  /** Chain id used by Routescan's key-less explorer API (history fallback and only source for some networks). */
  routescanId?: number;
}

export interface TokenDef {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  /** True for liquid staking / yield-bearing receipt tokens. */
  staked?: boolean;
}

export interface Holding {
  /** Which tracked wallet this balance belongs to. */
  walletId: string;
  chainId: string;
  kind: HoldingKind;
  symbol: string;
  name: string;
  address: string | null;
  decimals: number;
  amount: number;
  priceKey: string | null;
  price: number | null;
  value: number | null;
  change24h: number | null;
  note?: string;
}

export type WalletKind = ChainKind;

export interface Wallet {
  id: string;
  label: string;
  address: string;
  kind: WalletKind;
  addedAt: number;
  /** The ENS name the address was entered as (name.eth), when it was added by name. */
  ens?: string;
  /** Optional group name ("Savings", "Trading"...). The top bar can show one group at a time. */
  group?: string;
}

export interface CustomToken {
  chainId: string;
  address: string;
  symbol: string;
  name: string;
  decimals: number;
}

export interface Activity {
  chainId: string;
  hash: string;
  /** Milliseconds since epoch, or null when the source gives no time. */
  timestamp: number | null;
  direction: 'in' | 'out' | 'self' | 'contract';
  title: string;
  amountText: string;
  status: 'success' | 'failed' | 'pending';
  url: string;
  /** Incoming transfer that looks like spam or address poisoning (zero or dust amount, absurd amount, link-like token name). */
  spam?: boolean;
  /** Token transfer of a token that is not in the app's built-in list. */
  unknownToken?: boolean;
}

export interface ChainResult {
  walletId: string;
  chainId: string;
  ok: boolean;
  error?: string;
  /** Non-fatal problems, e.g. "Native staking could not be loaded". */
  warnings: string[];
  holdings: Holding[];
}

export interface PortfolioSnapshot {
  fetchedAt: number;
  totalUsd: number;
  holdings: Holding[];
  chains: ChainResult[];
  /** True when at least one price lookup failed, so some values are missing. */
  pricesIncomplete: boolean;
}
