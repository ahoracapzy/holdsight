import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { detectBalanceChanges } from '../dist/renderer/core/alerts.js';
import { MANUAL_CHAIN, getChain } from '../dist/renderer/core/chains.js';
import { holdingsToCsv } from '../dist/renderer/core/csv.js';
import { demoFetch } from '../dist/renderer/core/demo.js';
import { parseDecimal } from '../dist/renderer/core/format.js';
import { setFetch } from '../dist/renderer/core/http.js';
import { portfolioInsights } from '../dist/renderer/core/insights.js';
import { MAX_MANUAL, emptySnapshot, manualToHoldings, sanitizeManual, withManual } from '../dist/renderer/core/manual.js';
import { COINS } from '../dist/renderer/core/market.js';
import { holdingPnl, sanitizeCostBasis, totalPnl } from '../dist/renderer/core/pnl.js';
import { mergeHoldings } from '../dist/renderer/core/portfolio.js';
import { clearPriceCache } from '../dist/renderer/core/prices.js';
import { addValuePoint, pointsInRange } from '../dist/renderer/core/snapshots.js';

afterEach(() => {
  setFetch(null);
  clearPriceCache();
});

const H = (over = {}) => ({ walletId: 'w', chainId: 'ethereum', kind: 'native', symbol: 'ETH', name: 'Ether', address: null, decimals: 18, amount: 2, priceKey: 'coingecko:ethereum', price: 2000, value: 4000, change24h: 2, ...over });

describe('numbers typed by people', () => {
  it('reads dots, commas, thousands separators and Persian or Arabic digits', () => {
    const cases = [['1.5', 1.5], ['1,5', 1.5], ['0,5', 0.5], ['1,500', 1500], ['1,500.25', 1500.25], ['1.500,25', 1500.25], ['1,234,567', 1234567], ['  42 ', 42], ['۱۲٫۵', 12.5], ['۱٬۵۰۰', 1500], ['١٢٫٥', 12.5], ['0.00012', 0.00012]];
    for (const [text, want] of cases) assert.equal(parseDecimal(text), want, text);
  });
  it('refuses everything else', () => {
    for (const bad of ['', 'abc', '1e5', '-5', '5$', '..', ',', '1 2 x', 'NaN', '0x10']) assert.equal(parseDecimal(bad), null, JSON.stringify(bad));
  });
});

