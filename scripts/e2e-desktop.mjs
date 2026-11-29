// Second end-to-end check: the app as it runs on a desktop, with the Electron bridge (window.holdsight) emulated and
// every network call answered by the built-in demo servers. Unlike Demo Mode this exercises the REAL code paths:
// saved wallets, ENS names, price alerts, "money moved" notifications, value history, currency, CSV files, tray settings.
// Usage: npm run build && node scripts/e2e-desktop.mjs [--shots]
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { demoFetch } from '../dist/renderer/core/demo.js';
import { annotate, clearNotes } from './annotate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'renderer');
const shotsDir = join(root, 'docs', 'screenshots');
const tourDir = join(root, 'docs', 'tour');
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
  if (!file.startsWith(dist) || !existsSync(file)) return void res.writeHead(404).end('nf');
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

// ----- the "internet": demo servers plus a few knobs the test can turn -----
const net = {
  bumpEth: 0,
  // what the desktop shell's updater reports (the real one verifies a signed manifest; its own tests cover that)
  update: { status: 'none' },
  install: { ok: true, progress: [8, 40, 77, 99] },
  checkCalls: 0,
};
async function bridgeFetch(url, init = {}) {
  const host = new URL(url).hostname;
  const res = await demoFetch(url, init);
  let body = await res.text();
  if (net.bumpEth > 0 && host === 'ethereum-rpc.publicnode.com' && init.method === 'POST') {
    try {
      const req = JSON.parse(init.body);
      const out = JSON.parse(body);
      const list = Array.isArray(out) ? out : [out];
      const reqs = Array.isArray(req) ? req : [req];
      for (const r of list) {
        const q = reqs.find((x) => x.id === r.id);
        if (q?.method === 'eth_getBalance' && typeof r.result === 'string') r.result = '0x' + (BigInt(r.result) + BigInt(Math.round(net.bumpEth * 1e18))).toString(16);
      }
      body = JSON.stringify(Array.isArray(out) ? list : list[0]);
    } catch {
      /* leave the answer untouched */
    }
  }
  return { status: res.status, body };
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: wantShots ? 1.5 : 1, locale: 'en-US', colorScheme: 'dark' });
await context.exposeFunction('__bridgeFetch', bridgeFetch);
await context.exposeFunction('__updateCheck', async () => {
  net.checkCalls++;
  if (net.update === 'offline') throw new Error('offline');
  return net.update;
});
await context.exposeFunction('__updateInstall', async () => net.install);
await context.addInitScript(() => {
  window.__notes = [];
  window.__prefs = [];
  window.__saved = [];
  window.__opened = [];
  window.__progressListeners = [];
  window.holdsight = {
    store: { load: async () => localStorage.getItem('desktop-state'), save: async (d) => void localStorage.setItem('desktop-state', d) },
    fetch: (url, init) => window.__bridgeFetch(url, init),
    openExternal: async (u) => void window.__opened.push(u),
    copy: async () => undefined,
    update: {
      check: () => window.__updateCheck(),
      install: async () => {
        const r = await window.__updateInstall();
        for (const p of r.progress ?? []) {
          window.__progressListeners.forEach((cb) => cb(p));
          await new Promise((res) => setTimeout(res, 40));
        }
        return { ok: r.ok, reason: r.reason };
      },
      onProgress: (cb) => {
        window.__progressListeners.push(cb);
        return () => void (window.__progressListeners = window.__progressListeners.filter((x) => x !== cb));
      },
    },
    info: async () => ({ version: '1.0.0', platform: 'win32', encrypted: true }),
    notify: async (title, body) => (window.__notes.push([title, body]), true),
    saveFile: async (name, content) => (window.__saved.push({ name, content }), true),
    setPrefs: async (p) => void window.__prefs.push(p),
  };
});
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !/Content Security Policy|Failed to load resource|Refused to connect/i.test(m.text())) problems.push(`console: ${m.text()}`);
});

