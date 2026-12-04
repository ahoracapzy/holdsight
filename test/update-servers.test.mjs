import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { GITHUB_BASE, createUpdater, isAllowedUpdateUrl, normalizeBase, parseManifest } = require('../electron/updater.cjs');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const VPS = 'https://updates.example.com/holdsight/';
const VPS2 = 'https://backup.example.org/hs/';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const other = generateKeyPairSync('ed25519');
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
const INSTALLER = Buffer.from('installer bytes '.repeat(300));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const file = (v) => `Holdsight-Setup-${v}-x64.exe`;
const ghUrl = (v) => `https://github.com/ahoracapzy/holdsight/releases/download/v${v}/${file(v)}`;

function manifest(v, over = {}) {
  return { version: v, graceDays: 10, notes: 'n', assets: { 'win32-x64': { urls: [`${VPS}v${v}/${file(v)}`, ghUrl(v)], sha256: sha(INSTALLER), size: INSTALLER.length } }, ...over };
}
const signedPair = (m, key = privateKey) => {
  const bytes = Buffer.from(JSON.stringify(m));
  return { bytes, sig: Buffer.from(sign(null, bytes, key).toString('base64')) };
};

/** sources: { [base]: { manifest, key?, error? ('offline' | 'notfound') } }  bad: set of installer URLs that fail or deliver wrong bytes */
function world({ sources, servers = [VPS], bad = {}, stored = [], current = '1.1.0' }) {
  const log = { requested: [], streamed: [], saved: null, spawned: [], quit: 0 };
  let mirrors = [...stored];
  const deps = {
    publicKeyPem: publicPem,
    currentVersion: current,
    platform: 'win32',
    arch: 'x64',
    updatesDir: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hs-srv-')), 'updates'),
    delay: async () => {},
    servers,
    getMirrors: () => mirrors,
    saveMirrors: (list) => {
      log.saved = list;
      mirrors = list;
    },
    getBuffer: async (u) => {
      log.requested.push(u);
      const base = Object.keys(sources).find((b) => u.startsWith(b));
      const src = base && sources[base];
      if (!src || src.error === 'offline') throw new Error('offline');
      if (src.error === 'notfound') throw Object.assign(new Error('nf'), { notFound: true });
      const { bytes, sig } = signedPair(src.manifest, src.key);
      return u.endsWith('.sig') ? sig : bytes;
    },
    openStream: async (u) => {
      log.streamed.push(u);
      if (bad[u] === 'offline') throw new Error('offline');
      const data = bad[u] === 'wrong' ? Buffer.from('x'.repeat(INSTALLER.length)) : INSTALLER;
      async function* chunks() {
        yield data;
      }
      return { stream: chunks(), length: data.length, finalUrl: u };
    },
    spawnInstaller: (f, a) => log.spawned.push({ f, a }),
    quit: () => log.quit++,
  };
  return { deps, log, updater: createUpdater(deps), mirrors: () => mirrors };
}

