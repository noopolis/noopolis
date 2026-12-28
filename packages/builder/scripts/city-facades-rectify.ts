// Pure rectification, single-best-shot per house + hole-only de-occlusion (no averaging),
// crisp single-shot 4m 2025 street ground-floor fusion, and per-house tonal calibration.
import { CITY_UNIT } from "@noopolis/model";
import { analyzePlotSlice, buildSkyCutoutMask, detectGableTop, medianOf, type PlotStats, type TargetFrontEdge } from "./city-facades-analyze.ts";
import { calibrateDiffuse, isTreeOccluded } from "./city-facades-tone.ts";

export { detectGableTop, type TargetFrontEdge };

export interface FacadePanoMeta {
  readonly id: string;
  readonly file: string;
  readonly lon: number;
  readonly lat: number;
  readonly zEllip: number;
  readonly surface: "W" | "L";
  readonly date: string;
  readonly overcast: boolean;
}

export interface DecodedFacadePano {
  readonly meta: FacadePanoMeta;
  readonly w: number;
  readonly h: number;
  readonly rgb: Uint8Array;
  readonly cx: number;
  readonly cz: number;
  readonly cyM: number;
}

export interface RectifiedFacade {
  readonly width: number;
  readonly height: number;
  readonly maxHM: number;
  readonly rgba: Uint8Array;
  readonly wallRgb: readonly [number, number, number];
  readonly trimRgb: readonly [number, number, number];
  readonly gableTopM: readonly number[];
  readonly windows: readonly (readonly [number, number, number, number, number])[];
  readonly hoists: readonly number[];
  readonly splitH?: readonly [number, number];
}

export const AMSTERDAM_STREET_ELLIP_Z = 44.40;
export const LAND_CAMERA_HEIGHT_M = 2.45;

/** Bilinearly samples a north-aligned, horizon-levelled equirectangular panorama along direction (dxM east, dyM up, dzM south). */
export function sampleEquirect(p: DecodedFacadePano, dxM: number, dyM: number, dzM: number): readonly [number, number, number] {
  const horiz = Math.hypot(dxM, dzM);
  const azRad = Math.atan2(dxM, -dzM);
  const elRad = Math.atan2(dyM, horiz);
  let u = azRad / (2 * Math.PI) + 0.5;
  u = u - Math.floor(u);
  const v = 0.5 - elRad / Math.PI;
  const fx = u * p.w - 0.5;
  const fy = Math.max(0, Math.min(p.h - 1.001, v * p.h - 0.5));
  const x0 = ((Math.floor(fx) % p.w) + p.w) % p.w;
  const x1 = (x0 + 1) % p.w;
  const y0 = Math.floor(fy);
  const y1 = Math.min(p.h - 1, y0 + 1);
  const tx = fx - Math.floor(fx), ty = fy - y0;
  const i00 = (y0 * p.w + x0) * 3, i10 = (y0 * p.w + x1) * 3;
  const i01 = (y1 * p.w + x0) * 3, i11 = (y1 * p.w + x1) * 3;
  const d = p.rgb;
  return [
    (d[i00]! * (1 - tx) + d[i10]! * tx) * (1 - ty) + (d[i01]! * (1 - tx) + d[i11]! * tx) * ty,
    (d[i00 + 1]! * (1 - tx) + d[i10 + 1]! * tx) * (1 - ty) + (d[i01 + 1]! * (1 - tx) + d[i11 + 1]! * tx) * ty,
    (d[i00 + 2]! * (1 - tx) + d[i10 + 2]! * tx) * (1 - ty) + (d[i01 + 2]! * (1 - tx) + d[i11 + 2]! * tx) * ty,
  ];
}

