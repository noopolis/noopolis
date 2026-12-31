// Spatial clearance index for transit stop furniture on real-city maps.
// Pure layout geometry (no three.js, no DOM).
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { CityMap, MapBox, MapBuilding, MapRings } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import { DRIVABLE_WAYS, RAIL_BALLAST_HALF, TRAM_BED_HALF, wayHalfWidth } from "./city-map-way-width.ts";
import { inTheWay, unpackVehicles, type PassingVehicle } from "./city-stop-vehicle.ts";
import type { Point2 } from "./street-path-types.ts";

/** Minimum clearances in scene units (1 unit = 2.4 m). */
export const STOP_ROAD_CLEARANCE = 0.12, STOP_CYCLEWAY_CLEARANCE = 0.08, STOP_TRAM_CLEARANCE = 0.18, STOP_RAIL_CLEARANCE = 0.20;
export const STOP_BARRIER_CLEARANCE = 0.16, STOP_BUILDING_CLEARANCE = 0.15, STOP_WATER_CLEARANCE = 0.15, STOP_CROSSING_CLEARANCE = 0.85;
export const STOP_TREE_CLEARANCE = 1.25, STOP_DOOR_CLEARANCE = 0.55, STOP_PARKED_CAR_CLEARANCE = 0.12, STOP_MUTUAL_CLEARANCE = 0.30;
export const STOP_MAX_BOARDING_REACH = 10.5, ELEVATED_CANOPY_BASE = 2.0;
/** People see their stop below a roof or a beam that starts this high above the ground (3 m). */
export const SEEN_UNDER = 1.25;

export type StopForm = "shelter" | "platform" | "pole" | "entrance" | "wall";

export interface StopFootprint { halfU: number; backV: number; frontV: number }
export interface PlacedStopBox extends StopFootprint { id?: string; center: Point2; facing: Point2 }
export type ClearanceKind = "road" | "cycleway" | "tram" | "rail" | "barrier" | "building" | "water" | "crossing" | "tree" | "door" | "parked" | "stop" | "connector" | "vehicle";

export interface RoadSegment { a: Point2; b: Point2; minX: number; maxX: number; minZ: number; maxZ: number; half: number; kind: string }
export interface RailSegment { a: Point2; b: Point2; minX: number; maxX: number; minZ: number; maxZ: number; kind: "tram" | "rail" }
export interface BarrierSegment { a: Point2; b: Point2; minX: number; maxX: number; minZ: number; maxZ: number; kind: string }
export interface WaterEntry { box: MapBox; rings: MapRings; zRows?: Map<number, number[]> }
export interface ClippedWater { box: MapBox; rings: MapRings; edges: [Point2, Point2][] }
export interface LocalObstacles {
  roads: RoadSegment[]; cycleways: RoadSegment[]; rails: RailSegment[]; barriers: BarrierSegment[];
  buildings: MapBuilding[]; /** Those that hide what is behind them. */ hiding: MapBuilding[]; waters: ClippedWater[]; crossings: Point2[]; trees: Point2[]; doors: Point2[];
  parkedCars: PassingVehicle[]; platforms: WaterEntry[]; vehicles: PassingVehicle[];
  vehicleGrid?: ReadonlyMap<number, readonly PassingVehicle[]> | undefined; lanes?: readonly PassingVehicle[] | undefined;
}

export const STOP_CELL = 8, stopCellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const CELL = STOP_CELL, cellKey = stopCellKey;

function pushCell<T>(cells: Map<number, T[]>, cx: number, cz: number, item: T): void {
  const key = cellKey(cx, cz), list = cells.get(key);
  if (list) list.push(item); else cells.set(key, [item]);
}

