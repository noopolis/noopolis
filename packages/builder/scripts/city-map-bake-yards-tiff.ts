// Minimal pure-Node reader for 32-bit float GeoTIFF rasters (PDOK AHN dsm_05m / dtm_05m).
// Handles uncompressed and zlib/deflate (compression 8 or 32946) striped or tiled Float32 TIFFs.
import { inflateSync } from "node:zlib";

export interface FloatRaster {
  width: number;
  height: number;
  data: Float32Array;
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

export function readFloat32Tiff(buf: Buffer): FloatRaster {
  const le = buf.toString("ascii", 0, 2) === "II";
  if (!le && buf.toString("ascii", 0, 2) !== "MM") throw new Error("Not a TIFF file");
  const u16 = (o: number): number => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o: number): number => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  if (u16(2) !== 42) throw new Error("Unsupported TIFF magic: " + u16(2));
  const ifdOff = u32(4);
  const count = u16(ifdOff);

  const tags = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const off = ifdOff + 2 + i * 12;
    const tag = u16(off);
    const type = u16(off + 2);
    const n = u32(off + 4);
    const elemSize = TYPE_SIZE[type] ?? 1;
    const totalBytes = n * elemSize;
    const valOff = totalBytes <= 4 ? off + 8 : u32(off + 8);
    const vals: number[] = [];
    for (let k = 0; k < n; k++) {
      const p = valOff + k * elemSize;
      if (type === 3) vals.push(u16(p));
      else if (type === 4) vals.push(u32(p));
      else if (type === 1) vals.push(buf[p]!);
    }
    tags.set(tag, vals);
  }

  const width = tags.get(256)?.[0] ?? 0;
  const height = tags.get(257)?.[0] ?? 0;
  const bps = tags.get(258)?.[0] ?? 32;
  const compression = tags.get(259)?.[0] ?? 1;
  const predictor = tags.get(317)?.[0] ?? 1;
  if (!width || !height || bps !== 32) {
    throw new Error(`Unsupported TIFF layout: ${width}x${height} bps=${bps}`);
  }

  const uncompress = (raw: Buffer): Buffer => {
    if (compression === 1) return raw;
    if (compression === 8 || compression === 32946) return inflateSync(raw);
    throw new Error("Unsupported TIFF compression: " + compression);
  };

  const decodeFloatRow = (src: Buffer, byteOff: number, rowW: number, dst: Float32Array, dstOff: number): void => {
    if (predictor === 3) {
      const row = Buffer.allocUnsafe(rowW * 4);
      for (let i = 0; i < rowW * 4; i++) {
        row[i] = i === 0 ? src[byteOff]! : (src[byteOff + i]! + row[i - 1]!) & 0xff;
      }
      const tmp = Buffer.allocUnsafe(4);
      for (let x = 0; x < rowW; x++) {
        if (le) {
          tmp[3] = row[x]!;
          tmp[2] = row[rowW + x]!;
          tmp[1] = row[rowW * 2 + x]!;
          tmp[0] = row[rowW * 3 + x]!;
        } else {
          tmp[0] = row[x]!;
          tmp[1] = row[rowW + x]!;
          tmp[2] = row[rowW * 2 + x]!;
          tmp[3] = row[rowW * 3 + x]!;
        }
        dst[dstOff + x] = le ? tmp.readFloatLE(0) : tmp.readFloatBE(0);
      }
      return;
    }
    for (let x = 0; x < rowW; x++) {
      const p = byteOff + x * 4;
      dst[dstOff + x] = le ? src.readFloatLE(p) : src.readFloatBE(p);
    }
  };

  const data = new Float32Array(width * height);
  const stripOffsets = tags.get(273);
  const stripCounts = tags.get(279);
  if (stripOffsets && stripCounts) {
    const rps = tags.get(278)?.[0] ?? height;
    for (let s = 0; s < stripOffsets.length; s++) {
      const raw = uncompress(buf.subarray(stripOffsets[s]!, stripOffsets[s]! + stripCounts[s]!));
      const y0 = s * rps;
      const rows = Math.min(rps, height - y0);
      for (let r = 0; r < rows; r++) decodeFloatRow(raw, r * width * 4, width, data, (y0 + r) * width);
    }
    return { width, height, data };
  }

  const tileOffsets = tags.get(324);
  const tileCounts = tags.get(325);
  const tileW = tags.get(322)?.[0] ?? 0;
  const tileH = tags.get(323)?.[0] ?? 0;
  if (tileOffsets && tileCounts && tileW && tileH) {
    const tilesX = Math.ceil(width / tileW);
    for (let t = 0; t < tileOffsets.length; t++) {
      const raw = uncompress(buf.subarray(tileOffsets[t]!, tileOffsets[t]! + tileCounts[t]!));
      const tx = (t % tilesX) * tileW;
      const ty = Math.floor(t / tilesX) * tileH;
      const copyW = Math.min(tileW, width - tx);
      const copyH = Math.min(tileH, height - ty);
      const rowBuf = new Float32Array(tileW);
      for (let r = 0; r < copyH; r++) {
        decodeFloatRow(raw, r * tileW * 4, tileW, rowBuf, 0);
        data.set(rowBuf.subarray(0, copyW), (ty + r) * width + tx);
      }
    }
    return { width, height, data };
  }

  throw new Error("TIFF has neither strips nor tiles");
}
