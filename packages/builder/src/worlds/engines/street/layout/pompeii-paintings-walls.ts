// Extracts real exterior wall segments from rendered landmark CitySolids so inscriptions sit flush on actual walls.
import { citySolids, inFootprint, pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";

export interface WallSegment {
  a: Point2;
  b: Point2;
  normal: Point2;
  yBase: number;
  len: number;
  edgeIndex: number;
  indoor: boolean;
}

interface RawWallFace {
  a: Point2;
  b: Point2;
  y0: number;
  y1: number;
  len: number;
}

interface SolidVolume {
  ring: readonly Point2[];
  y0: number;
  y1: number;
}

function ringHasEdge(ring: readonly Point2[], a: Point2, b: Point2): boolean {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    const d1 = Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(q[0] - b[0], q[1] - b[1]);
    const d2 = Math.hypot(p[0] - b[0], p[1] - b[1]) + Math.hypot(q[0] - a[0], q[1] - a[1]);
    if (d1 < 0.015 || d2 < 0.015) return true;
  }
  return false;
}

function sameEdge(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const d1 = Math.hypot(a[0] - c[0], a[1] - c[1]) + Math.hypot(b[0] - d[0], b[1] - d[1]);
  const d2 = Math.hypot(a[0] - d[0], a[1] - d[1]) + Math.hypot(b[0] - c[0], b[1] - c[1]);
  return d1 < 0.02 || d2 < 0.02;
}

