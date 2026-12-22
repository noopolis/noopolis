// Vegetation, divider and shed geometry helpers for city-map-bake-yards.ts.
import { orientedBox, pointInRing, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { YardDividerKind } from "../src/worlds/engines/street/layout/city-map-yards.ts";
import type { TreeKind } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { hashInt, sampleNdsm, sampleNdvi, type TileRaster } from "./city-map-bake-yards-raster.ts";

/** Chains raw 2-point boundary segments shared by the same neighbor pair into continuous polylines. */
export function mergeSharedEdges(segments: readonly [readonly [number, number], readonly [number, number]][]): [number, number][][] {
  const qKey = (p: readonly [number, number]): string => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  const adj = new Map<string, { pt: [number, number]; edges: number[] }>();
  const addNode = (p: readonly [number, number], idx: number): string => {
    const k = qKey(p);
    let node = adj.get(k);
    if (!node) adj.set(k, (node = { pt: [p[0], p[1]], edges: [] }));
    node.edges.push(idx);
    return k;
  };
  const keys: [string, string][] = segments.map(([a, b], i) => [addNode(a, i), addNode(b, i)]);
  const used = new Uint8Array(segments.length);
  const chains: [number, number][][] = [];

  const traceFrom = (startNode: string): void => {
    const node = adj.get(startNode);
    if (!node) return;
    for (const ei of node.edges) {
      if (used[ei]) continue;
      used[ei] = 1;
      const [ka, kb] = keys[ei]!;
      let cur = ka === startNode ? kb : ka;
      const chain: [number, number][] = [adj.get(startNode)!.pt, adj.get(cur)!.pt];
      for (let step = 0; step < 500; step++) {
        const nextEdge = adj.get(cur)?.edges.find((id) => !used[id]);
        if (nextEdge === undefined) break;
        used[nextEdge] = 1;
        const [na, nb] = keys[nextEdge]!;
        cur = na === cur ? nb : na;
        chain.push(adj.get(cur)!.pt);
      }
      if (chain.length >= 2) chains.push(chain);
    }
  };

  // Start from degree-1 endpoints first so open walls chain end-to-end cleanly.
  for (const [k, node] of adj) if (node.edges.length === 1) traceFrom(k);
  for (const k of adj.keys()) traceFrom(k);
  return chains;
}

/** Classifies a continuous yard boundary line (BGT scheiding or merged erf-erf boundary) into one coherent divider type. */
export function classifyDivider(
  ptsRd: readonly [number, number][],
  r: TileRaster,
  bgtType: string | undefined,
  seed: number,
): { kind: YardDividerKind; heightDm: number; color: number } {
  let sumNdvi = 0, winNdvi = 0, maxH = 0, n = 0;
  for (let i = 0; i + 1 < ptsRd.length; i++) {
    const a = ptsRd[i]!, b = ptsRd[i + 1]!;
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(seg / 1.2));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const rx = a[0] + (b[0] - a[0]) * t, ry = a[1] + (b[1] - a[1]) * t;
      sumNdvi += sampleNdvi(r.summerCir, r, rx, ry);
      winNdvi += sampleNdvi(r.winterCir, r, rx, ry);
      const h = sampleNdsm(r, rx, ry);
      if (h > maxH && h < 4.2) maxH = h;
      n++;
    }
  }
  const sN = n ? sumNdvi / n : 0;
  const wN = n ? winNdvi / n : 0;
  if (bgtType === "muur") {
    const bricks = [0x6e473a, 0x7a5142, 0x624035, 0x744c3d];
    const hDm = Math.max(16, Math.min(24, Math.round((maxH > 1.2 ? maxH : 2.0) * 10)));
    return { kind: "brick-wall", heightDm: hDm, color: bricks[hashInt(seed) % bricks.length]! };
  }
  if (bgtType === "hek") {
    return { kind: "metal-fence", heightDm: 14, color: 0x2c312f };
  }
  if (sN > 0.21 && maxH >= 0.9) {
    const evergreen = wN > 0.12;
    const hDm = Math.max(11, Math.min(22, Math.round((maxH > 1.0 ? Math.min(maxH, 2.2) : 1.55) * 10)));
    const evColors = [0x24381f, 0x2a4023, 0x1f321c, 0x2e4526];
    const decColors = [0x4c4536, 0x554c3c, 0x424a30];
    return {
      kind: evergreen ? "hedge-evergreen" : "hedge-deciduous",
      heightDm: hDm,
      color: evergreen ? evColors[hashInt(seed) % evColors.length]! : decColors[hashInt(seed) % decColors.length]!,
    };
  }
  const pickBrick = (hashInt(seed) % 10) < 4;
  if (pickBrick) {
    const bricks = [0x6c4639, 0x785042, 0x5f3e34, 0x734b3c];
    const hDm = Math.max(17, Math.min(22, Math.round((maxH >= 1.5 && maxH <= 2.4 ? maxH : 1.95) * 10)));
    return { kind: "brick-wall", heightDm: hDm, color: bricks[hashInt(seed + 7) % bricks.length]! };
  }
  const woods = [0x68523d, 0x5a4736, 0x745d46, 0x4a4036];
  const hDm = Math.max(16, Math.min(20, Math.round((maxH >= 1.4 && maxH <= 2.2 ? maxH : 1.8) * 10)));
  return { kind: "wood-fence", heightDm: hDm, color: woods[hashInt(seed + 13) % woods.length]! };
}

