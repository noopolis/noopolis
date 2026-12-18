// A zip written as a stream, a file at a time, in the ZIP64 format: a long run's record holds files and an archive past
// 4 GB, which the plain format cannot address. A long record never exists as text: each spool deflates what it is given
// as the run steps and keeps only the compressed bytes, in blobs a browser may keep on disk. A file is its pieces'
// deflate streams one after another (each ends on a byte boundary, none is the last block) and an empty last block;
// its checksum is the pieces' checksums combined.
import { Deflate } from "fflate";
import type { RecordSpool } from "./live-types.ts";

/** One zip entry: literal text and spools, in order. */
export interface ZipEntry { path: string; parts: readonly (string | RecordSpool)[] }

const PIECE = 1 << 22;
const ZIP64 = 0xffffffff;
const LAST_BLOCK = new Uint8Array([0x03, 0x00]);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crcUpdate = (crc: number, bytes: Uint8Array): number => {
  let c = ~crc;
  for (let at = 0; at < bytes.length; at++) c = CRC_TABLE[(c ^ bytes[at]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
};
const gf2Times = (matrix: readonly number[], vector: number): number => {
  let sum = 0;
  for (let at = 0; vector; at++, vector >>>= 1) if (vector & 1) sum ^= matrix[at]!;
  return sum >>> 0;
};
const gf2Square = (matrix: readonly number[]): number[] => matrix.map((row) => gf2Times(matrix, row));
/** The checksum of two pieces of text one after the other, from each one's checksum and the second's length (zlib's crc32_combine). */
export function crcCombine(first: number, second: number, secondLength: number): number {
  if (secondLength <= 0) return first;
  let odd = [0xedb88320, ...Array.from({ length: 31 }, (_, n) => 2 ** n)];
  let even = gf2Square(odd);
  odd = gf2Square(even);
  let crc = first, length = secondLength;
  for (;;) {
    even = gf2Square(odd);
    if (length % 2) crc = gf2Times(even, crc);
    length = Math.floor(length / 2);
    if (!length) break;
    odd = gf2Square(even);
    if (length % 2) crc = gf2Times(odd, crc);
    length = Math.floor(length / 2);
    if (!length) break;
  }
  return (crc ^ second) >>> 0;
}

/** A piece of a file, deflated: its compressed blobs, the length and checksum of its text. */
interface Deflated { blobs: Blob[]; size: number; crc: number }

/** A spool that deflates its text as it is written and keeps only the compressed bytes, in blobs of a few megabytes. */
export class DeflateSpool implements RecordSpool {
  readonly #encoder = new TextEncoder();
  readonly #deflate: Deflate;
  #blobs: Blob[] = [];
  #pending: Uint8Array[] = [];
  #pendingSize = 0;
  #size = 0;
  #crc = 0;
  #sealed = false;
  constructor() {
    this.#deflate = new Deflate({ level: 1 }, (data) => this.#append(data));
  }
  #append(data: Uint8Array): void {
    this.#pending.push(data);
    this.#pendingSize += data.length;
    if (this.#pendingSize >= PIECE) this.#keep();
  }
  #keep(): void {
    if (this.#pendingSize) this.#blobs.push(new Blob(this.#pending as BlobPart[]));
    this.#pending = [];
    this.#pendingSize = 0;
  }
  write(text: string): void {
    if (this.#sealed) throw Error("A sealed spool takes no more text.");
    if (!text) return;
    const bytes = this.#encoder.encode(text);
    this.#crc = crcUpdate(this.#crc, bytes);
    this.#size += bytes.length;
    this.#deflate.push(bytes);
  }
  /** Ends the deflate stream on a byte boundary, not as its last block, and hands the piece over once. */
  seal(): Deflated {
    if (this.#sealed) throw Error("A spool is sealed once.");
    this.#sealed = true;
    if (this.#size) {
      // fflate 0.8.3's `flush(true)` writes its empty stored block at a wrong bit offset whenever the byte it holds back
      // is not zero. A plain flush leaves that byte and its bit count in the stream state (`s.r`: count | byte << 3),
      // so the spool writes it and the empty stored block (three zero header bits, then 00 00 FF FF) itself.
      this.#deflate.flush();
      const state: unknown = Reflect.get(this.#deflate, "s");
      const held = Number(state && typeof state === "object" ? Reflect.get(state, "r") : 0) || 0, bits = held & 7;
      this.#append(new Uint8Array([...(bits ? [held >> 3] : []), ...(bits === 0 || bits > 5 ? [0] : []), 0, 0, 0xff, 0xff]));
    }
    this.#keep();
    const blobs = this.#blobs;
    this.#blobs = [];
    return { blobs, size: this.#size, crc: this.#crc };
  }
}

function deflatedText(text: string): Deflated {
  const spool = new DeflateSpool();
  spool.write(text);
  return spool.seal();
}

// DOS time and date of now, as zip headers carry them.
function dosStamp(): { time: number; date: number } {
  const now = new Date();
  return {
    time: (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
    date: ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
  };
}

class Bytes {
  readonly view: DataView;
  readonly bytes: Uint8Array;
  #at = 0;
  constructor(size: number) {
    this.bytes = new Uint8Array(size);
    this.view = new DataView(this.bytes.buffer);
  }
  u16(value: number): this { this.view.setUint16(this.#at, value, true); this.#at += 2; return this; }
  u32(value: number): this { this.view.setUint32(this.#at, value >>> 0, true); this.#at += 4; return this; }
  u64(value: number): this { this.view.setBigUint64(this.#at, BigInt(value), true); this.#at += 8; return this; }
  raw(value: Uint8Array): this { this.bytes.set(value, this.#at); this.#at += value.length; return this; }
}

interface Written { name: Uint8Array; crc: number; compressed: number; size: number; offset: number }

/**
 * Writes `entries` as one ZIP64 archive to `out`, in pieces of about four megabytes. Each spool part must be a
 * `DeflateSpool`; writing one seals it and lets its blobs go as they are written.
 */
export async function writeZip(entries: Iterable<ZipEntry>, out: (bytes: Uint8Array) => void): Promise<void> {
  const { time, date } = dosStamp();
  const encoder = new TextEncoder();
  const written: Written[] = [];
  let offset = 0, pending: Uint8Array[] = [], pendingSize = 0;
  const emit = (bytes: Uint8Array, flush = false): void => {
    if (bytes.length) { pending.push(bytes); pendingSize += bytes.length; offset += bytes.length; }
    if (pendingSize >= PIECE || (flush && pendingSize)) {
      const joined = new Uint8Array(pendingSize);
      let at = 0;
      for (const piece of pending) { joined.set(piece, at); at += piece.length; }
      pending = []; pendingSize = 0;
      out(joined);
    }
  };
  for (const entry of entries) {
    const name = encoder.encode(entry.path), start = offset, header = 30 + name.length + 20;
    // Sizes follow the data (flag 3) in a ZIP64 descriptor; names are UTF-8 (flag 11).
    emit(new Bytes(header).u32(0x04034b50).u16(45).u16(0x0808).u16(8).u16(time).u16(date)
      .u32(0).u32(ZIP64).u32(ZIP64).u16(name.length).u16(20).raw(name).u16(1).u16(16).u64(0).u64(0).bytes);
    let crc = 0, size = 0;
    for (const part of entry.parts) {
      if (typeof part !== "string" && !(part instanceof DeflateSpool)) throw Error("The zip writer cannot read a spool of " + entry.path + ".");
      const piece = typeof part === "string" ? deflatedText(part) : part.seal();
      for (let at = 0; at < piece.blobs.length; at++) {
        emit(new Uint8Array(await piece.blobs[at]!.arrayBuffer()));
        piece.blobs[at] = new Blob();
      }
      crc = crcCombine(crc, piece.crc, piece.size);
      size += piece.size;
    }
    emit(LAST_BLOCK);
    const compressed = offset - start - header;
    emit(new Bytes(24).u32(0x08074b50).u32(crc).u64(compressed).u64(size).bytes);
    written.push({ name, crc, compressed, size, offset: start });
  }
  const directory = offset;
  for (const file of written) {
    emit(new Bytes(46 + file.name.length + 28).u32(0x02014b50).u16(45).u16(45).u16(0x0808).u16(8).u16(time).u16(date)
      .u32(file.crc).u32(ZIP64).u32(ZIP64).u16(file.name.length).u16(28).u16(0).u16(0).u16(0).u32(0).u32(ZIP64)
      .raw(file.name).u16(1).u16(24).u64(file.size).u64(file.compressed).u64(file.offset).bytes);
  }
  const end = offset, size = end - directory;
  emit(new Bytes(56 + 20 + 22)
    .u32(0x06064b50).u64(44).u16(45).u16(45).u32(0).u32(0).u64(written.length).u64(written.length).u64(size).u64(directory)
    .u32(0x07064b50).u32(0).u64(end).u32(1)
    .u32(0x06054b50).u16(0).u16(0).u16(0xffff).u16(0xffff).u32(ZIP64).u32(ZIP64).u16(0).bytes, true);
}

/** A run starts with its playback. Read its ZIP64 size from the directory so even a multi-GB entry can be
 * inflated without holding the archive, or searching compressed bytes for a descriptor signature. Older
 * archives without this writer's ZIP64 footer and first entry use the ordinary zip reader. */
export async function firstZipStream(file: Blob, path: string): Promise<ReadableStream<Uint8Array> | undefined> {
  const endSize = 56 + 20 + 22;
  if (file.size < endSize || typeof DecompressionStream === "undefined") return;
  const end = new DataView(await file.slice(-endSize).arrayBuffer());
  if (end.getUint32(0, true) !== 0x06064b50 || end.getUint32(56, true) !== 0x07064b50) return;
  const directory = Number(end.getBigUint64(48, true));
  const length = new TextEncoder().encode(path).length, extra = 46 + length;
  const entry = new DataView(await file.slice(directory, directory + extra + 28).arrayBuffer());
  if (entry.getUint32(0, true) !== 0x02014b50 || entry.getUint16(10, true) !== 8 || entry.getUint16(28, true) !== length
    || new TextDecoder().decode(new Uint8Array(entry.buffer, 46, length)) !== path || entry.getUint16(extra, true) !== 1
    || entry.getUint16(extra + 2, true) !== 24 || entry.getBigUint64(extra + 20, true) !== 0n) return;
  const size = Number(entry.getBigUint64(extra + 12, true));
  const start = 30 + length + 20;
  if (start + size > directory) throw Error("The run zip has an invalid playback length.");
  return file.slice(start, start + size).stream().pipeThrough(new DecompressionStream("deflate-raw"));
}
