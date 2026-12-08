// Fast spatial obstacle checks, per-side sidewalk clearance scoring, shared-street detection,
// and parallel footway nudging for real-city walking corridors. Pure layout geometry (no three.js, no DOM).
import type { CityMap, MapBox, MapRings, MapWay } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import {
  DECK_WIDTHS, DRIVABLE_WAYS, RAIL_BALLAST_HALF, SIDEWALK_WIDTH, TRAM_BED_HALF, wayHalfWidth,
} from "./city-map-way-width.ts";
import { ELEVATED_CANOPY_BASE } from "./city-stop-clearance.ts";
import type { Point2 } from "./street-path-types.ts";

export interface RoadHit {
  a: Point2;
  b: Point2;
  half: number;
  wayIndex: number;
  dist: number;
  foot: Point2;
}

interface SegmentEntry {
  a: Point2;
  b: Point2;
  half: number;
  wayIndex: number;
}

interface WaterBox {
  box: MapBox;
  rings: MapRings;
}

export interface ScoreableCorridor {
  way: MapWay;
  bridge: boolean;
  half: number;
  kerbs: readonly [boolean, boolean];
  points: Point2[];
}

export interface SideEvaluation {
  offset: number;
  clear: boolean;
  score: number;
  buildingBlocked: boolean;
  waterBlocked: boolean;
  otherRoadBlocked: boolean;
}

const CELL = 8;
export const IDEAL_KERB_MARGIN = 0.40;
export const MIN_SIDEWALK_MARGIN = 0.24;
const KERB_FALLBACKS = [IDEAL_KERB_MARGIN, 0.32, MIN_SIDEWALK_MARGIN] as const;
const FOOTWAY_NUDGE_MARGINS = [0.42, 0.34, 0.26, 0.20] as const;

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
export const dist2 = (a: Point2, b: Point2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const ptKey = ([x, z]: Point2): string =>
  Math.round(x * 1000).toString(36) + "." + Math.round(z * 1000).toString(36);

export function segNormal(a: Point2, b: Point2): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  return [-dz / len, dx / len];
}

function inRings(rings: MapRings, x: number, z: number): boolean {
  const outer = rings[0];
  if (!outer || outer.length < 3 || !pointInRing([x, z], outer)) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing([x, z], rings[i]!)) return false;
  return true;
}

function ringBox(ring: readonly Point2[]): MapBox {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) {
    if (x < l) l = x; if (x > r) r = x;
    if (z < n) n = z; if (z > f) f = z;
  }
  return [l, r, n, f];
}

/** Spatial clearance lookup over drawn (unsimplified when available) roads, rails, water and ground-level buildings. */
export class SidewalkObstacles {
  private readonly map: CityMap | undefined;
  private readonly roads = new Map<number, SegmentEntry[]>();
  private readonly rails = new Map<number, SegmentEntry[]>();
  private readonly waters: WaterBox[] = [];

