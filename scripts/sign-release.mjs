// Signs the update manifest for a release. Run it after the installers are built (or downloaded from the release).
//
//   npm run update:sign -- --version 1.2.0 --notes "What changed, in a sentence or two"
//
// Options:
//   --version 1.2.0        required. The version of the installers.
//   --notes "text"         short plain-text description shown in the update window.
//   --grace 10             days people may keep the old version before the update becomes required (default 10, 0 = at once).
//   --dir release          folder that contains the installers (default: release)
//   --key <file>           private key (default: ~/holdsight-update-private.pem, or the older ~/zimo-folio-update-private.pem if that is the one you have)
//   --out <folder>         where to write update.json and update.json.sig (default: same as --dir)
//   --server <https-url>   an update server of yours (repeat for several). Default: the ones set with npm run update:server.
//   --no-github            do not list the GitHub release as a download address
//
// Then upload update.json and update.json.sig to every place that serves updates (GitHub release, your server).
// The hash in the manifest is of the exact files in --dir: upload those same files (not a rebuild).
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { normalizeBase } = createRequire(import.meta.url)('../electron/updater.cjs');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const fail = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

const version = opt('version');
if (!version || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) fail('Please give the version, for example:  npm run update:sign -- --version 1.2.0');
const grace = Number(opt('grace', '10'));
if (!Number.isInteger(grace) || grace < 0 || grace > 60) fail('--grace must be a whole number of days between 0 and 60.');
const notes = String(opt('notes', '')).slice(0, 1500);
const dir = resolve(root, opt('dir', 'release'));
const outDir = resolve(root, opt('out', dir));
// Default key: the new name, or the name used before the app was renamed (same key, just an older file name).
const newKey = join(homedir(), 'holdsight-update-private.pem');
const oldKey = join(homedir(), 'zimo-folio-update-private.pem');
const keyPath = resolve(opt('key', existsSync(newKey) || !existsSync(oldKey) ? newKey : oldKey));
if (!existsSync(keyPath)) fail(`Private key not found:\n  ${keyPath}\nCreate it first with:  npm run update:keys`);
if (!existsSync(dir)) fail(`Folder not found: ${dir}`);

// Update servers: --server (repeatable), or the list built into the app.
const given = args.flatMap((a, i) => (a === '--server' && args[i + 1] ? [args[i + 1]] : []));
let builtIn = [];
try {
  builtIn = JSON.parse(readFileSync(join(root, 'electron', 'update-sources.json'), 'utf8')).servers ?? [];
} catch {
  /* no list */
}
const servers = [...new Set((given.length > 0 ? given : builtIn).map((x) => normalizeBase(x)))];
if (servers.includes(null)) fail('A --server address is not valid. It must be a plain https address, for example https://updates.example.com/holdsight/');
const useGithub = !args.includes('--no-github');
if (servers.length === 0 && !useGithub) fail('Nothing to download from: add a --server or remove --no-github.');

// Only the Windows setup files can install themselves; other files are for manual download.
const assets = {};
for (const file of readdirSync(dir)) {
  const m = new RegExp(`^Holdsight-Setup-${version.replace(/\./g, '\\.')}-(x64|arm64)\\.exe$`).exec(file);
  if (!m) continue;
  const bytes = readFileSync(join(dir, file));
  const urls = [...servers.map((b) => `${b}v${version}/${file}`), ...(useGithub ? [`https://github.com/ahoracapzy/holdsight/releases/download/v${version}/${file}`] : [])];
  assets[`win32-${m[1]}`] = {
    url: urls[0],
    urls,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: statSync(join(dir, file)).size,
  };
}
if (Object.keys(assets).length === 0) fail(`No installer named Holdsight-Setup-${version}-x64.exe (or -arm64.exe) found in:\n  ${dir}\nBuild it first (npm run dist:win), or put the files from the release there.`);

const manifest = {
  version,
  releasedAt: new Date().toISOString(),
  graceDays: grace,
  notes,
  page: `https://github.com/ahoracapzy/holdsight/releases/tag/v${version}`,
  ...(servers.length > 0 ? { mirrors: servers } : {}),
  assets,
};
const bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
const signature = sign(null, bytes, createPrivateKey(readFileSync(keyPath, 'utf8'))).toString('base64');

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'update.json'), bytes);
writeFileSync(join(outDir, 'update.json.sig'), `${signature}\n`);

console.log(`
Signed update for version ${version} (required after ${grace} day${grace === 1 ? '' : 's'}).
${Object.entries(assets).map(([k, a]) => `  ${k.padEnd(12)} ${a.sha256.slice(0, 16)}…  ${(a.size / 1048576).toFixed(1)} MB`).join('\n')}

Upload these two files everywhere updates are served from:
  ${join(outDir, 'update.json')}
  ${join(outDir, 'update.json.sig')}
${servers.length > 0 ? `Your servers: ${servers.join(', ')}  (send with: npm run update:publish)\n` : ''}`);
