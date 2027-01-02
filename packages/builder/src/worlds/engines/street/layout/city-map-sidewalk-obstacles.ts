// Fast spatial obstacle checks, per-side sidewalk clearance scoring, shared-street detection,
// and parallel footway nudging for real-city walking corridors. Pure layout geometry (no three.js, no DOM).
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { boxCellIndex, ringsHold } from "../../../shared/layout/index.ts";
import type { CityMap, MapBox, MapBuilding, MapRings, MapWay } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { boxOf, distanceToRing, projectOnSegment } from "./city-map-plane.ts";
import { deckWidth, DRIVABLE_WAYS, RAIL_BALLAST_HALF, SIDEWALK_WIDTH, TRAM_BED_HALF, wayHalfWidth } from "./city-map-way-width.ts";
import { ELEVATED_CANOPY_BASE } from "./city-stop-clearance.ts";
import type { Point2 } from "./street-path-types.ts";

interface SegmentEntry { a: Point2; b: Point2; half: number; wayIndex: number }
export interface RoadHit extends SegmentEntry { dist: number; foot: Point2 }
interface RailHit { foot: Point2; half: number; nx: number; nz: number; dist: number; dx: number; dz: number }
interface WaterBox { box: MapBox; rings: MapRings }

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

function neighbors(grid: Map<number, SegmentEntry[]>) {
  const cache = new Map<number, SegmentEntry[]>();
  return (x: number, z: number): SegmentEntry[] => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const key = cellKey(cx, cz);
    let segments = cache.get(key);
    if (!segments) {
      // A segment can span several bins. Keep its first occurrence so equal distances resolve as before.
      const unique = new Set<SegmentEntry>();
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++)
        for (const seg of grid.get(cellKey(cx + ox, cz + oz)) ?? []) unique.add(seg);
      cache.set(key, segments = [...unique]);
    }
    return segments;
  };
}

function outside(x: number, z: number, { a, b }: SegmentEntry, limit: number): boolean {
  return x < Math.min(a[0], b[0]) - limit || x > Math.max(a[0], b[0]) + limit ||
    z < Math.min(a[1], b[1]) - limit || z > Math.max(a[1], b[1]) + limit;
}

const WATER_CELL = 48, WALL_REACH = 0.5;

/** Spatial clearance lookup over drawn (unsimplified when available) roads, rails, water and ground-level buildings. */
export class SidewalkObstacles {
  private map: CityMap | undefined;
  private readonly roads = new Map<number, SegmentEntry[]>();
  private readonly rails = new Map<number, SegmentEntry[]>();
  private readonly waters = boxCellIndex<WaterBox>(water => water.box, WATER_CELL);
  private readonly houses = new Map<number, readonly MapBuilding[]>();
  private readonly roadNeighbors = neighbors(this.roads);
  private readonly railNeighbors = neighbors(this.rails);

  constructor(ways: readonly MapWay[], map?: CityMap) {
    if (map || ways.length) finishSteps(this.index(ways, map));
  }

  static *prepare(map: CityMap): WorkSteps<SidewalkObstacles> {
    const obstacles = new SidewalkObstacles([]);
    yield* obstacles.index([], map);
    return obstacles;
  }

  private *index(ways: readonly MapWay[], map?: CityMap): WorkSteps<void> {
    this.map = map;
    let count = 0;
    const roadWays = map?.ways.length ? map.ways : ways;
    const file = (grid: Map<number, SegmentEntry[]>, entry: SegmentEntry, pad: number): void => {
      const minX = Math.floor((Math.min(entry.a[0], entry.b[0]) - pad) / CELL);
      const maxX = Math.floor((Math.max(entry.a[0], entry.b[0]) + pad) / CELL);
      const minZ = Math.floor((Math.min(entry.a[1], entry.b[1]) - pad) / CELL);
      const maxZ = Math.floor((Math.max(entry.a[1], entry.b[1]) + pad) / CELL);
      for (let cx = minX; cx <= maxX; cx++) for (let cz = minZ; cz <= maxZ; cz++) {
        const k = cellKey(cx, cz), list = grid.get(k);
        if (list) list.push(entry); else grid.set(k, [entry]);
      }
    };
    for (let wi = 0; wi < roadWays.length; wi++) {
      const way = roadWays[wi]!;
      if ((way.flags & WAY_TUNNEL) || !DRIVABLE_WAYS.has(way.kind) || way.points.length < 2) continue;
      const half = wayHalfWidth(way);
      for (let i = 0; i + 1 < way.points.length; i++) {
        if (++count % 128 === 0) yield;
        file(this.roads, { a: way.points[i]!, b: way.points[i + 1]!, half, wayIndex: wi }, half + 0.5);
      }
    }
    if (map) {
      for (const rail of map.rails) {
        if ((rail.flags & WAY_TUNNEL) || (rail.kind !== "tram" && rail.kind !== "rail") || rail.points.length < 2) continue;
        const half = rail.kind === "tram" ? TRAM_BED_HALF : RAIL_BALLAST_HALF;
        for (let i = 0; i + 1 < rail.points.length; i++) {
          if (++count % 128 === 0) yield;
          file(this.rails, { a: rail.points[i]!, b: rail.points[i + 1]!, half, wayIndex: -1 }, half + 0.4);
        }
      }
      for (const rings of map.water) {
        if ((rings[0]?.length ?? 0) < 3) continue;
        if (++count % 128 === 0) yield;
        this.waters.add({ box: boxOf(rings[0]!), rings });
      }
    }
  }

