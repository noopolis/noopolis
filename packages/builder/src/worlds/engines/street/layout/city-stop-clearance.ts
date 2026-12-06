// Spatial clearance index for transit stop furniture on real-city maps.
// Pure layout geometry (no three.js, no DOM).
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import type { CityMap, MapBox, MapBuilding, MapRings } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import { DRIVABLE_WAYS, RAIL_BALLAST_HALF, TRAM_BED_HALF, wayHalfWidth } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";

/** Minimum clearances in scene units (1 unit = 2.4 m). */
export const STOP_ROAD_CLEARANCE = 0.12;
export const STOP_TRAM_CLEARANCE = 0.18;
export const STOP_RAIL_CLEARANCE = 0.20;
export const STOP_BUILDING_CLEARANCE = 0.15;
export const STOP_WATER_CLEARANCE = 0.15;
export const STOP_CROSSING_CLEARANCE = 0.85;
export const STOP_MUTUAL_CLEARANCE = 0.30;
export const STOP_MAX_BOARDING_REACH = 10.5;
/** Elevated roof canopies/skybridges starting >= 2.0 units (4.8 m) above ground do not block street-level stops. */
export const ELEVATED_CANOPY_BASE = 2.0;

export type StopForm = "shelter" | "platform" | "pole";

export interface StopFootprint { halfU: number; backV: number; frontV: number }
export interface PlacedStopBox extends StopFootprint { id?: string; center: Point2; facing: Point2 }
export type ClearanceKind = "road" | "tram" | "rail" | "building" | "water" | "crossing" | "stop";

export interface RoadSegment {
  a: Point2; b: Point2; minX: number; maxX: number; minZ: number; maxZ: number; half: number; kind: string;
}
export interface RailSegment {
  a: Point2; b: Point2; minX: number; maxX: number; minZ: number; maxZ: number; kind: "tram" | "rail";
}
export interface WaterEntry { box: MapBox; rings: MapRings }
export interface LocalObstacles {
  roads: RoadSegment[];
  cycleways: RoadSegment[];
  rails: RailSegment[];
  buildings: MapBuilding[];
  waters: WaterEntry[];
  crossings: Point2[];
  trees: Point2[];
  platforms: WaterEntry[];
}

const CELL = 8;
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);

function pushCell<T>(cells: Map<number, T[]>, cx: number, cz: number, item: T): void {
  const key = cellKey(cx, cz), list = cells.get(key);
  if (list) list.push(item);
  else cells.set(key, [item]);
}

function fileSegment<T>(cells: Map<number, T[]>, a: Point2, b: Point2, pad: number, item: T): void {
  const minX = Math.floor((Math.min(a[0], b[0]) - pad) / CELL);
  const maxX = Math.floor((Math.max(a[0], b[0]) + pad) / CELL);
  const minZ = Math.floor((Math.min(a[1], b[1]) - pad) / CELL);
  const maxZ = Math.floor((Math.max(a[1], b[1]) + pad) / CELL);
  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) pushCell(cells, cx, cz, item);
  }
}

function ringBox(ring: readonly Point2[]): MapBox {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) {
    if (x < l) l = x; if (x > r) r = x;
    if (z < n) n = z; if (z > f) f = z;
  }
  return [l, r, n, f];
}

function inRings(rings: MapRings, x: number, z: number): boolean {
  const outer = rings[0];
  if (!outer || outer.length < 3 || !pointInRing([x, z], outer)) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing([x, z], rings[i]!)) return false;
  return true;
}

function distToRing(x: number, z: number, ring: readonly Point2[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const d = projectOnSegment([x, z], ring[i]!, ring[(i + 1) % ring.length]!).distance;
    if (d < best) best = d;
  }
  return best;
}

