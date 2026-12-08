// Transaction history from key-less public explorers (Blockscout, Routescan, Esplora, TronGrid, Solana nodes).
// Networks with no working source are reported in `unavailable`, so the UI can offer the block explorer instead of failing silently.

import { tronHexToBase58 } from './address.js';
import { getChain, txUrl } from './chains.js';
import { EVM_TOKENS } from './tokens.js';
import { formatAmount, unitsToNumber } from './format.js';
import { fetchJson, fetchJsonRetry, firstSuccess, mapLimit, rpcCall } from './http.js';
import type { Activity, ChainInfo, Wallet } from './types.js';

export interface HistoryResult {
  items: Activity[];
  warnings: string[];
  /** Networks whose history could not be shown at all, so the UI can offer the block explorer instead. */
  unavailable: string[];
}

const LIMIT = 40;

function direction(addr: string, from: string | undefined, to: string | undefined): Activity['direction'] {
  const a = addr.toLowerCase();
  const f = from?.toLowerCase();
  const t = to?.toLowerCase();
  if (f === a && t === a) return 'self';
  if (f === a) return 'out';
  if (t === a) return 'in';
  return 'contract';
}

// ---------- EVM (Blockscout) ----------

interface BlockscoutAddr {
  hash?: string;
}
interface BlockscoutTx {
  hash: string;
  timestamp?: string;
  from?: BlockscoutAddr;
  to?: BlockscoutAddr | null;
  value?: string;
  status?: string;
  method?: string | null;
}
interface BlockscoutTransfer {
  transaction_hash?: string;
  tx_hash?: string;
  timestamp?: string;
  from?: BlockscoutAddr;
  to?: BlockscoutAddr;
  token?: { symbol?: string | null; decimals?: string | null; address_hash?: string; address?: string };
  total?: { value?: string; decimals?: string | null };
}

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message.slice(0, 120) : 'unknown error';
}

// ---------- spam detection ----------

const KNOWN_TOKENS = new Map<string, Set<string>>(Object.entries(EVM_TOKENS).map(([id, list]) => [id, new Set(list.map((t) => t.address.toLowerCase()))]));

function isKnownToken(chainId: string, contract: string): boolean {
  return KNOWN_TOKENS.get(chainId)?.has(contract.toLowerCase()) ?? false;
}

const SPAM_WORDS = /(https?:|www\.|\.com\b|\.io\b|\.xyz\b|\.org\b|t\.me|claim|airdrop|visit|reward|voucher|bonus)/i;

/** Dust or zero-value coin transfers into the wallet are a classic address-poisoning trick. */
function isSpamNative(dir: Activity['direction'], amount: number): boolean {
  return dir === 'in' && amount <= 0.000001;
}

function isSpamToken(dir: Activity['direction'], amount: number, symbol: string): boolean {
  // A transfer of nothing is never real money, in either direction (attackers also fake "sent" zero transfers from your address).
  return amount === 0 || (dir === 'in' && (amount >= 1e15 || SPAM_WORDS.test(symbol)));
}

async function blockscoutHistory(chain: ChainInfo, address: string): Promise<HistoryResult> {
  const warnings: string[] = [];
  const base = `https://${chain.blockscoutHost}/api/v2/addresses/${address}`;
  const items: Activity[] = [];

  const [txs, transfers] = await Promise.allSettled([
    fetchJsonRetry<{ items?: BlockscoutTx[] }>(`${base}/transactions`),
    fetchJsonRetry<{ items?: BlockscoutTransfer[] }>(`${base}/token-transfers`),
  ]);

  if (txs.status === 'fulfilled') {
    for (const tx of (txs.value.items ?? []).slice(0, LIMIT)) {
      let wei = 0n;
      try {
        wei = BigInt(tx.value ?? '0');
      } catch {
        wei = 0n;
      }
      const dir = wei === 0n ? 'contract' : direction(address, tx.from?.hash, tx.to?.hash);
      const amount = unitsToNumber(wei, chain.nativeDecimals);
      items.push({
        chainId: chain.id,
        hash: tx.hash,
        timestamp: tx.timestamp ? Date.parse(tx.timestamp) : null,
        direction: dir,
        title: wei === 0n ? (tx.method ? `Contract: ${tx.method}` : 'Contract interaction') : dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Self transfer',
        amountText: wei === 0n ? '' : `${dir === 'out' ? '-' : dir === 'in' ? '+' : ''}${formatAmount(amount)} ${chain.nativeSymbol}`,
        status: tx.status === 'error' ? 'failed' : 'success',
        url: txUrl(chain, tx.hash),
        ...(wei !== 0n && isSpamNative(dir, amount) ? { spam: true } : {}),
      });
    }
  } else {
    warnings.push(`Transactions on ${chain.name} could not be loaded.`);
  }

  if (transfers.status === 'fulfilled') {
    for (const tr of (transfers.value.items ?? []).slice(0, LIMIT)) {
      const hash = tr.transaction_hash ?? tr.tx_hash;
      if (!hash) continue;
      const decimals = Number(tr.total?.decimals ?? tr.token?.decimals ?? 18);
      let raw = 0n;
      try {
        raw = BigInt(tr.total?.value ?? '0');
      } catch {
        raw = 0n;
      }
      const dir = direction(address, tr.from?.hash, tr.to?.hash);
      const amount = unitsToNumber(raw, decimals);
      const symbol = tr.token?.symbol ?? 'token';
      const contract = tr.token?.address_hash ?? tr.token?.address;
      items.push({
        chainId: chain.id,
        hash,
        timestamp: tr.timestamp ? Date.parse(tr.timestamp) : null,
        direction: dir,
        title: dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Token transfer',
        amountText: `${dir === 'out' ? '-' : dir === 'in' ? '+' : ''}${formatAmount(amount)} ${symbol}`,
        status: 'success',
        url: txUrl(chain, hash),
        ...(isSpamToken(dir, amount, symbol) ? { spam: true } : {}),
        ...(contract && !isKnownToken(chain.id, contract) ? { unknownToken: true } : {}),
      });
    }
  } else {
    warnings.push(`Token transfers on ${chain.name} could not be loaded.`);
  }
  if (txs.status === 'rejected' && transfers.status === 'rejected') throw new Error(`${chain.name} history is unavailable right now (${reasonOf(txs.reason)}).`);
  return { items, warnings, unavailable: [] };
}

