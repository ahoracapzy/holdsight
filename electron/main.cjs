'use strict';
// Holdsight desktop shell (Electron main process).
// Security model: the UI runs sandboxed with no Node.js. It is served from a private app:// protocol,
// cannot navigate away, cannot open windows, has every permission denied, and talks to the network only
// through a validated https-only bridge. The app never handles private keys or seed phrases.

const { app, BrowserWindow, Menu, Notification, Tray, clipboard, dialog, ipcMain, nativeImage, net, protocol, safeStorage, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createUpdater, guardStream } = require('./updater.cjs');
const { MAX_BODY_BYTES, isSafeExternalUrl, isSafeSaveName, mimeFor, resolveAppFile, sanitizeHeaders, validateFetchRequest } = require('./security.cjs');

const APP_SCHEME = 'holdsight';
const APP_ORIGIN = `${APP_SCHEME}://app`;
const RENDERER_ROOT = path.join(__dirname, '..', 'dist', 'renderer');

protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow = null;
let tray = null;
let quitting = false;
// Tray / start-with-computer choices live in their own small file (no wallet data), so they can be read before the window opens.
let prefs = { background: false, launchAtLogin: false };

function dataFile() {
  return path.join(app.getPath('userData'), 'holdsight.json');
}

function prefsFile() {
  return path.join(app.getPath('userData'), 'prefs.json');
}

function loadPrefs() {
  try {
    const raw = JSON.parse(fs.readFileSync(prefsFile(), 'utf8'));
    prefs = { background: raw.background === true, launchAtLogin: raw.launchAtLogin === true };
  } catch {
    prefs = { background: false, launchAtLogin: false };
  }
}

/** Encrypt saved data with the operating system's keychain when a real one is available. */
function encryptionActive() {
  try {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) return false;
    // On Linux without a keyring Electron falls back to a fixed key, which protects nothing. Do not pretend.
    return !(typeof safeStorage.getSelectedStorageBackend === 'function' && safeStorage.getSelectedStorageBackend() === 'basic_text');
  } catch {
    return false;
  }
}

const ENC_PREFIX = 'enc1:';

function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTray() {
  if (prefs.background && !tray) {
    try {
      const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png')).resize({ width: 16, height: 16 });
      tray = new Tray(icon);
      tray.setToolTip('Holdsight');
      tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Holdsight', click: showWindow }, { type: 'separator' }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
      tray.on('click', showWindow);
    } catch {
      tray = null; // no tray on this system: closing the window will quit instead
    }
  } else if (!prefs.background && tray) {
    tray.destroy();
    tray = null;
  }
}

function applyLoginItem() {
  try {
    app.setLoginItemSettings({ openAtLogin: prefs.launchAtLogin, args: prefs.launchAtLogin ? ['--hidden'] : [] });
  } catch {
    /* not supported on this system */
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: 'Holdsight',
    backgroundColor: '#08070f',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  // Started by "launch at login": stay in the tray instead of opening a window (only when there is a tray to find it again).
  const startHidden = process.argv.includes('--hidden') && prefs.background && tray !== null;
  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !startHidden) mainWindow.show();
  });
  // With "keep running in the tray" the close button hides the window instead of quitting.
  mainWindow.on('close', (event) => {
    if (prefs.background && tray && !quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // The window can only ever show our own pages.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const keepInsideApp = (event, url) => {
    if (!url.startsWith(`${APP_ORIGIN}/`)) {
      event.preventDefault();
      if (isSafeExternalUrl(url)) void shell.openExternal(url);
    }
  };
  mainWindow.webContents.on('will-navigate', keepInsideApp);
  mainWindow.webContents.on('will-redirect', keepInsideApp);
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());

  void mainWindow.loadURL(`${APP_ORIGIN}/index.html`);
}

