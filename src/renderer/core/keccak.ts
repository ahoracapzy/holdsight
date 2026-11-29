// Keccak-256 (the hash Ethereum uses) and the ENS "namehash". Small, dependency-free, checked against known test vectors.

const MASK = (1n << 64n) - 1n;
const RC: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROTC = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14, 27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44];
const PILN = [10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4, 15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1];

function rotl(x: bigint, n: number): bigint {
  const s = BigInt(n);
  return ((x << s) | (x >> (64n - s))) & MASK;
}

function permute(st: bigint[]): void {
  const bc: bigint[] = new Array(5).fill(0n);
  for (let round = 0; round < 24; round++) {
    for (let i = 0; i < 5; i++) bc[i] = st[i]! ^ st[i + 5]! ^ st[i + 10]! ^ st[i + 15]! ^ st[i + 20]!;
    for (let i = 0; i < 5; i++) {
      const t = bc[(i + 4) % 5]! ^ rotl(bc[(i + 1) % 5]!, 1);
      for (let j = 0; j < 25; j += 5) st[j + i] = st[j + i]! ^ t;
    }
    let t = st[1]!;
    for (let i = 0; i < 24; i++) {
      const j = PILN[i]!;
      const next = st[j]!;
      st[j] = rotl(t, ROTC[i]!);
      t = next;
    }
    for (let j = 0; j < 25; j += 5) {
      for (let i = 0; i < 5; i++) bc[i] = st[j + i]!;
      for (let i = 0; i < 5; i++) st[j + i] = st[j + i]! ^ (~bc[(i + 1) % 5]! & MASK & bc[(i + 2) % 5]!);
    }
    st[0] = st[0]! ^ RC[round]!;
  }
}

export function keccak256(data: Uint8Array): Uint8Array {
  const rate = 136;
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate);
  padded.set(data);
  padded[data.length] = 0x01;
  padded[padded.length - 1] = padded[padded.length - 1]! | 0x80;
  const st: bigint[] = new Array(25).fill(0n);
  for (let offset = 0; offset < padded.length; offset += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let b = 7; b >= 0; b--) lane = (lane << 8n) | BigInt(padded[offset + i * 8 + b]!);
      st[i] = st[i]! ^ lane;
    }
    permute(st);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) for (let b = 0; b < 8; b++) out[i * 8 + b] = Number((st[i]! >> BigInt(8 * b)) & 0xffn);
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** ENS namehash (EIP-137). Returns the node as a 64-character hex string, without 0x. */
export function namehash(name: string): string {
  let node: Uint8Array = new Uint8Array(32);
  if (name !== '') {
    const enc = new TextEncoder();
    for (const label of name.split('.').reverse()) {
      const joined = new Uint8Array(64);
      joined.set(node);
      joined.set(keccak256(enc.encode(label)), 32);
      node = keccak256(joined);
    }
  }
  return bytesToHex(node);
}