/** Picks a realistic Amsterdam garden tree species, heavily favoring natural branching deciduous trees. */
export function pickYardTreeKind(
  heightM: number,
  widthRatio: number,
  winterNdvi: number,
  seed: number,
): Exclude<TreeKind, "unknown"> {
  const h = hashInt(seed);
  // Keep conifers rare and narrow (true slender evergreens in winter CIR, never broad deciduous crowns over winter grass).
  if (winterNdvi > 0.25 && heightM <= 8.5 && widthRatio <= 0.65 && (h % 3) === 0) return "conifer";
  if (heightM < 7.0) {
    const small: readonly Exclude<TreeKind, "unknown">[] = ["blossom", "blossom", "maple", "blossom", "linden"];
    return small[h % small.length]!;
  }
  if (heightM >= 15.0) {
    const tall: readonly Exclude<TreeKind, "unknown">[] = ["elm", "plane", "linden", "elm", "maple", "linden"];
    return tall[h % tall.length]!;
  }
  // Occasional silver birch (~4% of medium slender courtyard trees).
  if (widthRatio < 0.45 && heightM >= 8.5 && heightM <= 13.5 && (h % 5) === 0) return "birch";
  const mid: readonly Exclude<TreeKind, "unknown">[] = ["linden", "maple", "elm", "blossom", "maple", "linden", "plane", "elm"];
  return mid[h % mid.length]!;
}

