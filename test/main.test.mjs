// Runs the real electron/main.cjs against a stand-in for Electron, to check window security settings,
// the IPC handlers and the app:// file server. (The genuine Electron build is checked by the GitHub Actions workflow.)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'holdsight-test-'));

const handlers = new Map();
const calls = { notifications: [], trays: [], loginItem: null, saveDialog: { canceled: false, filePath: null }, opened: [], clipboard: [], windows: [], netFetch: [], protocolHandler: null, permission: null, permissionCheck: null, menu: undefined, quit: 0 };
let fetchResponse = { url: 'https://example.com/', status: 200, body: '{"ok":true}' };

class FakeWebContents {
  constructor() {
    this.events = {};
    this.openHandler = null;
    this.loaded = null;
  }
  setWindowOpenHandler(fn) { this.openHandler = fn; }
  on(name, fn) { this.events[name] = fn; }
  loadURL(url) { this.loaded = url; return Promise.resolve(); }
}
class FakeBrowserWindow {
  constructor(options) {
    this.options = options;
    this.webContents = new FakeWebContents();
    this.handlers = {};
    calls.windows.push(this);
  }
  once(name, fn) { this.handlers[name] = fn; }
  on(name, fn) { this.handlers[name] = fn; }
  loadURL(url) { return this.webContents.loadURL(url); }
  show() { this.visible = true; }
  hide() { this.visible = false; }
  isMinimized() { return false; }
  restore() {}
  focus() {}
  static getAllWindows() { return calls.windows; }
}

class FakeNotification {
  static isSupported() { return true; }
  constructor(options) { this.options = options; this.handlers = {}; }
  on(name, fn) { this.handlers[name] = fn; }
  show() { calls.notifications.push(this); }
}
class FakeTray {
  constructor(icon) { this.icon = icon; this.destroyed = false; this.handlers = {}; calls.trays.push(this); }
  setToolTip(text) { this.tooltip = text; }
  setContextMenu(menu) { this.menu = menu; }
  on(name, fn) { this.handlers[name] = fn; }
  destroy() { this.destroyed = true; }
}
const fakeImage = { resize() { return fakeImage; } };

const fakeElectron = {
  Notification: FakeNotification,
  Tray: FakeTray,
  nativeImage: { createFromPath: () => fakeImage },
  dialog: { showSaveDialog: async () => calls.saveDialog },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (text) => Buffer.from(`E:${text}`),
    decryptString: (buf) => {
      const text = buf.toString();
      if (!text.startsWith('E:')) throw new Error('cannot decrypt');
      return text.slice(2);
    },
  },
  app: {
    isPackaged: true,
    setAppUserModelId: (id) => { calls.appUserModelId = id; },
    setLoginItemSettings: (settings) => { calls.loginItem = settings; },
    requestSingleInstanceLock: () => true,
    quit: () => { calls.quit++; },
    whenReady: () => Promise.resolve(),
    on: () => {},
    getPath: () => userData,
    getVersion: () => '1.2.3',
  },
  BrowserWindow: FakeBrowserWindow,
  Menu: { setApplicationMenu: (m) => { calls.menu = m; }, buildFromTemplate: (t) => ({ template: t }) },
  clipboard: { writeText: (t) => calls.clipboard.push(t) },
  ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
  net: {
    fetch: async (url, init) => {
      calls.netFetch.push({ url, init });
      const body = Buffer.from(fetchResponse.body);
      return { url: fetchResponse.url, status: fetchResponse.status, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.length) };
    },
  },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: (_s, fn) => { calls.protocolHandler = fn; } },
  session: { defaultSession: { setPermissionRequestHandler: (fn) => { calls.permission = fn; }, setPermissionCheckHandler: (fn) => { calls.permissionCheck = fn; } } },
  shell: { openExternal: async (u) => { calls.opened.push(u); } },
};

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? fakeElectron : originalLoad.call(this, request, ...rest);
};

const appEvent = { senderFrame: { url: 'holdsight://app/index.html' } };
const evilEvent = { senderFrame: { url: 'https://evil.example/' } };
let win;

before(async () => {
  require('../electron/main.cjs');
  await new Promise((r) => setTimeout(r, 50)); // whenReady().then(...)
  win = calls.windows[0];
});

