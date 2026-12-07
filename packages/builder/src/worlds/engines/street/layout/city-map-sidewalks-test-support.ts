// Test-only sidewalk audit helpers shared across real-city sidewalk regression tests.
import type { StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { segNormal } from "./city-map-sidewalk-obstacles.ts";
import { DRIVABLE_WAYS, SIDEWALK_WIDTH, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";

interface AuditSegment {
  a: Point2;
  b: Point2;
  half: number;
  wayIdx: number;
  kerbs: readonly [boolean, boolean];
}

interface CrossingZone {
  at: Point2;
  radius: number;
}

export interface RoadAudit {
  isCarriagewayHit: (x: number, z: number) => boolean;
  doorsCrossingMidBlock: (edges: readonly StreetEdge[]) => string[];
  bothSidesShare: (edges: readonly StreetEdge[]) => number;
}

const CELL = 8;
const ckey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);

export function createRoadAudit(map: CityMap, walkEdges: readonly StreetEdge[]): RoadAudit {
  const segCells = new Map<number, AuditSegment[]>();
  const crossCells = new Map<number, CrossingZone[]>();
  const sharedCells = new Map<number, [Point2, Point2][]>();
  const ptKey = (p: Point2) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const vertices = new Map<string, { at: Point2; deg: number; maxHalf: number; foot: boolean; road: boolean }>();

  map.ways.forEach((way, wayIdx) => {
    if ((way.flags & WAY_TUNNEL) || way.points.length < 2) return;
    const isRoad = DRIVABLE_WAYS.has(way.kind);
    const isFoot = way.kind === "footway" || way.kind === "pedestrian" || way.kind === "steps";
    const half = wayHalfWidth(way), kerbs = waySidewalkKerbs(way);
    for (let i = 0; i < way.points.length; i++) {
      const p = way.points[i]!, k = ptKey(p);
      let info = vertices.get(k);
      if (!info) vertices.set(k, (info = { at: p, deg: 0, maxHalf: 0, foot: false, road: false }));
      info.deg += (i > 0 ? 1 : 0) + (i + 1 < way.points.length ? 1 : 0);
      if (isRoad) { info.road = true; if (half > info.maxHalf) info.maxHalf = half; }
      if (isFoot) info.foot = true;
    }
    if (!isRoad) return;
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      const seg: AuditSegment = { a, b, half, wayIdx, kerbs };
      const pad = half + 0.5;
      for (let cx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); cx++) {
        for (let cz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); cz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); cz++) {
          const k = ckey(cx, cz), list = segCells.get(k);
          if (list) list.push(seg); else segCells.set(k, [seg]);
        }
      }
    }
  });

  for (const edge of walkEdges) {
    if (edge.surface !== "shared-street") continue;
    const a: Point2 = [edge.from[0]!, edge.from[2]!], b: Point2 = [edge.to[0]!, edge.to[2]!];
    const pad = 1.4;
    for (let cx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); cx++) {
      for (let cz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); cz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); cz++) {
        const k = ckey(cx, cz), list = sharedCells.get(k);
        if (list) list.push([a, b]); else sharedCells.set(k, [[a, b]]);
      }
    }
  }

  const pushCross = (at: Point2, radius: number): void => {
    for (let cx = Math.floor((at[0] - radius) / CELL); cx <= Math.floor((at[0] + radius) / CELL); cx++) {
      for (let cz = Math.floor((at[1] - radius) / CELL); cz <= Math.floor((at[1] + radius) / CELL); cz++) {
        const k = ckey(cx, cz), list = crossCells.get(k);
        if (list) list.push({ at, radius }); else crossCells.set(k, [{ at, radius }]);
      }
    }
  };
  for (const info of vertices.values()) {
    if (info.road && (info.deg >= 3 || info.foot)) pushCross(info.at, info.maxHalf + SIDEWALK_WIDTH + 0.5);
  }
  for (const item of map.furniture) {
    if (item.kind === "crossing" || item.kind === "signals") pushCross(item.at, 2.5);
  }

  const roadSegmentHit = (x: number, z: number): AuditSegment | undefined => {
    const k = ckey(Math.floor(x / CELL), Math.floor(z / CELL));
    let best: AuditSegment | undefined, bestD = Infinity;
    for (const seg of segCells.get(k) ?? []) {
      const d = projectOnSegment([x, z], seg.a, seg.b).distance;
      if (d < seg.half - 0.02 && d < bestD) { bestD = d; best = seg; }
    }
    if (!best) return undefined;
    for (const zone of crossCells.get(k) ?? []) {
      if (Math.hypot(x - zone.at[0], z - zone.at[1]) <= zone.radius) return undefined;
    }
    for (const [sa, sb] of sharedCells.get(k) ?? []) {
      if (projectOnSegment([x, z], sa, sb).distance <= 1.1) return undefined;
    }
    return best;
  };

  return {
    isCarriagewayHit: (x, z) => roadSegmentHit(x, z) !== undefined,
    doorsCrossingMidBlock: (edges) => {
      const bad: string[] = [];
      for (const edge of edges) {
        if (edge.surface !== "entrance") continue;
        const cx = edge.from[0]!, cz = edge.from[2]!;
        const ax = edge.to[0]!, az = edge.to[2]!;
        const dx = cx + 2 * (ax - cx), dz = cz + 2 * (az - cz);
        for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          const hit = roadSegmentHit(cx + (dx - cx) * f, cz + (dz - cz) * f);
          if (!hit) continue;
          const [nx, nz] = segNormal(hit.a, hit.b);
          const pC = projectOnSegment([cx, cz], hit.a, hit.b);
          const pD = projectOnSegment([dx, dz], hit.a, hit.b);
          if (((cx - pC.at[0]) * nx + (cz - pC.at[1]) * nz) * ((dx - pD.at[0]) * nx + (dz - pD.at[1]) * nz) < 0) {
            bad.push(edge.section?.replace("walk/entrance/", "") ?? "?");
            break;
          }
        }
      }
      return bad;
    },
    bothSidesShare: (edges) => {
      const usage = new Map<string, { pos: boolean; neg: boolean }>();
      for (const edge of edges) {
        if (edge.surface !== "sidewalk") continue;
        const steps = Math.max(1, Math.ceil(edge.length / 2));
        for (let s = 0; s < steps; s++) {
          const f = (s + 0.5) / steps;
          const mx = edge.from[0]! + (edge.to[0]! - edge.from[0]!) * f;
          const mz = edge.from[2]! + (edge.to[2]! - edge.from[2]!) * f;
          const k = ckey(Math.floor(mx / CELL), Math.floor(mz / CELL));
          let best: { seg: AuditSegment; signed: number; dist: number } | undefined;
          for (const seg of segCells.get(k) ?? []) {
            const hit = projectOnSegment([mx, mz], seg.a, seg.b);
            if (hit.distance < 3.5 && (!best || hit.distance < best.dist)) {
              const [nx, nz] = segNormal(seg.a, seg.b);
              best = { seg, signed: (mx - hit.at[0]) * nx + (mz - hit.at[1]) * nz, dist: hit.distance };
            }
          }
          if (!best || !best.seg.kerbs[0] || !best.seg.kerbs[1]) continue;
          const segKey = `${best.seg.wayIdx}:${Math.round(best.seg.a[0])},${Math.round(best.seg.a[1])}-${Math.round(best.seg.b[0])},${Math.round(best.seg.b[1])}`;
          let u = usage.get(segKey);
          if (!u) usage.set(segKey, (u = { pos: false, neg: false }));
          if (best.signed > 0.1) u.pos = true;
          else if (best.signed < -0.1) u.neg = true;
        }
      }
      if (!usage.size) return 0;
      return [...usage.values()].filter((u) => u.pos && u.neg).length / usage.size;
    },
  };
}
