// Address detection and validation, with no external dependencies.
// Checks real checksums (Base58Check, Bech32/Bech32m) so typos are caught before any network call.

import type { ChainKind } from './types.js';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
// The XRP Ledger uses the same 58 characters in another order, so its addresses start with "r".
const XRP_B58 = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';
const mapOf = (alphabet: string): Record<string, number> => Object.fromEntries([...alphabet].map((c, i) => [c, i]));
const B58_MAP = mapOf(B58);
const XRP_MAP = mapOf(XRP_B58);

/** Decode a Base58 string to bytes. Returns null on invalid characters. */
export function base58Decode(input: string, alphabet: 'bitcoin' | 'xrp' = 'bitcoin'): Uint8Array | null {
  if (input.length === 0) return null;
  const map = alphabet === 'xrp' ? XRP_MAP : B58_MAP;
  const zero = alphabet === 'xrp' ? 'r' : '1';
  let num = 0n;
  for (const ch of input) {
    const digit = map[ch];
    if (digit === undefined) return null;
    num = num * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  while (num > 0n) {
    bytes.push(Number(num & 0xffn));
    num >>= 8n;
  }
  let leadingZeros = 0;
  for (const ch of input) {
    if (ch === zero) leadingZeros++;
    else break;
  }
  for (let i = 0; i < leadingZeros; i++) bytes.push(0);
  return Uint8Array.from(bytes.reverse());
}

/** Encode bytes as Base58. */
export function base58Encode(bytes: Uint8Array): string {
  let num = 0n;
  for (const b of bytes) num = (num << 8n) | BigInt(b);
  let out = '';
  while (num > 0n) {
    out = B58[Number(num % 58n)] + out;
    num /= 58n;
  }
  for (const b of bytes) {
    if (b === 0) out = '1' + out;
    else break;
  }
  return out;
}

// ---- SHA-256 (synchronous, for Base58Check) ----

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = data.length * 8;
  const paddedLen = (((data.length + 9 + 63) >> 6) << 6) >>> 0;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[data.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(paddedLen - 4, bitLen >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as number[];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e!, 6) ^ rotr(e!, 11) ^ rotr(e!, 25);
      const ch = (e! & f!) ^ (~e! & g!);
      const t1 = (hh! + S1 + ch + K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a!, 2) ^ rotr(a!, 13) ^ rotr(a!, 22);
      const maj = (a! & b!) ^ (a! & c!) ^ (b! & c!);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d! + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a!) >>> 0;
    h[1] = (h[1]! + b!) >>> 0;
    h[2] = (h[2]! + c!) >>> 0;
    h[3] = (h[3]! + d!) >>> 0;
    h[4] = (h[4]! + e!) >>> 0;
    h[5] = (h[5]! + f!) >>> 0;
    h[6] = (h[6]! + g!) >>> 0;
    h[7] = (h[7]! + hh!) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, h[i]!);
  return out;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Decode Base58Check; returns the payload (version byte + data) or null if the checksum is wrong. */
export function base58CheckDecode(input: string, alphabet: 'bitcoin' | 'xrp' = 'bitcoin'): Uint8Array | null {
  const raw = base58Decode(input, alphabet);
  if (!raw || raw.length < 5) return null;
  const payload = raw.slice(0, raw.length - 4);
  const checksum = raw.slice(raw.length - 4);
  const expected = sha256(sha256(payload)).slice(0, 4);
  for (let i = 0; i < 4; i++) if (checksum[i] !== expected[i]) return null;
  return payload;
}

/** Convert a TRON hex address (41…, 42 hex chars) to its Base58Check "T…" form. */
export function tronHexToBase58(hex: string): string | null {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (!/^41[0-9a-fA-F]{40}$/.test(clean)) return null;
  const payload = new Uint8Array(21);
  for (let i = 0; i < 21; i++) payload[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  const checksum = sha256(sha256(payload)).slice(0, 4);
  const full = new Uint8Array(25);
  full.set(payload);
  full.set(checksum, 21);
  return base58Encode(full);
}

// ---- Bech32 / Bech32m (Bitcoin SegWit and Taproot) ----

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

function bech32Polymod(values: number[]): number {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i]!;
  }
  return chk >>> 0;
}

export function isValidBech32Address(address: string, expectedHrp = 'bc'): boolean {
  if (address !== address.toLowerCase() && address !== address.toUpperCase()) return false;
  const addr = address.toLowerCase();
  if (addr.length < 14 || addr.length > 90) return false;
  const sep = addr.lastIndexOf('1');
  if (sep < 1 || sep + 7 > addr.length) return false;
  const hrp = addr.slice(0, sep);
  if (hrp !== expectedHrp) return false;
  const data: number[] = [];
  for (const ch of addr.slice(sep + 1)) {
    const idx = BECH32_CHARSET.indexOf(ch);
    if (idx === -1) return false;
    data.push(idx);
  }
  const hrpExpanded = [...hrp].map((c) => c.charCodeAt(0) >> 5);
  hrpExpanded.push(0);
  for (const c of hrp) hrpExpanded.push(c.charCodeAt(0) & 31);
  const polymod = bech32Polymod([...hrpExpanded, ...data]);
  const witnessVersion = data[0]!;
  // Version 0 uses Bech32 (constant 1); versions 1+ use Bech32m (constant 0x2bc830a3).
  if (witnessVersion === 0) return polymod === 1;
  return polymod === 0x2bc830a3;
}

// ---- Detection ----

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;

/** Returns the address family, or null if the text is not a valid address. */
export function detectAddressKind(input: string): ChainKind | null {
  const address = input.trim();
  if (EVM_RE.test(address)) return 'evm';
  if (/^bc1/i.test(address)) return isValidBech32Address(address, 'bc') ? 'bitcoin' : null;
  if (/^ltc1/i.test(address)) return isValidBech32Address(address, 'ltc') ? 'litecoin' : null;
  // XRP Ledger: 25 to 35 characters, starts with "r", and the checksum only fits the XRP alphabet
  if (/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(address)) {
    const xrp = base58CheckDecode(address, 'xrp');
    if (xrp && xrp.length === 21 && xrp[0] === 0x00) return 'xrp';
  }
  const decoded = base58Decode(address);
  if (!decoded) return null;
  if (decoded.length === 25) {
    const payload = base58CheckDecode(address);
    if (!payload) return null;
    if (payload[0] === 0x00 || payload[0] === 0x05) return 'bitcoin';
    if (payload[0] === 0x30 || payload[0] === 0x32) return 'litecoin'; // L... and M...
    if (payload[0] === 0x1e || payload[0] === 0x16) return 'dogecoin'; // D... and 9... / A...
    if (payload[0] === 0x41) return 'tron';
    return null;
  }
  if (decoded.length === 32) return 'solana';
  return null;
}

/** EVM addresses are compared case-insensitively; others are case-sensitive. */
export function normalizeAddress(input: string, kind: ChainKind): string {
  const address = input.trim();
  return kind === 'evm' ? address.toLowerCase() : address;
}
