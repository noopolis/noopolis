// Tone calibration, foliage occlusion filtering, and row-neighbour fallback styling for city facade baking.
import type { MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import type { PhotoFacadeEdge } from "../src/worlds/shared/three/photo-facade-types.ts";

/** Returns true if a calibrated facade is occluded by green/olive tree canopies (street or spring/summer panos). */
export function isTreeOccluded(rgb: Float32Array, skyMask: Uint8Array, totalPx: number): boolean {
  let leafPx = 0, solidPx = 0;
  for (let i = 0; i < totalPx; i++) {
    if (skyMask[i]) continue;
    solidPx++;
    const m = i * 3;
    const r = rgb[m]!, g = rgb[m + 1]!, b = rgb[m + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum > 28 && lum < 185 && ((g > r + 2 && g > b + 14) || (g >= r - 4 && g > b + 20))) leafPx++;
  }
  return solidPx === 0 || leafPx / solidPx > 0.22;
}

/** De-lights & dehazes a rectified photo facade into true diffuse albedo with a crisp black point and unsharp detail. */
export function calibrateDiffuse(rgb: Float32Array, w: number, h: number, skyMask: Uint8Array, usedOvercast: boolean): void {
  if (!usedOvercast) {
    const colMean = new Float32Array(w);
    let sumAll = 0, cntAll = 0;
    for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      for (let y = 0; y < h; y++) {
        if (skyMask[y * w + x]) continue;
        const m = (y * w + x) * 3;
        const l = 0.299 * rgb[m]! + 0.587 * rgb[m + 1]! + 0.114 * rgb[m + 2]!;
        if (l > 24 && l < 220) { s += l; c++; }
      }
      colMean[x] = c > 4 ? s / c : 0;
      if (c > 4) { sumAll += colMean[x]!; cntAll++; }
    }
    if (cntAll >= 4) {
      const target = Math.max(88, Math.min(132, sumAll / cntAll));
      for (let x = 0; x < w; x++) {
        let sm = 0, sc = 0;
        for (let dx = -18; dx <= 18; dx++) {
          const v = colMean[Math.max(0, Math.min(w - 1, x + dx))]!;
          if (v > 0) { sm += v; sc++; }
        }
        const gain = Math.max(0.80, Math.min(1.26, Math.pow(target / Math.max(36, sc > 0 ? sm / sc : target), 0.55)));
        for (let y = 0; y < h; y++) {
          const m = (y * w + x) * 3;
          rgb[m] = rgb[m]! * gain; rgb[m + 1] = rgb[m + 1]! * gain; rgb[m + 2] = rgb[m + 2]! * gain;
        }
      }
    }
  }

  // Pull out camera sun/haze exposure so the atlas holds true diffuse albedo, set a crisp black point,
  // and keep cream trim/signs <= 216 so live sun never washes out signs like "Rode Hoed"!
  const wbR = usedOvercast ? 1.04 : 1.01, wbG = 1.00, wbB = usedOvercast ? 0.93 : 0.97;
  const lums: number[] = [];
  for (let i = 0; i < w * h; i += 2) {
    if (skyMask[i]) continue;
    const m = i * 3;
    lums.push(0.299 * rgb[m]! * wbR + 0.587 * rgb[m + 1]! * wbG + 0.114 * rgb[m + 2]! * wbB);
  }
  if (lums.length < 20) return;
  lums.sort((a, b) => a - b);
  const p04 = lums[Math.floor(lums.length * 0.04)]!;
  const p50 = lums[Math.floor(lums.length * 0.50)]!;
  const p94 = lums[Math.floor(lums.length * 0.94)]!;

  const blackFloor = Math.max(0, p04 - 10) * 0.65;
  const targetP50 = Math.max(82, Math.min(120, (p50 - blackFloor) * 0.90));
  const midGain = Math.max(0.76, Math.min(1.10, targetP50 / Math.max(24, p50 - blackFloor)));
  const hiCap = Math.min(1.0, 214 / Math.max(110, (p94 - blackFloor) * midGain));
  const scale = midGain * hiCap;
  const shoulder = (v: number): number => (v <= 204 ? v : 204 + (v - 204) * 0.44);
  for (let i = 0; i < w * h; i++) {
    const m = i * 3;
    let r = shoulder(Math.max(0, (rgb[m]! * wbR - blackFloor) * scale));
    let g = shoulder(Math.max(0, (rgb[m + 1]! * wbG - blackFloor) * scale));
    let b = shoulder(Math.max(0, (rgb[m + 2]! * wbB - blackFloor) * scale));
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    if (r > b + 5 && l > 26 && l < 175) {
      r = l + (r - l) * 1.12; g = l + (g - l) * 1.08; b = l + (b - l) * 1.10;
    }
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx > 1 ? (mx - mn) / mx : 0;
    if (sat > 0.62) { const k = 0.62 / sat; r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k; }
    rgb[m] = Math.max(0, Math.min(224, r));
    rgb[m + 1] = Math.max(0, Math.min(222, g));
    rgb[m + 2] = Math.max(0, Math.min(216, b));
  }
  // Gentle 3x3 unsharp mask restores crisp brickwork, painted signs ("Rode Hoed"), and thin window bars.
  const src = new Float32Array(rgb);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (skyMask[y * w + x]) continue;
      const m = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const blur = (src[m - w * 3 + c]! + src[m + w * 3 + c]! + src[m - 3 + c]! + src[m + 3 + c]! + src[m + c]! * 4) / 8;
        rgb[m + c] = Math.max(0, Math.min(224, src[m + c]! + (src[m + c]! - blur) * 0.45));
      }
    }
  }
}

