// ENS names (name.eth) -> Ethereum address, using two read-only calls to a public Ethereum node.

import { getChain } from './chains.js';
import { rpcCall } from './http.js';
import { namehash } from './keccak.js';

const ENS_REGISTRY = '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e';
const SEL_RESOLVER = '0x0178b8bf';
const SEL_ADDR = '0x3b3b57de';
const ZERO = /^0x0*$/;

/** Lower-case, trim and check an ENS name. Only plain .eth names made of a-z, 0-9 and hyphens are accepted. */
export function normalizeEnsName(input: string): string | null {
  const name = input.trim().normalize('NFKC').toLowerCase();
  if (name.length > 255 || !name.endsWith('.eth')) return null;
  const labels = name.split('.');
  if (labels.length < 2 || labels.length > 6) return null;
  for (const label of labels) {
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label) || label.slice(2, 4) === '--') return null;
  }
  return name;
}

export function looksLikeEns(input: string): boolean {
  return /\.eth$/i.test(input.trim());
}

function toAddress(word: string): string | null {
  if (typeof word !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(word) || ZERO.test(word)) return null;
  return `0x${word.slice(-40)}`.toLowerCase();
}

/** Resolve an ENS name. Returns null when the name does not exist or has no address. Throws when the network fails. */
export async function resolveEns(input: string): Promise<string | null> {
  const name = normalizeEnsName(input);
  if (!name) return null;
  const urls = getChain('ethereum').rpcUrls;
  const node = namehash(name);
  const resolverWord = await rpcCall<string>(urls, 'eth_call', [{ to: ENS_REGISTRY, data: `${SEL_RESOLVER}${node}` }, 'latest']);
  const resolver = toAddress(resolverWord);
  if (!resolver) return null;
  const addrWord = await rpcCall<string>(urls, 'eth_call', [{ to: resolver, data: `${SEL_ADDR}${node}` }, 'latest']);
  return toAddress(addrWord);
}