describe('update servers: address rules', () => {
  it('only accepts plain https server addresses and adds the closing slash', () => {
    assert.equal(normalizeBase('https://updates.example.com/holdsight'), 'https://updates.example.com/holdsight/');
    assert.equal(normalizeBase('https://Updates.Example.com:8443/a/b/'), 'https://updates.example.com:8443/a/b/');
    assert.equal(normalizeBase('https://x.com/a/../b/'), 'https://x.com/b/'); // dot segments are resolved by the URL parser itself
    for (const bad of ['http://updates.example.com/x/', 'ftp://x.com/', 'https://user:pw@x.com/', 'https://x.com/?a=1', 'https://x.com/#h', 'https://x.com/a//b/', 'https://x.com/a b/', 'javascript:alert(1)', '', null, 5, 'https://']) assert.equal(normalizeBase(bad), null, String(bad));
  });
  it('the list built into this project is valid', () => {
    const list = JSON.parse(fs.readFileSync(path.join(root, 'electron', 'update-sources.json'), 'utf8')).servers;
    assert.ok(Array.isArray(list) && list.length <= 5);
    for (const s of list) assert.equal(normalizeBase(s), s);
  });
  it('allows GitHub download hosts and known servers only', () => {
    assert.equal(isAllowedUpdateUrl('https://github.com/x'), true);
    assert.equal(isAllowedUpdateUrl('https://updates.example.com/a', []), false);
    assert.equal(isAllowedUpdateUrl('https://updates.example.com/a', ['updates.example.com']), true);
    assert.equal(isAllowedUpdateUrl('http://updates.example.com/a', ['updates.example.com']), false);
    assert.equal(isAllowedUpdateUrl('https://updates.example.com:444/a', ['updates.example.com']), false);
    assert.equal(isAllowedUpdateUrl('https://evil.example.net/a', ['updates.example.com']), false);
  });
  it('accepts installer addresses on known servers, and nothing else', () => {
    const m = (urls) => parseManifest(Buffer.from(JSON.stringify({ version: '1.2.0', assets: { 'win32-x64': { urls, sha256: sha(INSTALLER) } } })), ['updates.example.com']);
    assert.deepEqual(m([`${VPS}v1.2.0/${file('1.2.0')}`, ghUrl('1.2.0')]).assets['win32-x64'].urls.length, 2);
    assert.equal(m([`https://evil.example.net/v1.2.0/${file('1.2.0')}`]).assets['win32-x64'], undefined);
    assert.equal(m([`${VPS}v1.3.0/${file('1.3.0')}`]).assets['win32-x64'], undefined); // another version
    assert.equal(m([`${VPS}v1.2.0/${file('1.2.0')}?x=1`]).assets['win32-x64'], undefined);
    assert.equal(m([`http://updates.example.com/holdsight/v1.2.0/${file('1.2.0')}`]).assets['win32-x64'], undefined);
    assert.equal(m([`${VPS}v1.2.0/a.exe`, `${VPS}v1.2.0/b.exe`]).assets['win32-x64'].urls.length, 1); // one file name only
  });
});

describe('update servers: checking', () => {
  it('asks your server first and GitHub last, and finds the update on either', async () => {
    const w = world({ sources: { [VPS]: { manifest: manifest('1.2.0') }, [GITHUB_BASE]: { manifest: manifest('1.2.0') } } });
    assert.deepEqual(w.updater.sources(), [VPS, GITHUB_BASE]);
    assert.equal((await w.updater.check()).status, 'available');
    const only = world({ sources: { [VPS]: { manifest: manifest('1.2.0') }, [GITHUB_BASE]: { error: 'offline' } } });
    assert.equal((await only.updater.check()).version, '1.2.0');
    const gh = world({ sources: { [VPS]: { error: 'offline' }, [GITHUB_BASE]: { manifest: manifest('1.2.0') } } });
    assert.equal((await gh.updater.check()).version, '1.2.0');
    const mixed = world({ sources: { [VPS]: { manifest: manifest('1.2.0') }, [GITHUB_BASE]: { error: 'notfound' } } });
    assert.equal((await mixed.updater.check()).status, 'available');
  });
  it('the highest signed version wins; an old copy on one server does not hold people back', async () => {
    const w = world({ sources: { [VPS]: { manifest: manifest('1.2.0') }, [GITHUB_BASE]: { manifest: manifest('1.3.0') } } });
    assert.equal((await w.updater.check()).version, '1.3.0');
  });
  it('reports none / network honestly', async () => {
    assert.equal((await world({ sources: { [VPS]: { error: 'notfound' }, [GITHUB_BASE]: { error: 'notfound' } } }).updater.check()).status, 'none');
    assert.deepEqual(await world({ sources: { [VPS]: { error: 'offline' }, [GITHUB_BASE]: { error: 'offline' } } }).updater.check(), { status: 'error', reason: 'network' });
    assert.deepEqual(await world({ sources: { [VPS]: { error: 'offline' }, [GITHUB_BASE]: { error: 'notfound' } } }).updater.check(), { status: 'error', reason: 'network' });
    assert.equal((await world({ sources: { [VPS]: { manifest: manifest('1.1.0') }, [GITHUB_BASE]: { manifest: manifest('1.1.0') } } }).updater.check()).status, 'none');
  });
  it('a server that is hacked or misconfigured cannot push anything without your key', async () => {
    const forged = world({ sources: { [VPS]: { manifest: manifest('9.9.9'), key: other.privateKey }, [GITHUB_BASE]: { error: 'notfound' } } });
    assert.deepEqual(await forged.updater.check(), { status: 'error', reason: 'signature' });
    // ...and it does not block the good copy on GitHub
    const good = world({ sources: { [VPS]: { manifest: manifest('9.9.9'), key: other.privateKey }, [GITHUB_BASE]: { manifest: manifest('1.2.0') } } });
    assert.equal((await good.updater.check()).version, '1.2.0');
  });
  it('works with no server of your own (GitHub only)', async () => {
    const w = world({ servers: [], sources: { [GITHUB_BASE]: { manifest: manifest('1.2.0', { assets: { 'win32-x64': { url: ghUrl('1.2.0'), sha256: sha(INSTALLER), size: INSTALLER.length } } }) } } });
    assert.deepEqual(w.updater.sources(), [GITHUB_BASE]);
    assert.equal((await w.updater.check()).status, 'available');
  });
});