// ---------- EVM (Routescan, key-less Etherscan-compatible API) ----------

interface EtherscanResponse<T> {
  status?: string;
  message?: string;
  result?: T[] | string;
}
interface EtherscanTx {
  hash: string;
  timeStamp?: string;
  from?: string;
  to?: string;
  value?: string;
  isError?: string;
  functionName?: string;
}
interface EtherscanTransfer {
  hash: string;
  timeStamp?: string;
  from?: string;
  to?: string;
  value?: string;
  tokenSymbol?: string;
  tokenDecimal?: string;
  contractAddress?: string;
}

function etherscanRows<T>(res: EtherscanResponse<T>): T[] {
  if (Array.isArray(res.result)) return res.result;
  if (/no (transactions|records) found/i.test(res.message ?? '')) return [];
  throw new Error(typeof res.result === 'string' ? res.result.slice(0, 80) : (res.message ?? 'unexpected answer'));
}

async function routescanHistory(chain: ChainInfo, address: string): Promise<HistoryResult> {
  const warnings: string[] = [];
  const base = `https://api.routescan.io/v2/network/mainnet/evm/${chain.routescanId}/etherscan/api?module=account&address=${address}&page=1&offset=${LIMIT}&sort=desc`;
  const items: Activity[] = [];
  // one request after the other: the key-less tier allows two requests per second
  const txs = await fetchJsonRetry<EtherscanResponse<EtherscanTx>>(`${base}&action=txlist`).then(etherscanRows, (e: unknown) => e);
  const transfers = await fetchJsonRetry<EtherscanResponse<EtherscanTransfer>>(`${base}&action=tokentx`).then(etherscanRows, (e: unknown) => e);

  if (Array.isArray(txs)) {
    for (const tx of txs) {
      let wei = 0n;
      try {
        wei = BigInt(tx.value ?? '0');
      } catch {
        wei = 0n;
      }
      const dir = wei === 0n ? 'contract' : direction(address, tx.from, tx.to);
      const amount = unitsToNumber(wei, chain.nativeDecimals);
      const fn = tx.functionName?.split('(')[0]?.trim();
      items.push({
        chainId: chain.id,
        hash: tx.hash,
        timestamp: tx.timeStamp ? Number(tx.timeStamp) * 1000 : null,
        direction: dir,
        title: wei === 0n ? (fn ? `Contract: ${fn}` : 'Contract interaction') : dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Self transfer',
        amountText: wei === 0n ? '' : `${dir === 'out' ? '-' : dir === 'in' ? '+' : ''}${formatAmount(amount)} ${chain.nativeSymbol}`,
        status: tx.isError === '1' ? 'failed' : 'success',
        url: txUrl(chain, tx.hash),
        ...(wei !== 0n && isSpamNative(dir, amount) ? { spam: true } : {}),
      });
    }
  } else warnings.push(`Transactions on ${chain.name} could not be loaded.`);

  if (Array.isArray(transfers)) {
    for (const tr of transfers) {
      let raw = 0n;
      try {
        raw = BigInt(tr.value ?? '0');
      } catch {
        raw = 0n;
      }
      const dir = direction(address, tr.from, tr.to);
      const amount = unitsToNumber(raw, Number(tr.tokenDecimal ?? 18) || 0);
      const symbol = tr.tokenSymbol || 'token';
      items.push({
        chainId: chain.id,
        hash: tr.hash,
        timestamp: tr.timeStamp ? Number(tr.timeStamp) * 1000 : null,
        direction: dir,
        title: dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Token transfer',
        amountText: `${dir === 'out' ? '-' : dir === 'in' ? '+' : ''}${formatAmount(amount)} ${symbol}`,
        status: 'success',
        url: txUrl(chain, tr.hash),
        ...(isSpamToken(dir, amount, symbol) ? { spam: true } : {}),
        ...(tr.contractAddress && !isKnownToken(chain.id, tr.contractAddress) ? { unknownToken: true } : {}),
      });
    }
  } else warnings.push(`Token transfers on ${chain.name} could not be loaded.`);

  if (!Array.isArray(txs) && !Array.isArray(transfers)) throw new Error(reasonOf(txs));
  return { items, warnings, unavailable: [] };
}

