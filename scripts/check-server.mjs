// Checks that your update server really works, the way the app sees it. Nothing is installed or changed.
//
//   npm run update:check -- https://updates.example.com/holdsight/
//
// It downloads update.json and update.json.sig, verifies the signature with the public key built into the app,
// and confirms that every installer address answers. Run it right after sending a release (npm run update:publish).
import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { normalizeBase, parseManifest, verifySignature } = createRequire(import.meta.url)('../electron/updater.cjs');
const fail = (m) => {
  console.error(`\n✗ ${m}\n`);
  process.exit(1);
};
const ok = (m) => console.log(`✓ ${m}`);

const base = normalizeBase(process.argv[2] ?? '');
if (!base) fail('Please give your server address, for example:\n  npm run update:check -- https://updates.example.com/holdsight/');
const host = new URL(base).host;

const get = async (url, max) => {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > max) throw new Error(`${url} is too big`);
  return buf;
};

let manifestBytes;
let sig;
try {
  [manifestBytes, sig] = await Promise.all([get(`${base}update.json`, 65536), get(`${base}update.json.sig`, 1024)]);
} catch (e) {
  fail(`${e.message}\nThe files must be reachable at ${base}update.json and ${base}update.json.sig`);
}
ok('update.json and update.json.sig are reachable over https');

let pem;
try {
  pem = readFileSync(join(root, 'electron', 'update-public-key.pem'), 'utf8');
} catch {
  fail('This project has no electron/update-public-key.pem. Run npm run update:keys first.');
}
if (!verifySignature(manifestBytes, sig.toString('utf8'), createPublicKey(pem))) fail('The signature does NOT match the key built into the app. The app would refuse this update.\nSign again with the key that belongs to this project (npm run update:sign).');
ok('the signature is valid for the key built into the app');

const manifest = parseManifest(manifestBytes, [host]);
if (!manifest) fail('update.json is not a valid manifest.');
ok(`version ${manifest.version}, required after ${manifest.graceDays} days`);
const assets = Object.entries(manifest.assets);
if (assets.length === 0) fail('No installer in the manifest is acceptable to the app (wrong address, version or hash).');
let bad = 0;
for (const [key, a] of assets) {
  const mine = a.urls.find((u) => new URL(u).host === host);
  if (!mine) {
    console.log(`! ${key}: no address on ${host} (only ${a.urls.map((u) => new URL(u).host).join(', ')})`);
    continue;
  }
  try {
    const res = await fetch(mine, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    const len = Number(res.headers.get('content-length'));
    if (!res.ok) throw new Error(`answered ${res.status}`);
    if (a.size && len && len !== a.size) throw new Error(`size is ${len}, the manifest says ${a.size}`);
    ok(`${key}: ${mine.split('/').pop()} (${(len / 1048576).toFixed(1)} MB)`);
  } catch (e) {
    bad++;
    console.log(`✗ ${key}: ${e.message}`);
  }
}
if (!manifest.mirrors || !manifest.mirrors.includes(base)) console.log(`! this server is not listed in the manifest's "mirrors" (sign with --server ${base} so apps learn about it)`);
if (bad) fail('Some installer files are missing or wrong on the server.');
console.log('\nAll good: apps that ask this server will find and verify the update.\n');
