import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const { ALLOWED_HOSTS, isAllowedHost, isSafeSaveName, mimeFor, isPrivateHost, isSafeExternalUrl, resolveAppFile, sanitizeHeaders, validateFetchRequest } = require('../electron/security.cjs');

describe('desktop shell security', () => {
  it('allows only the servers the app really uses (list cannot drift from the data layer)', async () => {
    const { CHAINS } = await import('../dist/renderer/core/chains.js');
    const used = new Set();
    for (const c of CHAINS) {
      for (const u of c.rpcUrls) used.add(new URL(u).hostname);
      if (c.blockscoutHost) assert.equal(isAllowedHost(c.blockscoutHost), true, c.blockscoutHost);
    }
    for (const host of ['coins.llama.fi', 'api.llama.fi', 'api.frankfurter.dev', 'api.frankfurter.app', 'api.routescan.io']) used.add(host);
    for (const host of used) assert.equal(isAllowedHost(host), true, `${host} is used but not allowed`);
    for (const host of ALLOWED_HOSTS) assert.ok(used.has(host), `${host} is allowed but never used`);
    // every host in the source code, so a new data source cannot be added without updating the list
    const fs = await import('node:fs');
    const dir = new URL('../src/renderer/core/', import.meta.url);
    const explorers = new Set(CHAINS.flatMap((c) => [c.explorerAddress, c.explorerTx].map((u) => new URL(u.replace('{address}', 'x').replace('{hash}', 'x')).hostname)));
    for (const file of fs.readdirSync(dir)) {
      for (const m of fs.readFileSync(new URL(file, dir), 'utf8').matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/g)) {
        const host = m[1];
        if (explorers.has(host) || host === 'github.com') continue; // opened in the browser, never fetched
        assert.equal(isAllowedHost(host), true, `${file} contacts ${host}, which is not on the allowed list`);
      }
    }
  });

  it('matches Blockscout subdomains exactly, nothing that merely looks similar', () => {
    assert.equal(isAllowedHost('eth.blockscout.com'), true);
    assert.equal(isAllowedHost('blockscout.com.evil.io'), false);
    assert.equal(isAllowedHost('evilblockscout.com'), false);
    assert.equal(isAllowedHost('a.b.blockscout.com'), false);
  });

  it('accepts only plain .csv and .json file names for saving', () => {
    for (const ok of ['holdsight-assets.csv', 'wallets.json', 'a1.CSV'.toLowerCase()]) assert.equal(isSafeSaveName(ok), true, ok);
    for (const bad of ['', '../a.csv', 'a/b.csv', 'a\\b.csv', 'a.txt', 'a.csv.exe', '.csv', 'a..csv', 42, null, 'x'.repeat(90) + '.csv']) assert.equal(isSafeSaveName(bad), false, String(bad));
  });

  it('blocks local and private network addresses', () => {
    for (const host of ['localhost', 'foo.localhost', 'printer.local', 'db.internal', '127.0.0.1', '127.1.2.3', '10.0.0.5', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '[::1]', 'fe80::1', 'fd12::1', '::ffff:127.0.0.1', '2130706433', '0x7f000001']) {
      assert.equal(isPrivateHost(host), true, host);
    }
    for (const host of ['coins.llama.fi', 'mempool.space', '8.8.8.8', '172.32.0.1', '172.15.0.1', '1.1.1.1', 'fd.example.com', 'fcoin.io']) {
      assert.equal(isPrivateHost(host), false, host);
    }
  });

  it('blocks IPv6 literals in every spelling, including the ones the URL parser rewrites', () => {
    for (const url of ['https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://[::ffff:7f00:1]/', 'https://[::127.0.0.1]/', 'https://[fd00::1]/', 'https://[2606:4700::1111]/']) {
      assert.notEqual(validateFetchRequest(url, {}), null, url);
    }
  });

  it('allows only https requests to public hosts', () => {
    assert.equal(validateFetchRequest('https://coins.llama.fi/prices/current/coingecko:ethereum', {}), null);
    assert.equal(validateFetchRequest('https://ethereum-rpc.publicnode.com', { method: 'POST', body: '{"a":1}' }), null);
    assert.notEqual(validateFetchRequest('http://coins.llama.fi', {}), null);
    assert.notEqual(validateFetchRequest('file:///etc/passwd', {}), null);
    assert.notEqual(validateFetchRequest('https://localhost:8080/x', {}), null);
    assert.notEqual(validateFetchRequest('https://192.168.0.1/admin', {}), null);
    assert.notEqual(validateFetchRequest('https://user:pass@example.com/', {}), null);
    assert.notEqual(validateFetchRequest('not a url', {}), null);
    assert.notEqual(validateFetchRequest('https://example.com', { method: 'DELETE' }), null);
    assert.notEqual(validateFetchRequest('https://example.com', { method: 'POST', body: { a: 1 } }), null);
    assert.notEqual(validateFetchRequest('https://example.com', { method: 'POST', body: 'x'.repeat(300_000) }), null);
  });

  it('forwards only harmless headers', () => {
    assert.deepEqual(sanitizeHeaders({ 'Content-Type': 'application/json', Cookie: 'a=b', Authorization: 'Bearer x', accept: 'application/json' }), { 'content-type': 'application/json', accept: 'application/json' });
    assert.deepEqual(sanitizeHeaders(null), {});
    assert.deepEqual(sanitizeHeaders({ 'content-type': 123 }), {});
  });

  it('opens only https links in the browser', () => {
    assert.equal(isSafeExternalUrl('https://github.com/ahoracapzy/holdsight'), true);
    for (const bad of ['http://github.com', 'file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-msdt:/id', 'https://u:p@github.com', '', 'nonsense']) {
      assert.equal(isSafeExternalUrl(bad), false, bad);
    }
  });

  it('labels files with the right content type', () => {
    assert.equal(mimeFor('/x/main.js'), 'text/javascript; charset=utf-8');
    assert.equal(mimeFor('/x/STYLES.CSS'), 'text/css; charset=utf-8');
    assert.equal(mimeFor('/x/logo.svg'), 'image/svg+xml');
    assert.equal(mimeFor('/x/unknown.bin'), 'application/octet-stream');
  });

  it('serves files only from inside the app folder', () => {
    const root = path.resolve('/app/dist/renderer');
    assert.equal(resolveAppFile(root, '/'), path.join(root, 'index.html'));
    assert.equal(resolveAppFile(root, '/index.html'), path.join(root, 'index.html'));
    assert.equal(resolveAppFile(root, '/ui/app.js'), path.join(root, 'ui', 'app.js'));
    for (const bad of ['/../secret.txt', '/..%2Fsecret.txt', '/%2e%2e/%2e%2e/etc/passwd', '/ui/../../x', '/a%00b', '/%E0%A4%A']) {
      assert.equal(resolveAppFile(root, bad), null, bad);
    }
    // a sibling folder that merely starts with the same name must not match
    assert.equal(resolveAppFile(root, '/../renderer-evil/x.js'), null);
  });
});