describe('manual holdings', () => {
  it('cleans untrusted data', () => {
    const list = sanitizeManual([
      { id: 'a', coinId: 'bitcoin', amount: 0.5, place: '  Binance  ', addedAt: 5 },
      { id: 'a', coinId: 'bitcoin', amount: 9, place: 'duplicate id', addedAt: 6 },
      { id: 'b', coinId: 'not-a-coin', amount: 1, place: '', addedAt: 1 },
      { id: 'c', coinId: 'ethereum', amount: -3, place: '', addedAt: 1 },
      { id: 'd', coinId: 'ethereum', amount: Infinity, place: '', addedAt: 1 },
      { id: 'e', coinId: 'ethereum', amount: 1e20, place: '', addedAt: 1 },
      { id: 'f', coinId: 'solana', amount: 2, place: 'x'.repeat(200), addedAt: 'later' },
      null,
      'text',
    ]);
    assert.deepEqual(list.map((m) => m.id), ['a', 'f']);
    assert.equal(list[0].place, 'Binance');
    assert.equal(list[1].place.length, 40);
    assert.equal(list[1].addedAt, 0);
    assert.deepEqual(sanitizeManual('nope'), []);
    const many = Array.from({ length: MAX_MANUAL + 50 }, (_, i) => ({ id: `m${i}`, coinId: 'bitcoin', amount: 1, place: '', addedAt: 0 }));
    assert.equal(sanitizeManual(many).length, MAX_MANUAL);
  });

  it('every coin in the catalog has a unique id and symbol-safe fields', () => {
    assert.ok(COINS.length >= 60);
    assert.equal(new Set(COINS.map((c) => c.id)).size, COINS.length);
    for (const c of COINS) assert.match(c.id, /^[a-z0-9][a-z0-9-]*$/, c.id);
  });

  it('prices manual coins and adds them to a snapshot', async () => {
    setFetch(demoFetch);
    const manual = sanitizeManual([{ id: 'a', coinId: 'bitcoin', amount: 2, place: 'Binance', addedAt: 1 }, { id: 'b', coinId: 'ethereum', amount: 10, place: '', addedAt: 1 }]);
    const { holdings, failed } = await manualToHoldings(manual);
    assert.equal(failed, false);
    assert.equal(holdings.length, 2);
    const btc = holdings.find((x) => x.symbol === 'BTC');
    assert.equal(btc.walletId, 'manual');
    assert.equal(btc.chainId, 'manual');
    assert.equal(btc.note, 'Binance');
    assert.ok(btc.price > 0 && btc.value === btc.amount * btc.price);
    const snap = await withManual({ ...emptySnapshot(), totalUsd: 100, holdings: [H({ value: 100 })] }, manual);
    assert.equal(snap.holdings.length, 3);
    assert.ok(Math.abs(snap.totalUsd - (100 + holdings.reduce((s, x) => s + x.value, 0))) < 1e-6);
    assert.deepEqual([...snap.holdings].map((x) => x.value), [...snap.holdings].map((x) => x.value).sort((a, b) => b - a));
  });

  it('a failed price lookup leaves the value empty and flags the snapshot', async () => {
    setFetch(async () => new Response('down', { status: 500 }));
    const manual = sanitizeManual([{ id: 'a', coinId: 'bitcoin', amount: 1, place: '', addedAt: 1 }]);
    const snap = await withManual(emptySnapshot(), manual);
    assert.equal(snap.holdings.length, 1);
    assert.equal(snap.holdings[0].value, null);
    assert.equal(snap.totalUsd, 0);
    assert.equal(snap.pricesIncomplete, true);
  });

  it('does not merge different manual coins into one row, but merges the same coin from two places', () => {
    const a = H({ walletId: 'manual', chainId: 'manual', symbol: 'BTC', priceKey: 'coingecko:bitcoin', amount: 1, value: 100 });
    const b = H({ walletId: 'manual', chainId: 'manual', symbol: 'ETH', priceKey: 'coingecko:ethereum', amount: 2, value: 50 });
    const c = H({ walletId: 'manual', chainId: 'manual', symbol: 'BTC', priceKey: 'coingecko:bitcoin', amount: 3, value: 300 });
    const merged = mergeHoldings([a, b, c]);
    assert.equal(merged.length, 2);
    assert.equal(merged.find((x) => x.symbol === 'BTC').amount, 4);
    assert.equal(merged.find((x) => x.symbol === 'BTC').value, 400);
  });

  it('has a name for the pseudo network and never raises "money moved" for manual edits', () => {
    assert.equal(getChain('manual'), MANUAL_CHAIN);
    const ok = { walletId: 'manual', chainId: 'manual', ok: true, warnings: [], holdings: [] };
    const before = { fetchedAt: 1, totalUsd: 0, pricesIncomplete: false, chains: [ok], holdings: [H({ walletId: 'manual', chainId: 'manual', amount: 1 })] };
    const after = { ...before, holdings: [H({ walletId: 'manual', chainId: 'manual', amount: 500 })] };
    assert.deepEqual(detectBalanceChanges(before, after), []);
  });
});

describe('profit and loss', () => {
  const basis = { 'coingecko:ethereum': { price: 1000, symbol: 'ETH' } };
  it('computes profit and loss per holding', () => {
    const p = holdingPnl(H(), basis);
    assert.equal(p.cost, 2000);
    assert.equal(p.value, 4000);
    assert.equal(p.pnl, 2000);
    assert.equal(p.pct, 100);
    assert.equal(holdingPnl(H({ priceKey: 'coingecko:bitcoin' }), basis), null);
    assert.equal(holdingPnl(H({ value: null }), basis), null);
    assert.equal(holdingPnl(H({ priceKey: null }), basis), null);
    const loss = holdingPnl(H({ value: 1000, price: 500 }), basis);
    assert.equal(loss.pnl, -1000);
    assert.equal(loss.pct, -50);
  });
  it('shares one buy price between the same coin on several networks and reports coverage', () => {
    const list = [H(), H({ chainId: 'arbitrum', amount: 1, value: 2000 }), H({ symbol: 'BTC', priceKey: 'coingecko:bitcoin', value: 6000 })];
    const total = totalPnl(list, basis);
    assert.equal(total.count, 2);
    assert.equal(total.cost, 3000);
    assert.equal(total.value, 6000);
    assert.equal(total.pnl, 3000);
    assert.equal(Math.round(total.coverage * 100), 50);
    assert.equal(totalPnl(list, {}), null);
  });
  it('cleans untrusted buy prices', () => {
    const clean = sanitizeCostBasis({ a: { price: 5, symbol: 'AAA' }, b: { price: -1, symbol: 'B' }, c: { price: 'x' }, d: null, [`k${'x'.repeat(130)}`]: { price: 1, symbol: 'L' }, e: { price: 2, symbol: 'S'.repeat(50) } });
    assert.deepEqual(Object.keys(clean).sort(), ['a', 'e']);
    assert.equal(clean.e.symbol.length, 20);
    assert.deepEqual(sanitizeCostBasis([1, 2]), {});
    assert.deepEqual(sanitizeCostBasis(null), {});
  });
  it('adds buy price and profit to the CSV', () => {
    const csv = holdingsToCsv([H()], () => 'Ethereum', 'EUR', 0.5, basis);
    const lines = csv.slice(1).trim().split('\r\n');
    assert.equal(lines[1], 'ETH,Ether,Ethereum,native,2,1000,2,2000,500,1000,100,');
  });
});

