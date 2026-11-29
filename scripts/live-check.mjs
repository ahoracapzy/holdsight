// Real-world smoke test: loads a few well-known public addresses through the app's own data layer, using the
// live internet. Run it on a computer with internet access:  npm run live-check
// Also available as the "Verify live data" GitHub Action (Actions tab > Verify live data > Run workflow).
import { CHAINS } from '../dist/renderer/core/chains.js';
import { fetchWalletHistory } from '../dist/renderer/core/history.js';
import { loadPortfolio } from '../dist/renderer/core/portfolio.js';

const wallets = [
  { id: 'eth', label: 'vitalik.eth', address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', kind: 'evm', addedAt: 0 },
  { id: 'btc', label: 'Bitcoin genesis', address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', kind: 'bitcoin', addedAt: 0 },
  { id: 'sol', label: 'Solana wrapped-SOL mint', address: 'So11111111111111111111111111111111111111112', kind: 'solana', addedAt: 0 },
  { id: 'trx', label: 'TRON USDT contract', address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', kind: 'tron', addedAt: 0 },
];

let problems = 0;
const started = Date.now();
const snap = await loadPortfolio({ wallets, customTokens: [] });
console.log(`Loaded in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
console.log('Network results');
for (const c of snap.chains) {
  const chain = CHAINS.find((x) => x.id === c.chainId);
  const status = c.ok ? 'ok  ' : 'FAIL';
  console.log(`  ${status} ${chain.name.padEnd(10)} ${wallets.find((w) => w.id === c.walletId).label.padEnd(26)} ${c.ok ? `${c.holdings.length} assets` : c.error}${c.warnings.length ? `  [${c.warnings.join(' ')}]` : ''}`);
}
const evmOk = snap.chains.filter((c) => c.ok && CHAINS.find((x) => x.id === c.chainId).kind === 'evm').length;
const eth = snap.holdings.find((h) => h.chainId === 'ethereum' && h.kind === 'native');
console.log(`\nPrices: ${snap.pricesIncomplete ? 'INCOMPLETE' : 'ok'}, total value of these wallets: $${snap.totalUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`);
if (!eth || !(eth.value > 0)) {
  console.log('FAIL Ethereum native balance or price missing for vitalik.eth');
  problems++;
}
if (evmOk < 5) {
  console.log(`FAIL only ${evmOk} of 7 EVM networks answered`);
  problems++;
}
for (const id of ['bitcoin', 'solana', 'tron']) {
  if (!snap.chains.find((c) => c.chainId === id)?.ok) {
    console.log(`FAIL ${id} did not answer`);
    problems++;
  }
}
if (snap.pricesIncomplete) problems++;

console.log('\nHistory');
for (const w of [wallets[0], wallets[1], wallets[3]]) {
  const chains = CHAINS.filter((c) => c.kind === w.kind).map((c) => c.id);
  const res = await fetchWalletHistory(w, chains);
  console.log(`  ${w.label.padEnd(26)} ${res.items.length} items${res.warnings.length ? `  [${res.warnings.join(' | ')}]` : ''}`);
  if (res.items.length === 0 && w.kind !== 'tron') problems++;
}

console.log(problems === 0 ? '\nLive check passed.' : `\nLive check found ${problems} problem(s). Share this output so the data sources can be fixed.`);
process.exit(problems === 0 ? 0 : 1);