function outerRingNormal(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  let nx = dz / len, nz = -dx / len;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
  if (inFootprint([mx + nx * 0.12, mz + nz * 0.12], rings)) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function isBlockedByNeighbor(map: CityMap, b: MapBuilding, mx: number, mz: number, normal: Point2): boolean {
  return [0.25, 0.75].some((d) => {
    const probe: Point2 = [mx + normal[0] * d, mz + normal[1] * d];
    return map.buildingsNear(probe[0], probe[1], 1).some(
      (o) => o !== b && !o.hidden && !o.outline && o.top > b.base + 0.8 && inFootprint(probe, o.rings),
    );
  });
}

/** Extracts unoccluded exterior wall spans directly from a landmark's rendered `CitySolids` faces. */
export function extractLandmarkWallSegments(map: CityMap, b: MapBuilding): WallSegment[] {
  const lm = mapLandmark(map, b);
  if (!lm) return [];
  const solids = citySolids();
  lm.draw(solids, map, b);
  const base = landmarkBaseY(map, b);

  const rawWalls: RawWallFace[] = [];
  const hFaces: { ring: Point2[]; y: number }[] = [];
  for (const f of solids.faces) {
    const ys = f.points.map((p) => p[1] ?? 0);
    const yMin = Math.min(...ys), yMax = Math.max(...ys);
    if (yMax - yMin < 0.04) {
      const ring = f.points.map((p): Point2 => [p[0] ?? 0, p[2] ?? 0]);
      if (ring.length >= 3) hFaces.push({ ring, y: (yMin + yMax) * 0.5 });
    } else if (yMax - yMin >= 0.35) {
      const pts: Point2[] = [];
      for (const p of f.points) {
        const px = p[0] ?? 0, pz = p[2] ?? 0;
        if (!pts.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 1e-3)) pts.push([px, pz]);
      }
      if (pts.length === 2) {
        const len = Math.hypot(pts[1]![0] - pts[0]![0], pts[1]![1] - pts[0]![1]);
        rawWalls.push({ a: pts[0]!, b: pts[1]!, y0: yMin, y1: yMax, len });
      }
    }
  }

  // Pair each horizontal top cap with vertical faces sharing its edges to reconstruct 3D solid volumes.
  const volumes: SolidVolume[] = [];
  for (const h of hFaces) {
    let minY0 = h.y;
    for (const v of rawWalls) {
      if (Math.abs(v.y1 - h.y) < 0.04 && ringHasEdge(h.ring, v.a, v.b) && v.y0 < minY0) minY0 = v.y0;
    }
    if (h.y - minY0 >= 0.35) volumes.push({ ring: h.ring, y0: minY0, y1: h.y });
  }

  // Merge vertically stacked coplanar wall faces (e.g. dado + upper plaster) on the exact same footprint edge.
  const merged: (RawWallFace & { owner?: SolidVolume; upperY0?: number })[] = [];
  for (const v of rawWalls) {
    if (v.len < 0.7) continue;
    const owner = volumes.find((vol) => Math.abs(vol.y1 - v.y1) < 0.04 && ringHasEdge(vol.ring, v.a, v.b));
    const hit = merged.find((m) => sameEdge(m.a, m.b, v.a, v.b) && v.y0 <= m.y1 + 0.06 && v.y1 >= m.y0 - 0.06);
    if (hit) {
      const highBand = v.y0 > hit.y0 + 0.3 ? v.y0 : hit.y0 > v.y0 + 0.3 ? hit.y0 : undefined;
      if (highBand !== undefined) hit.upperY0 = hit.upperY0 !== undefined ? Math.min(hit.upperY0, highBand) : highBand;
      hit.y0 = Math.min(hit.y0, v.y0);
      hit.y1 = Math.max(hit.y1, v.y1);
      if (!hit.owner && owner) hit.owner = owner;
    } else {
      merged.push(owner ? { ...v, owner } : { ...v });
    }
  }

  const ext: WallSegment[] = [];
  const all: WallSegment[] = [];
  let idx = 0;
  for (const v of merged) {
    if (v.y0 > base + 1.2 / CITY_UNIT || v.y1 < base + 1.8 / CITY_UNIT) continue;
    // If a tall masonry dado (>= 0.8 units) sits beneath upper painted plaster, place notices on the plaster band.
    const yBase = v.upperY0 !== undefined && v.upperY0 - base >= 0.8 && v.y1 >= v.upperY0 + 1.0
      ? v.upperY0 - 0.34
      : Math.max(base, v.y0);
    if (v.y1 < yBase + 0.95) continue;
    const mx = (v.a[0] + v.b[0]) * 0.5, mz = (v.a[1] + v.b[1]) * 0.5;
    const dx = v.b[0] - v.a[0], dz = v.b[1] - v.a[1];
    const n1: Point2 = [dz / v.len, -dx / v.len], n2: Point2 = [-n1[0], -n1[1]];
    let normal: Point2;
    if (v.owner) {
      const in1 = pointInRing([mx + n1[0] * 0.03, mz + n1[1] * 0.03], v.owner.ring);
      const in2 = pointInRing([mx + n2[0] * 0.03, mz + n2[1] * 0.03], v.owner.ring);
      if (in1 && !in2) normal = n2;
      else if (in2 && !in1) normal = n1;
      else continue;
    } else {
      normal = outerRingNormal(v.a, v.b, b.rings);
    }
    const yCheck = yBase + 0.65;
    const occluded = [0.06, 0.28, 0.65].some((d) => {
      const pr: Point2 = [mx + normal[0] * d, mz + normal[1] * d];
      return volumes.some((vol) => vol !== v.owner && vol.y0 <= yCheck && vol.y1 >= yCheck && pointInRing(pr, vol.ring));
    });
    if (occluded || isBlockedByNeighbor(map, b, mx, mz, normal)) continue;
    const seg: WallSegment = { a: v.a, b: v.b, normal, yBase, len: v.len, edgeIndex: idx++, indoor: false };
    all.push(seg);
    if ([0.35, 1.2, 2.4].some((d) => !inFootprint([mx + normal[0] * d, mz + normal[1] * d], b.rings))) ext.push(seg);
  }
  if (ext.length) return ext;
  if (all.length) return all;

  // Fallback to unblocked footprint edges if a landmark draws only curved or non-vertical solids.
  const outer = b.rings[0] ?? [];
  const fallback: WallSegment[] = [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, p = outer[(i + 1) % outer.length]!;
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (len < 0.7) continue;
    const normal = outerRingNormal(a, p, b.rings);
    const mx = (a[0] + p[0]) * 0.5, mz = (a[1] + p[1]) * 0.5;
    if (!isBlockedByNeighbor(map, b, mx, mz, normal)) {
      fallback.push({ a, b: p, normal, yBase: base + 0.14, len, edgeIndex: i, indoor: false });
    }
  }
  return fallback;
}