function fileSegment<T>(cells: Map<number, T[]>, a: Point2, b: Point2, pad: number, item: T): void {
  const minX = Math.floor((Math.min(a[0], b[0]) - pad) / CELL), maxX = Math.floor((Math.max(a[0], b[0]) + pad) / CELL);
  const minZ = Math.floor((Math.min(a[1], b[1]) - pad) / CELL), maxZ = Math.floor((Math.max(a[1], b[1]) + pad) / CELL);
  for (let cx = minX; cx <= maxX; cx++) for (let cz = minZ; cz <= maxZ; cz++) pushCell(cells, cx, cz, item);
}

function ringBox(ring: readonly Point2[]): MapBox {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) { if (x < l) l = x; if (x > r) r = x; if (z < n) n = z; if (z > f) f = z; }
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
  if (form === "wall") return { halfU: 0.20 * scale, backV: 0, frontV: 0.05 * scale };
  if (form === "entrance") return { halfU: 0.96 * scale, backV: 0.45 * scale, frontV: 0.45 * scale };
  if (form === "platform") return { halfU: 1.84 * scale, backV: 0.52 * scale, frontV: 0.52 * scale };
  if (mode === "train") return { halfU: 2.91 * scale, backV: 0.55 * scale, frontV: 0.55 * scale };
  if (mode === "tram") return { halfU: 2.24 * scale, backV: 0.55 * scale, frontV: 0.55 * scale };
  return { halfU: 1.46 * scale, backV: 0.50 * scale, frontV: 0.52 * scale };
}

