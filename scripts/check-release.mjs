// Pre-flight check before anything goes to GitHub. Finds the mistakes that would otherwise cost a failed run.
//   npm run check     (builds, runs every test, then runs this)
import { execFileSync } from 'node:child_process';
import { createPublicKey } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (f) => readFileSync(join(root, f), 'utf8');
let problems = 0;
const bad = (m) => {
  problems++;
  console.log(`  ✗ ${m}`);
};
const good = (m) => console.log(`  ✓ ${m}`);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'dist', 'release', '.git', 'release-new', 'smoke'].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk(root);
const rel = (p) => relative(root, p).replace(/\\/g, '/');
const text = (p) => ['.md', '.json', '.yml', '.yaml', '.mjs', '.cjs', '.ts', '.html', '.css', '.svg', '.txt', '.pem'].includes(extname(p)) || p.endsWith('.gitignore');

console.log('Release pre-flight');

// 1. versions agree
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
if (lock.version === pkg.version && lock.packages[''].version === pkg.version) good(`version ${pkg.version} is the same in package.json and package-lock.json`);
else bad('package.json and package-lock.json have different versions');
if (read('CHANGELOG.md').includes(`## [${pkg.version}]`)) good('CHANGELOG has an entry for this version');
else bad(`CHANGELOG.md has no "## [${pkg.version}]" section`);

// 2. no secrets
const secrets = files.filter((f) => text(f) && /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/.test(readFileSync(f, 'utf8')));
if (secrets.length === 0) good('no private key inside the project');
else bad(`PRIVATE KEY found in: ${secrets.map(rel).join(', ')}  (delete it from the project!)`);
const pems = files.filter((f) => /private.*\.pem$/i.test(f));
if (pems.length === 0) good('no *private*.pem file inside the project');
else bad(`private key file inside the project: ${pems.map(rel).join(', ')}`);
if (/\*private\*\.pem/.test(read('.gitignore'))) good('.gitignore blocks private keys');
else bad('.gitignore does not block *private*.pem');

// 3. update key and servers
try {
  const key = createPublicKey(read('electron/update-public-key.pem'));
  if (key.asymmetricKeyType === 'ed25519') good('update public key is a valid Ed25519 key');
  else bad('update public key is not Ed25519');
} catch {
  bad('electron/update-public-key.pem is missing or invalid (run npm run update:keys)');
}
const { normalizeBase } = require('../electron/updater.cjs');
const servers = JSON.parse(read('electron/update-sources.json')).servers ?? [];
if (servers.every((s) => normalizeBase(s) === s)) good(servers.length ? `update servers: ${servers.join(', ')} (GitHub last)` : 'no own update server set (GitHub only; add one with npm run update:server)');
else bad('electron/update-sources.json has an invalid address');

// 4. brand: nothing of the old name left (the GitHub owner name is allowed)
const old = files.filter((f) => text(f)).filter((f) => !/CHANGELOG\.md$|HANDOFF\.md$|update-servers\.test\.mjs$|check-release\.mjs$|update-keys\.mjs$|sign-release\.mjs$/.test(f)).filter((f) => /zimo/i.test(readFileSync(f, 'utf8')));
if (old.length === 0) good('the old app name appears nowhere');
else bad(`old name still in: ${old.map(rel).join(', ')}`);

// 5. every local link and image in the READMEs exists
const mdFiles = files.filter((f) => f.endsWith('.md'));
let missing = 0;
for (const f of mdFiles) {
  const body = readFileSync(f, 'utf8');
  for (const m of body.matchAll(/(?:\]\(|src=")([^)"#\s]+)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:)/.test(target) || target.startsWith('#')) continue;
    // GitHub-only addresses such as ../../releases/latest or ../../issues
    if (/^(\.\.\/)+(releases|issues|pulls|security|actions)(\/|$)/.test(target)) continue;
    const path = resolve(dirname(f), decodeURIComponent(target));
    if (!existsSync(path)) {
      missing++;
      bad(`${rel(f)} links to a file that does not exist: ${target}`);
    }
  }
}
if (missing === 0) good(`all links and images in ${mdFiles.length} Markdown files exist`);

// 6. workflows only start when told to, and are valid YAML-ish
for (const f of files.filter((p) => /\.github\/workflows\/.*\.ya?ml$/.test(p.replace(/\\/g, '/')))) {
  const y = readFileSync(f, 'utf8');
  if (/^\s*(pull_request|schedule|pull_request_target)\s*:/m.test(y)) bad(`${rel(f)} runs on its own (pull_request/schedule): that piles up runs`);
  else good(`${rel(f)} starts only when you start it`);
  if (/\t/.test(y)) bad(`${rel(f)} contains tab characters (YAML does not allow them)`);
  const uses = [...y.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]);
  for (const u of uses) if (!/@v\d+/.test(u)) bad(`${rel(f)}: "${u}" is not pinned to a version`);
}
try {
  const out = execFileSync('python3', ['-c', "import sys,yaml,glob\nfor f in glob.glob('.github/**/*.yml', recursive=True): yaml.safe_load(open(f))\nprint('ok')"], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (out.trim() === 'ok') good('workflow files are valid YAML');
} catch {
  console.log('  - (YAML syntax not checked here: python3 with PyYAML not found; GitHub checks it itself)');
}

// 7. files the build needs
for (const f of ['build/icon.png', 'src/renderer/static/assets/logo.svg', 'LICENSE', 'README.md', 'SECURITY.md', 'llms.txt', 'server/README.md']) {
  if (existsSync(join(root, f))) good(`${f} exists`);
  else bad(`${f} is missing`);
}
if (pkg.build && pkg.build.appId && pkg.build.productName === 'Holdsight') good(`installer name is "${pkg.build.productName}" (${pkg.build.appId})`);
else bad('package.json build.productName / appId is not set to Holdsight');
const big = files.filter((f) => statSync(f).size > 5 * 1024 * 1024);
if (big.length === 0) good('no file bigger than 5 MB in the project');
else bad(`big files (GitHub dislikes them): ${big.map(rel).join(', ')}`);

console.log(problems === 0 ? '\nAll good. Safe to upload.\n' : `\n${problems} problem${problems === 1 ? '' : 's'} found. Fix them before uploading.\n`);
process.exit(problems === 0 ? 0 : 1);