/** Ranks panoramas visible from a plot's midpoint, preferring overcast water runs and near-perpendicular views. */
function rankPanosForPlot(
  edge: TargetFrontEdge, panos: readonly DecodedFacadePano[],
  tMid: number, maxDistM: number, minCos: number, isStreet: boolean,
): DecodedFacadePano[] {
  const dxE = edge.rightPt[0] - edge.leftPt[0], dzE = edge.rightPt[1] - edge.leftPt[1];
  const wx = edge.leftPt[0] + dxE * tMid, wz = edge.leftPt[1] + dzE * tMid;
  const [outX, outZ] = edge.outNormal;
  const cands: { p: DecodedFacadePano; weight: number }[] = [];
  let hasOvercast = false;
  for (const p of panos) {
    const dxM = (wx - p.cx) * CITY_UNIT, dzM = (wz - p.cz) * CITY_UNIT;
    const dist = Math.hypot(dxM, dzM);
    if (dist < 2.2 || dist > maxDistM) continue;
    const cosAng = (-dxM * outX - dzM * outZ) / dist;
    if (cosAng < minCos) continue;
    if (!isStreet && p.meta.overcast) hasOvercast = true;
    const w = Math.pow(cosAng, isStreet ? 4.5 : 3.2) / (1 + dist * (isStreet ? 0.14 : 0.045));
    cands.push({ p, weight: w });
  }
  const pool = !isStreet && hasOvercast && cands.filter((c) => c.p.meta.overcast).length >= 2
    ? cands.filter((c) => c.p.meta.overcast)
    : cands;
  pool.sort((a, b) => b.weight - a.weight);
  return pool.slice(0, 5).map((c) => c.p);
}

/** Projects one single best panorama per house plot, filling ONLY occluder holes (trees/cars/poles) from runner-ups without averaging. */
function rectifyPlotSingleBest(
  edge: TargetFrontEdge, ranked: readonly DecodedFacadePano[],
  out: Float32Array, w: number, h: number, maxHM: number,
  px0: number, px1: number, y0: number, y1: number,
  shiftAlongM = 0, shiftUpM = 0,
): { holes: number; total: number } {
  const best = ranked[0];
  if (!best) return { holes: 0, total: 0 };
  const dxE = edge.rightPt[0] - edge.leftPt[0], dzE = edge.rightPt[1] - edge.leftPt[1];
  const lenU = Math.hypot(dxE, dzE) || 1;
  const txU = dxE / lenU, tzU = dzE / lenU;
  const runners = ranked.slice(1);
  const pw = px1 - px0, ph = y1 - y0;
  const occ = new Uint8Array(pw * ph);
  const fillRgb = new Float32Array(pw * ph * 3);
  let holes = 0, total = 0;

  for (let px = px0; px < px1; px++) {
    const t = (px + 0.5) / w;
    const wx = edge.leftPt[0] + dxE * t + txU * (shiftAlongM / CITY_UNIT);
    const wz = edge.leftPt[1] + dzE * t + tzU * (shiftAlongM / CITY_UNIT);
    const bdx = (wx - best.cx) * CITY_UNIT, bdz = (wz - best.cz) * CITY_UNIT;
    const rDirs = runners.map((p) => ({ p, dx: (wx - p.cx) * CITY_UNIT, dz: (wz - p.cz) * CITY_UNIT }));
    const lx = px - px0;

    for (let py = y0; py < y1; py++) {
      const yM = maxHM * (1 - (py + 0.5) / h) + shiftUpM;
      const [br, bg, bb] = sampleEquirect(best, bdx, yM - best.cyM, bdz);
      const o = (py * w + px) * 3;
      out[o] = br; out[o + 1] = bg; out[o + 2] = bb;
      total++;

      if (rDirs.length >= 2) {
        const bl = 0.299 * br + 0.587 * bg + 0.114 * bb;
        const samples = [{ r: br, g: bg, b: bb, l: bl }];
        for (const rd of rDirs) {
          const [rr, rg, rb] = sampleEquirect(rd.p, rd.dx, yM - rd.p.cyM, rd.dz);
          samples.push({ r: rr, g: rg, b: rb, l: 0.299 * rr + 0.587 * rg + 0.114 * rb });
        }
        const sorted = [...samples].sort((a, b) => a.l - b.l);
        const med = sorted[Math.floor(sorted.length / 2)]!.l;
        // Cut out real foreground branches, trunks, cars, and foliage (without flagging 1px brick-mortar parallax!)
        const isFoliage = bg > br + 5 && bg > bb + 6 && bl < med - 10;
        const isOccluder = Math.abs(bl - med) > 30 || (bl < med - 20 && bl < 82) || isFoliage;
        let pick = samples[1]!, bestDiff = Math.abs(pick.l - med);
        for (let k = 2; k < samples.length; k++) {
          const d = Math.abs(samples[k]!.l - med);
          if (d < bestDiff) { bestDiff = d; pick = samples[k]!; }
        }
        const li = (py - y0) * pw + lx;
        fillRgb[li * 3] = pick.r; fillRgb[li * 3 + 1] = pick.g; fillRgb[li * 3 + 2] = pick.b;
        if (isOccluder) { occ[li] = 1; holes++; }
      }
    }
  }
  // 1px dilation of foreground occluder mask cleans dark branch fringe halos without counting dilation as failed coverage!
  if (runners.length >= 2) {
    for (let ly = 0; ly < ph; ly++) {
      for (let lx = 0; lx < pw; lx++) {
        const li = ly * pw + lx;
        const hit = occ[li] || (lx > 0 && occ[li - 1]) || (lx + 1 < pw && occ[li + 1]) || (ly > 0 && occ[li - pw]) || (ly + 1 < ph && occ[li + pw]);
        if (!hit) continue;
        const o = ((y0 + ly) * w + (px0 + lx)) * 3;
        out[o] = fillRgb[li * 3]!; out[o + 1] = fillRgb[li * 3 + 1]!; out[o + 2] = fillRgb[li * 3 + 2]!;
      }
    }
  }
  return { holes, total };
}

