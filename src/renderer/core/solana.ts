// Solana: SOL balance, every SPL token (discovered automatically), liquid staking tokens and native stake accounts.

import { unitsToNumber } from './format.js';
import { makeHolding } from './holding.js';
import { rpcCall } from './http.js';
import { SOLANA_KNOWN, SOLANA_STAKED_MINTS } from './tokens.js';
import type { ChainInfo, Holding } from './types.js';

const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
];
const STAKE_PROGRAM = 'Stake11111111111111111111111111111111111111';

interface ParsedTokenAccount {
  account: { data: { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string; decimals?: number } } } } };
}

interface StakeAccount {
  account: {
    lamports: number;
    data?: {
      parsed?: {
        info?: {
          meta?: { rentExemptReserve?: string };
          stake?: { delegation?: { stake?: string } };
        };
      };
    };
  };
}

export interface SolanaResult {
  holdings: Holding[];
  warnings: string[];
}

export async function fetchSolanaHoldings(walletId: string, chain: ChainInfo, owner: string): Promise<SolanaResult> {
  const warnings: string[] = [];
  const holdings: Holding[] = [];

  const balance = await rpcCall<{ value: number }>(chain.rpcUrls, 'getBalance', [owner]);
  if (balance.value > 0) {
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: 'native',
        symbol: 'SOL',
        name: 'Solana',
        address: null,
        decimals: 9,
        amount: unitsToNumber(BigInt(balance.value), 9),
        priceKey: chain.nativePriceKey,
      }),
    );
  }

  // SPL tokens from both token programs, merged by mint.
  const byMint = new Map<string, { raw: bigint; decimals: number }>();
  let tokenFailures = 0;
  for (const programId of TOKEN_PROGRAMS) {
    try {
      const res = await rpcCall<{ value: ParsedTokenAccount[] }>(chain.rpcUrls, 'getTokenAccountsByOwner', [
        owner,
        { programId },
        { encoding: 'jsonParsed' },
      ]);
      for (const entry of res.value ?? []) {
        const info = entry.account?.data?.parsed?.info;
        const mint = info?.mint;
        const amount = info?.tokenAmount?.amount;
        const decimals = info?.tokenAmount?.decimals;
        if (!mint || amount === undefined || decimals === undefined) continue;
        const prev = byMint.get(mint);
        byMint.set(mint, { raw: (prev?.raw ?? 0n) + BigInt(amount), decimals });
      }
    } catch {
      tokenFailures++;
    }
  }
  if (tokenFailures === TOKEN_PROGRAMS.length) warnings.push('SPL token balances could not be loaded.');

  for (const [mint, { raw, decimals }] of byMint) {
    if (raw <= 0n) continue;
    const known = SOLANA_KNOWN[mint];
    const staked = mint in SOLANA_STAKED_MINTS;
    holdings.push(
      makeHolding({
        walletId,
        chain,
        kind: staked ? 'staked' : 'token',
        symbol: known?.symbol ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`,
        name: known?.name ?? 'Unknown token',
        address: mint,
        decimals,
        amount: unitsToNumber(raw, decimals),
        priceKey: `solana:${mint}`,
      }),
    );
  }

  // Native stake accounts. Many public nodes block this heavy query, so a failure is only a warning.
  try {
    const accounts = await rpcCall<StakeAccount[]>(chain.rpcUrls, 'getProgramAccounts', [
      STAKE_PROGRAM,
      { encoding: 'jsonParsed', filters: [{ memcmp: { offset: 44, bytes: owner } }] },
    ]);
    let lamports = 0n;
    for (const acc of accounts ?? []) {
      const delegated = acc.account?.data?.parsed?.info?.stake?.delegation?.stake;
      if (delegated !== undefined) {
        lamports += BigInt(delegated);
      } else {
        const rent = BigInt(acc.account?.data?.parsed?.info?.meta?.rentExemptReserve ?? '0');
        const total = BigInt(acc.account?.lamports ?? 0);
        lamports += total > rent ? total - rent : 0n;
      }
    }
    if (lamports > 0n) {
      holdings.push(
        makeHolding({
          walletId,
          chain,
          kind: 'staked',
          symbol: 'SOL',
          name: 'Native staked SOL',
          address: null,
          decimals: 9,
          amount: unitsToNumber(lamports, 9),
          priceKey: chain.nativePriceKey,
          note: 'Delegated to validators',
        }),
      );
    }
  } catch {
    warnings.push('Native SOL staking could not be checked (the public node refused the request).');
  }

  return { holdings, warnings };
}
