/**
 * End-to-end encryption for synced data. The passphrase never leaves the device; GitHub only
 * ever stores ciphertext. AES-256-GCM with a key from PBKDF2-SHA256.
 */

export const KDF_ITERATIONS = 600000;
const te = new TextEncoder();
const td = new TextDecoder();

export function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const s = atob(String(b64).replace(/\s/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

async function pipe(bytes, transform) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
}

/** A non-extractable AES key. Safe to keep in IndexedDB: it can encrypt/decrypt but never be read out. */
export async function deriveKey(passphrase, saltB64, iterations = KDF_ITERATIONS) {
  const material = await crypto.subtle.importKey('raw', te.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptJson(key, obj) {
  let bytes = te.encode(JSON.stringify(obj));
  let gzip = false;
  if (typeof CompressionStream === 'function') {
    bytes = await pipe(bytes, new CompressionStream('gzip'));
    gzip = true;
  }
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { cipher: 'AES-GCM', iv: toB64(iv), gzip, data: toB64(ct) };
}

export async function decryptJson(key, file) {
  let bytes;
  try {
    bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) }, key, fromB64(file.data)));
  } catch {
    const e = new Error('Wrong passphrase');
    e.code = 'bad-passphrase';
    throw e;
  }
  if (file.gzip) {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser is too old to read the synced data. Update it and try again.');
    bytes = await pipe(bytes, new DecompressionStream('gzip'));
  }
  return JSON.parse(td.decode(bytes));
}