/** Fine 2D (dx, dy) gradient alignment of one single street pano to the plot's upper water facade on the van-free [3.4m, 5.4m] band. */
function alignSingleStreetPlot(
  waterRgb: Float32Array, edge: TargetFrontEdge, streetPano: DecodedFacadePano,
  w: number, h: number, maxHM: number, px0: number, px1: number,
): { dx: number; dy: number; corr: number } {
  const y0 = Math.max(1, Math.floor(h * (1 - 5.4 / maxHM)));
  const y1 = Math.min(h - 2, Math.floor(h * (1 - 3.3 / maxHM)));
  if (y1 - y0 < 8 || px1 - px0 < 10) return { dx: 0, dy: 0, corr: 0 };
  const dxE = edge.rightPt[0] - edge.leftPt[0], dzE = edge.rightPt[1] - edge.leftPt[1];
  const lenU = Math.hypot(dxE, dzE) || 1;
  const txU = dxE / lenU, tzU = dzE / lenU;

  const evalShift = (shiftX: number, shiftY: number): number => {
    let dot = 0, n1 = 0, n2 = 0;
    const sLum = (px: number, py: number): number => {
      const t = (px + 0.5) / w;
      const wx = edge.leftPt[0] + dxE * t + txU * (shiftX / CITY_UNIT);
      const wz = edge.leftPt[1] + dzE * t + tzU * (shiftX / CITY_UNIT);
      const yM = maxHM * (1 - (py + 0.5) / h) + shiftY;
      const [r, g, b] = sampleEquirect(streetPano, (wx - streetPano.cx) * CITY_UNIT, yM - streetPano.cyM, (wz - streetPano.cz) * CITY_UNIT);
      return r + g + b;
    };
    const wLum = (px: number, py: number): number => {
      const o = (py * w + px) * 3;
      return waterRgb[o]! + waterRgb[o + 1]! + waterRgb[o + 2]!;
    };
    for (let py = y0 + 1; py < y1 - 1; py += 2) {
      for (let px = px0 + 2; px < px1 - 2; px += 2) {
        const wgx = wLum(px + 1, py) - wLum(px - 1, py), wgy = wLum(px, py + 1) - wLum(px, py - 1);
        const sgx = sLum(px + 1, py) - sLum(px - 1, py), sgy = sLum(px, py + 1) - sLum(px, py - 1);
        dot += wgx * sgx + wgy * sgy; n1 += wgx * wgx + wgy * wgy; n2 += sgx * sgx + sgy * sgy;
      }
    }
    return dot / Math.sqrt(n1 * n2 + 1e-6);
  };

  let bestC = -Infinity, bestDx = 0, bestDy = 0;
  for (const dy of [-0.9, -0.6, -0.3, 0, 0.3, 0.6]) {
    for (const dx of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const c = evalShift(dx, dy);
      if (c > bestC) { bestC = c; bestDx = dx; bestDy = dy; }
    }
  }
  for (const dy of [bestDy - 0.14, bestDy, bestDy + 0.14]) {
    for (const dx of [bestDx - 0.14, bestDx, bestDx + 0.14]) {
      const c = evalShift(dx, dy);
      if (c > bestC) { bestC = c; bestDx = dx; bestDy = dy; }
    }
  }
  return { dx: bestDx, dy: bestDy, corr: bestC };
}