describe('insights', () => {
  it('points out concentration, missing prices, the biggest mover and manual entries', () => {
    const list = [H({ symbol: 'ETH', value: 8000, change24h: 10 }), H({ symbol: 'BTC', priceKey: 'k', value: 1000, change24h: 0 }), H({ symbol: 'JUNK', value: null, price: null, change24h: null }), H({ symbol: 'SOL', chainId: 'manual', walletId: 'manual', value: 1000, change24h: 1 })];
    const ids = portfolioInsights(list).map((i) => i.id);
    assert.deepEqual(ids.sort(), ['concentration', 'manual', 'mover', 'unpriced']);
    const conc = portfolioInsights(list).find((i) => i.id === 'concentration');
    assert.equal(conc.params.symbol, 'ETH');
    assert.equal(conc.params.pct, 80);
    assert.equal(conc.level, 'warn');
  });
  it('stays quiet when there is nothing to say', () => {
    const list = [H({ symbol: 'ETH', value: 400, change24h: 0 }), H({ symbol: 'BTC', value: 350, change24h: 0 }), H({ symbol: 'SOL', value: 250, change24h: 0 })];
    assert.deepEqual(portfolioInsights(list), []);
    assert.deepEqual(portfolioInsights([]), []);
  });
});

describe('history ranges', () => {
  it('keeps only the points inside the window', () => {
    const DAY = 86_400_000;
    const now = 100 * DAY;
    let list = [];
    for (const d of [0, 20, 50, 80, 95, 99]) list = addValuePoint(list, { t: d * DAY, v: d + 1 }, 1, 1000);
    assert.equal(pointsInRange(list, 'all', now).length, 6);
    assert.deepEqual(pointsInRange(list, '7d', now).map((p) => p.t / DAY), [95, 99]);
    assert.deepEqual(pointsInRange(list, '30d', now).map((p) => p.t / DAY), [80, 95, 99]);
    assert.deepEqual(pointsInRange(list, '90d', now).map((p) => p.t / DAY), [20, 50, 80, 95, 99]);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptBackup, encryptBackup, isEncryptedBackup } from '../dist/renderer/core/backup.js';
import { sanitizeSnapshotCache } from '../dist/renderer/core/cache.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('encrypted backup', () => {
  it('round-trips with the right password and refuses everything else', async () => {
    const secret = JSON.stringify({ wallets: ['0xabc'], note: 'héllo ✓' });
    const file = await encryptBackup(secret, 'correct horse battery', 100_000);
    assert.equal(isEncryptedBackup(file), true);
    assert.equal(isEncryptedBackup(secret), false);
    assert.equal(file.includes('0xabc'), false, 'plain text must not appear in the file');
    assert.equal(await decryptBackup(file, 'correct horse battery'), secret);
    assert.equal(await decryptBackup(file, 'wrong password!!'), null);
    assert.equal(await decryptBackup(file, ''), null);
  });
  it('uses a new salt and iv every time, and detects tampering', async () => {
    const a = JSON.parse(await encryptBackup('same', 'password one', 100_000));
    const b = JSON.parse(await encryptBackup('same', 'password one', 100_000));
    assert.notEqual(a.kdf.salt, b.kdf.salt);
    assert.notEqual(a.cipher.iv, b.cipher.iv);
    assert.notEqual(a.data, b.data);
    const raw = Buffer.from(a.data, 'base64');
    raw[0] ^= 1;
    assert.equal(await decryptBackup(JSON.stringify({ ...a, data: raw.toString('base64') }), 'password one'), null);
  });
  it('refuses short passwords, hostile settings and garbage', async () => {
    await assert.rejects(() => encryptBackup('x', 'short'));
    const ok = JSON.parse(await encryptBackup('x', 'long enough pw', 100_000));
    for (const bad of [{ ...ok, kdf: { ...ok.kdf, rounds: 2 } }, { ...ok, kdf: { ...ok.kdf, rounds: 1e12 } }, { ...ok, kdf: { ...ok.kdf, salt: 'AAAA' } }, { ...ok, v: 2 }, { ...ok, cipher: { ...ok.cipher, iv: 'AAAA' } }]) assert.equal(await decryptBackup(JSON.stringify(bad), 'long enough pw'), null);
    for (const junk of ['', 'null', '{}', '[]', 'not json', '{"format":"holdsight-backup"}']) assert.equal(await decryptBackup(junk, 'long enough pw'), null, junk);
  });
});

describe('instant start: the cached portfolio', () => {
  const good = { fetchedAt: Date.now() - 5000, totalUsd: 99999, pricesIncomplete: true, chains: [{ any: 'thing' }], holdings: [H(), { ...H(), symbol: 'USDC', kind: 'token', address: '0xabc', value: 10, price: 1, amount: 10, change24h: null }] };
  it('rebuilds a safe snapshot and ignores claimed totals and network results', () => {
    const s = sanitizeSnapshotCache(good);
    assert.equal(s.holdings.length, 2);
    assert.equal(s.totalUsd, 4010); // recomputed, not trusted
    assert.deepEqual(s.chains, []);
    assert.equal(s.pricesIncomplete, false);
  });
  it('drops broken rows and refuses broken snapshots', () => {
    const s = sanitizeSnapshotCache({ ...good, holdings: [H(), { nope: 1 }, H({ amount: -1 }), H({ amount: NaN }), H({ kind: 'weird' }), H({ symbol: 'x'.repeat(100) }), null, 'x'] });
    assert.equal(s.holdings.length, 1);
    for (const bad of [null, undefined, 'x', 5, {}, { holdings: 'no', fetchedAt: 1 }, { ...good, fetchedAt: 'yesterday' }, { ...good, fetchedAt: Date.now() + 9e9 }, { ...good, fetchedAt: 0 }]) assert.equal(sanitizeSnapshotCache(bad), null);
  });
  it('is capped', () => {
    const many = { ...good, holdings: Array.from({ length: 5000 }, () => H()) };
    assert.equal(sanitizeSnapshotCache(many).holdings.length, 2000);
  });
});

describe('window and package hardening', () => {
  const html = fs.readFileSync(path.join(root, 'dist', 'renderer', 'index.html'), 'utf8');
  it('the page policy allows no inline or remote scripts and no inline style blocks', () => {
    const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(html)[1];
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /style-src 'self';/);
    assert.match(csp, /connect-src 'none'/);
    assert.equal(/script-src[^;]*unsafe/.test(csp), false);
    assert.equal(/style-src 'self' 'unsafe-inline'/.test(csp), false);
    assert.equal(/<style/i.test(html), false);
    assert.equal(/<script(?![^>]*src=)/i.test(html), false);
  });
  it('every module is preloaded so the window opens sooner', () => {
    const preloaded = [...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(preloaded.length > 40);
    for (const f of preloaded) assert.ok(fs.existsSync(path.join(root, 'dist', 'renderer', f)), f);
    assert.ok(preloaded.includes('ui/app.js') && preloaded.includes('core/pnl.js'));
  });
  it('the packaged app turns off the risky Electron switches', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const f = pkg.build.electronFuses;
    assert.equal(f.runAsNode, false);
    assert.equal(f.enableNodeOptionsEnvironmentVariable, false);
    assert.equal(f.enableNodeCliInspectArguments, false);
    assert.equal(f.grantFileProtocolExtraPrivileges, false);
    assert.equal(f.onlyLoadAppFromAsar, true);
  });
  it('the main process denies new windows and web views everywhere', () => {
    const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
    assert.match(main, /web-contents-created/);
    assert.match(main, /will-attach-webview/);
    assert.match(main, /sandbox: true/);
    assert.match(main, /contextIsolation: true/);
    assert.match(main, /nodeIntegration: false/);
  });
  it('package.json, the lock file and the app agree on the version', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    assert.equal(lock.version, pkg.version);
    assert.equal(lock.packages[''].version, pkg.version);
    assert.match(fs.readFileSync(path.join(root, 'src', 'renderer', 'ui', 'store.ts'), 'utf8'), new RegExp(`appVersion: '${pkg.version.replace(/\./g, '\\.')}'`));
  });
});
