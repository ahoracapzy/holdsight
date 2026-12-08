// The privacy report: every server the app may talk to, why, and what that server can see.
// A test keeps this list in sync with the allowed hosts of the desktop shell (electron/security.cjs).

export type Sees = 'coins' | 'currency' | 'address';

export interface DataSource {
  id: 'prices' | 'fx' | 'evm' | 'solana' | 'bitcoin' | 'tron' | 'more' | 'history';
  hosts: string[];
  /** What the server learns from the requests. Wallet addresses are the sensitive one. */
  sees: Sees;
}

export const DATA_SOURCES: DataSource[] = [
  { id: 'prices', hosts: ['coins.llama.fi', 'api.llama.fi'], sees: 'coins' },
  { id: 'fx', hosts: ['api.frankfurter.dev', 'api.frankfurter.app'], sees: 'currency' },
  {
    id: 'evm',
    hosts: [
      'ethereum-rpc.publicnode.com', 'eth.llamarpc.com', 'cloudflare-eth.com', 'bsc-rpc.publicnode.com', 'bsc-dataseed.binance.org', 'bsc-dataseed1.defibit.io',
      'polygon-bor-rpc.publicnode.com', 'polygon-rpc.com', 'arbitrum-one-rpc.publicnode.com', 'arb1.arbitrum.io', 'optimism-rpc.publicnode.com', 'mainnet.optimism.io',
      'base-rpc.publicnode.com', 'mainnet.base.org', 'avalanche-c-chain-rpc.publicnode.com', 'api.avax.network', 'gnosis-rpc.publicnode.com', 'rpc.gnosischain.com',
      'linea-rpc.publicnode.com', 'rpc.linea.build', 'scroll-rpc.publicnode.com', 'rpc.scroll.io', 'zksync-era-rpc.publicnode.com', 'mainnet.era.zksync.io',
      'mantle-rpc.publicnode.com', 'rpc.mantle.xyz', 'blast-rpc.publicnode.com', 'rpc.blast.io',
    ],
    sees: 'address',
  },
  { id: 'solana', hosts: ['solana-rpc.publicnode.com', 'api.mainnet-beta.solana.com'], sees: 'address' },
  { id: 'bitcoin', hosts: ['mempool.space', 'blockstream.info'], sees: 'address' },
  { id: 'tron', hosts: ['api.trongrid.io'], sees: 'address' },
  { id: 'more', hosts: ['litecoinspace.org', 'api.blockcypher.com', 'xrplcluster.com', 's1.ripple.com'], sees: 'address' },
  { id: 'history', hosts: ['api.routescan.io', '*.blockscout.com'], sees: 'address' },
];

/** The source a contacted host belongs to, or null. */
export function sourceOfHost(host: string): DataSource | null {
  const h = host.toLowerCase();
  return DATA_SOURCES.find((s) => s.hosts.some((x) => (x.startsWith('*.') ? h.endsWith(x.slice(1)) && h.length > x.length - 1 : x === h))) ?? null;
}
