// Pure TypeScript SHA-256 (FIPS 180-4) and deterministic unit draws in [0, 1).
// Keeps @noopolis/model free of node:crypto so the same draws run in Node and browsers.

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

const H0_0 = 0x6a09e667, H0_1 = 0xbb67ae85, H0_2 = 0x3c6ef372, H0_3 = 0xa54ff53a;
const H0_4 = 0x510e527f, H0_5 = 0x9b05688c, H0_6 = 0x1f83d9ab, H0_7 = 0x5be0cd19;
const TWO_POW_53 = 2 ** 53;
const encoder = new TextEncoder();
const words = new Uint32Array(64);
const hashState = new Uint32Array(8);

const rotr = (value: number, bits: number): number => (value >>> bits) | (value << (32 - bits));

// A message buffer hashed in place: its first `length` bytes are the message, and it keeps room after them
// for the padding (and, for a stream prefix, for each suffix).
interface KeyBuffer { bytes: Uint8Array; length: number }
const oneShot: KeyBuffer = { bytes: new Uint8Array(256), length: 0 };
const stream: KeyBuffer = { bytes: new Uint8Array(256), length: 0 };

function reserve(buffer: KeyBuffer, bytes: number): void {
  if (bytes + 72 <= buffer.bytes.length) return;
  const grown = new Uint8Array(Math.max(bytes + 72, buffer.bytes.length * 2));
  grown.set(buffer.bytes.subarray(0, buffer.length));
  buffer.bytes = grown;
}

// Writes UTF-8 `text` at `offset` and sets the buffer's message length to its end.
function write(buffer: KeyBuffer, text: string, offset: number): void {
  const len = text.length;
  reserve(buffer, offset + len * 3);
  const bytes = buffer.bytes;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x80) {
      buffer.length = offset + encoder.encodeInto(text, bytes.subarray(offset)).written;
      return;
    }
    bytes[offset + i] = code;
  }
  buffer.length = offset + len;
}

// Pads the message in place and hashes it, leaving the digest words in `hashState`.
function compress(bytes: Uint8Array, len: number): void {
  const padded = ((len + 9 + 63) >> 6) << 6;
  bytes[len] = 0x80;
  bytes.fill(0, len + 1, padded);
  const bitLen = len * 8, high = Math.floor(bitLen / 0x100000000);
  bytes[padded - 8] = high >>> 24; bytes[padded - 7] = high >>> 16; bytes[padded - 6] = high >>> 8; bytes[padded - 5] = high;
  bytes[padded - 4] = bitLen >>> 24; bytes[padded - 3] = bitLen >>> 16; bytes[padded - 2] = bitLen >>> 8; bytes[padded - 1] = bitLen;

  let h0 = H0_0, h1 = H0_1, h2 = H0_2, h3 = H0_3, h4 = H0_4, h5 = H0_5, h6 = H0_6, h7 = H0_7;
  for (let offset = 0; offset < padded; offset += 64) {
    for (let i = 0, at = offset; i < 16; i++, at += 4) words[i] = (bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!;
    for (let i = 16; i < 64; i++) {
      const w15 = words[i - 15]!, w2 = words[i - 2]!;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      words[i] = (words[i - 16]! + s0 + words[i - 7]! + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + K[i]! + words[i]!) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  hashState[0] = h0; hashState[1] = h1; hashState[2] = h2; hashState[3] = h3;
  hashState[4] = h4; hashState[5] = h5; hashState[6] = h6; hashState[7] = h7;
}

const unit = (): number => (hashState[0]! * 0x200000 + (hashState[1]! >>> 11)) / TWO_POW_53;

/** SHA-256 digest of `bytes` as a fresh 32-byte Uint8Array. */
export function sha256Bytes(bytes: Uint8Array): Uint8Array {
  reserve(oneShot, bytes.length);
  oneShot.bytes.set(bytes);
  compress(oneShot.bytes, bytes.length);
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) view.setUint32(i * 4, hashState[i]!, false);
  return out;
}

/** Lowercase hex SHA-256 of UTF-8 text. */
export function sha256Hex(text: string): string {
  write(oneShot, text, 0);
  compress(oneShot.bytes, oneShot.length);
  let hex = "";
  for (let i = 0; i < 8; i++) hex += hashState[i]!.toString(16).padStart(8, "0");
  return hex;
}

/** One deterministic draw in [0, 1) from a stream key, matching Simfile's 53-bit SHA-256 draw. */
export function drawUnitForStream(key: string): number {
  write(oneShot, key, 0);
  compress(oneShot.bytes, oneShot.length);
  return unit();
}

/** The UTF-8 bytes of a stream key's ending, for `drawUnitForSuffix`. */
export const streamSuffix = (text: string): Uint8Array => encoder.encode(text);

let prefixLength = 0;

/** Sets the start the next `drawUnitForSuffix` keys share, so the draws of one member encode it once. */
export function setStreamPrefix(prefix: string): void {
  write(stream, prefix, 0);
  prefixLength = stream.length;
}

/** `drawUnitForStream(prefix + suffix)` for the prefix last set, without building the key. */
export function drawUnitForSuffix(suffix: Uint8Array): number {
  const len = prefixLength + suffix.length;
  reserve(stream, len);
  stream.bytes.set(suffix, prefixLength);
  compress(stream.bytes, len);
  return unit();
}