/** EVM history: the explorer that works wins. Blockscout first, then Routescan; some networks only have one of them. */
async function evmHistory(chain: ChainInfo, address: string): Promise<HistoryResult> {
  const sources: (() => Promise<HistoryResult>)[] = [];
  if (chain.blockscoutHost) sources.push(() => blockscoutHistory(chain, address));
  if (chain.routescanId) sources.push(() => routescanHistory(chain, address));
  if (sources.length === 0) return { items: [], warnings: [], unavailable: [chain.id] };
  let last: unknown;
  for (const source of sources) {
    try {
      return await source();
    } catch (err) {
      last = err;
    }
  }
  throw new Error(`${chain.name} history is unavailable right now (${reasonOf(last)}).`);
}

// ---------- Bitcoin (Esplora) ----------

interface EsploraTx {
  txid: string;
  status?: { confirmed?: boolean; block_time?: number };
  vin?: { prevout?: { scriptpubkey_address?: string; value?: number } }[];
  vout?: { scriptpubkey_address?: string; value?: number }[];
}

async function bitcoinHistory(chain: ChainInfo, address: string): Promise<HistoryResult> {
  const txs = await firstSuccess(chain.rpcUrls, (base) => fetchJson<EsploraTx[]>(`${base}/address/${address}/txs`));
  const items: Activity[] = txs.slice(0, LIMIT).map((tx) => {
    const received = (tx.vout ?? []).filter((o) => o.scriptpubkey_address === address).reduce((s, o) => s + (o.value ?? 0), 0);
    const spent = (tx.vin ?? []).filter((i) => i.prevout?.scriptpubkey_address === address).reduce((s, i) => s + (i.prevout?.value ?? 0), 0);
    const net = received - spent;
    const dir: Activity['direction'] = net > 0 ? 'in' : net < 0 ? 'out' : 'self';
    return {
      chainId: chain.id,
      hash: tx.txid,
      timestamp: tx.status?.block_time ? tx.status.block_time * 1000 : null,
      direction: dir,
      title: dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Self transfer',
      amountText: `${net > 0 ? '+' : net < 0 ? '-' : ''}${formatAmount(Math.abs(net) / 1e8)} ${chain.nativeSymbol}`,
      status: tx.status?.confirmed ? 'success' : 'pending',
      url: txUrl(chain, tx.txid),
    };
  });
  return { items, warnings: [], unavailable: [] };
}

// ---------- TRON (TronGrid) ----------

interface TronTx {
  txID: string;
  block_timestamp?: number;
  ret?: { contractRet?: string }[];
  raw_data?: { contract?: { type?: string; parameter?: { value?: { owner_address?: string; to_address?: string; amount?: number } } }[] };
}
interface TronTrc20 {
  transaction_id: string;
  block_timestamp?: number;
  from: string;
  to: string;
  value: string;
  token_info?: { symbol?: string; decimals?: number };
}