describe('update servers: downloading', () => {
  const both = { [VPS]: { manifest: manifest('1.2.0') }, [GITHUB_BASE]: { manifest: manifest('1.2.0') } };
  it('downloads from your server first', async () => {
    const w = world({ sources: both });
    assert.deepEqual(await w.updater.install(), { ok: true });
    assert.deepEqual(w.log.streamed, [`${VPS}v1.2.0/${file('1.2.0')}`]);
    assert.equal(w.log.spawned.length, 1);
  });
  it('falls back to GitHub when your server cannot deliver the file', async () => {
    const w = world({ sources: both, bad: { [`${VPS}v1.2.0/${file('1.2.0')}`]: 'offline' } });
    assert.deepEqual(await w.updater.install(), { ok: true });
    assert.equal(w.log.streamed.length, 2);
    assert.equal(w.log.streamed[1], ghUrl('1.2.0'));
  });
  it('falls back when your server delivers the wrong bytes, and never runs them', async () => {
    const w = world({ sources: both, bad: { [`${VPS}v1.2.0/${file('1.2.0')}`]: 'wrong' } });
    assert.deepEqual(await w.updater.install(), { ok: true });
    assert.equal(fs.readFileSync(w.log.spawned[0].f).equals(INSTALLER), true);
  });
  it('fails cleanly when every address delivers wrong bytes', async () => {
    const w = world({ sources: both, bad: { [`${VPS}v1.2.0/${file('1.2.0')}`]: 'wrong', [ghUrl('1.2.0')]: 'wrong' } });
    assert.deepEqual(await w.updater.install(), { ok: false, reason: 'integrity' });
    assert.equal(w.log.spawned.length, 0);
    assert.equal(w.log.quit, 0);
  });
  it('refuses a redirect to a host nobody announced', async () => {
    const w = world({ sources: both });
    w.deps.openStream = async (u) => ({ stream: (async function* () { yield INSTALLER; })(), length: INSTALLER.length, finalUrl: 'https://evil.example.net/x.exe' });
    const u = createUpdater(w.deps);
    assert.deepEqual(await u.install(), { ok: false, reason: 'download' });
  });
});

