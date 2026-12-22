// Raster helpers for city-map-bake-yards.ts:
// AHN nDSM construction, aerial RGB/CIR sampling, de-shadowed albedo recovery,
// polyline simplification and grid component contour tracing.
import { ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { packRgb, type YardShedRoof, type YardSurface } from "../src/worlds/engines/street/layout/city-map-yards.ts";

export interface TileRaster {
  west: number;
  south: number;
  east: number;
  north: number;
  ahnW: number;
  ahnH: number;
  ndsm: Float32Array;
  imgW: number;
  imgH: number;
  summerRgb: Uint8Array;
  summerCir: Uint8Array;
  winterRgb: Uint8Array;
  winterCir: Uint8Array;
}

export function hashInt(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Fills missing DTM cells (under buildings/water) using a coarse 32 m ground grid, then returns nDSM >= 0. */
export function buildNdsm(dsm: Float32Array, dtm: Float32Array, w: number, h: number): Float32Array {
  const valid = (v: number): boolean => Number.isFinite(v) && v > -8 && v < 80;
  const cell = 64;
  const gx = Math.ceil(w / cell), gy = Math.ceil(h / cell);
  const sum = new Float64Array(gx * gy), cnt = new Uint32Array(gx * gy);
  let allSum = 0, allCnt = 0;
  for (let y = 0; y < h; y++) {
    const cy = Math.floor(y / cell) * gx;
    for (let x = 0; x < w; x++) {
      const v = dtm[y * w + x]!;
      if (!valid(v)) continue;
      const gi = cy + Math.floor(x / cell);
      sum[gi]! += v;
      cnt[gi]! += 1;
      allSum += v;
      allCnt++;
    }
  }
  const fallback = allCnt > 0 ? allSum / allCnt : 1.0;
  const grid = new Float32Array(gx * gy);
  for (let i = 0; i < grid.length; i++) grid[i] = cnt[i]! > 0 ? sum[i]! / cnt[i]! : fallback;

  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.floor(y / cell) * gx;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const s = dsm[i]!;
      if (!valid(s)) continue;
      const t = valid(dtm[i]!) ? dtm[i]! : grid[cy + Math.floor(x / cell)]!;
      out[i] = Math.max(0, s - t);
    }
  }
  return out;
}

export function sampleNdsm(r: TileRaster, rx: number, ry: number): number {
  const u = Math.floor(((rx - r.west) / (r.east - r.west)) * r.ahnW);
  const v = Math.floor(((r.north - ry) / (r.north - r.south)) * r.ahnH);
  if (u < 0 || v < 0 || u >= r.ahnW || v >= r.ahnH) return 0;
  return r.ndsm[v * r.ahnW + u]!;
}

export function sampleRgb(buf: Uint8Array, r: TileRaster, rx: number, ry: number): [number, number, number] {
  const u = Math.max(0, Math.min(r.imgW - 1, Math.floor(((rx - r.west) / (r.east - r.west)) * r.imgW)));
  const v = Math.max(0, Math.min(r.imgH - 1, Math.floor(((r.north - ry) / (r.north - r.south)) * r.imgH)));
  const off = (v * r.imgW + u) * 3;
  return [buf[off]!, buf[off + 1]!, buf[off + 2]!];
}

export function sampleNdvi(cir: Uint8Array, r: TileRaster, rx: number, ry: number): number {
  const [nir, red] = sampleRgb(cir, r, rx, ry);
  return (nir - red) / (nir + red + 1);
}

/** Classifies a single ground sample into a real yard surface kind. */
export function classifyGroundCell(
  sumNdvi: number,
  winNdvi: number,
  ndsm: number,
  winRgb: readonly [number, number, number],
  sumRgb: readonly [number, number, number],
): YardSurface {
  if (sumNdvi > 0.17) {
    if (ndsm >= 1.8) return "woods";
    if (winNdvi > 0.095 && ndsm < 0.7) return "lawn";
    return "bed";
  }
  if (winNdvi > 0.12 && ndsm < 0.7) return "lawn";
  const [wr, wg, wb] = winRgb;
  const wLum = 0.3 * wr + 0.59 * wg + 0.11 * wb;
  const [r, g, b] = wLum >= 56 ? winRgb : sumRgb;
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  if (r - g >= 12 && r - g > (g - b) * 1.15 && lum >= 48 && lum <= 155) return "brick";
  if (r - b >= 26 && g - b >= 14 && r > g + 4 && lum >= 58 && lum <= 170) return "deck";
  if (lum >= 132 && r - b >= 7 && r - b < 26) return "gravel";
  return "stone";
}

