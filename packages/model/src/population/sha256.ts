// Pure TypeScript SHA-256 (FIPS 180-4) and deterministic unit draws in [0, 1).
// Keeps @noopolis/model free of node:crypto so the same draws run in Node and browsers.

// The round constants and message words are kept as signed 32-bit integers: every sum is taken `| 0`, so the rounds
// stay in V8's int32 arithmetic (a `>>> 0` above 2^31 leaves it for doubles). The digest bits are the same.
const K = new Int32Array([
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
const words = new Int32Array(64);
const hashState = new Uint32Array(8);
let blockBuffer = new Uint8Array(256);
let blockView = new DataView(blockBuffer.buffer);
let asciiBuffer = new Uint8Array(256);

// One block's first 16 words for a message of at most 55 bytes (every stream key a draw hashes): its bytes, the 0x80
// end marker and its bit length, read straight into the words with no padded copy.
function singleBlockWords(bytes: Uint8Array, len: number): void {
  const whole = len >> 2;
  for (let i = 0; i < whole; i++) {
    const at = i << 2;
    words[i] = (bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!;
  }
  for (let i = whole; i < 16; i++) {
    let word = 0;
    for (let b = 0; b < 4; b++) {
      const at = (i << 2) + b;
      word = (word << 8) | (at < len ? bytes[at]! : at === len ? 0x80 : 0);
    }
    words[i] = word;
  }
  words[15] = len * 8;
}

function sha256Core(bytes: Uint8Array, len: number): void {
  const padded = ((len + 9 + 63) >> 6) << 6;
  if (padded > 64) {
    if (padded > blockBuffer.length) {
      blockBuffer = new Uint8Array(padded);
      blockView = new DataView(blockBuffer.buffer);
    }
    blockBuffer.set(bytes.subarray(0, len), 0);
    blockBuffer[len] = 0x80;
    blockBuffer.fill(0, len + 1, padded);
    const bitLen = len * 8;
    blockView.setUint32(padded - 8, Math.floor(bitLen / 0x100000000), false);
    blockView.setUint32(padded - 4, bitLen >>> 0, false);
  }

  let h0 = H0_0 | 0, h1 = H0_1 | 0, h2 = H0_2 | 0, h3 = H0_3 | 0, h4 = H0_4 | 0, h5 = H0_5 | 0, h6 = H0_6 | 0, h7 = H0_7 | 0;
  for (let offset = 0; offset < padded; offset += 64) {
    if (padded === 64) singleBlockWords(bytes, len);
    else for (let i = 0; i < 16; i++) words[i] = blockView.getInt32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = words[i - 15]!, w2 = words[i - 2]!;
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      words[i] = (words[i - 16]! + s0 + words[i - 7]! + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + K[i]! + words[i]!) | 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  hashState[0] = h0; hashState[1] = h1; hashState[2] = h2; hashState[3] = h3;
  hashState[4] = h4; hashState[5] = h5; hashState[6] = h6; hashState[7] = h7;
}

function encodeKey(key: string): { bytes: Uint8Array; len: number } {
  const len = key.length;
  if (len > asciiBuffer.length) asciiBuffer = new Uint8Array(Math.max(len, asciiBuffer.length * 2));
  for (let i = 0; i < len; i++) {
    const code = key.charCodeAt(i);
    if (code >= 0x80) {
      const encoded = encoder.encode(key);
      return { bytes: encoded, len: encoded.length };
    }
    asciiBuffer[i] = code;
  }
  return { bytes: asciiBuffer, len };
}

/** SHA-256 digest of `bytes` as a fresh 32-byte Uint8Array. */
export function sha256Bytes(bytes: Uint8Array): Uint8Array {
  sha256Core(bytes, bytes.length);
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) view.setUint32(i * 4, hashState[i]!, false);
  return out;
}

/** Lowercase hex SHA-256 of UTF-8 text. */
export function sha256Hex(text: string): string {
  const { bytes, len } = encodeKey(text);
  sha256Core(bytes, len);
  let hex = "";
  for (let i = 0; i < 8; i++) hex += hashState[i]!.toString(16).padStart(8, "0");
  return hex;
}

/** One deterministic draw in [0, 1) from a stream key, matching Simfile's 53-bit SHA-256 draw. */
export function drawUnitForStream(key: string): number {
  const { bytes, len } = encodeKey(key);
  return drawUnitForBytes(bytes, len);
}

/** The same draw from a key already in UTF-8: the first `len` bytes of `bytes`. */
export function drawUnitForBytes(bytes: Uint8Array, len: number): number {
  sha256Core(bytes, len);
  return (hashState[0]! * 0x200000 + (hashState[1]! >>> 11)) / TWO_POW_53;
}