/** Replaces the lowest 4 metres of one plot using its single best aligned 2025 street pano (hole-fill only, no averaging). */
function applySingleStreetGround(
  merged: Float32Array, edge: TargetFrontEdge, streetRanked: readonly DecodedFacadePano[],
  w: number, h: number, maxHM: number, px0: number, px1: number,
): void {
  const best = streetRanked[0];
  if (!best) return;
  const { dx, dy, corr } = alignSingleStreetPlot(merged, edge, best, w, h, maxHM, px0, px1);
  if (corr < 0.12) return;
  // Align up to 2 backup street panos so parked cars, bicycles and pedestrians are cut out cleanly without averaging!
  const backups: { p: DecodedFacadePano; dx: number; dy: number }[] = [];
  for (const rP of streetRanked.slice(1, 3)) {
    const a = alignSingleStreetPlot(merged, edge, rP, w, h, maxHM, px0, px1);
    if (a.corr > 0.12) backups.push({ p: rP, dx: a.dx, dy: a.dy });
  }

  const dxE = edge.rightPt[0] - edge.leftPt[0], dzE = edge.rightPt[1] - edge.leftPt[1];
  const lenU = Math.hypot(dxE, dzE) || 1;
  const txU = dxE / lenU, tzU = dzE / lenU;

  // Measure ONE per-plot median RGB ratio on the van-free [3.4m, 5.2m] overlap band (no per-column smearing!)
  const yOv0 = Math.max(0, Math.floor(h * (1 - 5.2 / maxHM)));
  const yOv1 = Math.min(h, Math.floor(h * (1 - 3.4 / maxHM)));
  const rR: number[] = [], gR: number[] = [], bR: number[] = [];
  for (let py = yOv0; py < yOv1; py += 2) {
    const yM = maxHM * (1 - (py + 0.5) / h) + dy;
    for (let px = px0 + 2; px < px1 - 2; px += 2) {
      const t = (px + 0.5) / w;
      const wx = edge.leftPt[0] + dxE * t + txU * (dx / CITY_UNIT);
      const wz = edge.leftPt[1] + dzE * t + tzU * (dx / CITY_UNIT);
      const [sr, sg, sb] = sampleEquirect(best, (wx - best.cx) * CITY_UNIT, yM - best.cyM, (wz - best.cz) * CITY_UNIT);
      const mo = (py * w + px) * 3;
      const wr = merged[mo]!, wg = merged[mo + 1]!, wb = merged[mo + 2]!;
      const wl = 0.299 * wr + 0.587 * wg + 0.114 * wb;
      const sl = 0.299 * sr + 0.587 * sg + 0.114 * sb;
      if (wl > 35 && wl < 205 && sl > 35 && sl < 225) {
        rR.push(wr / sr); gR.push(wg / sg); bR.push(wb / sb);
      }
    }
  }
  const rawR = Math.max(0.55, Math.min(1.30, medianOf(rR, 0.85)));
  const rawG = Math.max(0.55, Math.min(1.30, medianOf(gR, 0.85)));
  const rawB = Math.max(0.55, Math.min(1.30, medianOf(bR, 0.85)));
  const gMid = (rawR + rawG + rawB) / 3;
  const clampCh = (v: number) => Math.max(gMid * 0.90, Math.min(gMid * 1.10, v));
  const [gainR, gainG, gainB] = [clampCh(rawR), clampCh(rawG), clampCh(rawB)];

  const yTop = Math.max(0, Math.floor(h * (1 - 4.0 / maxHM)));
  for (let px = px0; px < px1; px++) {
    const t = (px + 0.5) / w;
    const wx = edge.leftPt[0] + dxE * t + txU * (dx / CITY_UNIT), wz = edge.leftPt[1] + dzE * t + tzU * (dx / CITY_UNIT);
    const bdx = (wx - best.cx) * CITY_UNIT, bdz = (wz - best.cz) * CITY_UNIT;
    const bDirs = backups.map((bk) => ({
      bk, dx: (edge.leftPt[0] + dxE * t + txU * (bk.dx / CITY_UNIT) - bk.p.cx) * CITY_UNIT,
      dz: (edge.leftPt[1] + dzE * t + tzU * (bk.dx / CITY_UNIT) - bk.p.cz) * CITY_UNIT,
    }));
    for (let py = yTop; py < h; py++) {
      const yM = maxHM * (1 - (py + 0.5) / h), seam = Math.max(0, Math.min(1, (4.0 - yM) / 0.18));
      if (seam <= 0) continue;
      let [sr, sg, sb] = sampleEquirect(best, bdx, yM + dy - best.cyM, bdz);
      if (bDirs.length) {
        const sl = 0.299 * sr + 0.587 * sg + 0.114 * sb;
        const cands = [{ r: sr, g: sg, b: sb, l: sl }, ...bDirs.map((bd) => {
          const [rr, rg, rb] = sampleEquirect(bd.bk.p, bd.dx, yM + bd.bk.dy - bd.bk.p.cyM, bd.dz);
          return { r: rr, g: rg, b: rb, l: 0.299 * rr + 0.587 * rg + 0.114 * rb };
        })];
        const sMed = [...cands].sort((a, b) => a.l - b.l)[Math.floor(cands.length / 2)]!.l;
        const cut = cands.length >= 3 ? (Math.abs(sl - sMed) > 22 || (sl < sMed - 15 && yM < 2.3))
          : ((sl > 224 && cands[1]!.l < 180) || (sl < 26 && cands[1]!.l > 65));
        if (cut) {
          const pick = cands.slice(1).sort((a, b) => Math.abs(a.l - sMed) - Math.abs(b.l - sMed))[0]!;
          sr = pick.r; sg = pick.g; sb = pick.b;
        }
      }
      const mo = (py * w + px) * 3;
      merged[mo] = merged[mo]! * (1 - seam) + Math.min(238, sr * gainR) * seam;
      merged[mo + 1] = merged[mo + 1]! * (1 - seam) + Math.min(236, sg * gainG) * seam;
      merged[mo + 2] = merged[mo + 2]! * (1 - seam) + Math.min(228, sb * gainB) * seam;
    }
  }
}