// Calibrated physical sunlit albedo anchors (sRGB 0..255) matched to real Amsterdam aerials;
// ground-shader.ts shifts lawn/bed/woods into dormant winter grey-brown when seasonGreen drops.
const ANCHOR: Readonly<Record<YardSurface, readonly [number, number, number]>> = {
  lawn: [66, 86, 46],
  bed: [62, 56, 44],
  deck: [110, 84, 60],
  brick: [104, 77, 63],
  stone: [94, 92, 88],
  gravel: [102, 96, 86],
  woods: [54, 50, 40],
};

/** Removes cast shadows & atmospheric haze from sampled aerial RGBs, applying optional isotropic sky-view factor. */
export function deshadowGroundColor(
  surface: YardSurface,
  samples: readonly (readonly [number, number, number])[],
  svf = 1,
): number {
  const anchor = ANCHOR[surface];
  if (!samples.length) return packRgb(anchor[0] * svf, anchor[1] * svf, anchor[2] * svf);
  const sorted = [...samples].sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  const start = Math.floor(sorted.length * 0.55);
  const end = Math.max(start + 1, Math.floor(sorted.length * 0.88));
  let sr = 0, sg = 0, sb = 0;
  for (let i = start; i < end; i++) {
    sr += sorted[i]![0];
    sg += sorted[i]![1];
    sb += sorted[i]![2];
  }
  const n = end - start;
  let r = sr / n, g = sg / n, b = sb / n;
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  if (lum < 72) {
    const boost = Math.min(1.75, 86 / Math.max(28, lum));
    r *= boost;
    g *= boost * 0.97;
    b *= boost * 0.86;
  } else {
    b = Math.max(0, b - 10);
    g = Math.max(0, g - 4);
  }
  const targetLum = 0.3 * anchor[0] + 0.59 * anchor[1] + 0.11 * anchor[2];
  const curLum = Math.max(20, 0.3 * r + 0.59 * g + 0.11 * b);
  const scale = Math.max(0.68, Math.min(1.22, targetLum / curLum));
  r = (r * scale * 0.65 + anchor[0] * 0.35) * svf;
  g = (g * scale * 0.65 + anchor[1] * 0.35) * svf;
  b = (b * scale * 0.65 + anchor[2] * 0.35) * svf;
  return packRgb(r, g, b);
}

/** De-shadowed roof albedo from aerial RGB for a shed or rear extension. */
export function deshadowRoofColor(roof: YardShedRoof, samples: readonly (readonly [number, number, number])[]): number {
  const fallback: readonly [number, number, number] =
    roof === "glass" ? [66, 82, 92] : roof === "pitched" ? [130, 76, 56] : [74, 73, 70];
  if (!samples.length) return packRgb(fallback[0], fallback[1], fallback[2]);
  const sorted = [...samples].sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  const mid = sorted[Math.floor(sorted.length * 0.72)]!;
  let [r, g, b] = mid;
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  if (lum < 54) {
    const k = 66 / Math.max(20, lum);
    r *= k; g *= k; b *= k * 0.9;
  } else {
    b = Math.max(0, b - 10);
  }
  const cap = roof === "flat" ? 136 : 164;
  const cur = Math.max(1, 0.3 * r + 0.59 * g + 0.11 * b);
  const k = cur > cap ? cap / cur : 1;
  return packRgb(r * k * 0.68 + fallback[0] * 0.32, g * k * 0.68 + fallback[1] * 0.32, b * k * 0.68 + fallback[2] * 0.32);
}

/** One-pass 3x3 majority filter over classified ground grid cells to remove speckles before contour tracing. */
export function smoothSurfaceGrid(grid: Int8Array, gw: number, gh: number, numClasses: number): Int8Array {
  const out = grid.slice();
  const counts = new Int32Array(numClasses);
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const cur = grid[y * gw + x]!;
      if (cur < 0) continue;
      counts.fill(0);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const v = grid[(y + oy) * gw + (x + ox)]!;
          if (v >= 0) counts[v]! += ox === 0 && oy === 0 ? 2 : 1;
        }
      }
      let best = cur, bestC = counts[cur]!;
      for (let c = 0; c < numClasses; c++) {
        if (counts[c]! > bestC + 1) { bestC = counts[c]!; best = c; }
      }
      out[y * gw + x] = best;
    }
  }
  return out;
}

