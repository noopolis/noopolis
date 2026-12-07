// Mid-block OSM crossing insertion, safe polyline simplification, and degree-2 corridor merging
// for two-sided real-city sidewalk networks. Pure layout geometry (no three.js, no DOM).
import type { CityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { dist2, ptKey, type SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

export interface MergeableCorridor<W = unknown> {
  way: W;
  surface: string;
  points: Point2[];
  halfWidth: number;
}

const CROSS_CELL = 16;
const crossCellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);

/** Indexes mapped crosswalks and junctions in a coarse 2D spatial grid. */
export function indexCrossingPoints(map: CityMap | undefined, junctions: readonly Point2[]): Map<number, Point2[]> {
  const grid = new Map<number, Point2[]>();
  const add = (at: Point2): void => {
    const k = crossCellKey(Math.floor(at[0] / CROSS_CELL), Math.floor(at[1] / CROSS_CELL));
    const list = grid.get(k);
    if (list) list.push(at); else grid.set(k, [at]);
  };
  for (const point of junctions) add(point);
  for (const item of map?.furniture ?? []) if (item.kind === "crossing") add(item.at);
  return grid;
}

/** Adds crossing vertices along a two-sided road between its endpoint junctions. */
export function insertCrossingPoints(
  points: readonly Point2[],
  half: number,
  crossingGrid: ReadonlyMap<number, Point2[]>,
  emittedCrossings?: Point2[],
  junctionCrossings?: readonly Point2[],
): { points: Point2[]; crossingIndices: number[] } {
  if (!crossingGrid.size || points.length < 2) return { points: points.map((p) => [p[0], p[1]]), crossingIndices: [] };
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const l = dist2(points[i]!, points[i + 1]!);
    segLens.push(l);
    totalLen += l;
  }
  const endMargin = half + 2.5;
  if (totalLen <= endMargin * 2 + 1) return { points: points.map((p) => [p[0], p[1]]), crossingIndices: [] };

  const nearAny = (pt: Point2, list: readonly Point2[] | undefined, radius: number): boolean => {
    if (!list) return false;
    const r2 = radius * radius;
    for (const q of list) {
      const dx = pt[0] - q[0], dz = pt[1] - q[1];
      if (dx * dx + dz * dz < r2) return true;
    }
    return false;
  };

  const maxDist = 0.6;
  const hits: { seg: number; t: number; at: Point2; along: number }[] = [];
  const seenPts = new Set<Point2>();
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, segLen = segLens[i]!;
    if (segLen > 1e-4) {
      const minX = Math.floor((Math.min(a[0], b[0]) - maxDist) / CROSS_CELL);
      const maxX = Math.floor((Math.max(a[0], b[0]) + maxDist) / CROSS_CELL);
      const minZ = Math.floor((Math.min(a[1], b[1]) - maxDist) / CROSS_CELL);
      const maxZ = Math.floor((Math.max(a[1], b[1]) + maxDist) / CROSS_CELL);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          for (const node of crossingGrid.get(crossCellKey(cx, cz)) ?? []) {
            if (seenPts.has(node)) continue;
            const proj = projectOnSegment(node, a, b);
            if (proj.distance > maxDist) continue;
            const along = acc + proj.t * segLen;
            if (along < endMargin || along > totalLen - endMargin) continue;
            if (nearAny(proj.at, junctionCrossings, 22) || nearAny(proj.at, emittedCrossings, 35)) continue;
            seenPts.add(node);
            hits.push({ seg: i, t: proj.t, at: proj.at, along });
          }
        }
      }
    }
    acc += segLen;
  }
  if (!hits.length) return { points: points.map((p) => [p[0], p[1]]), crossingIndices: [] };

  hits.sort((a, b) => a.along - b.along);
  const keptHits: typeof hits = [];
  for (const h of hits) {
    if (!keptHits.length || h.along - keptHits.at(-1)!.along >= 35) {
      keptHits.push(h);
      emittedCrossings?.push(h.at);
    }
  }

  const out: Point2[] = [];
  const crossingIndices: number[] = [];
  let hi = 0;
  for (let i = 0; i < points.length; i++) {
    out.push([points[i]![0], points[i]![1]]);
    while (hi < keptHits.length && keptHits[hi]!.seg === i) {
      const h = keptHits[hi++]!;
      if (dist2(out.at(-1)!, h.at) < 0.45) {
        if (!crossingIndices.includes(out.length - 1)) crossingIndices.push(out.length - 1);
      } else if (i + 1 < points.length && dist2(points[i + 1]!, h.at) < 0.45) {
        crossingIndices.push(-i - 2);
      } else {
        crossingIndices.push(out.length);
        out.push(h.at);
      }
    }
    for (let k = 0; k < crossingIndices.length; k++) {
      if (crossingIndices[k] === -i - 1) crossingIndices[k] = out.length - 1;
    }
  }
  const validIndices = [...new Set(crossingIndices.filter((idx) => idx > 0 && idx + 1 < out.length))];
  return { points: out, crossingIndices: validIndices };
}