/** Exact XZ footprint extents (in world units) of `stopModel(mode, form)` at `scale`. */
export function stopFootprint(mode: string, form: StopForm, scale: number): StopFootprint {
  if (form === "pole") return { halfU: 0.20 * scale, backV: 0.14 * scale, frontV: 0.14 * scale };
  if (form === "platform") return { halfU: 1.84 * scale, backV: 0.52 * scale, frontV: 0.52 * scale };
  if (mode === "train") return { halfU: 2.91 * scale, backV: 0.55 * scale, frontV: 0.55 * scale };
  if (mode === "tram") return { halfU: 2.24 * scale, backV: 0.55 * scale, frontV: 0.55 * scale };
  return { halfU: 1.46 * scale, backV: 0.50 * scale, frontV: 0.52 * scale };
}

export function localPointBlocked(local: LocalObstacles, x: number, z: number, extraMargin = 0): boolean {
  const rClear = STOP_ROAD_CLEARANCE + extraMargin;
  for (const seg of local.roads) {
    const lim = seg.half + rClear;
    if (x < seg.minX - lim || x > seg.maxX + lim || z < seg.minZ - lim || z > seg.maxZ + lim) continue;
    if (projectOnSegment([x, z], seg.a, seg.b).distance < lim) return true;
  }
  const tLim = TRAM_BED_HALF + STOP_TRAM_CLEARANCE + extraMargin;
  const hLim = RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE + extraMargin;
  for (const seg of local.rails) {
    const lim = seg.kind === "tram" ? tLim : hLim;
    if (x < seg.minX - lim || x > seg.maxX + lim || z < seg.minZ - lim || z > seg.maxZ + lim) continue;
    if (projectOnSegment([x, z], seg.a, seg.b).distance < lim) return true;
  }
  const bClear = STOP_BUILDING_CLEARANCE + extraMargin;
  for (const b of local.buildings) {
    const [l, r, n, f] = b.box;
    if (x < l - bClear || x > r + bClear || z < n - bClear || z > f + bClear) continue;
    if (inRings(b.rings, x, z) || distToRing(x, z, b.rings[0]!) < bClear) return true;
  }
  const wClear = STOP_WATER_CLEARANCE + extraMargin;
  for (const w of local.waters) {
    const [l, r, n, f] = w.box;
    if (x < l - wClear || x > r + wClear || z < n - wClear || z > f + wClear) continue;
    if (inRings(w.rings, x, z) || distToRing(x, z, w.rings[0]!) < wClear) return true;
  }
  const cClear = STOP_CROSSING_CLEARANCE + extraMargin, cClear2 = cClear * cClear;
  for (const c of local.crossings) {
    const dx = x - c[0], dz = z - c[1];
    if (dx * dx + dz * dz < cClear2) return true;
  }
  return false;
}

export class StopClearanceIndex {
  readonly map: CityMap;
  private readonly roads = new Map<number, RoadSegment[]>();
  private readonly cycleways = new Map<number, RoadSegment[]>();
  private readonly rails = new Map<number, RailSegment[]>();
  private readonly crossings = new Map<number, Point2[]>();
  private readonly trees = new Map<number, Point2[]>();
  private readonly waters: WaterEntry[] = [];
  private readonly platforms: WaterEntry[] = [];

  constructor(map: CityMap, defer = false) {
    this.map = map;
    if (!defer) finishSteps(this.buildInSteps());
  }