/** End-to-end single-best-shot rectification & extraction of a single building front edge. */
export function rectifyFrontEdge(
  edge: TargetFrontEdge,
  waterPanos: readonly DecodedFacadePano[],
  streetPanos: readonly DecodedFacadePano[],
  pxPerM = 20,
): RectifiedFacade | null {
  let maxBag = 0;
  for (let i = 0; i <= 16; i++) maxBag = Math.max(maxBag, edge.roofM(i / 16));
  if (maxBag < 3.5 || edge.widthM < 2.2) return null;
  const maxHM = Math.min(26, Math.ceil((maxBag + 3.2) * 2) / 2);
  const w = Math.max(24, Math.round(edge.widthM * pxPerM));
  const h = Math.max(32, Math.round(maxHM * pxPerM));

  const nPlots = edge.widthM > 14 ? Math.max(2, Math.round(edge.widthM / 6.0)) : edge.widthM > 9.5 ? 2 : 1;
  const merged = new Float32Array(w * h * 3);
  let coveredPlots = 0, overcastPlots = 0, totalHoles = 0, totalSamples = 0;

  for (let p = 0; p < nPlots; p++) {
    const px0 = Math.round((p / nPlots) * w), px1 = Math.round(((p + 1) / nPlots) * w);
    const tMid = (p + 0.5) / nPlots;
    let ranked = rankPanosForPlot(edge, waterPanos, tMid, 58, 0.36, false);
    let usedStreetPrimary = false;
    if (!ranked.length && streetPanos.length > 0) {
      ranked = rankPanosForPlot(edge, streetPanos, tMid, 30, 0.42, true);
      usedStreetPrimary = true;
    }
    if (!ranked.length) continue;
    coveredPlots++;
    if (ranked[0]!.meta.overcast) overcastPlots++;
    const st = rectifyPlotSingleBest(edge, ranked, merged, w, h, maxHM, px0, px1, 0, h);
    totalHoles += st.holes; totalSamples += st.total;

    if (!usedStreetPrimary && streetPanos.length > 0) {
      const stRanked = rankPanosForPlot(edge, streetPanos, tMid, 22, 0.50, true);
      if (stRanked.length) applySingleStreetGround(merged, edge, stRanked, w, h, maxHM, px0, px1);
    }
  }
  if (coveredPlots < nPlots || totalSamples === 0 || totalHoles / totalSamples > 0.62) return null;

  const gableTop = detectGableTop(merged, edge, w, h, maxHM);
  const skyMask = buildSkyCutoutMask(merged, gableTop, edge, w, h, maxHM);
  const usedOvercast = overcastPlots >= coveredPlots * 0.5;
  calibrateDiffuse(merged, w, h, skyMask, usedOvercast);
  if (isTreeOccluded(merged, skyMask, w * h)) return null;

  const glassDummy = new Uint8Array(0);
  const plotStats: PlotStats[] = [];
  for (let p = 0; p < nPlots; p++) {
    const px0 = Math.round((p / nPlots) * w), px1 = Math.round(((p + 1) / nPlots) * w);
    plotStats.push(analyzePlotSlice(merged, gableTop, glassDummy, w, h, maxHM, pxPerM, px0, px1));
  }

  // Pack RGBA: A=0 clean sky cutout above gable, A=255 solid photo (edge-extended into sky for zero mipmap halo).
  const rgba = new Uint8Array(w * h * 4);
  for (let x = 0; x < w; x++) {
    let firstSolidY = h - 1;
    for (let y = 0; y < h; y++) {
      if (!skyMask[y * w + x]) { firstSolidY = Math.min(h - 1, y + 1); break; }
    }
    const me = (firstSolidY * w + x) * 3;
    for (let y = 0; y < h; y++) {
      const idx = y * w + x;
      const isSky = skyMask[idx] === 1;
      const m = idx * 3, o = idx * 4;
      rgba[o] = Math.round(isSky ? merged[me]! : merged[m]!);
      rgba[o + 1] = Math.round(isSky ? merged[me + 1]! : merged[m + 1]!);
      rgba[o + 2] = Math.round(isSky ? merged[me + 2]! : merged[m + 2]!);
      rgba[o + 3] = isSky ? 0 : 255;
    }
  }

  const gableTopM: number[] = [];
  for (let i = 0; i < 9; i++) {
    const gx = Math.min(w - 1, Math.round((0.03 + (i / 8) * 0.94) * (w - 1)));
    gableTopM.push(Math.round(gableTop[gx]! * 10) / 10);
  }
  const wallRgb: readonly [number, number, number] = [
    Math.round(medianOf(plotStats.map((p) => p.wallRgb[0]), 124)),
    Math.round(medianOf(plotStats.map((p) => p.wallRgb[1]), 100)),
    Math.round(medianOf(plotStats.map((p) => p.wallRgb[2]), 78)),
  ];
  const trimRgb: readonly [number, number, number] = [
    Math.round(medianOf(plotStats.map((p) => p.trimRgb[0]), 232)),
    Math.round(medianOf(plotStats.map((p) => p.trimRgb[1]), 226)),
    Math.round(medianOf(plotStats.map((p) => p.trimRgb[2]), 210)),
  ];
  return {
    width: w, height: h, maxHM, rgba, wallRgb, trimRgb, gableTopM,
    windows: plotStats.flatMap((p) => p.windows),
    hoists: plotStats.flatMap((p) => p.hoistX !== null ? [p.hoistX] : []),
  };
}