/** Simplifies interior vertices within `tolerance`, keeping protected vertices and staying clear of roads/buildings. */
export function simplifySafe(
  points: readonly Point2[],
  protectedIdx: ReadonlySet<number>,
  obstacles: SidewalkObstacles,
  checkRoad: boolean,
  tolerance = 0.35,
): Point2[] {
  const n = points.length;
  if (n <= 2) return [...points];
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  for (const idx of protectedIdx) if (idx >= 0 && idx < n) keep[idx] = 1;

  const isHit = (x: number, z: number): boolean =>
    !!obstacles.roadHit(x, z, -1, 0.18) || obstacles.inBuilding(x, z) || obstacles.inWater(x, z);

  const chordBlocked = (a: Point2, b: Point2): boolean => {
    const steps = Math.max(4, Math.ceil(dist2(a, b) / 1.5));
    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
      if (isHit(x, z)) return true;
    }
    return false;
  };

  const dp = (from: number, to: number): void => {
    if (to - from <= 1) return;
    let worst = -1, worstD = tolerance, maxDev = 0, maxIdx = -1;
    const a = points[from]!, b = points[to]!;
    for (let i = from + 1; i < to; i++) {
      const d = projectOnSegment(points[i]!, a, b).distance;
      if (d > maxDev) { maxDev = d; maxIdx = i; }
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worst < 0 && checkRoad && maxDev >= 0.01 && maxIdx >= 0 && chordBlocked(a, b)) {
      worst = maxIdx;
    }
    if (worst < 0) return;
    keep[worst] = 1;
    dp(from, worst);
    dp(worst, to);
  };

  let from = 0;
  for (let i = 1; i < n; i++) {
    if (keep[i]) { dp(from, i); from = i; }
  }
  return points.filter((_, i) => keep[i]);
}

/** Merges degree-2 same-surface continuation corridors across non-pin, non-crossing way splits and trims dead ends. */
export function mergeContinuationCorridors<T extends MergeableCorridor>(
  corridors: readonly T[],
  crossings: readonly [Point2, Point2][],
  shiftedByKey: ReadonlyMap<string, Point2[]>,
  pinTargets: ReadonlyMap<string, Point2[]>,
  obstacles: SidewalkObstacles,
): { corridors: T[]; crossings: [Point2, Point2][] } {
  const terminalPins = new Set<string>();
  for (const [origKey] of pinTargets) {
    for (const pt of shiftedByKey.get(origKey) ?? []) terminalPins.add(ptKey(pt));
  }
  const mergeBlock = new Set<string>(terminalPins);
  for (const [a, b] of crossings) {
    mergeBlock.add(ptKey(a));
    mergeBlock.add(ptKey(b));
  }

  const endAdj = new Map<string, number[]>();
  const addEnd = (k: string, idx: number): void => {
    const list = endAdj.get(k);
    if (list) list.push(idx); else endAdj.set(k, [idx]);
  };
  corridors.forEach((c, i) => {
    if (c.points.length < 2) return;
    addEnd(ptKey(c.points[0]!), i);
    addEnd(ptKey(c.points.at(-1)!), i);
  });

  const canMergeAt = (k: string, surface: string): boolean => {
    if (mergeBlock.has(k)) return false;
    const inc = endAdj.get(k);
    return !!inc && inc.length === 2 && inc[0] !== inc[1] &&
      corridors[inc[0]!]!.surface === surface && corridors[inc[1]!]!.surface === surface &&
      (surface !== "bridge" || corridors[inc[0]!]!.way === corridors[inc[1]!]!.way);
  };

  const used = new Uint8Array(corridors.length);
  const out: T[] = [];

  const trace = (startIdx: number, forward: boolean): void => {
    const first = corridors[startIdx]!;
    used[startIdx] = 1;
    const pts: Point2[] = forward ? [...first.points] : [...first.points].reverse();
    let curKey = ptKey(pts.at(-1)!);
    while (canMergeAt(curKey, first.surface)) {
      const inc = endAdj.get(curKey)!;
      const nextIdx = used[inc[0]!] ? (used[inc[1]!] ? -1 : inc[1]!) : inc[0]!;
      if (nextIdx < 0) break;
      const next = corridors[nextIdx]!;
      used[nextIdx] = 1;
      const nextFwd = ptKey(next.points[0]!) === curKey;
      const nextPts = nextFwd ? next.points : [...next.points].reverse();
      for (let i = 1; i < nextPts.length; i++) pts.push(nextPts[i]!);
      curKey = ptKey(pts.at(-1)!);
    }
    const protectedIdx = new Set<number>([0, pts.length - 1]);
    for (let i = 1; i + 1 < pts.length; i++) {
      if (mergeBlock.has(ptKey(pts[i]!))) protectedIdx.add(i);
    }
    out.push({
      ...first,
      points: simplifySafe(pts, protectedIdx, obstacles, first.surface !== "shared-street", 0.35),
    });
  };

  for (let i = 0; i < corridors.length; i++) {
    if (used[i] || corridors[i]!.points.length < 2) continue;
    const sKey = ptKey(corridors[i]!.points[0]!), eKey = ptKey(corridors[i]!.points.at(-1)!);
    if (!canMergeAt(sKey, corridors[i]!.surface)) trace(i, true);
    else if (!canMergeAt(eKey, corridors[i]!.surface)) trace(i, false);
  }
  for (let i = 0; i < corridors.length; i++) {
    if (!used[i] && corridors[i]!.points.length >= 2) trace(i, true);
  }
  return { corridors: out, crossings: [...crossings] };
}