export class StopClearanceIndex {
  readonly map: CityMap;
  private readonly roads = new Map<number, RoadSegment[]>();
  private readonly cycleways = new Map<number, RoadSegment[]>();
  private readonly rails = new Map<number, RailSegment[]>();
  private readonly barriers = new Map<number, BarrierSegment[]>();
  private readonly crossings = new Map<number, Point2[]>();
  private readonly trees = new Map<number, Point2[]>();
  private readonly doors = new Map<number, Point2[]>();
  private readonly parkedCars = new Map<number, PassingVehicle[]>(); private readonly lanes = new Map<number, PassingVehicle[]>();
  private readonly vehicles = new Map<number, PassingVehicle[]>();
  private readonly waters: WaterEntry[] = [];
  private readonly waterCells = new Map<number, number>();
  private readonly heavyRailCells = new Set<number>();
  private waterCellsReady = false; private heavyRailReady = false; private vehiclesNoted = false;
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
          fileSegment(this.roads, a, b, pad, { a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), half, kind: way.kind });
        }
      } else if (way.kind === "cycleway") {
        const half = wayHalfWidth(way);
        for (let i = 0; i + 1 < way.points.length; i++) {
          const a = way.points[i]!, b = way.points[i + 1]!;
          fileSegment(this.cycleways, a, b, half + STOP_CYCLEWAY_CLEARANCE + 0.5, { a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), half, kind: way.kind });
        }
      }
    }
    yield;
    for (const rail of map.rails) {
      if (rail.flags & WAY_TUNNEL || rail.points.length < 2 || (rail.kind !== "tram" && rail.kind !== "rail")) continue;
      const pad = (rail.kind === "tram" ? TRAM_BED_HALF + STOP_TRAM_CLEARANCE : RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE) + 0.5;
      for (let i = 0; i + 1 < rail.points.length; i++) {
        const a = rail.points[i]!, b = rail.points[i + 1]!;
        fileSegment(this.rails, a, b, pad, { a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), kind: rail.kind });
      }
    }
    for (const barrier of map.barriers) {
      if (barrier.kind === "kerb" || barrier.points.length < 2) continue;
      for (let i = 0; i + 1 < barrier.points.length; i++) {
        const a = barrier.points[i]!, b = barrier.points[i + 1]!;
        fileSegment(this.barriers, a, b, STOP_BARRIER_CLEARANCE + 0.5, { a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), kind: barrier.kind });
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
    for (const cover of map.cover) if (cover.kind === "platform" && (cover.rings[0]?.length ?? 0) >= 3) this.platforms.push({ box: cover.box, rings: cover.rings });
  }

  /** Notes the buses and trams that pass the stops (`vehiclesPassingStops`). */
  noteVehicles(passing: readonly number[]): void {
    this.vehicles.clear(); this.vehiclesNoted = true;
    for (const v of unpackVehicles(passing)) fileSegment(this.vehicles, [v.x, v.z], [v.x, v.z], v.long + v.wide + 0.5, v);
  }
  /** Notes building doors that stops and shelters must keep clear of. */
  noteDoors(doors: readonly Point2[]): void {
    this.doors.clear();
    for (const d of doors) pushCell(this.doors, Math.floor(d[0] / CELL), Math.floor(d[1] / CELL), d);
  }
  /** Notes parked cars (five numbers each: x, z, heading, half-length, half-width) stops must keep clear of. */
  noteParkedCars(cars: readonly number[]): void {
    this.parkedCars.clear();
    for (const c of unpackVehicles(cars)) fileSegment(this.parkedCars, [c.x, c.z], [c.x, c.z], c.long + c.wide + 0.5, c);
  }
  /** Notes the lanes the cars drive in (`carLanes`). */
  noteLanes(lanes: readonly number[]): void {
    this.lanes.clear();
    for (const l of unpackVehicles(lanes)) fileSegment(this.lanes, [l.x, l.z], [l.x, l.z], l.long + l.wide + 0.5, l);
  }
  hasVehicles(): boolean { return this.vehiclesNoted; }

  localObstacles(at: Point2, radius: number): LocalObstacles {
    const minCx = Math.floor((at[0] - radius) / CELL), maxCx = Math.floor((at[0] + radius) / CELL);
    const minCz = Math.floor((at[1] - radius) / CELL), maxCz = Math.floor((at[1] + radius) / CELL);
    const roadSet = new Set<RoadSegment>(), cycleSet = new Set<RoadSegment>(), railSet = new Set<RailSegment>(), barrierSet = new Set<BarrierSegment>();
    const vehicles = new Set<PassingVehicle>(), parkedSet = new Set<PassingVehicle>(), laneSet = new Set<PassingVehicle>();
    const crossings: Point2[] = [], trees: Point2[] = [], doors: Point2[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) for (let cz = minCz; cz <= maxCz; cz++) {
      const key = cellKey(cx, cz);
      for (const s of this.roads.get(key) ?? []) roadSet.add(s);
      for (const s of this.cycleways.get(key) ?? []) cycleSet.add(s);
      for (const s of this.rails.get(key) ?? []) railSet.add(s);
      for (const s of this.barriers.get(key) ?? []) barrierSet.add(s);
      for (const v of this.vehicles.get(key) ?? []) vehicles.add(v);
      for (const p of this.parkedCars.get(key) ?? []) parkedSet.add(p);
      for (const l of this.lanes.get(key) ?? []) laneSet.add(l);
      for (const c of this.crossings.get(key) ?? []) crossings.push(c);
      for (const t of this.trees.get(key) ?? []) trees.push(t);
      for (const d of this.doors.get(key) ?? []) doors.push(d);
    }
    const buildings = this.map.buildingsNear(at[0], at[1], radius)
      .filter((b) => !b.outline && !b.hidden && this.groundBase(b) < ELEVATED_CANOPY_BASE && (b.rings[0]?.length ?? 0) >= 3);
    const waters: ClippedWater[] = [], wPad = radius + STOP_WATER_CLEARANCE + 0.5;
    for (const w of this.waters) {
      const [l, r, n, f] = w.box;
      if (at[0] + wPad < l || at[0] - wPad > r || at[1] + wPad < n || at[1] - wPad > f) continue;
      const ring = w.rings[0]!, edges: [Point2, Point2][] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
        if (Math.max(a[0], b[0]) < at[0] - wPad || Math.min(a[0], b[0]) > at[0] + wPad || Math.max(a[1], b[1]) < at[1] - wPad || Math.min(a[1], b[1]) > at[1] + wPad) continue;
        edges.push([a, b]);
      }
      if (!edges.length && !inRings(w.rings, at[0], at[1])) continue;
      waters.push({ box: w.box, rings: w.rings, edges });
    }
    const platforms = this.platforms.filter(({ box: [l, r, n, f] }) => at[0] + radius >= l && at[0] - radius <= r && at[1] + radius >= n && at[1] - radius <= f);
    return {
      roads: [...roadSet], cycleways: [...cycleSet], rails: [...railSet], barriers: [...barrierSet],
      buildings, hiding: buildings.filter((b) => this.groundBase(b) < SEEN_UNDER), waters, crossings, trees, doors, parkedCars: [...parkedSet], platforms, vehicles: [...vehicles], lanes: [...laneSet],
      ...(this.vehicles.size && { vehicleGrid: this.vehicles }),
    };
  }

  nearestRoad(x: number, z: number): { dist: number; half: number; tangent: Point2; foot: Point2 } | undefined {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: { dist: number; half: number; tangent: Point2; foot: Point2 } | undefined;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const seg of this.roads.get(cellKey(cx + dx, cz + dz)) ?? []) {
        const hit = projectOnSegment([x, z], seg.a, seg.b);
        if (!best || hit.distance < best.dist) {
          const len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]) || 1;
          best = { dist: hit.distance, half: seg.half, tangent: [(seg.b[0] - seg.a[0]) / len, (seg.b[1] - seg.a[1]) / len], foot: hit.at };
        }
      }
    }
    return best;
  }

  nearestRail(x: number, z: number, kind?: "tram" | "rail"): { dist: number; tangent: Point2; foot: Point2; kind: "tram" | "rail" } | undefined {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: { dist: number; tangent: Point2; foot: Point2; kind: "tram" | "rail" } | undefined;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const seg of this.rails.get(cellKey(cx + dx, cz + dz)) ?? []) {
        if (kind && seg.kind !== kind) continue;
        const hit = projectOnSegment([x, z], seg.a, seg.b);
        if (!best || hit.distance < best.dist) {
          const len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]) || 1;
          best = { dist: hit.distance, tangent: [(seg.b[0] - seg.a[0]) / len, (seg.b[1] - seg.a[1]) / len], foot: hit.at, kind: seg.kind };
        }
      }
    }
    return best;
  }

  /** Checks whether a single 2D point violates road, cycleway, tram, rail, barrier, building, water, crossing, tree, door or parked-car clearances. */
  pointViolations(x: number, z: number, extraMargin = 0, beside = extraMargin): ClearanceKind[] {
    const found: ClearanceKind[] = [];
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), key = cellKey(cx, cz);
    for (const seg of this.roads.get(key) ?? []) {
      if (projectOnSegment([x, z], seg.a, seg.b).distance < seg.half + STOP_ROAD_CLEARANCE + extraMargin) { found.push("road"); break; }
    }
    for (const seg of this.cycleways.get(key) ?? []) {
      if (projectOnSegment([x, z], seg.a, seg.b).distance < seg.half + STOP_CYCLEWAY_CLEARANCE + extraMargin) { found.push("cycleway"); break; }
    }
    if (this.vehicles.get(key)?.some((v) => inTheWay(v, x, z, beside))) found.push("vehicle");
    if (this.parkedCars.get(key)?.some((c) => inTheWay(c, x, z, STOP_PARKED_CAR_CLEARANCE - 0.14 + extraMargin))) found.push("parked");
    let hitTram = false, hitRail = false;
    for (const seg of this.rails.get(key) ?? []) {
      if (seg.kind === "tram" && !hitTram && projectOnSegment([x, z], seg.a, seg.b).distance < TRAM_BED_HALF + STOP_TRAM_CLEARANCE + extraMargin) {
        hitTram = true; found.push("tram");
      } else if (seg.kind === "rail" && !hitRail && projectOnSegment([x, z], seg.a, seg.b).distance < RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE + extraMargin) {
        hitRail = true; found.push("rail");
      }
      if (hitTram && hitRail) break;
    }
    for (const seg of this.barriers.get(key) ?? []) {
      if (projectOnSegment([x, z], seg.a, seg.b).distance < STOP_BARRIER_CLEARANCE + extraMargin) { found.push("barrier"); break; }
    }
    for (const b of this.map.buildingsNear(x, z, 2)) {
      if (b.outline || b.hidden || this.groundBase(b) >= ELEVATED_CANOPY_BASE) continue;
      const ring = b.rings[0];
      if (!ring || ring.length < 3) continue;
      if (inRings(b.rings, x, z) || distToRing(x, z, ring) < STOP_BUILDING_CLEARANCE + beside) { found.push("building"); break; }
    }
    const wClear = STOP_WATER_CLEARANCE + extraMargin;
    for (const w of this.waters) {
      const [l, r, n, f] = w.box;
      if (x < l - wClear || x > r + wClear || z < n - wClear || z > f + wClear) continue;
      if (inRings(w.rings, x, z) || distToRing(x, z, w.rings[0]!) < wClear) { found.push("water"); break; }
    }
    const cClear = STOP_CROSSING_CLEARANCE + extraMargin, tClear = STOP_TREE_CLEARANCE + extraMargin, dClear = STOP_DOOR_CLEARANCE + extraMargin;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const k = cellKey(cx + dx, cz + dz);
      if (!found.includes("crossing") && this.crossings.get(k)?.some((c) => Math.hypot(x - c[0], z - c[1]) < cClear)) found.push("crossing");
      if (!found.includes("tree") && this.trees.get(k)?.some((t) => Math.hypot(x - t[0], z - t[1]) < tClear)) found.push("tree");
      if (!found.includes("door") && this.doors.get(k)?.some((d) => Math.hypot(x - d[0], z - d[1]) < dClear)) found.push("door");
    }
    return found;
  }

  private waterCellState(cx: number, cz: number): number {
    if (!this.waterCellsReady) {
      this.waterCellsReady = true;
      for (const w of this.waters) {
        const zRows = new Map<number, number[]>();
        for (const ring of w.rings) for (let i = 0; i < ring.length; i++) {
          const a = ring[i]!, b = ring[(i + 1) % ring.length]!, minZ = Math.min(a[1], b[1]), maxZ = Math.max(a[1], b[1]);
          for (let x = Math.floor(Math.min(a[0], b[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0]) / CELL); x <= x1; x++)
            for (let z = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL); z <= z1; z++) this.waterCells.set(cellKey(x, z), 2);
          if (a[1] === b[1]) continue;
          for (let rz = Math.floor(minZ / CELL), rz1 = Math.floor(maxZ / CELL); rz <= rz1; rz++) {
            let arr = zRows.get(rz); if (!arr) zRows.set(rz, (arr = []));
            arr.push(a[0], a[1], b[0], b[1]);
          }
        }
        w.zRows = zRows;
      }
    }
    const k = cellKey(cx, cz);
    let s = this.waterCells.get(k);
    if (s === undefined) this.waterCells.set(k, (s = this.rawInWater((cx + 0.5) * CELL, (cz + 0.5) * CELL, 0) ? 1 : 0));
    return s;
  }

  private ensureHeavyRailCells(): void {
    if (this.heavyRailReady) return;
    this.heavyRailReady = true;
    const pad = RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE + 0.5;
    for (const r of this.map.rails) {
      if ((r.flags & (WAY_TUNNEL | WAY_BRIDGE)) || r.kind !== "rail" || r.points.length < 2) continue;
      for (let i = 0; i + 1 < r.points.length; i++) {
        const a = r.points[i]!, b = r.points[i + 1]!;
        for (let cx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL), x1 = Math.floor((Math.max(a[0], b[0]) + pad) / CELL); cx <= x1; cx++)
          for (let cz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL), z1 = Math.floor((Math.max(a[1], b[1]) + pad) / CELL); cz <= z1; cz++) this.heavyRailCells.add(cellKey(cx, cz));
      }
    }
  }

  inWater(x: number, z: number, margin = 0): boolean {
    if (!this.waters.length) return false;
    if (margin === 0) { const s = this.waterCellState(Math.floor(x / CELL), Math.floor(z / CELL)); if (s !== 2) return s === 1; }
    return this.rawInWater(x, z, margin);
  }

  private rawInWater(x: number, z: number, margin: number): boolean {
    const rz = Math.floor(z / CELL);
    for (const w of this.waters) {
      const [l, r, n, f] = w.box;
      if (x < l - margin || x > r + margin || z < n - margin || z > f + margin) continue;
      if (w.zRows) {
        const edges = w.zRows.get(rz);
        let inside = false;
        if (edges) for (let i = 0; i < edges.length; i += 4) {
          const ax = edges[i]!, az = edges[i + 1]!, bx = edges[i + 2]!, bz = edges[i + 3]!;
          if ((az > z) !== (bz > z) && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
        }
        if (inside) return true;
      } else if (inRings(w.rings, x, z)) return true;
      if (margin > 0 && distToRing(x, z, w.rings[0]!) < margin) return true;
    }
    return false;
  }

  nearHeavyRailCell(x: number, z: number): boolean { this.ensureHeavyRailCells(); return this.heavyRailCells.has(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))); }
  boxMayHaveWater(minX: number, maxX: number, minZ: number, maxZ: number): boolean {
    if (!this.waters.length) return false;
    for (let cx = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL); cx <= x1; cx++)
      for (let cz = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL); cz <= z1; cz++) if (this.waterCellState(cx, cz) !== 0) return true;
    return false;
  }
  boxHasHeavyRail(minX: number, maxX: number, minZ: number, maxZ: number): boolean {
    this.ensureHeavyRailCells();
    if (!this.heavyRailCells.size) return false;
    for (let cx = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL); cx <= x1; cx++)
      for (let cz = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL); cz <= z1; cz++) if (this.heavyRailCells.has(cellKey(cx, cz))) return true;
    return false;
  }
  private groundBase(b: MapBuilding): number { return b.base - (this.map.hasTerrain ? this.map.groundOffset(b.centre[0], b.centre[1]) : 0); }
  inGroundBuilding(x: number, z: number, below = ELEVATED_CANOPY_BASE): boolean {
    for (const b of this.map.buildingsNear(x, z, 1)) if (!b.outline && !b.hidden && this.groundBase(b) < below && (b.rings[0]?.length ?? 0) >= 3 && inRings(b.rings, x, z)) return true;
    return false;
  }
  segmentHitsBuilding(a: Point2, b: Point2): boolean {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) return false;
    for (let i = 1, steps = Math.max(2, Math.ceil(len / 0.25)); i < steps; i++) if (this.inGroundBuilding(a[0] + (b[0] - a[0]) * (i / steps), a[1] + (b[1] - a[1]) * (i / steps))) return true;
    return false;
  }
}

const clearanceCache = new WeakMap<CityMap, StopClearanceIndex>();
export function stopClearanceIndex(map: CityMap): StopClearanceIndex { let index = clearanceCache.get(map); if (!index) clearanceCache.set(map, (index = new StopClearanceIndex(map))); return index; }
export function* stopClearanceIndexInSteps(map: CityMap): WorkSteps<StopClearanceIndex> {
  let index = clearanceCache.get(map);
  if (index) return index;
  index = new StopClearanceIndex(map, true); yield* index.buildInSteps(); clearanceCache.set(map, index); return index;
}