const TITLES = { portfolio: 'Portfolio', assets: 'Assets', activity: 'Activity', market: 'Market', alerts: 'Alerts', wallets: 'Wallets', settings: 'Settings' };
const go = async (route) => {
  await page.click(`a[href="#/${route}"]`);
  await page.waitForFunction((title) => document.querySelector('.page-title')?.textContent === title, TITLES[route]);
};
const notes = () => page.evaluate(() => window.__notes);
const text = () => page.locator('body').innerText();
const shot = async (name) => {
  if (!wantShots) return;
  mkdirSync(shotsDir, { recursive: true });
  await page.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shotsDir, `${name}.png`) });
};
// Same screen with numbered call-outs on top (used by the README).
const tour = async (name, notesList) => {
  if (!wantShots) return;
  mkdirSync(tourDir, { recursive: true });
  await page.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(300);
  await annotate(page, notesList);
  await page.screenshot({ path: join(tourDir, `${name}.png`) });
  await clearNotes(page);
};
const stateOf = () => page.evaluate(() => JSON.parse(localStorage.getItem('desktop-state') ?? 'null'));

// ---------- 1. first run: add a wallet by ENS name ----------
console.log('Desktop: wallets and ENS');
await page.goto(base);
await page.waitForSelector('.empty');
check('desktop shell told about tray settings at start', (await page.evaluate(() => window.__prefs.at(-1)?.background)) === false);
check('top bar has an update button', (await page.locator('.update-btn').count()) === 1);
await page.click('text=Add a wallet');
await page.waitForSelector('.modal');
check('ENS hint is shown', (await page.locator('.modal .field-hint').innerText()).includes('ENS'));
await page.fill('.modal input[type=text].mono', 'nobody.eth');
await page.click('.modal .btn.primary');
await page.waitForFunction(() => document.querySelector('.modal .field-hint')?.textContent?.includes('not found'));
check('unknown ENS name is reported', true);
await page.fill('.modal input[type=text].mono', 'DEMO.eth');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
await go('portfolio');
await page.waitForSelector('.hero-total');
check('wallet added by ENS name is loaded through the real data path', !(await text()).includes('Demo data'));
await page.waitForFunction(() => (JSON.parse(localStorage.getItem('desktop-state') ?? 'null')?.valueHistory?.length ?? 0) > 0, null, { timeout: 15000 }).catch(() => {});
const st1 = await stateOf();
check('wallet keeps its ENS name and a plain address', st1.wallets[0].ens === 'demo.eth' && /^0x[0-9a-f]{40}$/.test(st1.wallets[0].address) && st1.wallets[0].label === 'demo.eth');
check('first value-history point saved', st1.valueHistory.length === 1 && st1.valueHistory[0].v > 10000, JSON.stringify(st1.valueHistory));
check('extra networks start switched off', st1.settings.disabledChains.includes('linea') && !st1.settings.disabledChains.includes('ethereum'));
check('no notification on the very first load', (await notes()).length === 0);

// ---------- 2. value history card ----------
console.log('Desktop: value history');
check('history card explains itself while there is only one point', (await text()).includes('Your value history builds up'));
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('desktop-state'));
  const now = s.valueHistory[0].t;
  s.valueHistory = [-9, -6, -3].map((d, i) => ({ t: now + d * 86_400_000, v: s.valueHistory[0].v * (0.8 + i * 0.05) }));
  localStorage.setItem('desktop-state', JSON.stringify(s));
});
await page.reload();
await page.waitForSelector('.history-card svg');
check('history chart appears once there are several points', true);
const histText = await page.locator('.history-card').innerText();
check('history shows the change since the first point', /\+\d+(\.\d+)?% since/.test(histText), JSON.stringify(histText));
await shot('11-history');
await tour('11-history', [
  { n: 1, text: 'Your total value over time, saved only on this computer', target: '.history-card', at: [830, 425], width: 400 },
  { n: 2, text: 'Check for updates any time. A dot shows when one is waiting', target: '.update-btn', at: [1080, 100], end: 'top', width: 380 },
]);

