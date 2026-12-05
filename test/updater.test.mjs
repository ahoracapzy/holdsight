import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { before, describe, it } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { MANIFEST_URL, SIGNATURE_URL, createUpdater, isAllowedUpdateUrl, isNewer, parseManifest } = require('../electron/updater.cjs');
// fileURLToPath, not .pathname: on Windows .pathname gives "/C:/..." and breaks every path
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hs-upd-'));
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
const other = generateKeyPairSync('ed25519');

const INSTALLER = Buffer.from('pretend this is a setup program '.repeat(500));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const url = (v, f) => `https://github.com/ahoracapzy/holdsight/releases/download/v${v}/${f}`;

function manifestFor(version, over = {}) {
  return {
    version,
    graceDays: 10,
    notes: 'Better things',
    page: `https://github.com/ahoracapzy/holdsight/releases/tag/v${version}`,
    assets: { 'win32-x64': { url: url(version, `Holdsight-Setup-${version}-x64.exe`), sha256: sha(INSTALLER), size: INSTALLER.length } },
    ...over,
  };
}
const signed = (m, key = privateKey) => {
  const bytes = Buffer.from(JSON.stringify(m));
  return { bytes, sig: Buffer.from(sign(null, bytes, key).toString('base64')) };
};

/** A fake outside world. */
function world({ manifest = manifestFor('1.2.0'), key = privateKey, installer = INSTALLER, notFound = false, offline = false, finalUrl, chunkSize = 4096, failMidway = false } = {}) {
  const { bytes, sig } = signed(manifest, key);
  const log = { spawned: [], quit: 0, progress: [], requested: [] };
  const deps = {
    publicKeyPem: publicPem,
    currentVersion: '1.1.0',
    platform: 'win32',
    arch: 'x64',
    updatesDir: path.join(tmp(), 'updates'),
    delay: async () => {},
    getBuffer: async (u) => {
      log.requested.push(u);
      if (offline) throw new Error('offline');
      if (notFound) throw Object.assign(new Error('nf'), { notFound: true });
      return u === MANIFEST_URL ? bytes : sig;
    },
    openStream: async (u) => {
      log.requested.push(u);
      async function* chunks() {
        for (let i = 0; i < installer.length; i += chunkSize) {
          if (failMidway && i > 0) throw new Error('connection lost');
          yield installer.subarray(i, i + chunkSize);
        }
      }
      return { stream: chunks(), length: installer.length, finalUrl: finalUrl ?? u };
    },
    spawnInstaller: (file, args) => log.spawned.push({ file, args }),
    quit: () => log.quit++,
    onProgress: (p) => log.progress.push(p),
  };
  return { deps, log, updater: createUpdater(deps) };
}