  constructor(ways: readonly MapWay[], map?: CityMap) {
    this.map = map;
    const roadWays = map?.ways.length ? map.ways : ways;
    const file = (grid: Map<number, SegmentEntry[]>, entry: SegmentEntry, pad: number): void => {
      const minX = Math.floor((Math.min(entry.a[0], entry.b[0]) - pad) / CELL);
      const maxX = Math.floor((Math.max(entry.a[0], entry.b[0]) + pad) / CELL);
      const minZ = Math.floor((Math.min(entry.a[1], entry.b[1]) - pad) / CELL);
      const maxZ = Math.floor((Math.max(entry.a[1], entry.b[1]) + pad) / CELL);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const k = cellKey(cx, cz), list = grid.get(k);
          if (list) list.push(entry); else grid.set(k, [entry]);
        }
      }
    };
    for (let wi = 0; wi < roadWays.length; wi++) {
      const way = roadWays[wi]!;
      if ((way.flags & WAY_TUNNEL) || !DRIVABLE_WAYS.has(way.kind) || way.points.length < 2) continue;
      const half = wayHalfWidth(way);
      for (let i = 0; i + 1 < way.points.length; i++) {
        file(this.roads, { a: way.points[i]!, b: way.points[i + 1]!, half, wayIndex: wi }, half + 0.5);
      }
    }
    if (map) {
      for (const rail of map.rails) {
        if ((rail.flags & WAY_TUNNEL) || (rail.kind !== "tram" && rail.kind !== "rail") || rail.points.length < 2) continue;
        const half = rail.kind === "tram" ? TRAM_BED_HALF : RAIL_BALLAST_HALF;
        for (let i = 0; i + 1 < rail.points.length; i++) {
          file(this.rails, { a: rail.points[i]!, b: rail.points[i + 1]!, half, wayIndex: -1 }, half + 0.4);
        }
      }
      for (const rings of map.water) {
        if ((rings[0]?.length ?? 0) >= 3) this.waters.push({ box: ringBox(rings[0]!), rings });
      }
    }
  }

  inBuilding(x: number, z: number): boolean {
    if (!this.map) return false;
    for (const b of this.map.buildingsNear(x, z, 0.5)) {
      if (b.outline || b.hidden || b.base >= ELEVATED_CANOPY_BASE) continue;
      if ((b.rings[0]?.length ?? 0) >= 3 && inRings(b.rings, x, z)) return true;
    }
    return false;
  }

  inWater(x: number, z: number): boolean {
    for (const w of this.waters) {
      const [l, r, n, f] = w.box;
      if (x < l || x > r || z < n || z > f) continue;
      if (inRings(w.rings, x, z)) return true;
    }
    return false;
  }

  roadHit(x: number, z: number, excludeWayIndex = -1, margin = -0.02): RoadHit | undefined {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: RoadHit | undefined;
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      for (const seg of this.roads.get(cellKey(cx + ox, cz + oz)) ?? []) {
        if (seg.wayIndex === excludeWayIndex) continue;
        const hit = projectOnSegment([x, z], seg.a, seg.b);
        if (hit.distance < seg.half + margin && (!best || hit.distance < best.dist)) {
          best = { ...seg, dist: hit.distance, foot: hit.at };
        }
      }
    }
    return best;
  }

  inOtherRoad(x: number, z: number, excludeWayIndex: number): boolean {
    return this.roadHit(x, z, excludeWayIndex) !== undefined;
  }

  inRail(x: number, z: number): boolean {
    return this.nearestRail(x, z) !== undefined;
  }

  nearestRail(x: number, z: number): { foot: Point2; half: number; nx: number; nz: number; dist: number; dx: number; dz: number } | undefined {
    return this.pickRail(x, z, 0.05, () => true);
  }

  /** A rail under the point that runs with the walk, even when a crossing rail is closer. */
  alongRail(x: number, z: number, dx: number, dz: number): { foot: Point2; half: number; nx: number; nz: number; dist: number; dx: number; dz: number } | undefined {
    const len = Math.hypot(dx, dz) || 1;
    return this.pickRail(x, z, 0, (rail) => Math.abs((dx * rail.dx + dz * rail.dz) / len) >= 0.72);
  }

  private pickRail(x: number, z: number, pad: number, take: (rail: { dx: number; dz: number }) => boolean): { foot: Point2; half: number; nx: number; nz: number; dist: number; dx: number; dz: number } | undefined {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: { foot: Point2; half: number; nx: number; nz: number; dist: number; dx: number; dz: number } | undefined;
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      for (const seg of this.rails.get(cellKey(cx + ox, cz + oz)) ?? []) {
        const hit = projectOnSegment([x, z], seg.a, seg.b);
        if (hit.distance >= seg.half + pad) continue;
        const sdx = seg.b[0] - seg.a[0], sdz = seg.b[1] - seg.a[1], len = Math.hypot(sdx, sdz) || 1;
        const rail = { foot: hit.at, half: seg.half, nx: -sdz / len, nz: sdx / len, dist: hit.distance, dx: sdx / len, dz: sdz / len };
        if (!take(rail) || (best && hit.distance >= best.dist)) continue;
        best = rail;
      }
    }
    return best;
  }
}

/** Splits a walk so a chord that cuts through a carriageway steps out to the kerb. */
export function liftOffCarriageway(points: readonly Point2[], obstacles: SidewalkObstacles): Point2[] {
  if (points.length < 2) return points.map((p) => [p[0], p[1]]);
  const out: Point2[] = [[points[0]![0], points[0]![1]]];
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const steps = Math.max(1, Math.ceil(len));
    for (let s = 1; s <= steps; s++) {
      let x = a[0] + dx * (s / steps), z = a[1] + dz * (s / steps);
      if (s !== steps) {
        for (let hop = 0; hop < 5; hop++) {
          const hit = obstacles.roadHit(x, z, -1, -0.05);
          if (!hit) break;
          let vx = x - hit.foot[0], vz = z - hit.foot[1], vd = Math.hypot(vx, vz);
          if (vd < 1e-3) { vx = -dz / len; vz = dx / len; vd = 1; }
          x = hit.foot[0] + (vx / vd) * (hit.half + 0.36);
          z = hit.foot[1] + (vz / vd) * (hit.half + 0.36);
        }
      }
      out.push([x, z]);
    }
  }
  return out;
}

