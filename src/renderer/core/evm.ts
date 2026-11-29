// EVM networks: native balance + ERC-20 balances through plain JSON-RPC (no API key, no ABI library).

import { hexToBigInt, unitsToNumber } from './format.js';
import { makeHolding, tokenPriceKey } from './holding.js';
import { rpcBatch, rpcCall } from './http.js';
import { EVM_TOKENS } from './tokens.js';
import type { ChainInfo, CustomToken, Holding, TokenDef } from './types.js';

const SEL_BALANCE_OF = '0x70a08231';
const SEL_DECIMALS = '0x313ce567';
const SEL_SYMBOL = '0x95d89b41';
const SEL_NAME = '0x06fdde03';

export function balanceOfData(owner: string): string {
  return SEL_BALANCE_OF + owner.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

/** Token list for a chain: built-in tokens plus the user's custom ones, de-duplicated by address. */
export function tokensForChain(chain: ChainInfo, custom: CustomToken[]): TokenDef[] {
  const seen = new Set<string>();
  const out: TokenDef[] = [];
  const add = (token: TokenDef) => {
    const key = token.address.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(token);
  };
  (EVM_TOKENS[chain.id] ?? []).forEach(add);
  custom
    .filter((c) => c.chainId === chain.id)
    .forEach((c) => add({ address: c.address, symbol: c.symbol, name: c.name, decimals: c.decimals }));
  return out;
}

export async function fetchEvmHoldings(
  walletId: string,
  chain: ChainInfo,
  owner: string,
  customTokens: CustomToken[] = [],
): Promise<Holding[]> {
  const tokens = tokensForChain(chain, customTokens);
  const calls = [
    { method: 'eth_getBalance', params: [owner, 'latest'] },
    ...tokens.map((token) => ({
      method: 'eth_call',
      params: [{ to: token.address, data: balanceOfData(owner) }, 'latest'],
    })),
  ];
  const results = await rpcBatch<string>(chain.rpcUrls, calls);

  const native = results[0]!;
  if (!native.ok) throw new Error(`Could not read balance: ${native.error}`);

  const holdings: Holding[] = [];
  const nativeRaw = hexToBigInt(native.value);
  if (nativeRaw > 0n) {
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: 'native',
        symbol: chain.nativeSymbol,
        name: chain.name,
        address: null,
        decimals: chain.nativeDecimals,
        amount: unitsToNumber(nativeRaw, chain.nativeDecimals),
        priceKey: chain.nativePriceKey,
      }),
    );
  }

  tokens.forEach((token, i) => {
    const item = results[i + 1]!;
    if (!item.ok) return;
    const raw = hexToBigInt(item.value);
    if (raw <= 0n) return;
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: token.staked ? 'staked' : 'token',
        symbol: token.symbol,
        name: token.name,
        address: token.address,
        decimals: token.decimals,
        amount: unitsToNumber(raw, token.decimals),
        priceKey: tokenPriceKey(chain, token.address),
      }),
    );
  });
  return holdings;
}

/** Decode an ABI-encoded string (dynamic) or a bytes32 value. */
export function decodeAbiString(hex: string): string {
  const data = hex.replace(/^0x/, '');
  if (data.length === 0) return '';
  const bytesToText = (h: string) => {
    const bytes: number[] = [];
    for (let i = 0; i + 1 < h.length; i += 2) {
      const b = parseInt(h.slice(i, i + 2), 16);
      if (b === 0) break;
      bytes.push(b);
    }
    return new TextDecoder().decode(Uint8Array.from(bytes));
  };
  if (data.length === 64) return bytesToText(data); // bytes32 symbols (e.g. MKR)
  if (data.length < 128 || !/^[0-9a-f]+$/i.test(data)) return '';
  const offset = Number(BigInt('0x' + data.slice(0, 64)));
  const lenStart = offset * 2;
  const lenWord = data.slice(lenStart, lenStart + 64);
  if (!Number.isSafeInteger(lenStart) || lenWord.length < 64) return ''; // malformed answer from a non-standard contract
  const length = Number(BigInt('0x' + lenWord));
  if (!Number.isSafeInteger(length) || length > 256) return '';
  const body = data.slice(lenStart + 64, lenStart + 64 + length * 2);
  return bytesToText(body);
}

/** Read decimals, symbol and name of an ERC-20 contract so a user can add it by address. */
export async function fetchTokenMeta(
  chain: ChainInfo,
  address: string,
): Promise<{ symbol: string; name: string; decimals: number }> {
  const call = (data: string) => rpcCall<string>(chain.rpcUrls, 'eth_call', [{ to: address, data }, 'latest']);
  const [decimalsHex, symbolHex, nameHex] = await Promise.all([call(SEL_DECIMALS), call(SEL_SYMBOL), call(SEL_NAME).catch(() => '0x')]);
  const decimals = Number(hexToBigInt(decimalsHex));
  const symbol = decodeAbiString(symbolHex);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36 || !symbol) {
    throw new Error('This address is not a standard ERC-20 token on this network.');
  }
  return { symbol, name: decodeAbiString(nameHex) || symbol, decimals };
}