  *buildInSteps(): WorkSteps<void> {
    const map = this.map;
    for (let wi = 0; wi < map.ways.length; wi++) {
      if (wi > 0 && wi % 600 === 0) yield;
      const way = map.ways[wi]!;
      if (way.flags & WAY_TUNNEL || way.points.length < 2) continue;
      if (DRIVABLE_WAYS.has(way.kind)) {
        const half = wayHalfWidth(way), pad = half + STOP_ROAD_CLEARANCE + 0.5;
        for (let i = 0; i + 1 < way.points.length; i++) {
          const a = way.points[i]!, b = way.points[i + 1]!;
          fileSegment(this.roads, a, b, pad, {
            a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
            minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), half, kind: way.kind,
          });
        }
      } else if (way.kind === "cycleway") {
        const half = wayHalfWidth(way);
        for (let i = 0; i + 1 < way.points.length; i++) {
          const a = way.points[i]!, b = way.points[i + 1]!;
          fileSegment(this.cycleways, a, b, half + 0.3, {
            a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
            minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), half, kind: way.kind,
          });
        }
      }
    }
    yield;
    for (const rail of map.rails) {
      if (rail.flags & WAY_TUNNEL || rail.points.length < 2) continue;
      if (rail.kind !== "tram" && rail.kind !== "rail") continue;
      const pad = (rail.kind === "tram" ? TRAM_BED_HALF + STOP_TRAM_CLEARANCE : RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE) + 0.5;
      for (let i = 0; i + 1 < rail.points.length; i++) {
        const a = rail.points[i]!, b = rail.points[i + 1]!;
        fileSegment(this.rails, a, b, pad, {
          a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
          minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), kind: rail.kind,
        });
      }
    }
    for (const item of map.furniture) {
      if (item.kind !== "crossing" && item.kind !== "signals") continue;
      pushCell(this.crossings, Math.floor(item.at[0] / CELL), Math.floor(item.at[1] / CELL), item.at);
    }
    for (let ti = 0; ti < map.trees.length; ti++) {
      if (ti > 0 && ti % 2000 === 0) yield;
      const tree = map.trees[ti]!;
      pushCell(this.trees, Math.floor(tree[0] / CELL), Math.floor(tree[1] / CELL), tree);
    }
    for (const rings of map.water) if ((rings[0]?.length ?? 0) >= 3) this.waters.push({ box: ringBox(rings[0]!), rings });
    for (const cover of map.cover) {
      if (cover.kind === "platform" && (cover.rings[0]?.length ?? 0) >= 3) this.platforms.push({ box: cover.box, rings: cover.rings });
    }
  }

  localObstacles(at: Point2, radius: number): LocalObstacles {
    const minCx = Math.floor((at[0] - radius) / CELL), maxCx = Math.floor((at[0] + radius) / CELL);
    const minCz = Math.floor((at[1] - radius) / CELL), maxCz = Math.floor((at[1] + radius) / CELL);
    const roadSet = new Set<RoadSegment>(), cycleSet = new Set<RoadSegment>(), railSet = new Set<RailSegment>();
    const crossings: Point2[] = [], trees: Point2[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = cellKey(cx, cz);
        for (const s of this.roads.get(key) ?? []) roadSet.add(s);
        for (const s of this.cycleways.get(key) ?? []) cycleSet.add(s);
        for (const s of this.rails.get(key) ?? []) railSet.add(s);
        for (const c of this.crossings.get(key) ?? []) crossings.push(c);
        for (const t of this.trees.get(key) ?? []) trees.push(t);
      }
    }
    const buildings = this.map.buildingsNear(at[0], at[1], radius)
      .filter((b) => !b.outline && !b.hidden && b.base < ELEVATED_CANOPY_BASE && (b.rings[0]?.length ?? 0) >= 3);
    const waters = this.waters.filter(({ box: [l, r, n, f] }) =>
      at[0] + radius >= l && at[0] - radius <= r && at[1] + radius >= n && at[1] - radius <= f);
    const platforms = this.platforms.filter(({ box: [l, r, n, f] }) =>
      at[0] + radius >= l && at[0] - radius <= r && at[1] + radius >= n && at[1] - radius <= f);
    return { roads: [...roadSet], cycleways: [...cycleSet], rails: [...railSet], buildings, waters, crossings, trees, platforms };
  }

  nearestRoad(x: number, z: number): { dist: number; half: number; tangent: Point2; foot: Point2 } | undefined {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: { dist: number; half: number; tangent: Point2; foot: Point2 } | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const seg of this.roads.get(cellKey(cx + dx, cz + dz)) ?? []) {
          const hit = projectOnSegment([x, z], seg.a, seg.b);
          if (!best || hit.distance < best.dist) {
            const len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]) || 1;
            best = { dist: hit.distance, half: seg.half, tangent: [(seg.b[0] - seg.a[0]) / len, (seg.b[1] - seg.a[1]) / len], foot: hit.at };
          }
        }
      }
    }
    return best;
  }

  nearestRail(x: number, z: number, kind?: "tram" | "rail"): { dist: number; tangent: Point2; foot: Point2; kind: "tram" | "rail" } | undefined {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: { dist: number; tangent: Point2; foot: Point2; kind: "tram" | "rail" } | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const seg of this.rails.get(cellKey(cx + dx, cz + dz)) ?? []) {
          if (kind && seg.kind !== kind) continue;
          const hit = projectOnSegment([x, z], seg.a, seg.b);
          if (!best || hit.distance < best.dist) {
            const len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]) || 1;
            best = { dist: hit.distance, tangent: [(seg.b[0] - seg.a[0]) / len, (seg.b[1] - seg.a[1]) / len], foot: hit.at, kind: seg.kind };
          }
        }
      }
    }
    return best;
  }

  /** Checks whether a single 2D point violates road, tram, rail, building, water, or crossing clearances. */
  pointViolations(x: number, z: number, extraMargin = 0): ClearanceKind[] {
    const found: ClearanceKind[] = [];
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), key = cellKey(cx, cz);
    for (const seg of this.roads.get(key) ?? []) {
      if (projectOnSegment([x, z], seg.a, seg.b).distance < seg.half + STOP_ROAD_CLEARANCE + extraMargin) {
        found.push("road"); break;
      }
    }
    let hitTram = false, hitRail = false;
    for (const seg of this.rails.get(key) ?? []) {
      if (seg.kind === "tram" && !hitTram && projectOnSegment([x, z], seg.a, seg.b).distance < TRAM_BED_HALF + STOP_TRAM_CLEARANCE + extraMargin) {
        hitTram = true; found.push("tram");
      } else if (seg.kind === "rail" && !hitRail && projectOnSegment([x, z], seg.a, seg.b).distance < RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE + extraMargin) {
        hitRail = true; found.push("rail");
      }
      if (hitTram && hitRail) break;
    }
    for (const b of this.map.buildingsNear(x, z, 2)) {
      if (b.outline || b.hidden || b.base >= ELEVATED_CANOPY_BASE) continue;
      const ring = b.rings[0];
      if (!ring || ring.length < 3) continue;
      if (inRings(b.rings, x, z) || distToRing(x, z, ring) < STOP_BUILDING_CLEARANCE + extraMargin) {
        found.push("building"); break;
      }
    }
    const wClear = STOP_WATER_CLEARANCE + extraMargin;
    for (const w of this.waters) {
      const [l, r, n, f] = w.box;
      if (x < l - wClear || x > r + wClear || z < n - wClear || z > f + wClear) continue;
      if (inRings(w.rings, x, z) || distToRing(x, z, w.rings[0]!) < wClear) { found.push("water"); break; }
    }
    const cClear = STOP_CROSSING_CLEARANCE + extraMargin;
    for (let dx = -1; dx <= 1 && !found.includes("crossing"); dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const c of this.crossings.get(cellKey(cx + dx, cz + dz)) ?? []) {
          if (Math.hypot(x - c[0], z - c[1]) < cClear) { found.push("crossing"); break; }
        }
        if (found.includes("crossing")) break;
      }
    }
    return found;
  }
}