export function mitredPoints(points: readonly Point2[], signedOffset: number): Point2[] {
  const n = points.length;
  if (!signedOffset || n < 2) return points.map((p) => [p[0], p[1]]);
  const out: Point2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const nIn = i > 0 ? segNormal(points[i - 1]!, p) : undefined;
    const nOut = i + 1 < n ? segNormal(p, points[i + 1]!) : undefined;
    let mx = (nIn?.[0] ?? 0) + (nOut?.[0] ?? 0);
    let mz = (nIn?.[1] ?? 0) + (nOut?.[1] ?? 0);
    const ml = Math.hypot(mx, mz);
    const ref = nOut ?? nIn!;
    if (ml < 1e-4) {
      mx = ref[0]; mz = ref[1];
    } else {
      mx /= ml; mz /= ml;
    }
    const scale = 1 / Math.max(0.5, mx * ref[0] + mz * ref[1]);
    out[i] = [p[0] + mx * signedOffset * scale, p[1] + mz * signedOffset * scale];
  }
  return out;
}

export function bridgeOffset(way: MapWay, half: number): number {
  const deckHalf = DECK_WIDTHS[way.kind] / 2;
  return Math.min(deckHalf - 0.06, Math.max(half + 0.12, deckHalf - 0.12));
}

function collectSamples(corridor: ScoreableCorridor): { seg: number; t: number; nx: number; nz: number }[] {
  const { points, half } = corridor;
  const totalLen = points.reduce((acc, p, i) => (i ? acc + dist2(points[i - 1]!, p) : 0), 0);
  const endSkip = Math.min(totalLen * 0.25, half + SIDEWALK_WIDTH + 0.8);
  const samples: { seg: number; t: number; nx: number; nz: number }[] = [];
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, segLen = dist2(a, b);
    if (segLen < 1e-4) continue;
    const [nx, nz] = segNormal(a, b);
    const steps = Math.max(1, Math.ceil(segLen / 2));
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps, along = acc + segLen * f;
      if (along >= endSkip && along <= totalLen - endSkip) samples.push({ seg: i, t: f, nx, nz });
    }
    acc += segLen;
  }
  if (!samples.length && points.length >= 2) {
    const mid = Math.floor((points.length - 1) / 2);
    const [nx, nz] = segNormal(points[mid]!, points[mid + 1]!);
    samples.push({ seg: mid, t: 0.5, nx, nz });
  }
  return samples;
}

/** Evaluates whether one side (`+1` right or `-1` left) of a drivable corridor has clear room for a sidewalk. */
export function evaluateCorridorSide(
  corridor: ScoreableCorridor,
  side: 1 | -1,
  obstacles: SidewalkObstacles,
): SideEvaluation {
  const samples = collectSamples(corridor);
  const n = Math.max(1, samples.length);
  const margins = corridor.bridge
    ? [bridgeOffset(corridor.way, corridor.half) - corridor.half]
    : KERB_FALLBACKS;
  let best: SideEvaluation | undefined;

  for (let mIdx = 0; mIdx < margins.length; mIdx++) {
    const margin = margins[mIdx]!;
    const offset = corridor.half + margin;
    let penalty = 0, bHits = 0, wHits = 0, rHits = 0, anyHits = 0;
    for (const s of samples) {
      const a = corridor.points[s.seg]!, b = corridor.points[s.seg + 1]!;
      const x = a[0] + (b[0] - a[0]) * s.t + s.nx * side * offset;
      const z = a[1] + (b[1] - a[1]) * s.t + s.nz * side * offset;
      const hitB = obstacles.inBuilding(x, z);
      const hitW = obstacles.inWater(x, z);
      const hitRail = obstacles.inRail(x, z);
      const hitRoad = !!obstacles.roadHit(x, z, -1, 0.14);
      if (hitB) { penalty += 6; bHits++; }
      if (hitW) { penalty += 8; wHits++; }
      if (hitRail) penalty += 5;
      if (hitRoad) { penalty += 4; rHits++; }
      if (hitB || hitW || hitRail || hitRoad) anyHits++;
    }
    const score = (penalty / n) * 10 + mIdx * 0.6;
    const hitRatio = anyHits / n;
    const buildingBlocked = bHits / n >= 0.5;
    const waterBlocked = wHits / n >= 0.35;
    const otherRoadBlocked = rHits / n >= 0.4;
    const clear = !buildingBlocked && !waterBlocked && !otherRoadBlocked && hitRatio < 0.5;
    if (!best || score < best.score) {
      best = { offset, clear, score, buildingBlocked, waterBlocked, otherRoadBlocked };
    }
    if (anyHits === 0) break;
  }
  return best!;
}

