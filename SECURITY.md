# Security policy

Holdsight is a read-only portfolio tracker. It only uses public wallet addresses and never asks for, receives or stores a private key or seed phrase. It cannot sign or send transactions.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private reporting instead: open the repository's **Security** tab and choose **Report a vulnerability**. If that option is not available, contact the maintainer through the profile at <https://github.com/ahoracapzy>.

Helpful details: what you found, the steps to reproduce it, the operating system and app version (Settings → About), and what you think the impact is. Reports are read as soon as possible, and fixes are released as a new version.

## What is in scope

- The desktop app and its installers published in this repository's Releases.
- Anything that could expose data, run unexpected code, reach local or private network addresses, or make the app handle secrets it should not.

## What is not in scope

- Problems in third-party data services (RPC nodes, DefiLlama, Frankfurter, Blockscout, mempool.space, TronGrid, GitHub release downloads).
- Wrong balances or prices caused by those services. Always confirm important numbers on a block explorer.
- The installers being unsigned. This is known and explained in the README.

## How the app protects you (summary)

- The window is sandboxed, has no Node.js and cannot navigate away or open windows; every web permission is denied.
- All internet access goes through one bridge that allows only `https` to a fixed list of data servers (`ALLOWED_HOSTS` in `electron/security.cjs`, kept in sync with the code by a test) and never to local or private addresses.
- Saved data is encrypted with the operating system's keychain when a real one is available. The PIN is stored only as a salted PBKDF2 hash and is a privacy lock, not encryption.
- Files are written only through the system *Save as* dialog, with a name restricted to plain `.csv` or `.json`.
- Updates: the app downloads `update.json` and `update.json.sig` from the update servers it knows (the owner's own servers first, GitHub releases last) and trusts a manifest only if its Ed25519 signature verifies with the public key built into the app (`electron/update-public-key.pem`). The highest signed version wins; a server cannot offer anything the key did not sign. The installer must match the signed SHA-256 and the signed size, may only come from an address on the allowed list over https (redirects included), and is only then started (Windows installer, silently); the app closes itself so it can be replaced. The signed manifest may announce new update servers; they are remembered only after the signature was verified, and an older manifest cannot replace the list. A build without a public key has updates switched off. The private key lives only on the owner's computer; if it leaks, report it so a new key can be issued and apps re-released.
- Hardening: the page policy forbids inline and remote scripts and inline style blocks; new windows, frames and web views are always denied; the shipped build turns off Electron's run-as-node, Node inspector, extra file-protocol privileges and loading code from outside the app archive.
- Backups: the optional encrypted backup uses AES-256-GCM with a key from PBKDF2-SHA-256 (600,000 rounds, random salt); the password is never stored and cannot be recovered.