describe('update servers: servers announced inside a signed manifest', () => {
  it('remembers announced servers and asks them next time', async () => {
    const w = world({ servers: [], sources: { [GITHUB_BASE]: { manifest: manifest('1.2.0', { mirrors: [VPS, 'http://insecure.example.com/x/', VPS2], assets: { 'win32-x64': { urls: [ghUrl('1.2.0')], sha256: sha(INSTALLER), size: INSTALLER.length } } }) }, [VPS]: { error: 'offline' }, [VPS2]: { error: 'offline' } } });
    assert.equal((await w.updater.check()).version, '1.2.0');
    assert.deepEqual(w.log.saved, [VPS, VPS2]); // the insecure one is dropped
    assert.deepEqual(w.updater.sources(), [VPS, VPS2, GITHUB_BASE]);
  });
  it('lets an announced server deliver the installer', async () => {
    const m = manifest('1.2.0', { mirrors: [VPS] });
    const w = world({ servers: [], sources: { [GITHUB_BASE]: { manifest: m } } });
    assert.equal((await w.updater.check()).status, 'available');
    assert.deepEqual(await w.updater.install(), { ok: true });
    assert.equal(w.log.streamed[0], `${VPS}v1.2.0/${file('1.2.0')}`);
  });
  it('an old, replayed manifest cannot rewrite the list', async () => {
    const w = world({ servers: [], current: '1.5.0', stored: [VPS], sources: { [GITHUB_BASE]: { manifest: manifest('1.2.0', { mirrors: [VPS2] }) }, [VPS]: { error: 'offline' } } });
    assert.equal((await w.updater.check()).status, 'none');
    assert.equal(w.log.saved, null);
    assert.deepEqual(w.mirrors(), [VPS]);
  });
  it('a manifest that does not mention servers leaves the saved list alone', async () => {
    const w = world({ servers: [], stored: [VPS], sources: { [GITHUB_BASE]: { manifest: manifest('1.2.0') }, [VPS]: { error: 'offline' } } });
    await w.updater.check();
    assert.equal(w.log.saved, null);
  });
  it('never saves more than five and never saves your built-in servers twice', async () => {
    const many = Array.from({ length: 9 }, (_, i) => `https://m${i}.example.com/u/`);
    const w = world({ servers: [VPS], sources: { [GITHUB_BASE]: { manifest: manifest('1.2.0', { mirrors: [VPS, ...many] }) } } });
    await w.updater.check();
    assert.ok(w.log.saved.length <= 5);
    assert.ok(!w.log.saved.includes(VPS));
  });
});