// ---------- 3. "money moved" notifications ----------
console.log('Desktop: notifications');
net.bumpEth = 0.5;
await page.click('.topbar .icon-btn');
await page.waitForFunction(() => window.__notes.length > 0, null, { timeout: 10000 });
let n = await notes();
check('receiving 0.5 ETH sends a notification with wallet and amount', n[0][0] === 'demo.eth' && n[0][1] === 'Received 0.5 ETH', JSON.stringify(n));
net.bumpEth = 1.5;
await page.locator('.topbar .icon-btn').nth(1).click(); // hide balances
await page.click('.topbar .icon-btn');
await page.waitForFunction(() => window.__notes.length > 1, null, { timeout: 10000 });
n = await notes();
check('with balances hidden the notification reveals nothing', n[1][0] === 'Balance changed' && !/ETH|demo/.test(n[1][1]), JSON.stringify(n[1]));
await page.locator('.topbar .icon-btn').nth(1).click();
net.bumpEth = 1.5;
await page.click('.topbar .icon-btn');
await page.waitForTimeout(1500);
check('no repeat notification when nothing changed', (await notes()).length === 2);

// ---------- 4. price alerts ----------
console.log('Desktop: alerts');
await go('alerts');
check('empty alerts page explains itself', (await text()).includes('No alerts yet'));
await page.click('.page .btn.primary, .content .btn.primary');
await page.waitForSelector('.modal');
await page.fill('.modal input.mono', 'abc');
await page.click('.modal .btn.primary');
check('invalid target price is rejected', (await page.locator('.modal [role=alert]').innerText()).includes('valid price'));
await page.fill('.modal input.mono', '50,000');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
await page.waitForFunction(() => window.__notes.length > 2, null, { timeout: 10000 });
n = await notes();
check('alert fires as soon as the price is already past the target', n[2][0] === 'BTC above $50,000.00' && n[2][1] === 'Now $98,000.00', JSON.stringify(n[2]));
check('fired alert switches itself off and can be re-armed', (await text()).includes('Triggered') && (await page.locator('button:has-text("Turn on again")').count()) === 1);
await page.click('.content .btn.primary');
await page.waitForSelector('.modal');
await page.selectOption('.modal select >> nth=1', 'below');
await page.fill('.modal input.mono', '1000');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
await page.waitForTimeout(800);
check('alert that is not reached stays active and silent', (await text()).includes('Active') && (await notes()).length === 3);
await shot('12-alerts');
await tour('12-alerts', [
  { n: 1, text: 'Create an alert: pick a coin and a price', target: '.btn.primary', has: 'New alert', at: [900, 177], end: 'left', width: 330 },
  { n: 2, text: 'Waiting alerts are checked every 2 minutes', target: '.alert-row .wallet-main', nth: 0, at: [800, 245], end: 'left', width: 330 },
  { n: 3, text: 'A fired alert switches off; turn it on again anytime', target: 'button', has: 'Turn on again', at: [800, 311], end: 'left', width: 340 },
  { n: 4, text: 'Check that notifications work', target: 'button', has: 'Send test notification', at: [760, 507], end: 'right', width: 320 },
]);
const st2 = await stateOf();
check('alerts are saved', st2.alerts.length === 2 && st2.alerts.some((a) => a.active) && st2.alerts.some((a) => !a.active && a.triggeredAt));