describe('Electron main process (stand-in)', () => {
  it('creates a locked-down window', () => {
    assert.ok(win, 'window created');
    const prefs = win.options.webPreferences;
    assert.equal(prefs.contextIsolation, true);
    assert.equal(prefs.nodeIntegration, false);
    assert.equal(prefs.sandbox, true);
    assert.equal(prefs.webSecurity, true);
    assert.equal(prefs.devTools, false, 'developer tools are off in the packaged app');
    assert.ok(prefs.preload.endsWith('preload.cjs') && fs.existsSync(prefs.preload));
    assert.equal(win.webContents.loaded, 'holdsight://app/index.html');
    assert.ok(fs.existsSync(win.options.icon), 'window icon exists');
  });

  it('denies every permission and removes the menu', () => {
    let granted = null;
    calls.permission({}, 'media', (v) => { granted = v; });
    assert.equal(granted, false);
    assert.equal(calls.permissionCheck(), false);
    assert.equal(calls.menu, null);
  });

  it('refuses new windows and navigation away from the app', () => {
    assert.deepEqual(win.webContents.openHandler({ url: 'https://github.com/x' }), { action: 'deny' });
    assert.deepEqual(win.webContents.openHandler({ url: 'file:///etc/passwd' }), { action: 'deny' });
    assert.deepEqual(calls.opened, ['https://github.com/x'], 'only https opens in the system browser');
    let prevented = 0;
    win.webContents.events['will-navigate']({ preventDefault: () => prevented++ }, 'https://evil.example');
    win.webContents.events['will-navigate']({ preventDefault: () => prevented++ }, 'holdsight://app/other.html');
    assert.equal(prevented, 1);
  });

  it('ignores IPC calls that do not come from the app page', async () => {
    assert.equal(await handlers.get('store:load')(evilEvent), null);
    await assert.rejects(() => handlers.get('net:fetch')(evilEvent, 'https://example.com', {}), /Blocked/);
    await handlers.get('shell:open')(evilEvent, 'https://example.com');
    await handlers.get('clipboard:copy')(evilEvent, 'x');
    assert.equal(await handlers.get('app:info')(evilEvent), null);
    assert.equal(calls.opened.includes('https://example.com'), false);
    assert.deepEqual(calls.clipboard, []);
  });

  it('stores data atomically and reads it back', async () => {
    assert.equal(await handlers.get('store:load')(appEvent), null, 'nothing saved yet');
    await handlers.get('store:save')(appEvent, '{"version":1}');
    assert.equal(await handlers.get('store:load')(appEvent), '{"version":1}');
    assert.ok(fs.readFileSync(path.join(userData, 'holdsight.json'), 'utf8').startsWith('enc1:'), 'saved data is encrypted on disk');
    assert.ok(!fs.readFileSync(path.join(userData, 'holdsight.json'), 'utf8').includes('version'), 'no plain text on disk');
    assert.equal(fs.existsSync(path.join(userData, 'holdsight.json.tmp')), false, 'no temp file left behind');
    await handlers.get('store:save')(appEvent, 42); // wrong type is ignored
    await handlers.get('store:save')(appEvent, 'x'.repeat(5_000_001)); // too large is ignored
    assert.equal(await handlers.get('store:load')(appEvent), '{"version":1}');
  });

  it('opens links and copies text only when safe', async () => {
    await handlers.get('shell:open')(appEvent, 'javascript:alert(1)');
    await handlers.get('shell:open')(appEvent, 'https://etherscan.io/address/0x1');
    assert.ok(calls.opened.includes('https://etherscan.io/address/0x1'));
    assert.ok(!calls.opened.some((u) => u.startsWith('javascript')));
    await handlers.get('clipboard:copy')(appEvent, '0xabc');
    await handlers.get('clipboard:copy')(appEvent, 'x'.repeat(20_000));
    assert.deepEqual(calls.clipboard, ['0xabc']);
    assert.deepEqual(await handlers.get('app:info')(appEvent), { version: '1.2.3', platform: process.platform, encrypted: true });
  });

  it('proxies network requests only to public https hosts', async () => {
    const fetch = handlers.get('net:fetch');
    fetchResponse = { url: 'https://coins.llama.fi/x', status: 200, body: '{"coins":{}}' };
    const ok = await fetch(appEvent, 'https://coins.llama.fi/x', { method: 'GET', headers: { Cookie: 'a', accept: 'application/json' } });
    assert.deepEqual(ok, { status: 200, body: '{"coins":{}}' });
    const sent = calls.netFetch.at(-1);
    assert.deepEqual(sent.init.headers, { accept: 'application/json' }, 'cookie header dropped');

    await assert.rejects(() => fetch(appEvent, 'http://coins.llama.fi/x', {}), /https/);
    await assert.rejects(() => fetch(appEvent, 'https://127.0.0.1:9000/x', {}), /Local/);
    const before = calls.netFetch.length;
    await assert.rejects(() => fetch(appEvent, 'https://169.254.169.254/latest/meta-data', {}));
    assert.equal(calls.netFetch.length, before, 'blocked requests never leave the app');

    fetchResponse = { url: 'https://10.0.0.1/secret', status: 200, body: 'secret' };
    await assert.rejects(() => fetch(appEvent, 'https://coins.llama.fi/redirect', {}), /redirect/i);
    fetchResponse = { url: 'https://evil.example/x', status: 200, body: 'x' };
    await assert.rejects(() => fetch(appEvent, 'https://coins.llama.fi/redirect2', {}), /redirect/i, 'redirect to a host that is not on the list');

    fetchResponse = { url: 'https://coins.llama.fi/', status: 200, body: 'x'.repeat(5 * 1024 * 1024 + 1) };
    await assert.rejects(() => fetch(appEvent, 'https://coins.llama.fi/', {}), /too large/);

    fetchResponse = { url: 'https://api.llama.fi/', status: 503, body: 'down' };
    assert.deepEqual(await fetch(appEvent, 'https://api.llama.fi/', {}), { status: 503, body: 'down' });

    fetchResponse = { url: 'https://ethereum-rpc.publicnode.com/', status: 200, body: '{}' };
    await fetch(appEvent, 'https://ethereum-rpc.publicnode.com/', { method: 'POST', body: '{"a":1}', headers: { 'content-type': 'application/json' } });
    assert.equal(calls.netFetch.at(-1).init.body, '{"a":1}');
    assert.equal(calls.netFetch.at(-1).init.method, 'POST');
  });

  it('refuses servers that are not on the allowed list, even public https ones', async () => {
    const before = calls.netFetch.length;
    await assert.rejects(() => handlers.get('net:fetch')(appEvent, 'https://example.com/steal?x=1', {}), /allowed list/);
    await assert.rejects(() => handlers.get('net:fetch')(appEvent, 'https://evil.blockscout.com.attacker.io/', {}), /allowed list/);
    assert.equal(calls.netFetch.length, before, 'nothing was sent');
  });

  it('migrates an old plain-text data file and never destroys a file it cannot decrypt', async () => {
    const file = path.join(userData, 'holdsight.json');
    fs.writeFileSync(file, '{"version":1,"wallets":[]}');
    assert.equal(await handlers.get('store:load')(appEvent), '{"version":1,"wallets":[]}');
    await handlers.get('store:save')(appEvent, '{"version":2}');
    assert.ok(fs.readFileSync(file, 'utf8').startsWith('enc1:'));
    fs.writeFileSync(file, 'enc1:' + Buffer.from('garbage').toString('base64'));
    assert.equal(await handlers.get('store:load')(appEvent), null);
    assert.ok(fs.existsSync(`${file}.unreadable`), 'a copy of the unreadable file is kept');
  });

  it('gives the app the Windows identity that notifications need, the same as the installer uses', () => {
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(calls.appUserModelId, pkg.build.appId);
  });

  it('shows desktop notifications only for the app page', async () => {
    assert.equal(await handlers.get('notify:show')(evilEvent, 'a', 'b'), false);
    assert.equal(await handlers.get('notify:show')(appEvent, 42, 'b'), false);
    assert.equal(await handlers.get('notify:show')(appEvent, 'Price alert', 'BTC above $100,000'), true);
    assert.equal(calls.notifications.length, 1);
    assert.equal(calls.notifications[0].options.title, 'Price alert');
    await handlers.get('notify:show')(appEvent, 'x'.repeat(500), 'y'.repeat(900));
    assert.equal(calls.notifications[1].options.title.length, 120);
    assert.equal(calls.notifications[1].options.body.length, 300);
  });

  it('saves CSV and JSON files only through the system dialog, with safe names', async () => {
    const save = handlers.get('file:save');
    const target = path.join(userData, 'export.csv');
    calls.saveDialog = { canceled: false, filePath: target };
    assert.equal(await save(evilEvent, 'a.csv', 'x'), false);
    for (const bad of ['../evil.csv', 'a.exe', 'a.csv.bat', 'C:\\x.csv', '.csv', 'x'.repeat(100) + '.csv']) assert.equal(await save(appEvent, bad, 'x'), false, bad);
    assert.equal(fs.existsSync(target), false, 'nothing written for bad names');
    assert.equal(await save(appEvent, 'holdsight-assets.csv', 'a,b\r\n1,2\r\n'), true);
    assert.equal(fs.readFileSync(target, 'utf8'), 'a,b\r\n1,2\r\n');
    calls.saveDialog = { canceled: true, filePath: undefined };
    assert.equal(await save(appEvent, 'holdsight-assets.csv', 'again'), false, 'cancelled dialog writes nothing');
    assert.equal(fs.readFileSync(target, 'utf8'), 'a,b\r\n1,2\r\n');
  });

  it('keeps running in the tray only when the user asked for it', async () => {
    const closeEvent = () => { const e = { prevented: false, preventDefault() { this.prevented = true; } }; return e; };
    let e = closeEvent();
    win.handlers.close(e);
    assert.equal(e.prevented, false, 'closing quits normally by default');
    assert.equal(calls.trays.length, 0);

    await handlers.get('app:setPrefs')(evilEvent, { background: true, launchAtLogin: true });
    assert.equal(calls.trays.length, 0, 'ignored when not from the app');

    await handlers.get('app:setPrefs')(appEvent, { background: true, launchAtLogin: true });
    assert.equal(calls.trays.length, 1);
    assert.deepEqual(calls.loginItem, { openAtLogin: true, args: ['--hidden'] });
    e = closeEvent();
    win.handlers.close(e);
    assert.equal(e.prevented, true, 'close hides the window instead');
    assert.equal(win.visible, false);
    calls.trays[0].handlers.click();
    assert.equal(win.visible, true, 'clicking the tray icon brings the window back');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(userData, 'prefs.json'), 'utf8')), { background: true, launchAtLogin: true });

    await handlers.get('app:setPrefs')(appEvent, { background: false, launchAtLogin: false });
    assert.equal(calls.trays[0].destroyed, true);
    assert.deepEqual(calls.loginItem, { openAtLogin: false, args: [] });
    e = closeEvent();
    win.handlers.close(e);
    assert.equal(e.prevented, false);
  });

  it('only lets the app page use the updater, and never trusts an unconfigured build', async () => {
    assert.deepEqual(await handlers.get('update:check')(evilEvent), { status: 'error', reason: 'denied' });
    assert.deepEqual(await handlers.get('update:install')(evilEvent), { ok: false, reason: 'denied' });
    const checked = await handlers.get('update:check')(appEvent);
    assert.ok(['disabled', 'none', 'error', 'available'].includes(checked.status), JSON.stringify(checked));
    if (checked.status === 'disabled') assert.deepEqual(await handlers.get('update:install')(appEvent), { ok: false, reason: 'disabled' }, 'without a public key nothing is ever downloaded or run');
    assert.equal(calls.netFetch.filter((c) => /github/.test(c.url)).length === 0 || checked.status !== 'disabled', true, 'a build without a key does not even contact GitHub');
  });

  it('serves the app from the private protocol and nothing else', async () => {
    const dist = path.join(root, 'dist', 'renderer');
    assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'run `npm run build` first');
    const handle = calls.protocolHandler;
    const res = await handle({ url: 'holdsight://app/index.html' });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<title>Holdsight/);
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const script = await handle({ url: 'holdsight://app/main.js' });
    assert.equal(script.headers.get('content-type'), 'text/javascript; charset=utf-8');
    const traversal = await handle({ url: 'holdsight://app/..%2F..%2Fpackage.json' });
    assert.equal(traversal.status, 404);
    const missing = await handle({ url: 'holdsight://app/nope.js' });
    assert.equal(missing.status, 404);
    const otherHost = await handle({ url: 'holdsight://evil/index.html' });
    assert.equal(otherHost.status, 404);
    const dir = await handle({ url: 'holdsight://app/assets' });
    assert.equal(dir.status, 404, 'directories are not listed');
  });
});

process.on('exit', () => {
  Module._load = originalLoad;
  fs.rmSync(userData, { recursive: true, force: true });
});