describe('update scripts: your own server', () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hs-pub-'));
  const run = (script, args, env = {}) => spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });

  function releaseDir(version = '1.2.0') {
    const dir = tmp();
    const home = tmp();
    const key = generateKeyPairSync('ed25519');
    fs.writeFileSync(path.join(home, 'holdsight-update-private.pem'), key.privateKey.export({ type: 'pkcs8', format: 'pem' }));
    fs.writeFileSync(path.join(dir, `Holdsight-Setup-${version}-x64.exe`), INSTALLER);
    return { dir, home, pub: key.publicKey.export({ type: 'spki', format: 'pem' }) };
  }

  it('signing lists your server first, GitHub second, and announces the server', () => {
    const { dir, home, pub } = releaseDir();
    const r = run('sign-release.mjs', ['--version', '1.2.0', '--dir', dir, '--server', 'https://updates.example.com/holdsight'], { HOME: home, USERPROFILE: home });
    assert.equal(r.status, 0, r.stderr);
    const bytes = fs.readFileSync(path.join(dir, 'update.json'));
    const m = JSON.parse(bytes);
    assert.deepEqual(m.mirrors, [VPS]);
    assert.deepEqual(m.assets['win32-x64'].urls, [`${VPS}v1.2.0/Holdsight-Setup-1.2.0-x64.exe`, ghUrl('1.2.0')]);
    // the app accepts exactly what the script wrote
    const parsed = parseManifest(bytes, []);
    assert.equal(parsed.assets['win32-x64'].urls.length, 2);
    assert.deepEqual(parsed.mirrors, [VPS]);
    // ...and the signature is real
    const sig = fs.readFileSync(path.join(dir, 'update.json.sig'), 'utf8');
    assert.equal(require('../electron/updater.cjs').verifySignature(bytes, sig, require('node:crypto').createPublicKey(pub)), true);
  });
  it('signing refuses an invalid server address', () => {
    const { dir, home } = releaseDir();
    const r = run('sign-release.mjs', ['--version', '1.2.0', '--dir', dir, '--server', 'http://insecure.example.com/x/'], { HOME: home, USERPROFILE: home });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /not valid/);
  });
  it('publishing shows a safe plan in --dry-run and sends the small files last', () => {
    const { dir, home } = releaseDir();
    run('sign-release.mjs', ['--version', '1.2.0', '--dir', dir], { HOME: home, USERPROFILE: home });
    const r = run('publish-vps.mjs', ['--target', 'root@10.77.77.1:/var/www/holdsight-updates', '--version', '1.2.0', '--dir', dir, '--dry-run']);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split('\n').filter((l) => /^\s+(ssh|scp) /.test(l));
    assert.equal(lines.length, 5);
    assert.match(lines[1], /Holdsight-Setup-1\.2\.0-x64\.exe/);
    assert.match(lines[2], /update\.json\.sig\.new/);
    assert.match(lines[3], /update\.json\.new/);
    assert.match(lines[4], /mv -f update\.json\.sig\.new update\.json\.sig && mv -f update\.json\.new update\.json/);
    assert.match(r.stdout, /nothing was sent/i);
  });
  it('--from-github lets the server download the installer and only sends the two small files from home', () => {
    const { dir, home } = releaseDir();
    run('sign-release.mjs', ['--version', '1.2.0', '--dir', dir], { HOME: home, USERPROFILE: home });
    const r = run('publish-vps.mjs', ['--target', 'root@10.77.77.1:/var/www/holdsight-updates', '--version', '1.2.0', '--dir', dir, '--dry-run', '--from-github']);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split('\n').filter((l) => /^\s+(ssh|scp) /.test(l));
    assert.equal(lines.length, 5);
    assert.match(lines[1], /^\s+ssh /);
    assert.match(lines[1], /curl .*github\.com\/ahoracapzy\/holdsight\/releases\/download\/v1\.2\.0\/Holdsight-Setup-1\.2\.0-x64\.exe/);
    assert.match(lines[1], /sha256sum -c/);
    assert.ok(!lines.slice(1, 2).some((l) => /^\s+scp /.test(l)), 'the installer is not uploaded from home');
    assert.match(lines[2], /scp .*update\.json\.sig\.new/);
  });
  it('publishing refuses odd targets, wrong versions and missing files', () => {
    const { dir, home } = releaseDir();
    run('sign-release.mjs', ['--version', '1.2.0', '--dir', dir], { HOME: home, USERPROFILE: home });
    for (const target of ['', 'root@host', 'root@host:relative/dir', 'root@host:/var/www/../etc', 'a b@host:/x', 'root@host:/x;rm -rf /', 'root@host:/', '-oProxyCommand=x@host:/x']) {
      const r = run('publish-vps.mjs', ['--target', target, '--version', '1.2.0', '--dir', dir, '--dry-run']);
      assert.notEqual(r.status, 0, target);
    }
    assert.notEqual(run('publish-vps.mjs', ['--target', 'root@h:/x', '--version', '1.3.0', '--dir', dir, '--dry-run']).status, 0);
    assert.notEqual(run('publish-vps.mjs', ['--target', 'root@h:/x', '--version', '1.2.0', '--dir', tmp(), '--dry-run']).status, 0);
  });
  it('the server setting script refuses bad addresses', () => {
    const r = run('update-server.mjs', ['http://insecure.example.com/x']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /not a valid address/);
  });
});
