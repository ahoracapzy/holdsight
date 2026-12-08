'use strict';
// Pure security helpers for the desktop shell. No Electron imports, so they can be unit-tested anywhere.

const path = require('node:path');

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const ALLOWED_METHODS = new Set(['GET', 'POST']);

// The only servers the app ever talks to (price, exchange-rate, node, explorer and release-check services).
// test/security.test.mjs checks that this list matches the hosts used by the data layer, so it cannot drift.
const ALLOWED_HOSTS = new Set([
  'coins.llama.fi', 'api.llama.fi', 'api.frankfurter.dev', 'api.frankfurter.app', 'api.routescan.io',
  'mempool.space', 'blockstream.info', 'api.trongrid.io',
  'litecoinspace.org', 'api.blockcypher.com', 'xrplcluster.com', 's1.ripple.com',
  'ethereum-rpc.publicnode.com', 'eth.llamarpc.com', 'cloudflare-eth.com',
  'bsc-rpc.publicnode.com', 'bsc-dataseed.binance.org', 'bsc-dataseed1.defibit.io',
  'polygon-bor-rpc.publicnode.com', 'polygon-rpc.com',
  'arbitrum-one-rpc.publicnode.com', 'arb1.arbitrum.io',
  'optimism-rpc.publicnode.com', 'mainnet.optimism.io',
  'base-rpc.publicnode.com', 'mainnet.base.org',
  'avalanche-c-chain-rpc.publicnode.com', 'api.avax.network',
  'solana-rpc.publicnode.com', 'api.mainnet-beta.solana.com',
  'gnosis-rpc.publicnode.com', 'rpc.gnosischain.com',
  'linea-rpc.publicnode.com', 'rpc.linea.build',
  'scroll-rpc.publicnode.com', 'rpc.scroll.io',
  'zksync-era-rpc.publicnode.com', 'mainnet.era.zksync.io',
  'mantle-rpc.publicnode.com', 'rpc.mantle.xyz',
  'blast-rpc.publicnode.com', 'rpc.blast.io',
]);

/** True when the app is allowed to contact this host. Blockscout instances (eth.blockscout.com, ...) are matched by suffix. */
function isAllowedHost(hostname) {
  const host = String(hostname).toLowerCase();
  return ALLOWED_HOSTS.has(host) || /^[a-z0-9-]+\.blockscout\.com$/.test(host);
}

/** A file name the UI may ask the user to save: plain letters, digits, dots and dashes, ending in .csv or .json. */
function isSafeSaveName(name) {
  return typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,78}\.(csv|json)$/.test(name) && !name.includes('..');
}

/** True for hosts that must never be reachable from the app: loopback, private ranges, link-local, local names. */
function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  // Every data source the app uses has a domain name. IPv6 literals come in too many disguised forms
  // (e.g. ::ffff:7f00:1 is 127.0.0.1), so they are refused outright instead of being parsed one by one.
  if (host.includes(':')) return true;
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  // Numeric / hex IPv4 tricks such as 2130706433 or 0x7f000001
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  return false;
}

/** Validate a request made by the UI on behalf of the data layer. Returns an error string, or null when allowed. */
function validateFetchRequest(url, init) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    return 'Invalid URL';
  }
  if (parsed.protocol !== 'https:') return 'Only https is allowed';
  if (parsed.username || parsed.password) return 'Credentials in URL are not allowed';
  if (isPrivateHost(parsed.hostname)) return 'Local addresses are not allowed';
  if (!isAllowedHost(parsed.hostname)) return 'This server is not on the allowed list';
  const method = String((init && init.method) || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) return 'Method not allowed';
  if (init && init.body !== undefined && typeof init.body !== 'string') return 'Body must be text';
  if (init && typeof init.body === 'string' && init.body.length > 200_000) return 'Body too large';
  return null;
}

/** Only these headers may be forwarded from the UI. */
function sanitizeHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [key, value] of Object.entries(headers)) {
    const name = key.toLowerCase();
    if ((name === 'content-type' || name === 'accept') && typeof value === 'string' && value.length < 200) out[name] = value;
  }
  return out;
}

/** Only https links may be opened in the user's browser. */
function isSafeExternalUrl(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/** Map a request path inside the app protocol to a file under `root`, refusing anything that escapes it. */
function resolveAppFile(root, requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded === '/' || decoded === '' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(root, relative);
  const base = path.resolve(root) + path.sep;
  if (!resolved.startsWith(base)) return null;
  return resolved;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Explicit content type for files served from the app protocol (module scripts require a correct JavaScript type). */
function mimeFor(file) {
  return MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

module.exports = { mimeFor, MAX_BODY_BYTES, ALLOWED_HOSTS, isAllowedHost, isSafeSaveName, isPrivateHost, validateFetchRequest, sanitizeHeaders, isSafeExternalUrl, resolveAppFile };