  inBuilding(x: number, z: number): boolean {
    if (!this.map) return false;
    const terrain = this.map.hasTerrain;
    for (const b of this.housesAround(this.map, x, z)) {
      const { box } = b;
      if (box[0] > x + WALL_REACH || box[1] < x - WALL_REACH || box[2] > z + WALL_REACH || box[3] < z - WALL_REACH) continue;
      if (!ringsHold(b.rings, x, z) && !(terrain && distanceToRing(x, z, b.rings[0]!) < 0.16)) continue;
      if (b.base - (terrain ? this.map.groundOffset(b.centre[0], b.centre[1]) : 0) < ELEVATED_CANOPY_BASE) return true;
    }
    return false;
  }

  /** The houses whose walls a point of its cell may meet. Crowds ask at the same places in every picture, so they are kept. */
  private housesAround(map: CityMap, x: number, z: number): readonly MapBuilding[] {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), key = cellKey(cx, cz);
    let houses = this.houses.get(key);
    if (!houses) this.houses.set(key, houses = map.buildingsNear((cx + .5) * CELL, (cz + .5) * CELL, CELL / 2 + WALL_REACH + 1e-6)
      .filter((b) => !b.outline && !b.hidden && (b.rings[0]?.length ?? 0) >= 3));
    return houses;
  }

  inWater(x: number, z: number): boolean {
    for (const w of this.waters.at(x, z)) {
      const [l, r, n, f] = w.box;
      if (x < l || x > r || z < n || z > f) continue;
      if (ringsHold(w.rings, x, z)) return true;
    }
    return false;
  }

  roadHit(x: number, z: number, excludeWayIndex = -1, margin = -0.02): RoadHit | undefined {
    let best: RoadHit | undefined;
    for (const seg of this.roadNeighbors(x, z)) {
      if (seg.wayIndex === excludeWayIndex) continue;
      const limit = seg.half + margin;
      if (outside(x, z, seg, limit)) continue;
      const hit = projectOnSegment([x, z], seg.a, seg.b);
      if (hit.distance < limit && (!best || hit.distance < best.dist))
        best = { ...seg, dist: hit.distance, foot: hit.at };
    }
    return best;
  }

  inOtherRoad(x: number, z: number, excludeWayIndex: number): boolean {
    return this.roadHit(x, z, excludeWayIndex) !== undefined;
  }

  inRail(x: number, z: number): boolean {
    return this.nearestRail(x, z) !== undefined;
  }

  nearestRail(x: number, z: number): RailHit | undefined {
    return this.pickRail(x, z, 0.05, () => true);
  }

  /** A rail under the point that runs with the walk, even when a crossing rail is closer. */
  alongRail(x: number, z: number, dx: number, dz: number): RailHit | undefined {
    const len = Math.hypot(dx, dz) || 1;
    return this.pickRail(x, z, 0, (rail) => Math.abs((dx * rail.dx + dz * rail.dz) / len) >= 0.72);
  }

  private pickRail(x: number, z: number, pad: number, take: (rail: { dx: number; dz: number }) => boolean): RailHit | undefined {
    // The grid already includes the bed and 0.4 units of clearance. Both queries use at most 0.05.
    if (!this.rails.has(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)))) return;
    let best: RailHit | undefined;
    for (const seg of this.railNeighbors(x, z)) {
      if (outside(x, z, seg, seg.half + pad)) continue;
      const hit = projectOnSegment([x, z], seg.a, seg.b);
      if (hit.distance >= seg.half + pad) continue;
      const sdx = seg.b[0] - seg.a[0], sdz = seg.b[1] - seg.a[1], len = Math.hypot(sdx, sdz) || 1;
      const rail = { foot: hit.at, half: seg.half, nx: -sdz / len, nz: sdx / len, dist: hit.distance, dx: sdx / len, dz: sdz / len };
      if (!take(rail) || (best && hit.distance >= best.dist)) continue;
      best = rail;
    }
    return best;
  }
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
  const deckHalf = deckWidth(way) / 2;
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