/** Douglas-Peucker simplification for a closed ring or open polyline. */
export function simplifyLine(pts: readonly Point2[], eps: number, closed = false): Point2[] {
  if (pts.length <= (closed ? 4 : 2)) return [...pts];
  const distSeg = (p: Point2, a: Point2, b: Point2): number => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    if (l2 < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
  };
  const dp = (arr: readonly Point2[]): Point2[] => {
    let maxD = 0, idx = 0;
    const a = arr[0]!, b = arr[arr.length - 1]!;
    for (let i = 1; i < arr.length - 1; i++) {
      const d = distSeg(arr[i]!, a, b);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD <= eps) return [a, b];
    const left = dp(arr.slice(0, idx + 1));
    const right = dp(arr.slice(idx));
    return [...left.slice(0, -1), ...right];
  };
  if (!closed) return dp(pts);
  let far = 1, bestD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i]![0] - pts[0]![0], pts[i]![1] - pts[0]![1]);
    if (d > bestD) { bestD = d; far = i; }
  }
  const a = dp(pts.slice(0, far + 1));
  const b = dp([...pts.slice(far), pts[0]!]);
  const merged = [...a.slice(0, -1), ...b.slice(0, -1)];
  return merged.length >= 3 ? merged : [...pts];
}

/** Traces outer contours of connected foreground cells on a 2D boolean grid (in RD coords), returning simplified RD rings. */
export function traceGridComponents(
  grid: Uint8Array,
  gw: number,
  gh: number,
  x0: number,
  y0: number,
  stepM: number,
  minCells: number,
  soften = true,
): [number, number][][] {
  const visited = new Uint8Array(gw * gh);
  const rings: [number, number][][] = [];
  for (let sy = 0; sy < gh; sy++) {
    for (let sx = 0; sx < gw; sx++) {
      const start = sy * gw + sx;
      if (!grid[start] || visited[start]) continue;
      const comp: number[] = [start];
      visited[start] = 1;
      for (let q = 0; q < comp.length; q++) {
        const cur = comp[q]!;
        const cx = cur % gw, cy = (cur - cx) / gw;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const ni = ny * gw + nx;
          if (grid[ni] && !visited[ni]) { visited[ni] = 1; comp.push(ni); }
        }
      }
      if (comp.length < minCells) continue;
      const inComp = new Uint8Array(gw * gh);
      for (const c of comp) inComp[c] = 1;
      const nextMap = new Map<number, number[]>();
      const vKey = (vx: number, vy: number): number => vy * (gw + 1) + vx;
      const addEdge = (ax: number, ay: number, bx: number, by: number): void => {
        const k = vKey(ax, ay);
        const list = nextMap.get(k);
        if (list) list.push(vKey(bx, by));
        else nextMap.set(k, [vKey(bx, by)]);
      };
      for (const c of comp) {
        const cx = c % gw, cy = (c - cx) / gw;
        if (cy === 0 || !inComp[(cy - 1) * gw + cx]) addEdge(cx, cy, cx + 1, cy);
        if (cx === gw - 1 || !inComp[cy * gw + cx + 1]) addEdge(cx + 1, cy, cx + 1, cy + 1);
        if (cy === gh - 1 || !inComp[(cy + 1) * gw + cx]) addEdge(cx + 1, cy + 1, cx, cy + 1);
        if (cx === 0 || !inComp[cy * gw + cx - 1]) addEdge(cx, cy + 1, cx, cy);
      }
      let bestLoop: [number, number][] = [];
      let bestArea = 0;
      const used = new Set<string>();
      for (const [startK, outs] of nextMap) {
        for (const firstNext of outs) {
          const ek = startK + ":" + firstNext;
          if (used.has(ek)) continue;
          const loop: [number, number][] = [];
          let cur = startK, nxt = firstNext;
          for (let step = 0; step < 4000; step++) {
            used.add(cur + ":" + nxt);
            const vx = cur % (gw + 1), vy = (cur - vx) / (gw + 1);
            loop.push([x0 + vx * stepM, y0 + vy * stepM]);
            if (nxt === startK) break;
            const cand = nextMap.get(nxt) ?? [];
            const pick = cand.find((k) => !used.has(nxt + ":" + k));
            if (pick === undefined) break;
            cur = nxt;
            nxt = pick;
          }
          if (loop.length >= 4) {
            const area = Math.abs(ringArea(loop));
            if (area > bestArea) { bestArea = area; bestLoop = loop; }
          }
        }
      }
      if (bestLoop.length >= 4) {
        if (!soften) {
          rings.push(simplifyLine(bestLoop, 0.25, true));
        } else {
          const smooth: [number, number][] = [];
          for (let i = 0; i < bestLoop.length; i++) {
            const a = bestLoop[i]!, b = bestLoop[(i + 1) % bestLoop.length]!;
            smooth.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
            smooth.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
          }
          rings.push(simplifyLine(smooth, 0.35, true));
        }
      }
    }
  }
  return rings;
}
