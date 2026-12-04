// Sends a signed release to your own server over SSH, safely: the installer first, the two small files last,
// each swapped into place with one rename so people never see half an update.
//
//   npm run update:publish -- --target root@YOUR_SERVER:/var/www/holdsight-updates --version 1.2.0
//
// Options:  --dir release   folder with the installers, update.json and update.json.sig (default: release)
//           --port 22       SSH port        --dry-run   only show what would be done
//           --from-github   light mode: your server downloads the installers from the GitHub release itself and checks their SHA-256,
//                           so from home you only send the two small files (update.json and update.json.sig). The release must exist on GitHub first.
// It uses the ssh and scp programs that come with Windows 10/11 and Git Bash; they ask for your password or use your SSH key.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const fail = (m) => {
  console.error(`\n${m}\n`);
  process.exit(1);
};

const target = opt('target', '');
const m = /^([A-Za-z0-9._-]{1,32})@([A-Za-z0-9.:-]{1,253}):(\/[A-Za-z0-9._/-]{1,200})$/.exec(target);
if (!m) fail('Please give the server like this:\n  --target root@YOUR_SERVER:/var/www/holdsight-updates\n(user@host:/folder, letters, digits and . _ - / only)');
const [, user, host, remoteDir] = m;
if (remoteDir.includes('..') || remoteDir === '/') fail('That folder is not allowed.');
const version = opt('version', '');
if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) fail('Please give the version, for example:  --version 1.2.0');
const port = opt('port', '22');
if (!/^\d{1,5}$/.test(port)) fail('--port must be a number.');
const dir = resolve(root, opt('dir', 'release'));
const dry = args.includes('--dry-run');

for (const f of ['update.json', 'update.json.sig']) if (!existsSync(join(dir, f))) fail(`Missing ${f} in ${dir}\nCreate it first:  npm run update:sign -- --version ${version}`);
let manifestVersion = '';
try {
  manifestVersion = JSON.parse(readFileSync(join(dir, 'update.json'), 'utf8')).version;
} catch {
  /* handled below */
}
if (manifestVersion !== version) fail(`update.json is for version "${manifestVersion}", not ${version}. Sign again with --version ${version}.`);
const installers = readdirSync(dir).filter((f) => /^Holdsight-[A-Za-z0-9._-]+$/.test(f) && f.includes(`-${version}`));
if (installers.length === 0) fail(`No Holdsight installers for ${version} found in ${dir}`);

const dest = `${user}@${host}`;
const sshBase = ['-p', port, '-o', 'BatchMode=no'];
const scpBase = ['-P', port];
const fromGithub = args.includes('--from-github');
const sha = (f) => createHash('sha256').update(readFileSync(join(dir, f))).digest('hex');
// Light mode: the server fetches each installer from the GitHub release and keeps it only if the SHA-256 matches the file that was signed.
const fetchOnServer = (f) =>
  `cd '${remoteDir}/v${version}' && curl -fsSL --retry 3 --max-time 900 -o '${f}.part' 'https://github.com/ahoracapzy/holdsight/releases/download/v${version}/${f}' && echo '${sha(f)}  ${f}.part' | sha256sum -c - && mv -f '${f}.part' '${f}'`;
const steps = [
  ['ssh', [...sshBase, dest, `mkdir -p '${remoteDir}/v${version}'`]],
  ...installers.map((f) => (fromGithub ? ['ssh', [...sshBase, dest, fetchOnServer(f)]] : ['scp', [...scpBase, join(dir, f), `${dest}:${remoteDir}/v${version}/${f}`]])),
  ['scp', [...scpBase, join(dir, 'update.json.sig'), `${dest}:${remoteDir}/update.json.sig.new`]],
  ['scp', [...scpBase, join(dir, 'update.json'), `${dest}:${remoteDir}/update.json.new`]],
  ['ssh', [...sshBase, dest, `cd '${remoteDir}' && chmod 644 update.json.new update.json.sig.new v${version}/* && mv -f update.json.sig.new update.json.sig && mv -f update.json.new update.json`]],
];

console.log(`\nSending version ${version} to ${dest}:${remoteDir}\n${installers.map((f) => `  ${basename(f)}`).join('\n')}\n`);
for (const [cmd, a] of steps) {
  if (dry) {
    console.log(`  ${cmd} ${a.map((x) => (/[\s'"]/.test(x) ? JSON.stringify(x) : x)).join(' ')}`);
    continue;
  }
  const r = spawnSync(cmd, a, { stdio: 'inherit' });
  if (r.status !== 0) fail(`Step failed: ${cmd} (code ${r.status ?? 'none'}). Nothing was switched on for users: the old version is still the current one.`);
}
console.log(dry ? '\nDry run: nothing was sent.\n' : `\nDone. People will see ${version} the next time their app checks.\nCheck:  https://YOUR-DOMAIN/${basename(remoteDir)}/update.json\n`);