// Where a point on a road that runs with the walk a-b could stand at the kerb instead: the road it is on, the side it
// is on, and the first spot past the kerb clear of buildings, water and other roads (none when every margin is taken).
function kerbSpot(obstacles: SidewalkObstacles, p: Point2, a: Point2, b: Point2): { hit: RoadHit; nx: number; nz: number; at?: Point2 } | undefined {
  const hit = obstacles.roadHit(p[0], p[1]);
  if (!hit) return undefined;
  const fx = b[0] - a[0], fz = b[1] - a[1], fl = Math.hypot(fx, fz) || 1;
  const rx = hit.b[0] - hit.a[0], rz = hit.b[1] - hit.a[1], rl = Math.hypot(rx, rz) || 1;
  if (Math.abs((fx * rx + fz * rz) / (fl * rl)) < 0.6) return undefined;
  const dx = p[0] - hit.foot[0], dz = p[1] - hit.foot[1], d = Math.hypot(dx, dz);
  const [nx, nz] = d > 1e-3 ? [dx / d, dz / d] : segNormal(hit.a, hit.b);
  for (const margin of FOOTWAY_NUDGE_MARGINS) {
    const target = hit.half + margin;
    const cx = hit.foot[0] + nx * target, cz = hit.foot[1] + nz * target;
    if (!obstacles.inBuilding(cx, cz) && !obstacles.inWater(cx, cz) && !obstacles.inOtherRoad(cx, cz, hit.wayIndex)) {
      return { hit, nx, nz, at: [cx, cz] };
    }
  }
  return { hit, nx, nz };
}

/** Bends each footway chord that cuts along a carriageway out to the kerb at its deepest point, a few corners at most. */
export function bendFootwayOffRoads(points: readonly Point2[], obstacles: SidewalkObstacles): Point2[] {
  if (points.length < 2) return [...points];
  const out: Point2[] = [points[0]!];
  const bend = (a: Point2, b: Point2, depth: number): void => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
    let deepest: Point2 | undefined, most = 0;
    for (let s = 1; s < n && depth < 4; s++) {
      const p: Point2 = [a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n];
      const hit = obstacles.roadHit(p[0], p[1]);
      if (hit && hit.half - hit.dist > most) { deepest = p; most = hit.half - hit.dist; }
    }
    const corner = deepest && kerbSpot(obstacles, deepest, a, b)?.at;
    if (!corner) { out.push(b); return; }
    bend(a, corner, depth + 1);
    bend(corner, b, depth + 1);
  };
  for (let i = 1; i < points.length; i++) bend(points[i - 1]!, points[i]!, 0);
  return out;
}

/** Nudges footway corridors that run parallel inside a drivable carriageway out past its kerb, or flags shared-street lanes. */
export function nudgeParallelFootway(
  points: readonly Point2[],
  obstacles: SidewalkObstacles,
): { shifted: Point2[]; startV: Point2; endV: Point2; sharedStreet: boolean } {
  const out: Point2[] = points.map((p) => [p[0], p[1]]);
  let roadOverlapCount = 0;
  let unNudgeableNarrow = 0;

  const shiftPoint = (p: Point2, dirA: Point2, dirB: Point2): Point2 | undefined => {
    const spot = kerbSpot(obstacles, p, dirA, dirB);
    if (!spot) return undefined;
    roadOverlapCount++;
    if (spot.at) return spot.at;
    // Buildings abut this kerb: check whether the lane itself has no sidewalk room (narrow shared lane).
    const { hit, nx, nz } = spot;
    const oppX = hit.foot[0] - nx * (hit.half + 0.24), oppZ = hit.foot[1] - nz * (hit.half + 0.24);
    const oppBlocked = obstacles.inBuilding(oppX, oppZ) || obstacles.inWater(oppX, oppZ);
    if (hit.half <= 0.85 || oppBlocked) unNudgeableNarrow++;
    return undefined;
  };

  for (let i = 0; i < points.length; i++) {
    const dirA = i > 0 ? points[i - 1]! : points[i]!;
    const dirB = i + 1 < points.length ? points[i + 1]! : points[i]!;
    const moved = shiftPoint(points[i]!, dirA, dirB);
    if (moved) out[i] = moved;
  }
  const sharedStreet = roadOverlapCount > 0 && unNudgeableNarrow * 2 >= roadOverlapCount;
  const startV: Point2 = [out[0]![0] - points[0]![0], out[0]![1] - points[0]![1]];
  const last = points.length - 1;
  const endV: Point2 = [out[last]![0] - points[last]![0], out[last]![1] - points[last]![1]];
  return { shifted: out, startV, endV, sharedStreet };
}