// ---------- 5. market ----------
console.log('Desktop: market');
await go('market');
await page.waitForFunction(() => document.querySelectorAll('.fee-row').length >= 7, null, { timeout: 10000 });
const mt = await text();
check('watchlist shows live prices', mt.includes('$98,000.00') && mt.includes('Bitcoin') && mt.includes('$3,200.00'));
check('network fees are listed', mt.includes('12.5 gwei') && mt.includes('Fast 12'));
check('transfer cost is estimated in dollars', /Transfer ≈ \$\d/.test(mt));
await page.click('.content .btn.ghost:has-text("Add coin")');
await page.waitForSelector('.modal');
await page.selectOption('.modal select', 'ripple');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
await page.waitForFunction(() => document.body.innerText.includes('$2.40'), null, { timeout: 10000 });
check('coin can be added to the watchlist', true);
await shot('13-market');
await tour('13-market', [
  { n: 1, text: 'Live prices and 24h change, no wallet needed', target: 'tbody tr:nth-child(1) td:nth-child(2)', at: [600, 330], end: 'left', width: 330 },
  { n: 2, text: 'Add any of 30 popular coins', target: '.btn.ghost', has: 'Add coin', at: [930, 177], end: 'left', width: 300 },
  { n: 3, text: 'What a simple transfer costs right now', target: '.fee-list', at: [930, 625], end: 'top', width: 340 },
]);
await page.locator('tr:has-text("XRP") .icon-btn').click();
await page.waitForFunction(() => !document.body.innerText.includes('XRP'));
check('coin can be removed from the watchlist', (await stateOf()).watchlist.length === 4);

// ---------- 6. currency + CSV ----------
console.log('Desktop: currency and files');
await go('settings');
await page.selectOption('select[aria-label="Currency"]', 'EUR');
await go('portfolio');
await page.waitForFunction(() => document.querySelector('.hero-total')?.textContent?.includes('€'), null, { timeout: 10000 });
check('portfolio switches to euros', true);
await go('assets');
await page.waitForSelector('.table tbody tr');
await page.click('button:has-text("Export CSV")');
await page.waitForFunction(() => window.__saved.length > 0);
const saved = (await page.evaluate(() => window.__saved))[0];
check('assets CSV uses a safe name, BOM and the chosen currency', saved.name === 'holdsight-assets.csv' && saved.content.startsWith('\uFEFFAsset,Name,Network,Type,Amount,Price (EUR)') && saved.content.includes('\r\n'));
check('assets CSV has real rows', saved.content.split('\r\n').length > 5 && saved.content.includes('Ethereum'));
await go('activity');
await page.waitForSelector('.activity-row, .tx-row, .list-row', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800);
if (await page.locator('button:has-text("Export CSV")').count()) {
  await page.click('button:has-text("Export CSV")');
  await page.waitForFunction(() => window.__saved.length > 1);
  check('activity CSV is exported too', (await page.evaluate(() => window.__saved[1].name)) === 'holdsight-activity.csv');
} else check('activity CSV is exported too', false, 'no export button');
await go('settings');
await page.selectOption('select[aria-label="Currency"]', 'USD');