const clearanceCache = new WeakMap<CityMap, StopClearanceIndex>();
export function stopClearanceIndex(map: CityMap): StopClearanceIndex {
  let index = clearanceCache.get(map);
  if (!index) clearanceCache.set(map, (index = new StopClearanceIndex(map)));
  return index;
}

export function* stopClearanceIndexInSteps(map: CityMap): WorkSteps<StopClearanceIndex> {
  let index = clearanceCache.get(map);
  if (index) return index;
  index = new StopClearanceIndex(map, true);
  yield* index.buildInSteps();
  clearanceCache.set(map, index);
  return index;
}

export function touchesPlacedStop(x: number, z: number, placed: readonly PlacedStopBox[], margin = STOP_MUTUAL_CLEARANCE): boolean {
  for (const other of placed) {
    const dx = x - other.center[0], dz = z - other.center[1], [nx, nz] = other.facing;
    const v = dx * nx + dz * nz, u = dx * nz - dz * nx;
    if (Math.abs(u) <= other.halfU + margin && v >= -other.backV - margin && v <= other.frontV + margin) return true;
  }
  return false;
}

/** Fast local OBB clearance check (allocation-free center and 4 corners first for immediate rejection). */
export function localFootprintClear(local: LocalObstacles, box: PlacedStopBox, placed: readonly PlacedStopBox[], extraMargin = 0.02): boolean {
  const [cx, cz] = box.center, [nx, nz] = box.facing;
  const blocked = (x: number, z: number): boolean =>
    touchesPlacedStop(x, z, placed, STOP_MUTUAL_CLEARANCE) || localPointBlocked(local, x, z, extraMargin);
  if (blocked(cx, cz)) return false;
  const fx = nx * box.frontV, fz = nz * box.frontV, bx = -nx * box.backV, bz = -nz * box.backV;
  const ux = nz * box.halfU, uz = -nx * box.halfU;
  if (blocked(cx + fx - ux, cz + fz - uz) || blocked(cx + fx + ux, cz + fz + uz)) return false;
  if (blocked(cx + bx - ux, cz + bz - uz) || blocked(cx + bx + ux, cz + bz + uz)) return false;
  const uSteps = Math.max(2, Math.ceil((box.halfU * 2) / 0.28));
  for (let iu = 1; iu < uSteps; iu++) {
    const u = -box.halfU + (2 * box.halfU * iu) / uSteps, sux = nz * u, suz = -nx * u;
    if (blocked(cx + fx + sux, cz + fz + suz) || blocked(cx + bx + sux, cz + bz + suz) || blocked(cx + sux, cz + suz)) return false;
  }
  const vSteps = Math.max(1, Math.ceil((box.backV + box.frontV) / 0.28));
  for (let iv = 1; iv < vSteps; iv++) {
    const v = -box.backV + ((box.backV + box.frontV) * iv) / vSteps, svx = nx * v, svz = nz * v;
    if (blocked(cx + svx - ux, cz + svz - uz) || blocked(cx + svx + ux, cz + svz + uz)) return false;
  }
  return true;
}

