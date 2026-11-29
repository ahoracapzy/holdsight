// Password-protected backups. The file is useless without the password: AES-256-GCM, with a key made from the
// password by PBKDF2-SHA-256 (600,000 rounds, random salt). Uses only the browser's built-in crypto.

const FORMAT = 'holdsight-backup';
export const ROUNDS = 600_000;
export const MIN_PASSWORD = 8;
const MAX_ROUNDS = 5_000_000;

interface Envelope {
  format: typeof FORMAT;
  v: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; rounds: number; salt: string };
  cipher: { name: 'AES-256-GCM'; iv: string };
  data: string;
}

const toB64 = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(password: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function isEncryptedBackup(text: string): boolean {
  try {
    const e = JSON.parse(text) as Envelope;
    return !!e && e.format === FORMAT && e.v === 1;
  } catch {
    return false;
  }
}

export async function encryptBackup(plain: string, password: string, rounds = ROUNDS): Promise<string> {
  if (password.length < MIN_PASSWORD) throw new Error('Password too short');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, rounds);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plain)));
  const env: Envelope = { format: FORMAT, v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', rounds, salt: toB64(salt) }, cipher: { name: 'AES-256-GCM', iv: toB64(iv) }, data: toB64(cipher) };
  return JSON.stringify(env);
}

/** The original text, or null when the password is wrong or the file is damaged or not ours. */
export async function decryptBackup(text: string, password: string): Promise<string | null> {
  try {
    const e = JSON.parse(text) as Envelope;
    if (!e || e.format !== FORMAT || e.v !== 1 || e.kdf?.name !== 'PBKDF2' || e.kdf.hash !== 'SHA-256' || e.cipher?.name !== 'AES-256-GCM') return null;
    const rounds = e.kdf.rounds;
    if (!Number.isInteger(rounds) || rounds < 100_000 || rounds > MAX_ROUNDS) return null; // refuse absurd settings from a hostile file
    const salt = fromB64(e.kdf.salt);
    const iv = fromB64(e.cipher.iv);
    if (salt.length !== 16 || iv.length !== 12) return null;
    const key = await keyFrom(password, salt, rounds);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, fromB64(e.data) as BufferSource);
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