/** Derives row-matched brick & trim colours for buildings without a good photo from their real neighbours in the same row. */
export function buildFallbackStyles(
  candidates: readonly MapBuilding[],
  allEdges: readonly PhotoFacadeEdge[],
  allBuildings: readonly MapBuilding[],
): Record<string, readonly [number, number, number, number, number, number]> {
  const doneSet = new Set(allEdges.map((e) => e.b));
  const realNodes = [...doneSet].map((id) => {
    const e = allEdges.find((x) => x.b === id)!;
    const b = allBuildings[id]!;
    return { x: b.centre[0], z: b.centre[1], rgb: e.rgb, trim: e.trim };
  });
  const fallbacks: Record<string, readonly [number, number, number, number, number, number]> = {};
  for (const b of candidates) {
    if (doneSet.has(b.index)) continue;
    const nbs = realNodes
      .map((n) => ({ n, d: Math.hypot(n.x - b.centre[0], n.z - b.centre[1]) }))
      .filter((x) => x.d < 20)
      .sort((a, c) => a.d - c.d)
      .slice(0, 3);
    if (!nbs.length) continue;
    const wSum = nbs.reduce((s, x) => s + 1 / (1 + x.d), 0);
    const mixCh = (pick: (n: typeof realNodes[number]) => number) =>
      nbs.reduce((s, x) => s + pick(x.n) / (1 + x.d), 0) / wSum;
    const jitter = 0.93 + (((b.index * 2654435761) >>> 0) % 15) * 0.01;
    const cl = (v: number, hi = 216) => Math.max(24, Math.min(hi, Math.round(v)));
    fallbacks[String(b.index)] = [
      cl(mixCh((n) => n.rgb[0]) * jitter, 185), cl(mixCh((n) => n.rgb[1]) * jitter, 175), cl(mixCh((n) => n.rgb[2]) * jitter, 165),
      cl(mixCh((n) => n.trim[0]), 218), cl(mixCh((n) => n.trim[1]), 216), cl(mixCh((n) => n.trim[2]), 210),
    ];
  }
  return fallbacks;
}