describe('updater: deciding whether to trust an update', () => {
  it('is switched off without a public key (nothing is trusted blindly)', async () => {
    const w = world();
    const off = createUpdater({ ...w.deps, publicKeyPem: null });
    assert.deepEqual(await off.check(), { status: 'disabled' });
    assert.equal(off.enabled, false);
    assert.deepEqual(await createUpdater({ ...w.deps, publicKeyPem: 'not a key' }).check(), { status: 'disabled' });
    // an RSA key is not accepted either: only Ed25519
    const rsa = require('node:crypto').generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' });
    assert.deepEqual(await createUpdater({ ...w.deps, publicKeyPem: rsa }).check(), { status: 'disabled' });
  });

  it('accepts a correctly signed newer version', async () => {
    const w = world();
    const res = await w.updater.check();
    assert.deepEqual(res, { status: 'available', version: '1.2.0', notes: 'Better things', graceDays: 10, page: 'https://github.com/ahoracapzy/holdsight/releases/tag/v1.2.0', canAutoInstall: true });
    assert.deepEqual(w.log.requested.sort(), [MANIFEST_URL, SIGNATURE_URL].sort());
  });

  it('rejects a manifest signed with anybody else\'s key', async () => {
    const w = world({ key: other.privateKey });
    assert.deepEqual(await w.updater.check(), { status: 'error', reason: 'signature' });
  });

  it('rejects a manifest that was changed after signing', async () => {
    const m = manifestFor('1.2.0');
    const { bytes, sig } = signed(m);
    const tampered = Buffer.from(bytes.toString().replace('1.2.0', '9.9.9'));
    const w = world();
    w.deps.getBuffer = async (u) => (u === MANIFEST_URL ? tampered : sig);
    assert.deepEqual(await createUpdater(w.deps).check(), { status: 'error', reason: 'signature' });
  });

  it('rejects garbage signatures without crashing', async () => {
    for (const bad of ['', 'not base64 !!!', 'AAAA', Buffer.alloc(64).toString('base64')]) {
      const w = world();
      const { bytes } = signed(manifestFor('1.2.0'));
      w.deps.getBuffer = async (u) => (u === MANIFEST_URL ? bytes : Buffer.from(bad));
      assert.deepEqual(await createUpdater(w.deps).check(), { status: 'error', reason: 'signature' }, bad);
    }
  });

  it('ignores the same or an older version (replaying an old signed manifest does nothing)', async () => {
    assert.deepEqual(await world({ manifest: manifestFor('1.1.0') }).updater.check(), { status: 'none' });
    assert.deepEqual(await world({ manifest: manifestFor('1.0.9') }).updater.check(), { status: 'none' });
    assert.equal(isNewer('1.10.0', '1.9.0'), true);
    assert.equal(isNewer('2.0.0', '1.99.99'), true);
    assert.equal(isNewer('1.1.0', '1.1.0'), false);
  });

  it('treats a missing manifest as "no update" and a dead connection as an error', async () => {
    assert.deepEqual(await world({ notFound: true }).updater.check(), { status: 'none' });
    assert.deepEqual(await world({ offline: true }).updater.check(), { status: 'error', reason: 'network' });
  });

  it('rejects manifests that are not valid', () => {
    for (const bad of ['', 'nope', '[]', '{}', '{"version":"x","assets":{}}', '{"version":"1.2.0"}']) assert.equal(parseManifest(Buffer.from(bad)), null, bad);
  });

  it('keeps only assets that belong to this version, on our own release URL, with a real hash', () => {
    const v = '1.2.0';
    const good = { url: url(v, 'Holdsight-Setup-1.2.0-x64.exe'), sha256: sha(INSTALLER) };
    const m = parseManifest(Buffer.from(JSON.stringify({
      version: v,
      assets: {
        'win32-x64': good,
        'win32-arm64': { ...good, url: url('1.1.0', 'Holdsight-Setup-1.1.0-arm64.exe') }, // other version
        'linux-x64': { ...good, url: 'https://evil.example/Holdsight.exe' }, // other host
        'darwin-x64': { ...good, sha256: 'abc' }, // not a hash
        'win32-ia32': good, // unknown platform
        'darwin-arm64': { ...good, url: 'https://github.com/someone-else/repo/releases/download/v1.2.0/a.exe' },
        'linux-arm64': { ...good, url: `${good.url}?token=1` },
      },
    })));
    assert.deepEqual(Object.keys(m.assets), ['win32-x64']);
  });

  it('clamps the grace period, defaults to 10 days, and only accepts our release page', () => {
    const mk = (extra) => parseManifest(Buffer.from(JSON.stringify({ version: '1.2.0', assets: {}, ...extra })));
    assert.equal(mk({}).graceDays, 10);
    assert.equal(mk({ graceDays: 3 }).graceDays, 3);
    assert.equal(mk({ graceDays: 0 }).graceDays, 0);
    assert.equal(mk({ graceDays: 9999 }).graceDays, 60);
    assert.equal(mk({ graceDays: -4 }).graceDays, 0);
    assert.equal(mk({ graceDays: 'x' }).graceDays, 10);
    assert.equal(mk({ page: 'https://evil.example/' }).page, 'https://github.com/ahoracapzy/holdsight/releases/latest');
    assert.equal(mk({ page: 'https://github.com/ahoracapzy/holdsight/releases/tag/v1.2.0' }).page, 'https://github.com/ahoracapzy/holdsight/releases/tag/v1.2.0');
    assert.equal(mk({ notes: 'x'.repeat(5000) }).notes.length, 1500);
  });

  it('only talks to GitHub download hosts over https', () => {
    for (const ok of [MANIFEST_URL, 'https://objects.githubusercontent.com/x', 'https://release-assets.githubusercontent.com/x']) assert.equal(isAllowedUpdateUrl(ok), true, ok);
    for (const bad of ['http://github.com/x', 'https://github.com.evil.io/x', 'https://evil.example/', 'https://user:pw@github.com/x', 'https://github.com:8443/x', 'file:///c:/x', 'nope', 'https://raw.githubusercontent.com/x']) assert.equal(isAllowedUpdateUrl(bad), false, bad);
  });

  it('cannot install automatically on macOS, Linux or the portable build', async () => {
    const w = world();
    assert.equal((await createUpdater({ ...w.deps, platform: 'darwin' }).check()).canAutoInstall, false);
    assert.equal((await createUpdater({ ...w.deps, isPortable: true }).check()).canAutoInstall, false);
    assert.equal((await createUpdater({ ...w.deps, arch: 'ia32' }).check()).canAutoInstall, false);
    const res = await createUpdater({ ...w.deps, platform: 'linux' }).install();
    assert.deepEqual(res, { ok: false, reason: 'unsupported' });
    assert.equal(w.log.spawned.length, 0);
  });
});

