'use strict';

// In-app updates.
//
// How trust works (so a hacked GitHub account or a network attacker cannot push a bad update):
//   1. The owner signs a small manifest (update.json) with an Ed25519 key that never leaves his computer.
//      The matching PUBLIC key is built into the app (electron/update-public-key.pem).
//   2. The app only believes a manifest whose signature verifies with that public key.
//   3. The manifest lists the installer's SHA-256. The download is refused unless it matches exactly.
//   4. Only then is the installer started (Windows installer, silently) and the app closes itself.
// Without a public key in the build, updates are simply switched off ("disabled"): nothing is ever trusted blindly.
//
// Where updates come from: the owner's own update servers (electron/update-sources.json), servers the signed manifest
// announces later ("mirrors"), and GitHub releases as the last resort. All of them serve the SAME two signed files, so it
// does not matter which one answers; the highest signed version wins. Losing GitHub, or one server, never stops updates.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const REPO = 'ahoracapzy/holdsight';
const GITHUB_BASE = `https://github.com/${REPO}/releases/latest/download/`;
const MAX_MIRRORS = 5;
const MAX_URLS = 6;
const MANIFEST_URL = `${GITHUB_BASE}update.json`;
const SIGNATURE_URL = `${GITHUB_BASE}update.json.sig`;

const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_SIGNATURE_BYTES = 1024;
const MAX_INSTALLER_BYTES = 400 * 1024 * 1024;

