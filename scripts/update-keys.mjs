// Creates the key pair that protects in-app updates. Run it ONCE, before you build the release that contains the update feature.
//
//   npm run update:keys
//
// - The PRIVATE key is written outside the project (your home folder). Keep a backup. Never upload it anywhere.
//   Whoever has it can publish updates that every installed copy will accept; if it is lost you can no longer update old installs.
// - The PUBLIC key is written to electron/update-public-key.pem. Commit it: it is built into the app and checks every update.
import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : fallback;
};
const legacyPrivatePath = join(homedir(), 'zimo-folio-update-private.pem'); // name used before the app was renamed
const privatePath = opt('private-out', join(homedir(), 'holdsight-update-private.pem'));
const publicPath = opt('public-out', join(root, 'electron', 'update-public-key.pem'));

if (existsSync(legacyPrivatePath) && !args.includes('--private-out')) {
  console.error(`\nAn update key from before the rename already exists:\n  ${legacyPrivatePath}\nKeep using it (the signing script finds it by itself). Not creating a new one.\n`);
  process.exit(1);
}
if (existsSync(privatePath)) {
  console.error(`\nA private key already exists:\n  ${privatePath}\nNot touching it. (Delete it yourself only if you really want a brand-new key pair; apps built with the old public key will then not accept your updates.)\n`);
  process.exit(1);
}
if (existsSync(publicPath) && !args.includes('--force')) {
  console.error(`\nA public key already exists:\n  ${publicPath}\nNot touching it.\n`);
  process.exit(1);
}

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
mkdirSync(dirname(privatePath), { recursive: true });
writeFileSync(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
try {
  chmodSync(privatePath, 0o600);
} catch {
  /* Windows has no chmod */
}
mkdirSync(dirname(publicPath), { recursive: true });
writeFileSync(publicPath, publicKey.export({ type: 'spki', format: 'pem' }));

console.log(`
Done.

  PRIVATE key (secret, back it up, never upload):
    ${privatePath}
  PUBLIC key (commit this file, it goes into the app):
    ${publicPath}

Next: git add electron/update-public-key.pem  and build the release.
`);
