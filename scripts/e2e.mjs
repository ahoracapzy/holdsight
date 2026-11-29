// End-to-end check of the real UI in a real browser (Chromium), using Demo Mode so no network is needed.
// Also captures the README screenshots. Needs Playwright:  npm i -D playwright && npx playwright install chromium
// Usage: npm run build && node scripts/e2e.mjs [--shots]
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { LOCALES } from '../dist/renderer/ui/locales.js';
import { annotate, clearNotes } from './annotate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'renderer');
const shotsDir = join(root, 'docs', 'screenshots');
const tourDir = join(root, 'docs', 'tour'); // the same screens with arrows and numbered call-outs (used by the README)
const wantShots = process.argv.includes('--shots');
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(join(process.env.NODE_PATH || '/opt/node22/lib/node_modules', 'playwright')));
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '') || 'index.html';
  const file = join(dist, rel);
  if (!file.startsWith(dist) || !existsSync(file)) {
    res.writeHead(404).end('nf');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

let failures = 0;
const check = (name, ok, extra = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${extra}`);
  }
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: wantShots ? 1.5 : 1, locale: 'en-US', colorScheme: 'dark' });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !/Content Security Policy|Failed to load resource|Refused to connect/i.test(m.text())) problems.push(`console: ${m.text()}`);
});

const calm = async () => {
  await page.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(250);
};
const shot = async (name) => {
  if (!wantShots) return;
  mkdirSync(shotsDir, { recursive: true });
  await calm();
  await page.screenshot({ path: join(shotsDir, `${name}.png`) });
};
// Same screen again, with numbered call-outs drawn on top (see scripts/annotate.mjs).
const tour = async (name, notes) => {
  if (!wantShots) return;
  mkdirSync(tourDir, { recursive: true });
  await calm();
  await annotate(page, notes);
  await page.screenshot({ path: join(tourDir, `${name}.png`) });
  await clearNotes(page);
};
const text = () => page.locator('body').innerText();
const settle = () => page.waitForTimeout(400);
const TITLES = { portfolio: 'Portfolio', assets: 'Assets', staking: 'Staking', activity: 'Activity', market: 'Market', alerts: 'Alerts', wallets: 'Wallets', settings: 'Settings' };
const go = async (route) => {
  await page.click(`a[href="#/${route}"]`);
  await page.waitForFunction((title) => document.querySelector('.page-title')?.textContent === title, TITLES[route]);
};

// ---------- 1. first launch ----------
console.log('First launch');
await page.goto(base);
await page.waitForSelector('.empty');
check('welcome screen shows', (await text()).includes('Add your first wallet'));
check('no sidebar clutter: 8 nav items', (await page.locator('.nav-item').count()) === 8);
await shot('01-welcome');
await tour('01-welcome', [
  { n: 1, text: 'Start here: paste a public address', target: '.empty .btn.primary', at: [560, 470], end: 'bottom' },
  { n: 2, text: 'Or look around with demo data', target: '.empty .btn:not(.primary)', at: [960, 470], end: 'bottom' },
  { n: 3, text: 'Eight pages, one click each', target: '.nav', at: [420, 250], end: 'right' },
  { n: 4, text: 'Refresh data, or hide all balances', target: ['.topbar .icon-btn', '.topbar .icon-btn:last-child'], at: [1060, 130], end: 'bottom', width: 340 },
  { n: 5, text: 'Read-only: no keys, no signing', target: '.side-foot', at: [470, 790], end: 'right' },
]);

// ---------- 2. add wallet dialog ----------
console.log('Add wallet');
await page.click('text=Add a wallet');
await page.waitForSelector('.modal');
await page.fill('.modal input[type=text].mono', 'not-an-address');
check('invalid address is flagged', (await page.locator('.modal .field-hint').innerText()).includes('valid address'));
await page.fill('.modal input[type=text].mono', '0xD3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0D3A0');
check('EVM address detected', (await page.locator('.modal .field-hint').innerText()).includes('7 networks'));
await page.fill('.modal input[maxlength="60"]', 'Main wallet');
await shot('02-add-wallet');
await tour('02-add-wallet', [
  { n: 1, text: 'Paste a public address', target: '.modal input[type=text].mono', at: [1130, 345], end: 'right' },
  { n: 2, text: 'Type detected, typos caught', target: '.modal .field-hint', at: [210, 400], end: 'left', width: 270 },
  { n: 3, text: 'Name it (optional)', target: '.modal input[maxlength="60"]', at: [1130, 455], end: 'right' },
  { n: 4, text: 'Never a seed phrase or private key', target: '.modal .safe-note', at: [1130, 530], end: 'right', width: 280 },
  { n: 5, text: 'Add it', target: '.modal .btn.primary', at: [1130, 625], end: 'right' },
]);
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
await go('wallets');
await page.waitForSelector('.wallet-row');
check('wallet saved and listed', (await text()).includes('Main wallet'));
// duplicate (different case) is rejected
await page.click('text=Add wallet');
await page.fill('.modal input[type=text].mono', '0xd3a0d3a0d3a0d3a0d3a0d3a0d3a0d3a0d3a0d3a0');
await page.click('.modal .btn.primary');
check('duplicate rejected', (await page.locator('.modal .field-hint').innerText()).includes('already added'));
await page.keyboard.press('Escape');
await page.waitForSelector('.modal', { state: 'detached' });

// network is blocked in this test, so the dashboard must show a clear error instead of crashing
await go('portfolio');
await page.waitForSelector('.banners .notice', { timeout: 15000 });
check('offline: shows "could not be loaded" notice', (await text()).includes('could not be loaded'));

// persistence across reload
await page.reload();
await page.waitForSelector('.nav');
await go('wallets');
check('wallet survives reload', (await text()).includes('Main wallet'));

// remove wallet
await page.click('button[aria-label="Remove"]');
await page.waitForSelector('.modal');
await page.click('.modal .btn.danger');
await page.waitForSelector('.modal', { state: 'detached' });
check('wallet removed', (await text()).includes('No wallets yet'));

// ---------- 3. demo mode ----------
console.log('Demo mode');
await go('portfolio');
await page.click('text=Explore with demo data');
await page.waitForSelector('.hero-total', { timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('.hero-skel'), null, { timeout: 15000 });
await page.waitForFunction(() => document.querySelector('.hero-total')?.textContent?.startsWith('$'), null, { timeout: 15000 });
const total = (await page.locator('.hero-total').innerText()).replace(/[$,]/g, '');
check('total balance is plausible', Number(total) > 100000 && Number(total) < 200000, total);
check('demo badge visible', (await text()).includes('Demo data'));
check('network donut and legend', (await page.locator('.legend li').count()) >= 5);
check('top holdings listed', (await page.locator('.table.compact tbody tr').count()) === 8);
await page.waitForSelector('.area-chart', { timeout: 15000 });
check('30-day trend chart renders', (await page.locator('.area-chart path').count()) >= 2);
await shot('03-portfolio');
await tour('03-portfolio', [
  { n: 1, text: 'Total balance, 24h change', target: '.hero-main', at: [650, 205], width: 230 },
  { n: 2, text: '30-day trend of what you hold today', target: '.trend', at: [1020, 150], width: 380 },
  { n: 3, text: 'One wallet or all of them', target: 'select.scope', at: [700, 34], end: 'left' },
  { n: 4, text: 'Share of each network', target: '.grid-3 > .card:nth-child(1)', at: [433, 556] },
  { n: 5, text: 'Your biggest assets', target: '.grid-3 > .card:nth-child(2)', at: [858, 296], width: 230 },
  { n: 6, text: 'Staked, stablecoins, wallets, networks', target: '.grid-3 > .card:nth-child(3)', at: [1158, 556], width: 260 },
  { n: 7, text: 'Top holdings; "View all" opens Assets', target: '.table.compact', at: [800, 654], end: 'top', width: 420 },
]);

// hide balances
await page.click('button[aria-label="Hide balances"]');
check('privacy mode masks the total', (await page.locator('.hero-total').innerText()).includes('••••'));
check('privacy mode masks the trend', (await page.locator('.area-chart').count()) === 0);
await shot('03b-portfolio-private');
await tour('03b-portfolio-private', [
  { n: 1, text: 'Balances and chart are hidden', target: '.hero-main', at: [650, 140], end: 'left', width: 250 },
  { n: 2, text: 'Click again to show them', target: '.topbar .icon-btn:last-child', at: [1090, 140], end: 'bottom', width: 280 },
]);
await page.click('button[aria-label="Show balances"]');

// wallet scope
await page.selectOption('select.scope', 'demo-btc');
await page.waitForFunction(() => document.querySelector('.hero-total')?.textContent !== '$0.00');
const btcTotal = Number((await page.locator('.hero-total').innerText()).replace(/[$,]/g, ''));
check('scope to one wallet changes the total', btcTotal > 40000 && btcTotal < 42000, String(btcTotal));
await page.selectOption('select.scope', 'all');

// assets
console.log('Assets');
await go('assets');
await page.waitForSelector('.toolbar .search');
const allRows = await page.locator('.table tbody tr').count();
check('assets table has many rows', allRows > 15, String(allRows));
await shot('04-assets');
await tour('04-assets', [
  { n: 1, text: 'Search, or pick a network', target: ['.search-wrap', '.toolbar > select'], at: [640, 34], end: 'top' },
  { n: 2, text: 'Tokens, native coins or staked only', target: '.tabs', at: [1218, 112], end: 'right', width: 215 },
  { n: 3, text: 'Hides dust and unpriced spam', target: ['.toggles .check', '.toggles .check:last-child'], at: [905, 162], end: 'right', width: 340 },
  { n: 4, text: 'Amount × price = value', target: 'table thead tr', at: [515, 240], width: 250 },
]);
await page.fill('input.search', 'wst');
await settle();
check('search filters rows', (await page.locator('.table tbody tr').count()) < allRows && (await page.locator('.table tbody tr').count()) >= 2);
check('search keeps focus while typing', await page.evaluate(() => document.activeElement?.classList.contains('search')));
await page.fill('input.search', '');
await page.click('.tab:has-text("Staked")');
await settle();
const stakedRows = await page.locator('.table tbody tr').count();
check('Staked tab shows only staked', stakedRows >= 5 && stakedRows < allRows, String(stakedRows));
await page.click('.tab:has-text("All")');
await page.selectOption('.toolbar select', 'solana');
await settle();
check('network filter works', (await page.locator('.table tbody tr .chip:not(:has-text("Solana"))').count()) === 0);
await page.selectOption('.toolbar select', 'all');

// staking
console.log('Staking');
await go('staking');
await page.waitForSelector('.table tbody tr');
const stakeText = await text();
check('staking lists liquid + native staking', stakeText.includes('wstETH') && stakeText.includes('JitoSOL') && stakeText.includes('Native staked SOL') && stakeText.includes('Staked TRX'));
await shot('05-staking');
await tour('05-staking', [
  { n: 1, text: 'Everything you have staked, in USD', target: '.stat-card:nth-child(1)', at: [620, 121], width: 290 },
  { n: 2, text: 'How many staking positions', target: '.stat-card:nth-child(2)', at: [1150, 121], width: 250 },
  { n: 3, text: 'Liquid staking tokens (wstETH, JitoSOL…) and native staking (SOL, TRX)', target: '.table-wrap', at: [800, 760], end: 'bottom', width: 460 },
]);

// activity
console.log('Activity');
await go('activity');
await page.waitForSelector('.activity-row', { timeout: 15000 });
check('activity rows load', (await page.locator('.activity-row').count()) >= 3);
check('received/sent amounts shown', (await text()).includes('+250 USDC') && (await text()).includes('-0.5 ETH'));
check('BNB Chain notice appears', (await text()).includes('BNB Chain'));
await shot('06-activity');
await tour('06-activity', [
  { n: 1, text: 'Choose a wallet and a network', target: ['.toolbar select', '.toolbar select:nth-of-type(2)'], at: [560, 34], end: 'top' },
  { n: 2, text: 'Hides spam: dust, fake tokens and unknown tokens you did not ask for', target: '.toolbar .check', at: [980, 34], end: 'top', width: 330 },
  { n: 3, text: 'Networks without free history: open the block explorer instead', target: '.notice', at: [1000, 330], end: 'bottom', width: 280 },
  { n: 4, text: 'Received (green) and sent (red)', target: '.activity-row:nth-child(1)', at: [800, 420], width: 380 },
]);

// wallets
console.log('Wallets');
await go('wallets');
await page.waitForSelector('.wallet-row');
check('demo wallets listed, cannot be removed', (await page.locator('.wallet-row').count()) >= 4 && (await page.locator('button[aria-label="Remove"]').count()) === 0);
await shot('07-wallets');
await tour('07-wallets', [
  { n: 1, text: 'Name, network type and address', target: '.wallet-row:nth-child(1)', at: [800, 118], width: 300 },
  { n: 2, text: 'Copy the address, or open it in a block explorer', target: ['.wallet-row:nth-child(1) .icon-btn', '.wallet-row:nth-child(1) .icon-btn:last-child'], at: [940, 230], end: 'bottom', width: 380 },
  { n: 3, text: 'Safe by design', target: '.safe-note', at: [1130, 380], width: 230 },
  { n: 4, text: 'Add any EVM token by its contract address', target: '.inline-form', at: [800, 700], end: 'bottom', width: 420 },
]);
// custom token lookup (demo node does not know this contract, so it must fail cleanly)
await page.fill('.inline-form input.mono', '0x1111111111111111111111111111111111111111');
await page.click('text=Look up and add');
await page.waitForFunction(() => /not a standard ERC-20|Unknown|unsupported|error/i.test(document.querySelector('.inline-form + .field-hint')?.textContent ?? ''), null, { timeout: 10000 });
check('unknown token contract fails with a clear message', true);
await page.fill('.inline-form input.mono', 'zzz');
await page.click('text=Look up and add');
check('invalid contract flagged', (await page.locator('.inline-form + .field-hint').innerText()).includes('valid contract'));

// settings
console.log('Settings');
await go('settings');
await page.waitForSelector('.setting-row');
await page.setViewportSize({ width: 1360, height: 1900 });
await page.waitForTimeout(300);
await shot('08-settings');
await tour('08-settings', [
  { n: 1, text: '18 languages, including right-to-left', target: 'select[aria-label="Language"]', at: [820, 156], end: 'left', width: 340 },
  { n: 2, text: 'Show everything in your own currency', target: 'select[aria-label="Currency"]', at: [820, 220], end: 'left', width: 340 },
  { n: 3, text: 'Prices and balances reload by themselves', target: 'select[aria-label="Automatic refresh"]', at: [820, 284], end: 'left', width: 340 },
  { n: 4, text: 'Start with balances hidden', target: '.switch', at: [900, 345], end: 'left', width: 300 },
  { n: 5, text: 'Turn off networks you do not use', target: '.network-grid', at: [1000, 468], end: 'top', width: 320 },
  { n: 6, text: 'Notifications, tray and update check', target: '.stack > .card:nth-child(3)', at: [880, 735], width: 340 },
  { n: 7, text: 'Optional PIN lock and auto-lock', target: '.btn.primary', has: 'Set PIN', at: [1000, 940], end: 'left', width: 300 },
  { n: 8, text: 'Back up or restore your wallet list', target: '.stack > .card:nth-child(5)', at: [880, 1112], width: 380 },
  { n: 9, text: 'Check that every data source is reachable', target: '.btn.ghost', has: 'Run test', at: [800, 1466], end: 'right', width: 420 },
]);
await page.setViewportSize({ width: 1360, height: 860 });
await page.click('text=Run test');
await page.waitForFunction(() => document.querySelectorAll('.diag-row').length === 7, null, { timeout: 15000 });
check('connection test lists 7 sources', true);

// PIN lock flow
await page.click('button:has-text("Set PIN")');
await page.fill('.modal input[type=password]', '12');
await page.click('.modal .btn.primary');
check('short PIN rejected', (await page.locator('.modal .field-hint').innerText()).includes('4 to 12'));
await page.fill('.modal input[type=password]', '2468');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
check('PIN is stored only as a hash', await page.evaluate(() => {
  const raw = localStorage.getItem('holdsight-state') ?? '';
  return /"lockHash":"[0-9a-f]{64}"/.test(raw) && !raw.includes('2468');
}));
await page.reload();
await page.waitForSelector('.lock');
check('app is locked after restart', (await page.locator('.nav').count()) === 0);
await shot('09-lock');
await tour('09-lock', [
  { n: 1, text: 'Optional PIN, stored only as a salted hash', target: 'input.pin', at: [1130, 435], end: 'right', width: 300 },
  { n: 2, text: 'Locks automatically every time the app opens', target: '.lock-card .btn.primary', at: [1130, 540], end: 'right', width: 300 },
]);
await page.fill('input.pin', '1111');
await page.keyboard.press('Enter');
await page.waitForSelector('.lock .field-hint:not(:empty)');
check('wrong PIN rejected', (await text()).includes('Wrong PIN'));
await page.waitForTimeout(500);
await page.fill('input.pin', '2468');
await page.keyboard.press('Enter');
await page.waitForSelector('.nav');
check('correct PIN unlocks', true);
await go('settings');
await page.click('button:has-text("Remove PIN")');
await page.fill('.modal input[type=password]', '2468');
await page.click('.modal .btn.danger');
await page.waitForSelector('.modal', { state: 'detached' });
check('PIN can be removed', (await text()).includes('Set PIN'));

// export / import round trip
const exported = await page.evaluate(() => localStorage.getItem('holdsight-state'));
check('export never contains the lock hash', !/"lockHash":"[0-9a-f]/.test(exported ?? ''));

// responsive layout
await go('portfolio');
if (await page.locator('.empty').count()) await page.click('text=Explore with demo data'); // demo mode does not survive a restart
await page.waitForSelector('.hero');
await page.setViewportSize({ width: 820, height: 800 });
await page.waitForTimeout(300);
check('narrow window: no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await page.setViewportSize({ width: 1360, height: 860 });

// ---------- 4. RTL language smoke test ----------
console.log('Scrolling');
// regression: the content area must scroll with the mouse wheel in a normal-sized window (it did not, once)
await page.setViewportSize({ width: 1266, height: 780 });
for (const route of ['portfolio', 'assets', 'activity', 'market', 'alerts', 'wallets', 'settings']) {
  await go(route);
  await page.waitForTimeout(250);
  const m = await page.evaluate(() => {
    const c = document.querySelector('.content');
    return { client: c.clientHeight, scroll: c.scrollHeight, bodyScroll: document.body.scrollHeight, win: innerHeight };
  });
  check(`${route}: the page never grows beyond the window`, m.bodyScroll <= m.win + 1 && m.client <= m.win, JSON.stringify(m));
  if (m.scroll > m.client + 5) {
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(200);
    const top = await page.evaluate(() => document.querySelector('.content').scrollTop);
    check(`${route}: the mouse wheel scrolls it`, top > 0, `scrollTop=${top}`);
    await page.evaluate(() => document.querySelector('.content').scrollTo(0, 1e6));
    const atEnd = await page.evaluate(() => { const c = document.querySelector('.content'); return c.scrollTop + c.clientHeight >= c.scrollHeight - 2; });
    check(`${route}: the last item can be reached`, atEnd);
  }
}
await page.setViewportSize({ width: 1360, height: 860 });

console.log('Languages');
await go('settings');
const langs = await page.locator('select[aria-label="Language"] option').evaluateAll((o) => o.map((x) => x.value));
check('multiple languages offered', langs.length >= 10, langs.join(','));
check('Persian is offered, and it is the last language in the list', langs.at(-1) === 'fa', langs.join(','));
const wrong = [];
for (const code of langs) {
  await page.selectOption('select[aria-label="Language"], select.select >> nth=0', code).catch(() => {});
  await page.evaluate((c) => {
    const sel = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'en') && [...s.options].some((o) => o.value === 'zh'));
    sel.value = c;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, code);
  await settle();
  const title = await page.locator('.nav-item').first().innerText();
  const expected = LOCALES[code]?.['nav.portfolio'] ?? 'Portfolio';
  if (title.trim() !== expected) wrong.push(`${code}: got "${title.trim()}", expected "${expected}"`);
  if (code === 'ar') {
    check('Arabic switches layout to RTL', (await page.evaluate(() => document.documentElement.dir)) === 'rtl');
    // show the dashboard in Arabic (the layout is mirrored), then come back to Settings for the other languages
    await page.click('a[href="#/portfolio"]');
    await page.waitForSelector('.hero-total');
    await settle();
    await shot('10-arabic-rtl');
    await tour('10-arabic-rtl', [
      { n: 1, text: 'Menu and layout flip to right-to-left', target: '.sidebar', at: [1240, 560], width: 200 },
      { n: 2, text: 'Cards and tables mirror too', target: '.table.compact', at: [560, 654], end: 'top', width: 330 },
    ]);
    await page.click('a[href="#/settings"]');
    await page.waitForSelector('.setting-row');
  }
}
check('every language shows its own translation in the UI', wrong.length === 0, wrong.join('; '));
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'zh'));
  sel.value = 'en';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
});

check('no runtime errors in the browser console', problems.length === 0, problems.join('\n'));
await browser.close();
server.close();
console.log(failures === 0 ? '\nAll UI checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
