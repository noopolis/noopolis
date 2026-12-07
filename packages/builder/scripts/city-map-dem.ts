// Generic Terrarium DEM terrain baker for real-city maps that declare `terrain` in city.json.
// Downloads AWS Mapzen/Terrarium PNG tiles once into .local/dem/<id>/ (gitignored), applies a 3x3
// 25th-percentile bare-earth filter + binomial smoothing, and zeroes elevation over mapped water polygons
// so lakes and rivers stay flat at datum 0 while surrounding hillsides rise at real measured elevation.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import type { CityProjection } from "@noopolis/model";
import { decodeRingGroups, encodeTerrain, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";

interface DecodedPng { width: number; height: number; bpp: number; data: Uint8Array }

function decodePngRgb(buf: Buffer): DecodedPng {
  let pos = 8, width = 0, height = 0, colorType = 2;
  const idat: Buffer[] = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const chunk = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === "IHDR") { width = chunk.readUInt32BE(0); height = chunk.readUInt32BE(4); colorType = chunk[9]!; }
    else if (type === "IDAT") idat.push(chunk);
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3, stride = width * bpp;
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!, srcOff = y * (stride + 1) + 1, dstOff = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[srcOff + i]!;
      const a = i >= bpp ? out[dstOff + i - bpp]! : 0;
      const b = y > 0 ? out[dstOff + i - stride]! : 0;
      const c = y > 0 && i >= bpp ? out[dstOff + i - stride - bpp]! : 0;
      let v = x;
      if (filter === 1) v = (x + a) & 255;
      else if (filter === 2) v = (x + b) & 255;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      out[dstOff + i] = v;
    }
  }
  return { width, height, bpp, data: out };
}

const tileXY = (lat: number, lon: number, zoom: number): [number, number] => {
  const n = 2 ** zoom, rad = (lat * Math.PI) / 180;
  return [
    Math.floor(((lon + 180) / 360) * n),
    Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n),
  ];
};

function bareEarthSmooth(grid: readonly (readonly number[])[]): number[][] {
  const rows = grid.length, cols = grid[0]?.length ?? 0;
  const pct = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const vals: number[] = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          vals.push(grid[Math.max(0, Math.min(rows - 1, r + dr))]![Math.max(0, Math.min(cols - 1, c + dc))]!);
        }
      }
      vals.sort((a, b) => a - b);
      pct[r]![c] = vals[3]!;
    }
  }
  const out = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0, wSum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const w = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
          sum += pct[Math.max(0, Math.min(rows - 1, r + dr))]![Math.max(0, Math.min(cols - 1, c + dc))]! * w;
          wSum += w;
        }
      }
      out[r]![c] = sum / wSum;
    }
  }
  return out;
}

/** Downloads needed zoom-12 Terrarium DEM tiles into .local/dem/<id>/ and returns an encoded terrain grid. */
export async function bakeDemTerrain(
  id: string,
  proj: CityProjection,
  bounds: readonly [number, number, number, number],
  waterRingsFlat: readonly number[],
): Promise<NonNullable<CityMapFile["terrain"]>> {
  const [left, right, near, far] = bounds;
  const [nLat, wLon] = proj.unproject(left, near);
  const [sLat, eLon] = proj.unproject(right, far);
  const zoom = 12;
  const [tx0, ty0] = tileXY(Math.max(nLat, sLat), Math.min(wLon, eLon), zoom);
  const [tx1, ty1] = tileXY(Math.min(nLat, sLat), Math.max(wLon, eLon), zoom);
  const demDir = new URL(`../../../.local/dem/${id}/`, import.meta.url);
  await mkdir(demDir, { recursive: true });

  const tiles = new Map<string, DecodedPng>();
  for (let tx = tx0; tx <= tx1; tx++) {
    for (let ty = ty0; ty <= ty1; ty++) {
      const file = new URL(`${zoom}_${tx}_${ty}.png`, demDir);
      if (!existsSync(file)) {
        const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${tx}/${ty}.png`;
        const res = await fetch(url, { headers: { "User-Agent": "noopolis-map-bake/1" }, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw Error(`Terrarium DEM fetch failed (${res.status}): ${url}`);
        await writeFile(file, Buffer.from(await res.arrayBuffer()));
      }
      tiles.set(`${tx},${ty}`, decodePngRgb(await readFile(file)));
    }
  }

  const n = 2 ** zoom;
  const pixelElev = (tx: number, ty: number, px: number, py: number): number | null => {
    const tile = tiles.get(`${tx},${ty}`);
    if (!tile) return null;
    const cx = Math.max(0, Math.min(tile.width - 1, px)), cy = Math.max(0, Math.min(tile.height - 1, py));
    const o = (cy * tile.width + cx) * tile.bpp;
    return (tile.data[o]! * 256 + tile.data[o + 1]! + tile.data[o + 2]! / 256) - 32768;
  };
  const elevAt = (lat: number, lon: number): number => {
    const rad = (lat * Math.PI) / 180;
    const fx = ((lon + 180) / 360) * n;
    const fy = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
    const tx = Math.floor(fx), ty = Math.floor(fy);
    const gx = (fx - tx) * 256, gy = (fy - ty) * 256;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0;
    const get = (dx: number, dy: number): number => {
      let cx = x0 + dx, cy = y0 + dy, ntx = tx, nty = ty;
      if (cx >= 256) { cx -= 256; ntx++; }
      if (cy >= 256) { cy -= 256; nty++; }
      return pixelElev(ntx, nty, cx, cy) ?? pixelElev(tx, ty, x0, y0) ?? 0;
    };
    return (get(0, 0) * (1 - u) + get(1, 0) * u) * (1 - v) + (get(0, 1) * (1 - u) + get(1, 1) * u) * v;
  };

  const waterPolys = decodeRingGroups(waterRingsFlat);
  const inWater = (p: P): boolean =>
    waterPolys.some((rings) => rings[0] && pointInPolygon(p, rings[0]) && !rings.slice(1).some((hole) => pointInPolygon(p, hole)));

  const cols = 64, rows = 48;
  const raw: number[][] = [];
  const waterMask: boolean[][] = [];
  let minWater = Infinity, minAll = Infinity;
  for (let r = 0; r < rows; r++) {
    const z = near + ((far - near) * r) / (rows - 1);
    const row: number[] = [], wRow: boolean[] = [];
    for (let c = 0; c < cols; c++) {
      const x = left + ((right - left) * c) / (cols - 1);
      const [lat, lon] = proj.unproject(x, z);
      const e = elevAt(lat, lon);
      const w = inWater([x, z]);
      row.push(e);
      wRow.push(w);
      if (w && e < minWater) minWater = e;
      if (e < minAll) minAll = e;
    }
    raw.push(row);
    waterMask.push(wRow);
  }
  const datum = Number.isFinite(minWater) ? minWater : minAll;
  const smoothed = bareEarthSmooth(raw);
  const dm: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = waterMask[r]![c] ? 0 : Math.max(0, smoothed[r]![c]! - datum);
      dm.push(Math.round(h * 10));
    }
  }
  return encodeTerrain(cols, rows, dm);
}