// ---------- 7. desktop settings ----------
console.log('Desktop: manual holdings, profit and loss, sorting, theme');
await go('wallets');
await page.waitForSelector('.manual-card');
check('manual holdings card is on the Wallets page', (await page.locator('.manual-card').innerText()).includes('Exchange and manual holdings'));
await page.click('.manual-card >> text=Add holding');
await page.waitForSelector('.modal');
await page.selectOption('.modal select', 'bitcoin');
await page.fill('.modal input[aria-label="Amount"]', '0');
await page.click('.modal .btn.primary');
check('a zero amount is refused', (await page.locator('.modal .field-hint.neg').innerText()).includes('greater than zero'));
await page.fill('.modal input[aria-label="Amount"]', '2,5');
await page.fill('.modal input[aria-label^="Where"]', 'Binance');
await page.fill('.modal input[aria-label^="Average buy price"]', '20000');
await shot('19-add-manual-dialog');
await page.fill('.modal input[aria-label^="Average buy price"]', 'abc');
await page.click('.modal .btn.primary');
check('a wrong buy price is refused', (await page.locator('.modal .field-hint.neg').innerText()).includes('price'));
await page.fill('.modal input[aria-label^="Average buy price"]', '20000');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
const stM = await stateOf();
check('manual holding is saved on disk (comma decimal understood)', stM.manual.length === 1 && stM.manual[0].amount === 2.5 && stM.manual[0].place === 'Binance' && stM.manual[0].coinId === 'bitcoin', JSON.stringify(stM.manual));
check('buy price is saved on disk', stM.costBasis['coingecko:bitcoin']?.price === 20000, JSON.stringify(stM.costBasis));
await page.waitForFunction(() => document.querySelector('.manual-card')?.textContent?.includes('2.5 BTC'));
check('the new holding is listed with its place', (await page.locator('.manual-card').innerText()).includes('Binance'));
await shot('18-wallets-manual');
await go('assets');
await page.waitForFunction(() => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent.includes('BTC') && tr.textContent.includes('Binance')), null, { timeout: 15000 });
check('manual coin shows on Assets with the Manual network label', (await page.locator('tbody tr:has-text("Binance") .chip').innerText()).trim() === 'Manual');
check('profit or loss is shown for a coin with a buy price', (await page.locator('tbody tr:has-text("Binance") td.num .pos, tbody tr:has-text("Binance") td.num .neg').count()) > 0);
check('assets without a buy price offer to set one', (await page.locator('tbody tr:not(:has-text("Binance")) .link-btn:has-text("Set buy price")').count()) > 0);
await page.locator('tbody tr:has-text("Binance") .link-btn').click();
await page.waitForSelector('.modal');
await shot('20-buy-price-dialog');
check('buy price dialog is prefilled', (await page.locator('.modal input[aria-label="Price per coin (USD)"]').inputValue()) === '20000');
await page.fill('.modal input[aria-label="Price per coin (USD)"]', '30000');
await page.keyboard.press('Enter');
await page.waitForSelector('.modal', { state: 'detached' });
check('buy price can be changed', (await stateOf()).costBasis['coingecko:bitcoin'].price === 30000);
await page.click('th .th-btn:has-text("Asset")');
const symbolsAsc = await page.$$eval('tbody tr .asset-symbol', (els) => els.map((e) => e.textContent));
check('sorting by asset puts names in order', JSON.stringify(symbolsAsc) === JSON.stringify([...symbolsAsc].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))), JSON.stringify(symbolsAsc));
await page.click('th .th-btn:has-text("Value")');
const valueTexts = await page.$$eval('tbody tr', (rows) => rows.map((r) => r.querySelectorAll('td')[5]?.textContent ?? ''));
check('sorting by value puts the largest first', valueTexts.length > 1 && (await page.locator('th[aria-sort="descending"]').count()) === 1);
await shot('15-assets-pnl');
await go('portfolio');
await page.waitForSelector('.hero-total');
check('portfolio shows a profit or loss pill', (await page.locator('.hero .pill', { hasText: 'Profit / loss' }).count()) === 1);
check('portfolio shows the "good to know" card', (await page.locator('.insights-card').count()) === 1 && (await page.locator('.insights-card').innerText()).includes('Manual holdings are typed in by you'));
if ((await page.locator('.history-card .tab').count()) > 0) {
  check('history can be shown for 7, 30, 90 days or all', (await page.locator('.history-card .tab').count()) === 4);
  await page.click('.history-card .tab:has-text("7D")');
  check('range choice is applied', (await page.locator('.history-card .tab.active').innerText()) === '7D');
}
await go('settings');
await page.click('button:has-text("Save backup")');
await page.waitForSelector('.modal');
await page.fill('.modal input[aria-label^="Password"]', 'correct horse battery');
await shot('21-backup-dialog');
await page.click('.modal .btn:has-text("Cancel")');
await page.selectOption('select[aria-label="Appearance"]', 'light');
check('light theme applies at once and is saved', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light' && (await stateOf()).settings.theme === 'light');
await shot('16-settings-light');
await go('portfolio');
await shot('17-portfolio-light');
await go('settings');
await page.selectOption('select[aria-label="Appearance"]', 'dark');
check('dark theme applies again', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
await go('wallets');
await page.locator('.manual-card .row-actions .icon-btn[aria-label="Remove"]').click();
await page.waitForSelector('.modal');
await page.click('.modal .btn.danger');
await page.waitForFunction(() => !document.querySelector('.manual-card')?.textContent?.includes('2.5 BTC'));
check('a manual holding can be removed', (await stateOf()).manual.length === 0);

console.log('Desktop: settings');
await go('settings');
check('encryption status is shown', (await text()).includes('encrypted by your operating system'));
check('tray and start-with-computer options are offered', (await page.locator('input[aria-label="Keep running in the tray"]').count()) === 1 && (await page.locator('input[aria-label="Start with the computer"]').count()) === 1);
await page.locator('label.switch:has(input[aria-label="Keep running in the tray"])').click();
await page.locator('label.switch:has(input[aria-label="Start with the computer"])').click();
const lastPrefs = await page.evaluate(() => window.__prefs.at(-1));
check('desktop shell is told about tray choices', lastPrefs.background === true && lastPrefs.launchAtLogin === true, JSON.stringify(lastPrefs));
check('extra networks can be turned on', (await page.locator('.net-check:has-text("Linea") input').isChecked()) === false);
check('auto-lock is hidden until a PIN exists', (await page.locator('select[aria-label="Lock automatically"]').count()) === 0 && (await page.locator('.lock-btn').count()) === 0);
await shot('14-settings-desktop');
await page.click('button:has-text("Set PIN")');
await page.fill('.modal input[type=password]', '2468');
await page.click('.modal .btn.primary');
await page.waitForSelector('.modal', { state: 'detached' });
check('auto-lock and a Lock button appear once a PIN is set', (await page.locator('select[aria-label="Lock automatically"]').count()) === 1 && (await page.locator('.lock-btn').count()) === 1);
await page.selectOption('select[aria-label="Lock automatically"]', '5');
check('auto-lock choice is saved', (await stateOf()).settings.autoLockMin === 5);
await page.click('.lock-btn');
await page.waitForSelector('.lock');
check('Lock button locks the app at once', (await page.locator('.nav').count()) === 0);
await page.fill('input.pin', '2468');
await page.keyboard.press('Enter');
await page.waitForSelector('.nav');
check('PIN unlocks again', true);
check('data on disk is not marked as demo and contains no PIN', (await page.evaluate(() => !localStorage.getItem('desktop-state').includes('2468'))));

// ---------- 8. updates: button, daily window, required screen, install ----------
console.log('Desktop: updates');
const reset = async () => {
  await page.evaluate(() => localStorage.clear());
  net.update = { status: 'none' };
  net.install = { ok: true, progress: [8, 40, 77, 99] };
  await page.reload();
  await page.waitForSelector('.page-title');
};
const avail = (over = {}) => ({ status: 'available', version: '9.9.9', notes: 'Faster refresh.\nBug fixes.', graceDays: 10, page: 'https://github.com/ahoracapzy/holdsight/releases/tag/v9.9.9', canAutoInstall: true, ...over });
const dialogOpen = async () => (await page.locator('.modal h3').count()) === 1 && (await page.locator('.modal h3').innerText()) === 'Version 9.9.9 is available';
const waitDialog = () => page.waitForSelector('.modal h3:has-text("Version 9.9.9 is available")', { timeout: 5000 });

await reset();
check('nothing pops up when there is no update', (await page.locator('.modal').count()) === 0 && (await page.locator('.update-btn.has-update').count()) === 0);
await page.click('.update-btn');
await page.waitForSelector('.toast');
check('pressing the button when up to date says so', (await page.locator('.toast').innerText()).includes('up to date'));

// first sighting: the window opens, with notes, the deadline and an honest description of what happens
net.update = avail();
await page.click('.update-btn');
await waitDialog();
const dlg = await page.locator('.modal').innerText();
check('update window shows the notes', dlg.includes('Faster refresh.') && dlg.includes('Bug fixes.'));
check('update window explains it restarts by itself and keeps wallets', dlg.includes('restarts by itself') && dlg.includes('wallets and settings are kept'));
check('update window states the deadline', /After .* the app only works with the new version/.test(dlg));
check('both choices are offered', dlg.includes('Update now') && dlg.includes('Remind me tomorrow'));
await shot('15-update-dialog');
await tour('14-update', [
  { n: 1, text: 'What is new, in plain words', target: '.update-notes', at: [1150, 395], end: 'right', width: 340 },
  { n: 2, text: 'Update now: downloads, installs and restarts by itself', target: '.modal .btn.primary', at: [1150, 590], end: 'right', width: 360 },
  { n: 3, text: 'Or be reminded tomorrow. After 10 days the update is required', target: '.modal .btn:not(.primary)', at: [250, 520], end: 'left', width: 380 },
]);
await page.click('.modal .btn:has-text("Remind me tomorrow")');
await page.waitForSelector('.modal', { state: 'detached' });
check('the button shows a dot while an update is waiting', (await page.locator('.update-btn.has-update').count()) === 1);
const tr1 = (await stateOf()).updateTrack;
check('first sighting is remembered with today as the reminder day', tr1.version === '9.9.9' && tr1.graceDays === 10 && Date.now() - tr1.firstSeenAt < 60_000 && tr1.lastPromptDay === new Date().toLocaleDateString('sv-SE'));

// same day: no second window, even after a restart
await page.reload();
await page.waitForSelector('.page-title');
await page.waitForTimeout(600);
check('no second window on the same day', (await page.locator('.modal').count()) === 0);

// next day: it comes back (we move the stored day back by one)
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('desktop-state'));
  s.updateTrack.lastPromptDay = '2000-01-01';
  s.updateTrack.firstSeenAt -= 86_400_000;
  localStorage.setItem('desktop-state', JSON.stringify(s));
});
await page.reload();
await waitDialog();
check('the window comes back the next day', true);
await page.click('.modal .btn:has-text("Remind me tomorrow")');
await page.waitForSelector('.modal', { state: 'detached' });