/** Finds non-building, non-water backyard trees (>= 3.0 m), seasonal deciduous bushes (1.6..3.0 m) and evergreen shrubs. */
export function detectYardVegetation(
  r: TileRaster,
  rdToScene: (rx: number, ry: number) => Point2,
  isHardBlocked: (sx: number, sz: number) => boolean,
  hasNearbyMapTree: (sx: number, sz: number, distU: number) => boolean,
  inYardArea: (sx: number, sz: number) => boolean,
  isShedBlocked?: (sx: number, sz: number) => boolean,
): {
  trees: { at: Point2; kind: Exclude<TreeKind, "unknown">; heightM: number; widthTenths: number }[];
  shrubs: { at: Point2; radiusDm: number; heightDm: number; evergreen: boolean; color: number }[];
} {
  const w = r.ahnW, h = r.ahnH;
  const vegH = new Float32Array(w * h);
  const dxM = (r.east - r.west) / w, dyM = (r.north - r.south) / h;

  for (let py = 1; py < h - 1; py++) {
    const ry = r.north - (py + 0.5) * dyM;
    for (let px = 1; px < w - 1; px++) {
      const val = r.ndsm[py * w + px]!;
      if (val < 1.0 || val > 28) continue;
      const rx = r.west + (px + 0.5) * dxM;
      const sNdvi = sampleNdvi(r.summerCir, r, rx, ry);
      if (sNdvi < (val >= 3.0 ? 0.11 : 0.15)) continue;
      vegH[py * w + px] = val;
    }
  }

  const smooth = new Float32Array(w * h);
  for (let py = 1; py < h - 1; py++) {
    for (let px = 1; px < w - 1; px++) {
      const c = vegH[py * w + px]!;
      if (c <= 0) continue;
      let acc = c * 4, wt = 4;
      for (const [ox, oy, k] of [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1]] as const) {
        const nb = vegH[(py + oy) * w + (px + ox)]!;
        if (nb > 0) { acc += nb * k; wt += k; }
      }
      smooth[py * w + px] = acc / wt;
    }
  }

  const treePeaks: { px: number; py: number; h: number }[] = [];
  const shrubPeaks: { px: number; py: number; h: number }[] = [];
  for (let py = 2; py < h - 2; py++) {
    for (let px = 2; px < w - 2; px++) {
      const v = smooth[py * w + px]!;
      if (v < 1.05) continue;
      const win = v >= 3.0 ? 1 : 2;
      let isMax = true;
      for (let oy = -win; oy <= win && isMax; oy++) {
        for (let ox = -win; ox <= win; ox++) {
          if (ox === 0 && oy === 0) continue;
          if (smooth[(py + oy) * w + (px + ox)]! > v) { isMax = false; break; }
        }
      }
      if (!isMax) continue;
      if (v >= 3.0) treePeaks.push({ px, py, h: v });
      else shrubPeaks.push({ px, py, h: v });
    }
  }
  treePeaks.sort((a, b) => b.h - a.h);

  const trees: { at: Point2; kind: Exclude<TreeKind, "unknown">; heightM: number; widthTenths: number }[] = [];
  const placedTreeRd: { rx: number; ry: number; radM: number }[] = [];

  for (const peak of treePeaks) {
    const rx = r.west + (peak.px + 0.5) * dxM;
    const ry = r.north - (peak.py + 0.5) * dyM;
    const [sx, sz] = rdToScene(rx, ry);
    if (isHardBlocked(sx, sz) || !inYardArea(sx, sz)) continue;
    if (peak.h < 4.2 && isShedBlocked?.(sx, sz)) continue;
    if (hasNearbyMapTree(sx, sz, 2.2 / CITY_UNIT)) continue;

    // Measure actual crown drip-line radius from AHN nDSM along 8 rays, tolerating small interior branch gaps.
    const thresh = Math.max(1.5, peak.h * 0.28);
    const rays: number[] = [];
    for (let d = 0; d < 8; d++) {
      const ang = (d * Math.PI) / 4;
      let reach = 2, misses = 0;
      for (let step = 1; step <= 22; step++) {
        const tx = Math.round(peak.px + Math.cos(ang) * step);
        const ty = Math.round(peak.py + Math.sin(ang) * step);
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) break;
        const sv = smooth[ty * w + tx]!;
        if (sv >= thresh) { reach = step; misses = 0; }
        else if (++misses > 2) break;
      }
      rays.push(reach * 0.5);
    }
    rays.sort((a, b) => b - a);
    const radM = Math.max(1.6, Math.min(8.5, (rays[0]! + rays[1]! + rays[2]! + rays[3]! + rays[4]!) / 5));
    if (placedTreeRd.some((t) => Math.hypot(t.rx - rx, t.ry - ry) < Math.max(1.8, 0.36 * (t.radM + radM)))) continue;

    let wNdvi = 0, wn = 0;
    for (let oy = -2; oy <= 2; oy += 2) {
      for (let ox = -2; ox <= 2; ox += 2) {
        wNdvi += sampleNdvi(r.winterCir, r, rx + ox * 0.5, ry + oy * 0.5);
        wn++;
      }
    }
    const avgWNdvi = wn ? wNdvi / wn : 0;
    const heightM = Math.min(26, peak.h);
    // GLB foliage fills ~78% of tree.width * tree.height, so scale measured AHN diameter by 1.26 to match aerial cover.
    const widthRatio = Math.max(0.62, Math.min(1.75, (radM * 2 * 1.26) / heightM));
    const seed = hashInt(Math.round(rx * 10) * 73856093 ^ Math.round(ry * 10) * 19349663);
    const kind = pickYardTreeKind(heightM, widthRatio, avgWNdvi, seed);
    placedTreeRd.push({ rx, ry, radM });
    trees.push({ at: [sx, sz], kind, heightM: Math.round(heightM), widthTenths: Math.round(widthRatio * 10) });
  }

  // Lower vegetation (1.05..3.0 m):
  // - Deciduous tall bushes (1.6..3.0 m, low winter NDVI) become small seasonal branching trees so they drop leaves in winter.
  // - True evergreen shrubs (winter NDVI > 0.14) stay low organic dark evergreen garden bushes year-round.
  shrubPeaks.sort((a, b) => b.h - a.h);
  const shrubs: { at: Point2; radiusDm: number; heightDm: number; evergreen: boolean; color: number }[] = [];
  const placedShrubRd: { rx: number; ry: number }[] = [];
  for (const peak of shrubPeaks) {
    const rx = r.west + (peak.px + 0.5) * dxM;
    const ry = r.north - (peak.py + 0.5) * dyM;
    if (placedTreeRd.some((t) => Math.hypot(t.rx - rx, t.ry - ry) < Math.max(1.5, t.radM * 0.45))) continue;
    if (placedShrubRd.some((s) => Math.hypot(s.rx - rx, s.ry - ry) < 2.0)) continue;
    const [sx, sz] = rdToScene(rx, ry);
    if (isHardBlocked(sx, sz) || isShedBlocked?.(sx, sz) || !inYardArea(sx, sz)) continue;
    const wNdvi = sampleNdvi(r.winterCir, r, rx, ry);
    const seed = hashInt(Math.round(rx * 10) * 83492791 ^ Math.round(ry * 10) * 297121507);

    if (wNdvi <= 0.14) {
      if (peak.h >= 1.6 && !hasNearbyMapTree(sx, sz, 1.8 / CITY_UNIT)) {
        placedTreeRd.push({ rx, ry, radM: 1.8 });
        trees.push({
          at: [sx, sz],
          kind: (seed % 3) === 0 ? "maple" : "blossom",
          heightM: Math.max(3, Math.round(peak.h + 0.7)),
          widthTenths: 12,
        });
      }
      continue;
    }

    const evPalette = [0x22361e, 0x283e22, 0x1e301b, 0x2d4326, 0x253a20];
    const radiusDm = Math.max(6, Math.min(15, Math.round((0.65 + peak.h * 0.28) * 10)));
    const heightDm = Math.max(6, Math.min(14, Math.round(peak.h * 5.2)));
    placedShrubRd.push({ rx, ry });
    shrubs.push({ at: [sx, sz], radiusDm, heightDm, evergreen: true, color: evPalette[seed % evPalette.length]! });
  }

  return { trees, shrubs };
}

/** Fits an oriented rectangular footprint to an AHN shed cluster (RD coords -> scene coords). */
export function fitShedBox(rdPoints: readonly [number, number][], rdToScene: (rx: number, ry: number) => Point2): Point2[] | null {
  const scenePts = rdPoints.map(([rx, ry]) => rdToScene(rx, ry));
  if (scenePts.length < 4) return null;
  const obb = orientedBox(scenePts);
  const w = obb.hi[0] - obb.lo[0], d = obb.hi[1] - obb.lo[1];
  if (w < 1.4 / CITY_UNIT || d < 1.4 / CITY_UNIT) return null;
  const ax = obb.u, sd = obb.v;
  const pt = (u: number, v: number): Point2 => [ax[0] * u + sd[0] * v, ax[1] * u + sd[1] * v];
  return [pt(obb.lo[0], obb.lo[1]), pt(obb.hi[0], obb.lo[1]), pt(obb.hi[0], obb.hi[1]), pt(obb.lo[0], obb.hi[1])];
}

export function polygonContainsPoint(pt: Point2, rings: readonly (readonly Point2[])[]): boolean {
  if (!rings.length || !pointInRing(pt, rings[0]!)) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(pt, rings[i]!)) return false;
  return true;
}