describe('updater: downloading and installing', () => {
  it('downloads, verifies, starts the installer silently and closes the app', async () => {
    const w = world();
    assert.equal((await w.updater.check()).status, 'available');
    const res = await w.updater.install();
    assert.deepEqual(res, { ok: true });
    const file = path.join(w.deps.updatesDir, 'Holdsight-Setup-1.2.0-x64.exe');
    assert.deepEqual(w.log.spawned, [{ file, args: ['/S', '--updated', '--force-run'] }]);
    assert.ok(fs.readFileSync(file).equals(INSTALLER), 'exactly the signed file was saved');
    assert.equal(fs.existsSync(`${file}.part`), false);
    await new Promise((r) => setImmediate(r));
    assert.equal(w.log.quit, 1, 'the app closes itself so the installer can replace the files');
    assert.equal(w.log.progress.at(-1), 100);
    assert.ok(w.log.progress.every((p, i, a) => i === 0 || p >= a[i - 1]), 'progress never goes backwards');
    assert.ok(w.log.progress.every((p) => p >= 0 && p <= 100));
  });

  it('checks by itself when install is pressed first', async () => {
    const w = world();
    assert.deepEqual(await w.updater.install(), { ok: true });
  });

  it('refuses a file whose hash does not match the signed manifest, and never runs it', async () => {
    const evil = Buffer.from(INSTALLER);
    evil[10] ^= 0xff;
    const w = world({ installer: evil });
    await w.updater.check();
    assert.deepEqual(await w.updater.install(), { ok: false, reason: 'integrity' });
    assert.equal(w.log.spawned.length, 0);
    assert.equal(w.log.quit, 0);
    assert.deepEqual(fs.readdirSync(w.deps.updatesDir), [], 'nothing is left behind');
  });

  it('refuses a download of the wrong size', async () => {
    const m = manifestFor('1.2.0');
    m.assets['win32-x64'].size = INSTALLER.length - 5;
    m.assets['win32-x64'].sha256 = sha(INSTALLER);
    const w = world({ manifest: m });
    const res = await w.updater.install();
    assert.equal(res.ok, false);
    assert.equal(w.log.spawned.length, 0);
  });

  it('stops a download that is bigger than announced', async () => {
    const big = Buffer.concat([INSTALLER, Buffer.alloc(200_000, 1)]);
    const w = world({ installer: big });
    const res = await w.updater.install();
    assert.deepEqual(res, { ok: false, reason: 'download' });
    assert.equal(w.log.spawned.length, 0);
    assert.deepEqual(fs.readdirSync(w.deps.updatesDir), []);
  });

  it('refuses a redirect to a server that is not GitHub', async () => {
    const w = world({ finalUrl: 'https://evil.example/Holdsight.exe' });
    assert.deepEqual(await w.updater.install(), { ok: false, reason: 'download' });
    assert.equal(w.log.spawned.length, 0);
  });

  it('cleans up when the connection drops half-way', async () => {
    const w = world({ failMidway: true, chunkSize: 1000 });
    assert.deepEqual(await w.updater.install(), { ok: false, reason: 'download' });
    assert.equal(w.log.spawned.length, 0);
    assert.deepEqual(fs.readdirSync(w.deps.updatesDir), []);
  });

  it('reports a failed launch and does not close the app', async () => {
    const w = world();
    w.deps.spawnInstaller = () => {
      throw new Error('blocked by antivirus');
    };
    const res = await createUpdater(w.deps).install();
    assert.deepEqual(res, { ok: false, reason: 'launch' });
    await new Promise((r) => setImmediate(r));
    assert.equal(w.log.quit, 0);
  });

  it('refuses to install when the manifest is bad or the network is down', async () => {
    assert.deepEqual(await world({ key: other.privateKey }).updater.install(), { ok: false, reason: 'signature' });
    assert.deepEqual(await world({ offline: true }).updater.install(), { ok: false, reason: 'network' });
    assert.deepEqual(await world({ manifest: manifestFor('1.1.0') }).updater.install(), { ok: false, reason: 'none' });
  });

  it('does not start two installs at once', async () => {
    const w = world({ chunkSize: 100 });
    await w.updater.check();
    const [a, b] = await Promise.all([w.updater.install(), w.updater.install()]);
    assert.equal([a, b].filter((r) => r.ok).length, 1);
    assert.equal(w.log.spawned.length, 1);
  });

  it('removes leftovers of earlier updates', async () => {
    const w = world();
    fs.mkdirSync(w.deps.updatesDir, { recursive: true });
    fs.writeFileSync(path.join(w.deps.updatesDir, 'old.exe'), 'x');
    fs.writeFileSync(path.join(w.deps.updatesDir, 'old.exe.part'), 'x');
    w.updater.cleanup();
    assert.deepEqual(fs.readdirSync(w.deps.updatesDir), []);
    createUpdater({ ...w.deps, updatesDir: path.join(tmp(), 'missing') }).cleanup(); // must not throw
  });
});