// GitHub serves release files through these hosts after a redirect.
const DOWNLOAD_HOSTS = new Set(['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'github-releases.githubusercontent.com']);
const ASSET_URL = new RegExp(`^https://github\\.com/${REPO.replace('/', '\\/')}/releases/download/v(\\d{1,6}\\.\\d{1,6}\\.\\d{1,6})/([A-Za-z0-9][A-Za-z0-9._-]{0,120})$`);
const PAGE_URL = new RegExp(`^https://github\\.com/${REPO.replace('/', '\\/')}/releases(/tag/v\\d{1,6}\\.\\d{1,6}\\.\\d{1,6})?$`);

function parseVersion(text) {
  const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(String(text).trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function isNewer(latest, current) {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** A clean https base address for an update server, always ending in "/", or null. */
function normalizeBase(text) {
  try {
    const u = new URL(String(text));
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return null;
    if (!/^[A-Za-z0-9._~/-]*$/.test(u.pathname) || u.pathname.includes('//') || u.pathname.includes('/.')) return null;
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(u.host)) return null;
    return `https://${u.host}${u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`}`;
  } catch {
    return null;
  }
}

/** Only addresses of ours may be requested: GitHub's download hosts, or the update servers we know, always over https. */
function isAllowedUpdateUrl(url, extraHosts = []) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    if (!u.port && DOWNLOAD_HOSTS.has(u.hostname)) return true;
    return new Set(extraHosts).has(u.host);
  } catch {
    return false;
  }
}

/** {version, file} when `url` is a valid installer address for `version`: our GitHub release, or a known server. */
function matchAssetUrl(url, version, hosts) {
  if (typeof url !== 'string') return null;
  const gh = ASSET_URL.exec(url);
  if (gh) return gh[1] === version ? { file: gh[2] } : null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !hosts.has(u.host)) return null;
    const m = new RegExp(`^/(?:[A-Za-z0-9._~-]+/)*v${version.replace(/\./g, '\\.')}/([A-Za-z0-9][A-Za-z0-9._-]{0,120})$`).exec(u.pathname);
    return m ? { file: m[1] } : null;
  } catch {
    return null;
  }
}

function toPublicKey(pem) {
  try {
    const key = crypto.createPublicKey(String(pem));
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

/** True when `signature` (base64) is a valid Ed25519 signature of `bytes` made by the owner's key. */
function verifySignature(bytes, signatureBase64, publicKey) {
  try {
    const sig = Buffer.from(String(signatureBase64).trim(), 'base64');
    if (sig.length !== 64) return false;
    return crypto.verify(null, bytes, publicKey, sig);
  } catch {
    return false;
  }
}

/** Parse and sanity-check a manifest that already passed signature verification. `knownHosts` = hosts of our update servers. */
function parseManifest(bytes, knownHosts = []) {
  let m;
  try {
    m = JSON.parse(bytes.toString('utf8'));
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object' || !parseVersion(m.version) || typeof m.assets !== 'object' || m.assets === null) return null;
  const version = parseVersion(m.version).join('.');
  const grace = Number.isFinite(m.graceDays) ? Math.min(60, Math.max(0, Math.round(m.graceDays))) : 10;
  // Servers the owner announces inside the signed manifest. null = the manifest says nothing about them.
  const mirrors = Array.isArray(m.mirrors) ? [...new Set(m.mirrors.map(normalizeBase).filter(Boolean))].slice(0, MAX_MIRRORS) : null;
  const hosts = new Set([...knownHosts, ...(mirrors ?? []).map((b) => new URL(b).host)]);
  const assets = {};
  for (const [key, a] of Object.entries(m.assets)) {
    if (!/^(win32|darwin|linux)-(x64|arm64)$/.test(key) || !a || typeof a !== 'object') continue;
    if (typeof a.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(a.sha256)) continue;
    const candidates = [...(Array.isArray(a.urls) ? a.urls : []), ...(typeof a.url === 'string' ? [a.url] : [])];
    const urls = [];
    let file = null;
    for (const u of candidates) {
      const hit = matchAssetUrl(u, version, hosts);
      if (!hit || urls.includes(u)) continue; // the file must belong to this very version
      if (file === null) file = hit.file;
      else if (file !== hit.file) continue; // every address must name the same file
      urls.push(u);
      if (urls.length >= MAX_URLS) break;
    }
    if (urls.length === 0) continue;
    assets[key] = { url: urls[0], urls, sha256: a.sha256, size: Number.isFinite(a.size) && a.size > 0 ? Math.round(a.size) : null, file };
  }
  let page = `https://github.com/${REPO}/releases/latest`;
  if (typeof m.page === 'string') {
    if (PAGE_URL.test(m.page)) page = m.page;
    else if (isAllowedUpdateUrl(m.page, [...hosts]) && !m.page.includes('?') && !m.page.includes('#')) page = m.page;
  }
  return { version, graceDays: grace, notes: typeof m.notes === 'string' ? m.notes.slice(0, 1500) : '', page, mirrors, assets };
}

/**
 * Creates the updater. Everything that touches the outside world is passed in, so tests can replace it:
 *   getBuffer(url, maxBytes)          -> Promise<Buffer>   (small files: manifest, signature)
 *   openStream(url)                   -> Promise<{ stream: AsyncIterable<Uint8Array>, length: number|null, finalUrl: string }>
 *   spawnInstaller(file, args)        -> void              (starts the installer detached)
 *   quit()                            -> void
 */
/**
 * Wraps a download body so that it only fails when NO data arrives for `stallMs`.
 * A slow but steady download of a big installer may take as long as it needs; only a frozen connection is stopped.
 * (A fixed time limit for the whole transfer broke every installer download that took longer than that limit.)
 */
async function* guardStream(body, stallMs, onStall) {
  const reader = body.getReader();
  try {
    for (;;) {
      let timer;
      const stalled = new Promise((_, reject) => {
        timer = setTimeout(() => {
          try {
            onStall();
          } catch {
            /* nothing more to do */
          }
          reject(new Error('Download stalled'));
        }, stallMs);
      });
      let step;
      try {
        step = await Promise.race([reader.read(), stalled]);
      } finally {
        clearTimeout(timer);
      }
      if (step.done) return;
      yield step.value;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
  }
}

function createUpdater(deps) {
  const { publicKeyPem, currentVersion, platform, arch, updatesDir, getBuffer, openStream, spawnInstaller, quit, isPortable = false, onProgress = () => {}, delay = (ms) => new Promise((r) => setTimeout(r, ms)), servers = [], getMirrors = () => [], saveMirrors = () => {} } = deps;
  const publicKey = publicKeyPem ? toPublicKey(publicKeyPem) : null;
  const assetKey = `${platform}-${arch}`;
  let latest = null;
  let installing = false;

  const builtIn = [...new Set(servers.map(normalizeBase).filter(Boolean))];
  const stored = () => {
    try {
      return [...new Set(getMirrors().map(normalizeBase).filter(Boolean))].filter((b) => !builtIn.includes(b)).slice(0, MAX_MIRRORS);
    } catch {
      return [];
    }
  };
  const hostOf = (base) => new URL(base).host;
  /** Every update server we know of, in the order they are asked. GitHub is always the last resort. */
  const sources = () => [...new Set([...builtIn, ...stored(), GITHUB_BASE])];
  const knownHosts = () => [...builtIn, ...stored()].map(hostOf);
  const allowedNow = (url) => isAllowedUpdateUrl(url, [...knownHosts(), ...(latest ? (latest.mirrors ?? []).map(hostOf) : [])]);

  // Silent, self-restarting installs are only built for the Windows installer (not the portable file, not macOS / Linux).
  const canAutoInstall = (manifest) => platform === 'win32' && !isPortable && Boolean(manifest.assets[assetKey]);

  /** Ask one server for the two signed files. */
  async function fetchSource(base) {
    let manifestBytes;
    let signature;
    try {
      [manifestBytes, signature] = await Promise.all([getBuffer(`${base}update.json`, MAX_MANIFEST_BYTES), getBuffer(`${base}update.json.sig`, MAX_SIGNATURE_BYTES)]);
    } catch (err) {
      // "no manifest published" is a normal answer (no update); everything else is a connection problem
      return { kind: err && err.notFound ? 'none' : 'network' };
    }
    if (!verifySignature(manifestBytes, signature.toString('utf8'), publicKey)) return { kind: 'signature' };
    const manifest = parseManifest(manifestBytes, knownHosts());
    return manifest ? { kind: 'ok', manifest } : { kind: 'manifest' };
  }

  async function check() {
    if (!publicKey) return { status: 'disabled' };
    const results = await Promise.all(sources().map((b) => fetchSource(b).catch(() => ({ kind: 'network' }))));
    const valid = results.filter((r) => r.kind === 'ok').map((r) => r.manifest);
    if (valid.length === 0) {
      if (results.some((r) => r.kind === 'signature')) return { status: 'error', reason: 'signature' };
      if (results.every((r) => r.kind === 'none')) return { status: 'none' };
      if (results.some((r) => r.kind === 'network')) return { status: 'error', reason: 'network' };
      return { status: 'error', reason: 'manifest' };
    }
    // The highest signed version wins; the same installer offered by several servers becomes a list of addresses to try.
    valid.sort((a, b) => (isNewer(a.version, b.version) ? -1 : isNewer(b.version, a.version) ? 1 : 0));
    const best = { ...valid[0], assets: {} };
    for (const [key, asset] of Object.entries(valid[0].assets)) best.assets[key] = { ...asset, urls: [...asset.urls] };
    for (const other of valid.slice(1)) {
      if (other.version !== best.version) continue;
      for (const [key, asset] of Object.entries(other.assets)) {
        const mine = best.assets[key];
        if (!mine || mine.sha256 !== asset.sha256 || mine.file !== asset.file) continue;
        for (const u of asset.urls) if (!mine.urls.includes(u) && mine.urls.length < MAX_URLS) mine.urls.push(u);
      }
    }
    // Remember servers the owner announced (only from a signed manifest that is not older than this app).
    if (best.mirrors && !isNewer(currentVersion, best.version)) {
      try {
        saveMirrors(best.mirrors.filter((b) => !builtIn.includes(b)));
      } catch {
        /* not being able to remember them is fine */
      }
    }
    if (!isNewer(best.version, currentVersion)) {
      latest = null;
      return { status: 'none' };
    }
    latest = best;
    return { status: 'available', version: best.version, notes: best.notes, graceDays: best.graceDays, page: best.page, canAutoInstall: canAutoInstall(best) };
  }

  /** Download one address into `partial`. Returns null on success, or the reason it failed. */
  async function download(url, asset, partial, cap) {
    let hash;
    let received = 0;
    try {
      const { stream, length, finalUrl } = await openStream(url);
      if (!allowedNow(finalUrl)) return 'download';
      if (length !== null && length > cap) return 'download';
      hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(partial, { mode: 0o600 });
      try {
        for await (const chunk of stream) {
          received += chunk.length;
          if (received > cap) throw new Error('too large');
          hash.update(chunk);
          if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
          onProgress(Math.min(99, Math.round((received / (length ?? asset.size ?? received * 2)) * 100)));
        }
      } finally {
        await new Promise((resolve) => out.end(resolve));
      }
    } catch {
      fs.rmSync(partial, { force: true });
      return 'download';
    }
    const actual = hash.digest('hex');
    const same = actual.length === asset.sha256.length && crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(asset.sha256));
    if (!same || (asset.size && received !== asset.size)) {
      fs.rmSync(partial, { force: true });
      return 'integrity';
    }
    return null;
  }

  /** Download, verify and start the installer. Resolves {ok:true} just before the app quits. */
  async function install() {
    if (installing) return { ok: false, reason: 'busy' };
    installing = true;
    try {
      if (!latest) {
        const res = await check();
        if (res.status !== 'available') return { ok: false, reason: res.status === 'none' || res.status === 'disabled' ? res.status : (res.reason ?? 'network') };
      }
      const manifest = latest;
      const asset = manifest.assets[assetKey];
      if (!canAutoInstall(manifest) || !asset) return { ok: false, reason: 'unsupported' };

      fs.mkdirSync(updatesDir, { recursive: true });
      const target = path.join(updatesDir, asset.file);
      const partial = `${target}.part`;
      const cap = Math.min(MAX_INSTALLER_BYTES, asset.size ? asset.size + 1024 : MAX_INSTALLER_BYTES);

      // Try every address for this very file (our own server first, GitHub last) until one delivers the exact signed bytes.
      let failure = 'download';
      let done = false;
      for (const url of asset.urls) {
        const reason = await download(url, asset, partial, cap);
        if (reason === null) {
          done = true;
          break;
        }
        failure = reason;
      }
      if (!done) return { ok: false, reason: failure };
      fs.renameSync(partial, target);
      onProgress(100);

      try {
        // /S = silent. --updated tells the installer this is an update, --force-run starts the app again afterwards.
        spawnInstaller(target, ['/S', '--updated', '--force-run']);
      } catch {
        return { ok: false, reason: 'launch' };
      }
      // give the UI a moment to say "restarting", then close so the installer can replace the files
      void delay(1200).then(() => quit());
      return { ok: true };
    } finally {
      installing = false;
    }
  }

  /** Remove installers left behind by earlier updates. */
  function cleanup() {
    try {
      for (const f of fs.readdirSync(updatesDir)) fs.rmSync(path.join(updatesDir, f), { force: true });
    } catch {
      /* nothing to clean */
    }
  }

  return { check, install, cleanup, enabled: Boolean(publicKey), isAllowed: allowedNow, sources };
}

module.exports = { guardStream, GITHUB_BASE, MAX_MIRRORS, normalizeBase, MANIFEST_URL, SIGNATURE_URL, MAX_MANIFEST_BYTES, MAX_INSTALLER_BYTES, ASSET_URL, DOWNLOAD_HOSTS, createUpdater, isAllowedUpdateUrl, isNewer, parseManifest, parseVersion, toPublicKey, verifySignature };