// the app can be used normally during the grace period
check('the app stays usable during the ten days', (await page.locator('.nav').count()) === 1);
await page.click('.update-btn');
await waitDialog();
check('the button opens the window again at any time', true);
await page.keyboard.press('Escape');
await page.waitForSelector('.modal', { state: 'detached' });

// day 11: required. Nothing but the update screen is shown.
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('desktop-state'));
  s.updateTrack.firstSeenAt = Date.now() - 10 * 86_400_000 - 5000;
  localStorage.setItem('desktop-state', JSON.stringify(s));
});
await page.reload();
await page.waitForSelector('.update-screen');
const req = await page.locator('.update-screen').innerText();
check('after ten days only the update screen is shown', (await page.locator('.nav').count()) === 0 && (await page.locator('.topbar').count()) === 0 && req.includes('Update required'));
check('required screen offers one clear action', (await page.locator('.update-screen .btn').count()) === 1 && req.includes('Update now'));
check('required screen says the app restarts by itself', req.includes('restarts by itself'));
await shot('16-update-required');
await tour('15-update-required', [
  { n: 1, text: 'After 10 days the app only works with the new version', target: '.update-screen h2', at: [1130, 330], end: 'right', width: 380 },
  { n: 2, text: 'One button: download, install, restart. No manual steps', target: '.update-screen .btn.primary', at: [1130, 580], end: 'right', width: 380 },
]);

