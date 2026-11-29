// Choose the update server(s) built into the app (electron/update-sources.json).
//
//   npm run update:server                                   show the current list
//   npm run update:server -- https://updates.example.com/holdsight/     add a server
//   npm run update:server -- --remove https://updates.example.com/holdsight/
//
// The app asks these servers first and GitHub last. A server must be plain https, and it must serve two files:
// update.json and update.json.sig (made by npm run update:sign). Do this BEFORE building a release: the list is part of the app.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { normalizeBase, MAX_MIRRORS } = createRequire(import.meta.url)('../electron/updater.cjs');
const file = join(root, 'electron', 'update-sources.json');
const args = process.argv.slice(2);
const fail = (m) => {
  console.error(`\n${m}\n`);
  process.exit(1);
};

let servers = [];
try {
  servers = JSON.parse(readFileSync(file, 'utf8')).servers ?? [];
} catch {
  /* start empty */
}

const remove = args.includes('--remove');
const address = args.find((a) => !a.startsWith('--'));
if (address) {
  const base = normalizeBase(address);
  if (!base) fail('That is not a valid address. It must be plain https, with no password, no ? and no #.\nExample: https://updates.example.com/holdsight/');
  if (remove) servers = servers.filter((s) => s !== base);
  else if (!servers.includes(base)) {
    if (servers.length >= MAX_MIRRORS) fail(`At most ${MAX_MIRRORS} servers are allowed.`);
    servers.push(base);
  }
  writeFileSync(file, `${JSON.stringify({ servers }, null, 2)}\n`);
}
console.log(servers.length === 0 ? '\nNo update server set. The app uses GitHub only.\n' : `\nUpdate servers (asked in this order, GitHub last):\n${servers.map((s) => `  ${s}`).join('\n')}\n`);