export function localOnCycleway(local: LocalObstacles, x: number, z: number): boolean {
  for (const seg of local.cycleways) {
    const lim = seg.half + 0.08;
    if (x < seg.minX - lim || x > seg.maxX + lim || z < seg.minZ - lim || z > seg.maxZ + lim) continue;
    if (projectOnSegment([x, z], seg.a, seg.b).distance < lim) return true;
  }
  return false;
}

export function localOnPlatform(local: LocalObstacles, x: number, z: number): boolean {
  for (const p of local.platforms) {
    const [l, r, n, f] = p.box;
    if (x < l || x > r || z < n || z > f) continue;
    if (inRings(p.rings, x, z)) return true;
  }
  return false;
}

export function localTreePenalty(local: LocalObstacles, x: number, z: number): number {
  let pen = 0;
  for (const t of local.trees) {
    const d2 = (x - t[0]) * (x - t[0]) + (z - t[1]) * (z - t[1]);
    if (d2 < 3.24) pen = Math.max(pen, 3.6);
    else if (d2 < 6.76) pen = Math.max(pen, 1.8);
  }
  return pen;
}

export function localCrossesCorridor(local: LocalObstacles, a: Point2, b: Point2, mode: string): boolean {
  if (mode !== "bus" || !local.rails.length) return false;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1.0) return false;
  const steps = Math.max(2, Math.ceil(len / 0.45));
  for (let s = 1; s < steps; s++) {
    const t = s / steps, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    for (const seg of local.rails) {
      if (x < seg.minX - TRAM_BED_HALF || x > seg.maxX + TRAM_BED_HALF || z < seg.minZ - TRAM_BED_HALF || z > seg.maxZ + TRAM_BED_HALF) continue;
      if (projectOnSegment([x, z], seg.a, seg.b).distance < TRAM_BED_HALF) return true;
    }
  }
  return false;
}