describe('update scripts (what the owner runs)', () => {
  const run = (script, args) => spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { encoding: 'utf8' });
  let dir;
  let priv;
  let pub;
  before(() => {
    dir = tmp();
    priv = path.join(dir, 'secret', 'private.pem');
    pub = path.join(dir, 'public.pem');
  });

  it('creates a key pair, keeps the private key out of the project and never overwrites it', () => {
    const r = run('update-keys.mjs', ['--private-out', priv, '--public-out', pub]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(priv, 'utf8'), /BEGIN PRIVATE KEY/);
    assert.match(fs.readFileSync(pub, 'utf8'), /BEGIN PUBLIC KEY/);
    assert.ok(!fs.readFileSync(pub, 'utf8').includes('PRIVATE'));
    const again = run('update-keys.mjs', ['--private-out', priv, '--public-out', path.join(dir, 'other.pem')]);
    assert.notEqual(again.status, 0, 'refuses to replace an existing private key');
    assert.match(again.stderr, /already exists/);
    assert.equal(fs.existsSync(path.join(dir, 'other.pem')), false);
  });

  it('signs a manifest that the app accepts, with the right hashes and URLs', async () => {
    const rel = path.join(dir, 'release');
    fs.mkdirSync(rel);
    fs.writeFileSync(path.join(rel, 'Holdsight-Setup-1.2.0-x64.exe'), INSTALLER);
    fs.writeFileSync(path.join(rel, 'Holdsight-Setup-1.2.0-arm64.exe'), Buffer.from('arm'));
    fs.writeFileSync(path.join(rel, 'Holdsight-Portable-1.2.0-x64.exe'), 'portable');
    fs.writeFileSync(path.join(rel, 'Holdsight-Setup-1.1.0-x64.exe'), 'old');
    const r = run('sign-release.mjs', ['--version', '1.2.0', '--notes', 'Hello', '--grace', '7', '--dir', rel, '--key', priv]);
    assert.equal(r.status, 0, r.stderr);
    const bytes = fs.readFileSync(path.join(rel, 'update.json'));
    const sig = fs.readFileSync(path.join(rel, 'update.json.sig'));
    const m = JSON.parse(bytes);
    assert.equal(m.version, '1.2.0');
    assert.equal(m.graceDays, 7);
    assert.deepEqual(Object.keys(m.assets).sort(), ['win32-arm64', 'win32-x64']);
    assert.equal(m.assets['win32-x64'].sha256, sha(INSTALLER));
    assert.equal(m.assets['win32-x64'].size, INSTALLER.length);

    // the app, holding only the PUBLIC key, accepts it
    const updater = createUpdater({
      publicKeyPem: fs.readFileSync(pub, 'utf8'), currentVersion: '1.1.0', platform: 'win32', arch: 'x64', updatesDir: path.join(dir, 'u'),
      getBuffer: async (u) => (u === MANIFEST_URL ? bytes : sig), openStream: async () => { throw new Error('unused'); }, spawnInstaller() {}, quit() {},
    });
    const res = await updater.check();
    assert.equal(res.status, 'available');
    assert.equal(res.graceDays, 7);
    assert.equal(res.notes, 'Hello');
    assert.equal(res.canAutoInstall, true);

    // and a changed manifest is not accepted
    const tampered = Buffer.from(bytes.toString().replace('"graceDays": 7', '"graceDays": 0'));
    const bad = createUpdater({ publicKeyPem: fs.readFileSync(pub, 'utf8'), currentVersion: '1.1.0', platform: 'win32', arch: 'x64', updatesDir: path.join(dir, 'u'), getBuffer: async (u) => (u === MANIFEST_URL ? tampered : sig), openStream: async () => { throw new Error('x'); }, spawnInstaller() {}, quit() {} });
    assert.deepEqual(await bad.check(), { status: 'error', reason: 'signature' });
  });

  it('explains itself instead of producing nonsense', () => {
    assert.notEqual(run('sign-release.mjs', ['--version', 'banana', '--key', priv]).status, 0);
    assert.notEqual(run('sign-release.mjs', ['--version', '1.2.0', '--grace', '-1', '--key', priv]).status, 0);
    assert.notEqual(run('sign-release.mjs', ['--version', '1.2.0', '--grace', '99', '--key', priv]).status, 0);
    assert.match(run('sign-release.mjs', ['--version', '1.2.0', '--key', path.join(dir, 'nope.pem'), '--dir', dir]).stderr, /Private key not found/);
    const empty = path.join(dir, 'empty');
    fs.mkdirSync(empty);
    assert.match(run('sign-release.mjs', ['--version', '3.0.0', '--key', priv, '--dir', empty]).stderr, /No installer named/);
    assert.equal(fs.existsSync(path.join(empty, 'update.json')), false);
  });
});

describe('big downloads (1.3.1)', () => {
  const { guardStream } = require('../electron/updater.cjs');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const bodyOf = (chunks, delayMs) => {
    let i = 0;
    return new ReadableStream({
      async pull(controller) {
        await sleep(delayMs(i));
        if (i >= chunks.length) controller.close();
        else controller.enqueue(chunks[i++]);
      },
    });
  };

  it('lets a slow but steady download take longer than the stall limit in total', async () => {
    const chunks = Array.from({ length: 10 }, (_, i) => new Uint8Array([i]));
    let stalled = false;
    const got = [];
    // 10 chunks x 40 ms = 400 ms in total, far more than the 120 ms stall limit, but never 120 ms without data
    for await (const c of guardStream(bodyOf(chunks, () => 40), 120, () => (stalled = true))) got.push(c[0]);
    assert.deepEqual(got, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.equal(stalled, false);
  });

  it('stops a connection that stops sending data', async () => {
    const chunks = [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])];
    let stalled = false;
    await assert.rejects(async () => {
      for await (const c of guardStream(bodyOf(chunks, (i) => (i === 1 ? 400 : 5)), 100, () => (stalled = true))) void c;
    }, /stalled/);
    assert.equal(stalled, true);
  });
});