function registerProtocol() {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'app') return new Response('Not found', { status: 404 });
    const file = resolveAppFile(RENDERER_ROOT, url.pathname);
    if (!file) return new Response('Not found', { status: 404 });
    try {
      // fs (not net.fetch) so files inside the packaged app.asar archive are read the same way as loose files.
      if (!(await fs.promises.stat(file)).isFile()) return new Response('Not found', { status: 404 });
      const data = await fs.promises.readFile(file);
      return new Response(data, { status: 200, headers: { 'content-type': mimeFor(file), 'x-content-type-options': 'nosniff' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

let updater = null;

function readUpdatePublicKey() {
  try {
    return fs.readFileSync(path.join(__dirname, 'update-public-key.pem'), 'utf8');
  } catch {
    return null; // this build has no update key: in-app updates stay switched off
  }
}

/** Update servers built into this app (set with: npm run update:server). Always https; nothing else is accepted. */
function readBuiltInServers() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'update-sources.json'), 'utf8'));
    return Array.isArray(raw.servers) ? raw.servers.filter((x) => typeof x === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

// Servers announced later by a signed update manifest. They are only ever written after the signature was verified.
function mirrorsFile() {
  return path.join(app.getPath('userData'), 'update-mirrors.json');
}

function readMirrors() {
  try {
    const raw = JSON.parse(fs.readFileSync(mirrorsFile(), 'utf8'));
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

function writeMirrors(list) {
  try {
    fs.mkdirSync(path.dirname(mirrorsFile()), { recursive: true });
    fs.writeFileSync(mirrorsFile(), JSON.stringify(list.slice(0, 5)), { encoding: 'utf8', mode: 0o600 });
  } catch {
    /* not being able to remember them is fine */
  }
}

function buildUpdater() {
  const guarded = async (url, signal = AbortSignal.timeout(20_000)) => {
    if (!updater || !updater.isAllowed(url)) throw new Error('Address not allowed');
    const response = await net.fetch(url, { method: 'GET', redirect: 'follow', signal });
    if (response.url && !updater.isAllowed(response.url)) throw new Error('Blocked redirect');
    if (response.status === 404) throw Object.assign(new Error('Not found'), { notFound: true });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  };
  return createUpdater({
    publicKeyPem: readUpdatePublicKey(),
    currentVersion: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
    updatesDir: path.join(app.getPath('userData'), 'updates'),
    servers: readBuiltInServers(),
    getMirrors: readMirrors,
    saveMirrors: writeMirrors,
    getBuffer: async (url, maxBytes) => {
      const response = await guarded(url);
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length > maxBytes) throw new Error('Too large');
      return body;
    },
    openStream: async (url) => {
      // 20 seconds to get the answer, then the installer may take as long as it needs: only 30 seconds without any data stops it.
      const controller = new AbortController();
      const answerTimer = setTimeout(() => controller.abort(), 20_000);
      let response;
      try {
        response = await guarded(url, controller.signal);
      } finally {
        clearTimeout(answerTimer);
      }
      const length = Number(response.headers.get('content-length'));
      return { stream: guardStream(response.body, 30_000, () => controller.abort()), length: Number.isFinite(length) && length > 0 ? length : null, finalUrl: response.url || url };
    },
    spawnInstaller: (file, args) => {
      spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    },
    quit: () => {
      quitting = true;
      app.quit();
    },
    onProgress: (percent) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:progress', percent);
    },
  });
}

function registerIpc() {
  const fromApp = (event) => event.senderFrame && event.senderFrame.url.startsWith(`${APP_ORIGIN}/`);

  ipcMain.handle('store:load', async (event) => {
    if (!fromApp(event)) return null;
    let raw;
    try {
      raw = await fs.promises.readFile(dataFile(), 'utf8');
    } catch {
      return null;
    }
    if (!raw.startsWith(ENC_PREFIX)) return raw; // older, unencrypted file: it is encrypted on the next save
    try {
      return safeStorage.decryptString(Buffer.from(raw.slice(ENC_PREFIX.length), 'base64'));
    } catch {
      // The keychain could not open the file. Keep a copy so the next save can never destroy the user's data.
      try {
        await fs.promises.copyFile(dataFile(), `${dataFile()}.unreadable`);
      } catch {
        /* nothing more to do */
      }
      return null;
    }
  });

  ipcMain.handle('store:save', async (event, data) => {
    if (!fromApp(event) || typeof data !== 'string' || data.length > 5_000_000) return;
    const target = dataFile();
    const temp = `${target}.tmp`;
    const payload = encryptionActive() ? ENC_PREFIX + safeStorage.encryptString(data).toString('base64') : data;
    // Write to a temp file, then rename, so a crash can never leave a half-written file.
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(temp, payload, { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(temp, target);
  });

  ipcMain.handle('net:fetch', async (event, url, init) => {
    if (!fromApp(event)) throw new Error('Blocked');
    const problem = validateFetchRequest(url, init);
    if (problem) throw new Error(problem);
    const method = String((init && init.method) || 'GET').toUpperCase();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await net.fetch(String(url), {
        method,
        headers: sanitizeHeaders(init && init.headers),
        ...(method === 'POST' && typeof init.body === 'string' ? { body: init.body } : {}),
        redirect: 'follow',
        signal: controller.signal,
      });
      // Re-check the final address in case a server redirected somewhere local or off the allowed list.
      if (response.url && validateFetchRequest(response.url, {})) throw new Error('Blocked redirect');
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > MAX_BODY_BYTES) throw new Error('Response too large');
      return { status: response.status, body: buffer.toString('utf8') };
    } finally {
      clearTimeout(timer);
    }
  });

  ipcMain.handle('shell:open', async (event, url) => {
    if (fromApp(event) && isSafeExternalUrl(url)) await shell.openExternal(String(url));
  });

  ipcMain.handle('clipboard:copy', (event, text) => {
    if (fromApp(event) && typeof text === 'string' && text.length < 10_000) clipboard.writeText(text);
  });

  ipcMain.handle('app:info', (event) => {
    if (!fromApp(event)) return null;
    return { version: app.getVersion(), platform: process.platform, encrypted: encryptionActive() };
  });

  ipcMain.handle('notify:show', (event, title, body) => {
    if (!fromApp(event) || typeof title !== 'string' || typeof body !== 'string') return false;
    try {
      if (!Notification.isSupported()) return false;
      const n = new Notification({ title: title.slice(0, 120), body: body.slice(0, 300) });
      n.on('click', showWindow);
      n.show();
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('file:save', async (event, name, content) => {
    if (!fromApp(event) || !isSafeSaveName(name) || typeof content !== 'string' || content.length > 5_000_000) return false;
    const ext = name.endsWith('.json') ? 'json' : 'csv';
    const options = { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] };
    const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return false;
    await fs.promises.writeFile(result.filePath, content, { encoding: 'utf8', mode: 0o600 });
    return true;
  });

  ipcMain.handle('update:check', async (event) => {
    if (!fromApp(event)) return { status: 'error', reason: 'denied' };
    try {
      return await updater.check();
    } catch {
      return { status: 'error', reason: 'network' };
    }
  });

  ipcMain.handle('update:install', async (event) => {
    if (!fromApp(event)) return { ok: false, reason: 'denied' };
    try {
      return await updater.install();
    } catch {
      return { ok: false, reason: 'download' };
    }
  });

  ipcMain.handle('app:setPrefs', async (event, next) => {
    if (!fromApp(event) || !next || typeof next !== 'object') return;
    prefs = { background: next.background === true, launchAtLogin: next.launchAtLogin === true };
    updateTray();
    applyLoginItem();
    try {
      await fs.promises.mkdir(path.dirname(prefsFile()), { recursive: true });
      await fs.promises.writeFile(prefsFile(), JSON.stringify(prefs), { encoding: 'utf8', mode: 0o600 });
    } catch {
      /* the choice still applies for this session */
    }
  });
}

// Whatever opens (a window, a frame, a webview), it can never be anything but our own page.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
});

app.on('second-instance', () => {
  if (mainWindow) showWindow();
});

app.on('before-quit', () => {
  quitting = true;
});

app.whenReady().then(() => {
  if (!gotLock) return;
  // Deny every permission request (camera, microphone, notifications, ...). The app needs none.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  if (typeof session.defaultSession.setDevicePermissionHandler === 'function') session.defaultSession.setDevicePermissionHandler(() => false);

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        { role: 'windowMenu' },
      ]),
    );
  } else {
    Menu.setApplicationMenu(null);
  }

  // Windows shows notifications only for apps with a known identity; it must equal "appId" in package.json (a test checks this).
  if (typeof app.setAppUserModelId === 'function') app.setAppUserModelId('io.github.ahoracapzy.holdsight');
  loadPrefs();
  updater = buildUpdater();
  updater.cleanup();
  registerProtocol();
  registerIpc();
  updateTray();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !(prefs.background && tray)) app.quit();
});