async function tronHistory(chain: ChainInfo, address: string): Promise<HistoryResult> {
  const warnings: string[] = [];
  const base = chain.rpcUrls[0]!;
  const [txs, trc20] = await Promise.allSettled([
    fetchJson<{ data?: TronTx[] }>(`${base}/v1/accounts/${address}/transactions?limit=${LIMIT}&only_confirmed=true`),
    fetchJson<{ data?: TronTrc20[] }>(`${base}/v1/accounts/${address}/transactions/trc20?limit=${LIMIT}&only_confirmed=true`),
  ]);
  const items: Activity[] = [];
  const tokenTxIds = new Set<string>();

  if (trc20.status === 'fulfilled') {
    for (const tr of trc20.value.data ?? []) {
      tokenTxIds.add(tr.transaction_id);
      const decimals = tr.token_info?.decimals ?? 6;
      const dir = direction(address, tr.from, tr.to);
      let raw = 0n;
      try {
        raw = BigInt(tr.value);
      } catch {
        raw = 0n;
      }
      items.push({
        chainId: chain.id,
        hash: tr.transaction_id,
        timestamp: tr.block_timestamp ?? null,
        direction: dir,
        title: dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Token transfer',
        amountText: `${dir === 'out' ? '-' : dir === 'in' ? '+' : ''}${formatAmount(unitsToNumber(raw, decimals))} ${tr.token_info?.symbol ?? 'token'}`,
        status: 'success',
        url: txUrl(chain, tr.transaction_id),
      });
    }
  } else warnings.push('TRC-20 transfers could not be loaded.');

  if (txs.status === 'fulfilled') {
    for (const tx of txs.value.data ?? []) {
      if (tokenTxIds.has(tx.txID)) continue;
      const contract = tx.raw_data?.contract?.[0];
      const value = contract?.parameter?.value;
      const failed = tx.ret?.[0]?.contractRet !== undefined && tx.ret[0]!.contractRet !== 'SUCCESS';
      if (contract?.type === 'TransferContract' && value?.amount !== undefined) {
        const from = value.owner_address ? tronHexToBase58(value.owner_address) : null;
        const to = value.to_address ? tronHexToBase58(value.to_address) : null;
        const dir = direction(address, from ?? undefined, to ?? undefined);
        items.push({
          chainId: chain.id,
          hash: tx.txID,
          timestamp: tx.block_timestamp ?? null,
          direction: dir,
          title: dir === 'in' ? 'Received' : dir === 'out' ? 'Sent' : 'Self transfer',
          amountText: `${dir === 'out' ? '-' : dir === 'in' ? '+' : ''}${formatAmount(value.amount / 1e6)} TRX`,
          status: failed ? 'failed' : 'success',
          url: txUrl(chain, tx.txID),
        });
      } else {
        items.push({
          chainId: chain.id,
          hash: tx.txID,
          timestamp: tx.block_timestamp ?? null,
          direction: 'contract',
          title: contract?.type ? contract.type.replace(/Contract$/, '').replace(/([a-z])([A-Z])/g, '$1 $2') : 'Contract interaction',
          amountText: '',
          status: failed ? 'failed' : 'success',
          url: txUrl(chain, tx.txID),
        });
      }
    }
  } else warnings.push('TRX transactions could not be loaded.');

  if (txs.status === 'rejected' && trc20.status === 'rejected') throw new Error('TRON history is unavailable right now.');
  return { items, warnings, unavailable: [] };
}

// ---------- Solana ----------

async function solanaHistory(chain: ChainInfo, address: string): Promise<HistoryResult> {
  const sigs = await rpcCall<{ signature: string; blockTime?: number | null; err: unknown }[]>(chain.rpcUrls, 'getSignaturesForAddress', [
    address,
    { limit: LIMIT },
  ]);
  const items: Activity[] = sigs.map((s) => ({
    chainId: chain.id,
    hash: s.signature,
    timestamp: s.blockTime ? s.blockTime * 1000 : null,
    direction: 'contract',
    title: 'Transaction',
    amountText: '',
    status: s.err ? 'failed' : 'success',
    url: txUrl(chain, s.signature),
  }));
  return { items, warnings: [], unavailable: [] };
}

/** History for one wallet across the given chains, newest first. Failures on one chain never hide the others. */
export async function fetchWalletHistory(wallet: Wallet, chainIds: string[]): Promise<HistoryResult> {
  const items: Activity[] = [];
  const warnings: string[] = [];
  const unavailable: string[] = [];
  // three chains at a time: the free explorers answer "too many requests" when asked for everything at once
  await mapLimit(
    chainIds,
    3,
    async (id) => {
      const chain = getChain(id);
      try {
        const res =
          chain.kind === 'evm'
            ? await evmHistory(chain, wallet.address)
            : chain.kind === 'bitcoin' || chain.kind === 'litecoin'
              ? await bitcoinHistory(chain, wallet.address)
              : chain.kind === 'tron'
                ? await tronHistory(chain, wallet.address)
                : chain.kind === 'dogecoin' || chain.kind === 'xrp'
                  ? { items: [], warnings: [], unavailable: [chain.id] } // balances only for now: no key-less history source
                  : await solanaHistory(chain, wallet.address);
        items.push(...res.items);
        warnings.push(...res.warnings);
        unavailable.push(...res.unavailable);
      } catch {
        unavailable.push(chain.id);
      }
    },
  );
  items.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
  return { items, warnings, unavailable };
}