/** True when a drivable corridor has no drawn sidewalks or is a narrow lane flanked by buildings with no sidewalk room. */
export function isSharedStreet(
  corridor: ScoreableCorridor,
  pos: SideEvaluation,
  neg: SideEvaluation,
): boolean {
  if (corridor.bridge) return false;
  if (!corridor.kerbs[0] && !corridor.kerbs[1]) return true;
  if (corridor.way.kind === "main") return false;
  const bothBlocked = !pos.clear && !neg.clear;
  const buildingFlanked = pos.buildingBlocked && neg.buildingBlocked;
  const narrowFlanked = corridor.half <= 0.85 && bothBlocked && (pos.buildingBlocked || neg.buildingBlocked);
  return buildingFlanked || narrowFlanked;
}

/** Moves a kerb point that landed in another carriageway back to the near kerb of that carriageway. */
export function clearOfOtherCarriageway(
  point: Point2, own: Point2, ownHalf: number, wayIndex: number, obstacles: SidewalkObstacles,
): Point2 {
  const hit = obstacles.roadHit(point[0], point[1], wayIndex, 0.05);
  if (!hit) return point;
  const dx = own[0] - hit.foot[0], dz = own[1] - hit.foot[1], d = Math.hypot(dx, dz) || 1;
  let placed: Point2 = [hit.foot[0] + (dx / d) * (hit.half + 0.28), hit.foot[1] + (dz / d) * (hit.half + 0.28)];
  const ownHit = obstacles.roadHit(placed[0], placed[1], -1, 0.02);
  if (ownHit && ownHit.dist < ownHalf - 0.02) {
    // The two carriageways overlap. Step out from our own centre until the point clears every lane.
    const ox = point[0] - own[0], oz = point[1] - own[1], od = Math.hypot(ox, oz) || 1;
    placed = point;
    for (let extra = 0.2; extra <= 3; extra += 0.2) {
      const nx = own[0] + (ox / od) * (ownHalf + extra);
      const nz = own[1] + (oz / od) * (ownHalf + extra);
      if (!obstacles.roadHit(nx, nz, -1, 0.02)) { placed = [nx, nz]; break; }
    }
  }
  return placed;
}

/** Nudges footway corridors that run parallel inside a drivable carriageway out past its kerb, or flags shared-street lanes. */
export function nudgeParallelFootway(
  points: readonly Point2[],
  obstacles: SidewalkObstacles,
): { shifted: Point2[]; startV: Point2; endV: Point2; sharedStreet: boolean } {
  const out: Point2[] = points.map((p) => [p[0], p[1]]);

  const shiftPoint = (p: Point2, dirA: Point2, dirB: Point2): Point2 | undefined => {
    const hit = obstacles.roadHit(p[0], p[1]);
    if (!hit) return undefined;
    const fx = dirB[0] - dirA[0], fz = dirB[1] - dirA[1], fl = Math.hypot(fx, fz) || 1;
    const rx = hit.b[0] - hit.a[0], rz = hit.b[1] - hit.a[1], rl = Math.hypot(rx, rz) || 1;
    if (Math.abs((fx * rx + fz * rz) / (fl * rl)) < 0.6) return undefined;
    const dx = p[0] - hit.foot[0], dz = p[1] - hit.foot[1], d = Math.hypot(dx, dz);
    const [nx, nz] = d > 1e-3 ? [dx / d, dz / d] : segNormal(hit.a, hit.b);
    let placed: Point2 | undefined;
    for (const margin of FOOTWAY_NUDGE_MARGINS) {
      const target = hit.half + margin;
      const cx = hit.foot[0] + nx * target, cz = hit.foot[1] + nz * target;
      placed = [cx, cz];
      if (!obstacles.inBuilding(cx, cz) && !obstacles.inWater(cx, cz) && !obstacles.inOtherRoad(cx, cz, hit.wayIndex)) {
        return placed;
      }
    }
    // Last resort still leaves the carriageway, even when the kerb is built up.
    return placed;
  };

  for (let i = 0; i < points.length; i++) {
    const dirA = i > 0 ? points[i - 1]! : points[i]!;
    const dirB = i + 1 < points.length ? points[i + 1]! : points[i]!;
    const moved = shiftPoint(points[i]!, dirA, dirB);
    if (moved) out[i] = moved;
  }
  const sharedStreet = false;
  const startV: Point2 = [out[0]![0] - points[0]![0], out[0]![1] - points[0]![1]];
  const last = points.length - 1;
  const endV: Point2 = [out[last]![0] - points[last]![0], out[last]![1] - points[last]![1]];
  return { shifted: out, startV, endV, sharedStreet };
}
