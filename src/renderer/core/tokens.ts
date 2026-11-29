// Built-in token lists. Only widely used tokens are included; users can add any other token by contract.
// `staked: true` marks liquid-staking / yield-bearing receipt tokens so they show up under "Staked".
// Run `npm run verify-tokens` on a machine with internet to double-check every entry against the chain.

import type { TokenDef } from './types.js';

const t = (address: string, symbol: string, name: string, decimals: number, staked = false): TokenDef => ({
  address,
  symbol,
  name,
  decimals,
  ...(staked ? { staked: true } : {}),
});

export const EVM_TOKENS: Record<string, TokenDef[]> = {
  ethereum: [
    t('0xdAC17F958D2ee523a2206206994597C13D831ec7', 'USDT', 'Tether USD', 6),
    t('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 'USDC', 'USD Coin', 6),
    t('0x6B175474E89094C44Da98b954EedeAC495271d0F', 'DAI', 'Dai Stablecoin', 18),
    t('0x4c9EDD5852cd905f086C759E8383e09bff1E68B3', 'USDe', 'Ethena USDe', 18),
    t('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', 'WETH', 'Wrapped Ether', 18),
    t('0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', 'WBTC', 'Wrapped BTC', 8),
    t('0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84', 'stETH', 'Lido Staked ETH', 18, true),
    t('0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0', 'wstETH', 'Wrapped stETH', 18, true),
    t('0xae78736Cd615f374D3085123A210448E74Fc6393', 'rETH', 'Rocket Pool ETH', 18, true),
    t('0xBe9895146f7AF43049ca1c1AE358B0541Ea49704', 'cbETH', 'Coinbase Wrapped Staked ETH', 18, true),
    t('0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee', 'weETH', 'Wrapped eETH', 18, true),
    t('0x514910771AF9Ca656af840dff83E8264EcF986CA', 'LINK', 'Chainlink', 18),
    t('0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', 'UNI', 'Uniswap', 18),
    t('0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9', 'AAVE', 'Aave', 18),
    t('0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2', 'MKR', 'Maker', 18),
    t('0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE', 'SHIB', 'Shiba Inu', 18),
    t('0x6982508145454Ce325dDbE47a25d4ec3d2311933', 'PEPE', 'Pepe', 18),
  ],
  bsc: [
    t('0x55d398326f99059fF775485246999027B3197955', 'USDT', 'Tether USD', 18),
    t('0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', 'USDC', 'USD Coin', 18),
    t('0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56', 'BUSD', 'Binance USD', 18),
    t('0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3', 'DAI', 'Dai Token', 18),
    t('0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409', 'FDUSD', 'First Digital USD', 18),
    t('0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', 'WBNB', 'Wrapped BNB', 18),
    t('0x2170Ed0880ac9A755fd29B2688956BD959F933F8', 'ETH', 'Binance-Peg Ethereum', 18),
    t('0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c', 'BTCB', 'Binance-Peg BTCB', 18),
    t('0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', 'CAKE', 'PancakeSwap', 18),
    t('0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE', 'XRP', 'Binance-Peg XRP', 18),
  ],
  polygon: [
    t('0xc2132D05D31c914a87C6611C10748AEb04B58e8F', 'USDT', 'Tether USD', 6),
    t('0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', 'USDC', 'USD Coin', 6),
    t('0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174', 'USDC.e', 'Bridged USDC', 6),
    t('0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063', 'DAI', 'Dai Stablecoin', 18),
    t('0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', 'WETH', 'Wrapped Ether', 18),
    t('0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', 'WBTC', 'Wrapped BTC', 8),
    t('0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', 'WPOL', 'Wrapped POL', 18),
    t('0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39', 'LINK', 'Chainlink', 18),
    t('0xD6DF932A45C0f255f85145f286eA0b292B21C90B', 'AAVE', 'Aave', 18),
    t('0x3A58a54C066FdC0f2D55FC9C89F0415C92eBf3C4', 'stMATIC', 'Lido Staked MATIC', 18, true),
  ],
  arbitrum: [
    t('0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', 'USDT', 'Tether USD', 6),
    t('0xaf88d065e77c8cC2239327C5EDb3A432268e5831', 'USDC', 'USD Coin', 6),
    t('0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8', 'USDC.e', 'Bridged USDC', 6),
    t('0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', 'DAI', 'Dai Stablecoin', 18),
    t('0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', 'WETH', 'Wrapped Ether', 18),
    t('0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f', 'WBTC', 'Wrapped BTC', 8),
    t('0x912CE59144191C1204E64559FE8253a0e49E6548', 'ARB', 'Arbitrum', 18),
    t('0xf97f4df75117a78c1A5a0DBb814Af92458539FB4', 'LINK', 'Chainlink', 18),
    t('0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a', 'GMX', 'GMX', 18),
    t('0x5979D7b546E38E414F7E9822514be443A4800529', 'wstETH', 'Wrapped stETH', 18, true),
    t('0xEC70Dcb4A1EFa46b8F2D97C310C9c4790ba5ffA8', 'rETH', 'Rocket Pool ETH', 18, true),
  ],
  optimism: [
    t('0x94b008aA00579c1307B0EF2c499aD98a8ce58e58', 'USDT', 'Tether USD', 6),
    t('0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', 'USDC', 'USD Coin', 6),
    t('0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', 'DAI', 'Dai Stablecoin', 18),
    t('0x4200000000000000000000000000000000000006', 'WETH', 'Wrapped Ether', 18),
    t('0x4200000000000000000000000000000000000042', 'OP', 'Optimism', 18),
    t('0x68f180fcCe6836688e9084f035309E29Bf0A2095', 'WBTC', 'Wrapped BTC', 8),
    t('0x350a791Bfc2C21F9Ed5d10980Dad2e2638ffa7f6', 'LINK', 'Chainlink', 18),
    t('0x1F32b1c2345538c0c6f582fCB022739c4A194Ebb', 'wstETH', 'Wrapped stETH', 18, true),
  ],
  base: [
    t('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 'USDC', 'USD Coin', 6),
    t('0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA', 'USDbC', 'USD Base Coin', 6),
    t('0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', 'DAI', 'Dai Stablecoin', 18),
    t('0x4200000000000000000000000000000000000006', 'WETH', 'Wrapped Ether', 18),
    t('0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', 'cbBTC', 'Coinbase Wrapped BTC', 8),
    t('0x940181a94A35A4569E4529A3CDfB74e38FD98631', 'AERO', 'Aerodrome', 18),
    t('0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22', 'cbETH', 'Coinbase Wrapped Staked ETH', 18, true),
    t('0xc1CBa3fCea344f92D9239c08C0568f6F2F0ee452', 'wstETH', 'Wrapped stETH', 18, true),
  ],
  avalanche: [
    t('0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', 'USDT', 'Tether USD', 6),
    t('0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', 'USDC', 'USD Coin', 6),
    t('0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', 'WAVAX', 'Wrapped AVAX', 18),
    t('0x49D5c2BdFfac6CE2BFdB6640F4F80f226bc10bAB', 'WETH.e', 'Wrapped Ether', 18),
    t('0x152b9d0FdC40C096757F570A51E494bd4b943E50', 'BTC.b', 'Bitcoin (Avalanche)', 8),
    t('0x6e84a6216eA6dACC71eE8E6b0a5B7322EEbC0fDd', 'JOE', 'Trader Joe', 18),
    t('0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE', 'sAVAX', 'BENQI Staked AVAX', 18, true),
  ],
  gnosis: [
    t('0x2a22f9c3b484c3629090FeED35F17Ff8F88f76F0', 'USDC.e', 'Bridged USD Coin', 6),
    t('0x4ECaBa5870353805a9F068101A40E0f32ed605C6', 'USDT', 'Tether USD', 6),
    t('0xe91D153E0b41518A2Ce8Dd3D7944Fa863463a97d', 'WXDAI', 'Wrapped xDAI', 18),
  ],
  linea: [
    t('0x176211869cA2b568f2A7D4EE941E073a821EE1ff', 'USDC', 'USD Coin', 6),
    t('0xA219439258ca9da29E9Cc4cE5596924745e12B93', 'USDT', 'Tether USD', 6),
    t('0xe5D7C2a44FfDDf6b295A15c148167daaAf5Cf34f', 'WETH', 'Wrapped Ether', 18),
  ],
  scroll: [
    t('0x06eFdBFf2a14a7c8E15944D1F4A48F9F95F663A4', 'USDC', 'USD Coin', 6),
    t('0xf55BEC9cafDbE8730f096Aa55dad6D22d44099Df', 'USDT', 'Tether USD', 6),
    t('0x5300000000000000000000000000000000000004', 'WETH', 'Wrapped Ether', 18),
  ],
  zksync: [
    t('0x1d17CBcF0D6D143135aE902365D2E5e2A16538D4', 'USDC', 'USD Coin', 6),
    t('0x493257fD37EDB34451f62EDf8D2a0C418852bA4C', 'USDT', 'Tether USD', 6),
    t('0x5AEa5775959fBC2557Cc8789bC1bf90A239D9a91', 'WETH', 'Wrapped Ether', 18),
  ],
  mantle: [
    t('0x09Bc4E0D864854c6aFB6eB9A9cdF58aC190D0dF9', 'USDC', 'USD Coin', 6),
    t('0x201EBa5CC46D216Ce6DC03F6a759e8E766e956aE', 'USDT', 'Tether USD', 6),
  ],
  blast: [
    t('0x4300000000000000000000000000000000000003', 'USDB', 'USDB', 18),
    t('0x4300000000000000000000000000000000000004', 'WETH', 'Wrapped Ether', 18),
  ],
};

/** Solana liquid staking tokens. Any other SPL token in the wallet is still shown as a normal token. */
export const SOLANA_STAKED_MINTS: Record<string, string> = {
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: 'Marinade staked SOL',
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: 'Jito Staked SOL',
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: 'BlazeStake Staked SOL',
};

/** Well-known SPL names for nicer display. Unknown mints fall back to a short mint id. */
export const SOLANA_KNOWN: Record<string, { symbol: string; name: string }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: 'USDC', name: 'USD Coin' },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: 'USDT', name: 'Tether USD' },
  So11111111111111111111111111111111111111112: { symbol: 'wSOL', name: 'Wrapped SOL' },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { symbol: 'mSOL', name: 'Marinade staked SOL' },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { symbol: 'JitoSOL', name: 'Jito Staked SOL' },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: { symbol: 'bSOL', name: 'BlazeStake Staked SOL' },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { symbol: 'JUP', name: 'Jupiter' },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { symbol: 'BONK', name: 'Bonk' },
};

/** TRC-20 tokens shown on TRON. */
export const TRON_TOKENS: TokenDef[] = [
  t('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', 'USDT', 'Tether USD', 6),
  t('TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8', 'USDC', 'USD Coin', 6),
  t('TCFLL5dx5ZJdKnWuesXxi1VPwjLVmWZZy9', 'JST', 'JUST', 18),
];