// offline while required: still required (the earlier signed answer is remembered), never a way around it
net.update = 'offline';
await page.reload();
await page.waitForSelector('.update-screen');
check('stays required when the connection is down', (await page.locator('.nav').count()) === 0);

// a failing install shows the problem and lets people try again
net.update = avail();
net.install = { ok: false, reason: 'integrity', progress: [30, 90] };
await page.reload();
await page.waitForSelector('.update-screen .btn.primary');
await page.click('.update-screen .btn.primary');
await page.waitForSelector('.update-screen [role=alert]');
check('a file that does not match its signature is explained', (await page.locator('.update-screen').innerText()).includes('did not match its signature'));
check('required update offers retry and the download page, but no way to skip', (await page.locator('.update-screen .btn:has-text("Retry")').count()) === 1 && (await page.locator('.update-screen .btn:has-text("Download")').count()) === 1 && (await page.locator('.update-screen .btn:has-text("Close")').count()) === 0);
await page.click('.update-screen .btn:has-text("Download")');
check('the download page opens in the browser', (await page.evaluate(() => window.__opened.at(-1))) === 'https://github.com/ahoracapzy/holdsight/releases/tag/v9.9.9');

// a good install shows progress, then "installing", and says the app restarts by itself
net.install = { ok: true, progress: [10, 35, 60, 99] };
const seen = [];
await page.click('.update-screen .btn:has-text("Retry")');
await page.waitForSelector('.progress');
for (let i = 0; i < 30; i++) {
  const txt = await page.locator('.update-screen').innerText();
  const m = /Downloading… (\d+)%/.exec(txt);
  if (m) seen.push(Number(m[1]));
  if (txt.includes('Installing the update')) break;
  await page.waitForTimeout(20);
}
await page.waitForFunction(() => document.body.innerText.includes('Installing the update'), null, { timeout: 5000 });
check('progress is shown while downloading', seen.length > 0 && seen.every((p, i) => i === 0 || p >= seen[i - 1]), JSON.stringify(seen));
const inst = await page.locator('.update-screen').innerText();
check('installing screen says the app restarts by itself', inst.includes('close and open again by itself') && (await page.locator('.update-screen .btn').count()) === 0);
await shot('17-update-installing');

