// Checks every built-in token against the real blockchain: the contract must exist, its decimals must match
// our list, and its symbol should match. Run it on a computer with internet access:  npm run verify-tokens
// It also runs as the "Verify live data" GitHub Action (Actions tab > Verify live data > Run workflow).
import { CHAINS } from '../dist/renderer/core/chains.js';
import { decodeAbiString } from '../dist/renderer/core/evm.js';
import { hexToBigInt } from '../dist/renderer/core/format.js';
import { rpcBatch } from '../dist/renderer/core/http.js';
import { EVM_TOKENS } from '../dist/renderer/core/tokens.js';

const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
let hardFailures = 0;
let warnings = 0;
let networkFailures = 0;

for (const [chainId, tokens] of Object.entries(EVM_TOKENS)) {
  const chain = CHAINS.find((c) => c.id === chainId);
  const calls = tokens.flatMap((t) => [
    { method: 'eth_call', params: [{ to: t.address, data: '0x313ce567' }, 'latest'] },
    { method: 'eth_call', params: [{ to: t.address, data: '0x95d89b41' }, 'latest'] },
  ]);
  let results;
  try {
    results = await rpcBatch(chain.rpcUrls, calls, 10);
  } catch (err) {
    console.log(`\n${chain.name}: could not reach any node (${err.message})`);
    networkFailures++;
    continue;
  }
  console.log(`\n${chain.name}`);
  tokens.forEach((t, i) => {
    const dec = results[i * 2];
    const sym = results[i * 2 + 1];
    if (!dec.ok || !dec.value || dec.value === '0x') {
      if (!dec.ok && /timed out|HTTP|fetch|network/i.test(dec.error)) {
        networkFailures++;
        console.log(`  ?    ${t.symbol.padEnd(8)} request failed: ${dec.error}`);
      } else {
        hardFailures++;
        console.log(`  FAIL ${t.symbol.padEnd(8)} ${t.address} is not a token contract on ${chain.name}`);
      }
      return;
    }
    const decimals = Number(hexToBigInt(dec.value));
    const symbol = sym.ok ? decodeAbiString(sym.value) : '';
    if (decimals !== t.decimals) {
      hardFailures++;
      console.log(`  FAIL ${t.symbol.padEnd(8)} decimals: list says ${t.decimals}, chain says ${decimals}`);
    } else if (symbol && normalize(symbol) !== normalize(t.symbol)) {
      warnings++;
      console.log(`  warn ${t.symbol.padEnd(8)} chain calls it "${symbol}" (decimals ok)`);
    } else {
      console.log(`  ok   ${t.symbol.padEnd(8)} ${symbol || '(no symbol)'} / ${decimals} decimals`);
    }
  });
}

console.log(`\nDone: ${hardFailures} wrong entries, ${warnings} name differences, ${networkFailures} network problems.`);
if (hardFailures > 0) {
  console.log('Fix or remove the entries marked FAIL in src/renderer/core/tokens.ts.');
  process.exit(1);
}
if (networkFailures > 0) process.exit(2);