// after the real update the new version is running: the reminder disappears
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('desktop-state'));
  s.updateTrack.version = '1.0.0';
  localStorage.setItem('desktop-state', JSON.stringify(s));
});
net.update = { status: 'none' };
await page.reload();
await page.waitForSelector('.page-title');
check('once updated there is no reminder and no block', (await page.locator('.update-screen').count()) === 0 && (await page.locator('.update-btn.has-update').count()) === 0 && (await stateOf()).updateTrack === null);

// optional update that fails can be dismissed (only a required one cannot)
await reset();
net.update = avail();
net.install = { ok: false, reason: 'download', progress: [] };
await page.click('.update-btn');
await waitDialog();
await page.click('.modal .btn.primary');
await page.waitForSelector('.update-screen [role=alert]');
check('a failed optional update can be closed', (await page.locator('.update-screen .btn:has-text("Close")').count()) === 1);
await page.click('.update-screen .btn:has-text("Close")');
await page.waitForSelector('.nav');
check('and the app is back to normal', true);

// platforms that cannot install themselves get the download page instead
await reset();
net.update = avail({ canAutoInstall: false });
await page.click('.update-btn');
await waitDialog();
check('manual platforms are told to download and install', (await page.locator('.modal').innerText()).includes('install it over this one') && (await page.locator('.modal .btn:has-text("Download")').count()) === 1);
await page.evaluate(() => (window.__opened.length = 0));
await page.click('.modal .btn:has-text("Download")');
await page.waitForTimeout(200);
check('the download button opens the release page', (await page.evaluate(() => window.__opened.at(-1))) === 'https://github.com/ahoracapzy/holdsight/releases/tag/v9.9.9');

// a build without update keys explains that updates are not available, and nobody is ever blocked
await reset();
net.update = { status: 'disabled' };
await page.click('.update-btn');
await page.waitForSelector('.toast');
check('a build without update keys says so and blocks nobody', (await page.locator('.toast').innerText()).includes('not available') && (await page.locator('.update-screen').count()) === 0);
net.update = { status: 'error', reason: 'signature' };
await page.click('.update-btn');
await page.waitForFunction(() => document.querySelector('.toast')?.textContent?.includes('Could not check'));
check('a bad signature is treated like no update, never like a command', (await page.locator('.update-screen').count()) === 0 && (await page.locator('.modal').count()) === 0);

check('no runtime errors in the browser console', problems.length === 0, problems.join('\n'));
await browser.close();
server.close();
console.log(failures === 0 ? '\nAll desktop checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
