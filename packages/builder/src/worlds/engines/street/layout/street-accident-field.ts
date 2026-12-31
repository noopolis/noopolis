// One shared obstacle list around an accident site: parked cars (street tiles, survey tiles, simulated),
// crashed/queued/passing vehicles, buses, trams, police, tow trucks, ambulances, drivers, bystanders,
// walkers, cyclists, trees, poles, barriers, water, and buildings. Every walker and service-vehicle
// path queries this single obstacle field.
import { CITY_UNIT } from "@noopolis/model";
import type { CrashAppearance } from "../../../shared/layout/index.ts";
import { roadVehicleSize, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { CityMap } from "./city-map-data.ts";
import { PARKED_CARS, type SurveyObjectKind } from "./city-map-survey.ts";
import { streetIndex, streetTile, streetTileCount } from "./city-street-tiles.ts";
import { surveyAt, surveyChanges, surveyShift } from "./city-survey-tiles.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { carAxes } from "./street-car-geometry.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { barrierIndex, terrainWalkY, type BarrierIndex, type Point2D } from "./street-accident-clearance.ts";

export type Spot = [number, number];
export type ObstacleBoxKind = "parked" | "crash" | "queue" | "transit" | "police" | "tow" | "ambulance" | "flow";
export type ObstacleCircleKind = "driver" | "bystander" | "walker" | "cyclist" | "pole" | "tree";

export interface ObstacleBox {
  readonly id?: string | undefined; readonly kind: ObstacleBoxKind;
  readonly x: number; readonly z: number; readonly fx: number; readonly fz: number; readonly hl: number; readonly hw: number;
  readonly t0?: number | undefined; readonly t1?: number | undefined;
}

export interface ObstacleCircle {
  readonly id?: string | undefined; readonly kind: ObstacleCircleKind;
  readonly x: number; readonly z: number; readonly r: number; readonly vehR: number;
  readonly t0?: number | undefined; readonly t1?: number | undefined;
}

export interface ObstacleVehicle {
  readonly id?: string | undefined; readonly at?: ArrayLike<number> | undefined;
  readonly mode?: string | undefined; readonly vehicleModel?: string | undefined;
  readonly heading?: number | undefined; readonly scale?: number | undefined; readonly parked?: boolean | undefined;
  readonly damage?: Partial<Pick<CrashAppearance, "crashId" | "driver" | "right" | "dents" | "pose" | "debris" | "body">> | undefined;
  readonly tow?: { readonly kind?: string; readonly right?: boolean; readonly sweeping?: boolean } | undefined;
  readonly response?: { readonly model?: string } | unknown;
  readonly waiting?: unknown; readonly moving?: boolean | undefined;
}

export interface TransitLike {
  readonly x: number; readonly z: number; readonly long: number; readonly wide: number;
  readonly h?: number | undefined; readonly cos?: number | undefined; readonly sin?: number | undefined;
  /** An ordinary car that waits: it lengthens the queue in its own lane and is otherwise left to the drivers. */
  readonly waits?: boolean;
}

export interface ObstacleExtra {
  readonly radius?: number | undefined; readonly includeDynamic?: boolean | undefined;
  readonly transit?: readonly TransitLike[] | undefined;
  readonly people?: readonly { readonly id?: string; readonly at: ArrayLike<number>; readonly kind?: ObstacleCircleKind }[] | undefined;
  readonly boxes?: readonly ObstacleBox[] | undefined;
}

export interface AccidentObstacles {
  readonly ground: ReturnType<typeof stopClearanceIndex> | undefined;
  readonly barriers: BarrierIndex | undefined;
  readonly boxes: readonly ObstacleBox[];
  readonly circles: readonly ObstacleCircle[];
  readonly bridge: boolean;
  pointBlocked(p: Spot, ignoreBoxes?: ReadonlySet<ObstacleBox>, ignoreCircles?: ReadonlySet<ObstacleCircle>): boolean;
  segBlocked(a: Spot, b: Spot, ignoreBoxes?: ReadonlySet<ObstacleBox>, ignoreCircles?: ReadonlySet<ObstacleCircle>): boolean;
  vehicleClear(
    cx: number, cz: number, heading: number, hlM: number, hwM: number, padM: number,
    ignoreKinds?: ReadonlySet<ObstacleBoxKind>, ignoreIds?: ReadonlySet<string>, t?: number,
  ): boolean;
}

export const UNIT = 1 / CITY_UNIT;
export const BODY_M = .28;
export const BODY = BODY_M * UNIT;

const FURNITURE_M: Readonly<Record<string, number>> = { lamp: .15, signals: .15, bollard: .15, bin: .35, bench: .8, "bike-rack": .95 };
const SURVEY_M: Partial<Record<SurveyObjectKind, number>> = {
  bollard: .15, "bollard-chain": .2, mast: .15, signal: .15, sign: .1, column: .7, rack: .95, bench: .8, bin: .35, cabinet: .5,
  "lamp-top": .15, "lamp-arm": .15, "lamp-side": .15, "lamp-double": .15, stop: .2, shelter: 1.7, table: .95, menu: .35,
};
const STREET_FURN_M: Readonly<Record<string, number>> = {
  "street-lamp": .15, "street-bollard": .15, "street-bench": .8, "street-bin": .35, "street-bike-rack": .95,
  "quay-bench": .8, "quay-bench-teak": .8, "quay-charger": .35, "quay-parking-machine": .35, "quay-lantern": .15,
};

const streetCarDims = (kind: string): readonly [number, number] => kind.startsWith("van-") ? [5.30, 2.02] : [4.85, 1.92];

export function vehicleHalfExtents(v: ObstacleVehicle): readonly [hl: number, hw: number] {
  if (v.tow?.kind === "flatbed") return [4.5 * UNIT, 1.15 * UNIT];
  if (v.tow?.kind === "triangle") return [.23 * UNIT, .33 * UNIT];
  if (v.vehicleModel === "double-decker-bus") return [VEHICLE_SIZES["double-decker-bus"].length * .5 * UNIT, VEHICLE_SIZES["double-decker-bus"].width * .5 * UNIT];
  if (v.mode === "bus" || v.mode === "tram") return [VEHICLE_SIZES[v.mode].length * .5 * UNIT, VEHICLE_SIZES[v.mode].width * .5 * UNIT];
  if (v.damage?.body) return [(v.damage.body.nose - v.damage.body.tail) * .5 * UNIT, v.damage.body.half * UNIT];
  const sz = roadVehicleSize(v.mode), ratio = (v.scale ?? PEOPLE_SCALE) / PEOPLE_SCALE;
  return [sz.length * .5 * ratio * UNIT, sz.width * .5 * ratio * UNIT];
}

function vehicleKind(v: ObstacleVehicle): ObstacleBoxKind {
  if (v.parked) return "parked";
  if (v.damage) return "crash";
  if (v.tow?.kind === "flatbed") return "tow";
  if (v.response) return String((v.response as { model?: string }).model ?? "").includes("ambulance") ? "ambulance" : "police";
  if (v.mode === "bus" || v.mode === "tram") return "transit";
  return v.waiting ? "queue" : "flow";
}

export function pointHitsBox(p: Spot, box: ObstacleBox, pad: number): boolean {
  const dx = p[0] - box.x, dz = p[1] - box.z;
  return Math.abs(dx * box.fx + dz * box.fz) < box.hl + pad && Math.abs(-dx * box.fz + dz * box.fx) < box.hw + pad;
}

export function segHitsBox(a: Spot, b: Spot, box: ObstacleBox, pad: number): boolean {
  const hl = box.hl + pad, hw = box.hw + pad;
  const u0 = (a[0] - box.x) * box.fx + (a[1] - box.z) * box.fz;
  const v0 = -(a[0] - box.x) * box.fz + (a[1] - box.z) * box.fx;
  const u1 = (b[0] - box.x) * box.fx + (b[1] - box.z) * box.fz;
  const v1 = -(b[0] - box.x) * box.fz + (b[1] - box.z) * box.fx;
  let t0 = 0, t1 = 1;
  for (const [p0, dp, h] of [[u0, u1 - u0, hl], [v0, v1 - v0, hw]] as const) {
    if (Math.abs(dp) < 1e-9) { if (Math.abs(p0) > h) return false; continue; }
    let lo = (-h - p0) / dp, hi = (h - p0) / dp;
    if (lo > hi) { const tmp = lo; lo = hi; hi = tmp; }
    t0 = Math.max(t0, lo); t1 = Math.min(t1, hi);
    if (t0 > t1) return false;
  }
  return true;
}

export function obstacleSignature(x: number, z: number, map: CityMap | undefined, vehicles: readonly ObstacleVehicle[]): string {
  let parts = map ? `${streetTileCount(map.city)}:${surveyChanges()}` : "0:0";
  const y0 = terrainWalkY(map, x, z);
  for (const v of vehicles) {
    if (!v.parked || !v.at || v.mode === "walk" || v.mode === "cart" || v.mode === "signal") continue;
    if (Math.abs(v.at[0]! - x) > 18 || Math.abs(v.at[2]! - z) > 18 || Math.abs(v.at[1]! - y0) > 1.2) continue;
    parts += `|${Math.round(v.at[0]! * 20)},${Math.round(v.at[2]! * 20)}`;
  }
  return parts;
}

function buildObstacleField(
  ground: ReturnType<typeof stopClearanceIndex> | undefined, barriers: BarrierIndex | undefined,
  boxes: readonly ObstacleBox[], circles: readonly ObstacleCircle[], bridge: boolean,
): AccidentObstacles {
  const activeAt = (t0?: number, t1?: number, t?: number): boolean => t === undefined || ((t0 === undefined || t >= t0) && (t1 === undefined || t <= t1));
  const pointBlocked = (p: Spot, ignoreBoxes?: ReadonlySet<ObstacleBox>, ignoreCircles?: ReadonlySet<ObstacleCircle>): boolean =>
    Boolean(ground?.inGroundBuilding(p[0], p[1])) || (!bridge && Boolean(ground?.inWater(p[0], p[1], .15))) || Boolean(barriers?.pointBlocked(p[0], p[1]))
    || boxes.some(b => !ignoreBoxes?.has(b) && pointHitsBox(p, b, BODY))
    || circles.some(o => !ignoreCircles?.has(o) && (p[0] - o.x) ** 2 + (p[1] - o.z) ** 2 < o.r * o.r);
  const segBlocked = (a: Spot, b: Spot, ignoreBoxes?: ReadonlySet<ObstacleBox>, ignoreCircles?: ReadonlySet<ObstacleCircle>): boolean =>
    Boolean(ground?.segmentHitsBuilding(a, b)) || Boolean(barriers?.segmentBlocked(a, b))
    || boxes.some(box => !ignoreBoxes?.has(box) && segHitsBox(a, b, box, BODY))
    || circles.some(o => !ignoreCircles?.has(o) && projectOnSegment([o.x, o.z], a, b).distance < o.r);

  const vehicleClear = (
    cx: number, cz: number, heading: number, hlM: number, hwM: number, padM: number,
    ignoreKinds?: ReadonlySet<ObstacleBoxKind>, ignoreIds?: ReadonlySet<string>, t?: number,
  ): boolean => {
    const c = Math.cos(heading), s = Math.sin(heading), hl = hlM * UNIT, hw = hwM * UNIT, pad = padM * UNIT;
    for (const b of boxes) {
      if (ignoreKinds?.has(b.kind) || (b.id && ignoreIds?.has(b.id)) || !activeAt(b.t0, b.t1, t)) continue;
      if (Math.abs(b.x - cx) > hl + b.hl + hw + b.hw + pad + 1 || Math.abs(b.z - cz) > hl + b.hl + hw + b.hw + pad + 1) continue;
      if (boxOverlap(cx, cz, c, s, hl, hw, b.x, b.z, b.fx, b.fz, b.hl, b.hw, pad) > 0) return false;
    }
    for (const o of circles) {
      if ((o.id && ignoreIds?.has(o.id)) || !activeAt(o.t0, o.t1, t)) continue;
      const reach = hl + hw + o.vehR + pad + .5;
      if (Math.abs(o.x - cx) > reach || Math.abs(o.z - cz) > reach) continue;
      const dx = o.x - cx, dz = o.z - cz;
      const ox = Math.max(0, Math.abs(dx * c + dz * s) - hl), oz = Math.max(0, Math.abs(-dx * s + dz * c) - hw);
      if (Math.hypot(ox, oz) < o.vehR + (o.kind === "driver" || o.kind === "bystander" ? pad : 0)) return false;
    }
    if (ground) {
      if (ground.inGroundBuilding(cx, cz)) return false;
      if (!bridge && ground.inWater(cx, cz, hw)) return false;
      const corners: Point2D[] = [
        [cx + c * hl - s * hw, cz + s * hl + c * hw], [cx + c * hl + s * hw, cz + s * hl - c * hw],
        [cx - c * hl + s * hw, cz - s * hl - c * hw], [cx - c * hl - s * hw, cz - s * hl + c * hw],
      ];
      for (let i = 0; i < 4; i++) {
        const a = corners[i]!, b = corners[(i + 1) % 4]!;
        if (ground.inGroundBuilding(a[0], a[1]) || ground.segmentHitsBuilding(a, b)) return false;
        if (barriers && (barriers.pointBlocked(a[0], a[1], .02, false) || barriers.segmentBlocked(a, b, .02, false))) return false;
      }
    }
    return true;
  };
  return { ground, barriers, boxes, circles, bridge, pointBlocked, segBlocked, vehicleClear };
}

/** Reuses an already-collected static obstacle field while layering dynamic boxes/transit/people without rescanning map tiles. */
export function extendObstacles(
  base: AccidentObstacles, extraBoxes?: readonly ObstacleBox[], extraTransit?: readonly TransitLike[],
  extraPeople?: readonly { readonly id?: string; readonly at: ArrayLike<number>; readonly kind?: ObstacleCircleKind }[],
): AccidentObstacles {
  const boxes = [...base.boxes, ...(extraBoxes ?? [])];
  if (extraTransit) {
    for (const tb of extraTransit) {
      const fx = tb.cos ?? (tb.h !== undefined ? Math.cos(tb.h) : 1), fz = tb.sin ?? (tb.h !== undefined ? Math.sin(tb.h) : 0);
      boxes.push({ kind: "transit", x: tb.x, z: tb.z, fx, fz, hl: tb.long, hw: tb.wide });
    }
  }
  const circles = extraPeople?.length
    ? [...base.circles, ...extraPeople.map((p): ObstacleCircle => ({ id: p.id, kind: p.kind ?? "driver", x: p.at[0]!, z: p.at[2] ?? p.at[1]!, r: .35 * UNIT, vehR: .42 * UNIT }))]
    : base.circles;
  return buildObstacleField(base.ground, base.barriers, boxes, circles, base.bridge);
}

/** Collects every static and dynamic obstacle around `(x, z)` into one shared obstacle field. */
export function collectAccidentObstacles(
  x: number, z: number, map: CityMap | undefined, vehicles: readonly ObstacleVehicle[], extra?: ObstacleExtra,
): AccidentObstacles {
  const radius = extra?.radius ?? 18, poleRad = Math.min(radius, 52), includeDyn = Boolean(extra?.includeDynamic);
  const ground = map && stopClearanceIndex(map), barriers: BarrierIndex | undefined = map && barrierIndex(map);
  const boxes: ObstacleBox[] = extra?.boxes ? [...extra.boxes] : [], circles: ObstacleCircle[] = [];
  const y0 = terrainWalkY(map, x, z);

  if (ground) {
    for (const t of ground.localObstacles([x, z], poleRad).trees) {
      circles.push({ kind: "tree", x: t[0]!, z: t[1]!, r: (.30 + BODY_M) * UNIT, vehR: .20 * UNIT });
    }
  }
  if (map) {
    for (const { kind, at } of map.furniture) {
      if (kind !== "crossing" && Math.abs(at[0] - x) <= poleRad && Math.abs(at[1] - z) <= poleRad) {
        const radM = FURNITURE_M[kind] ?? .20;
        circles.push({ kind: "pole", x: at[0], z: at[1], r: (radM + BODY_M) * UNIT, vehR: Math.min(.14, radM) * UNIT });
      }
    }
    const idx = streetIndex(map.city);
    if (idx) {
      const span = Math.max(1, Math.ceil(radius / idx.tileSize));
      const col = Math.floor((x - idx.origin[0]) / idx.tileSize), row = Math.floor((z - idx.origin[1]) / idx.tileSize);
      for (let dc = -span; dc <= span; dc++) for (let dr = -span; dr <= span; dr++) {
        const tile = streetTile(map.city, col + dc, row + dr);
        if (!tile) continue;
        for (const c of tile.cars) if (Math.abs(c.at[0] - x) <= radius && Math.abs(c.at[1] - z) <= radius) {
          const { fx, fz } = carAxes(c.yaw), [l, w] = streetCarDims(c.kind);
          boxes.push({ kind: "parked", x: c.at[0], z: c.at[1], fx, fz, hl: l * .5 * UNIT, hw: w * .5 * UNIT });
        }
        for (const f of tile.furniture) {
          const rad = STREET_FURN_M[f.kind];
          if (rad && Math.abs(f.at[0] - x) <= poleRad && Math.abs(f.at[1] - z) <= poleRad) {
            circles.push({ kind: "pole", x: f.at[0], z: f.at[1], r: (rad + BODY_M) * UNIT, vehR: Math.min(.14, rad) * UNIT });
          }
        }
      }
    }
    if (surveyChanges() > 0) {
      const seen = new Set<object>(), step = 14, steps = Math.max(1, Math.ceil(radius / step));
      for (let ox = -steps; ox <= steps; ox++) for (let oz = -steps; oz <= steps; oz++) {
        const tile = surveyAt(map.city, x + ox * step, z + oz * step);
        if (!tile || seen.has(tile)) continue;
        seen.add(tile);
        for (const o of tile.objects) if (Math.abs(o.at[0] - x) <= radius && Math.abs(o.at[1] - z) <= radius) {
          if (o.kind === "car") {
            const spec = PARKED_CARS[o.detail % 8] ?? PARKED_CARS[0];
            boxes.push({ kind: "parked", x: o.at[0], z: o.at[1], fx: Math.cos(o.yaw), fz: Math.sin(o.yaw), hl: spec.length * .5 * UNIT, hw: (spec.model === "van" ? 2.04 : 1.90) * .5 * UNIT });
          } else if (SURVEY_M[o.kind]) {
            const rad = SURVEY_M[o.kind]!;
            circles.push({ kind: "pole", x: o.at[0], z: o.at[1], r: (rad + BODY_M) * UNIT, vehR: Math.min(.14, rad) * UNIT });
          }
        }
      }
    }
  }
  for (const v of vehicles) {
    if (!v.at || v.mode === "walk" || v.mode === "cart" || v.mode === "signal") continue;
    if (!v.parked && !includeDyn) continue;
    if (Math.abs(v.at[0]! - x) > radius || Math.abs(v.at[2]! - z) > radius || Math.abs(v.at[1]! - y0) > 1.5) continue;
    const h = v.heading ?? 0, [hl, hw] = vehicleHalfExtents(v);
    boxes.push({ id: v.id, kind: vehicleKind(v), x: v.at[0]!, z: v.at[2]!, fx: Math.cos(h), fz: Math.sin(h), hl, hw });
  }
  if (extra?.transit) {
    for (const tb of extra.transit) {
      if (Math.abs(tb.x - x) > radius + 14 || Math.abs(tb.z - z) > radius + 14) continue;
      const fx = tb.cos ?? (tb.h !== undefined ? Math.cos(tb.h) : 1), fz = tb.sin ?? (tb.h !== undefined ? Math.sin(tb.h) : 0);
      boxes.push({ kind: "transit", x: tb.x, z: tb.z, fx, fz, hl: tb.long, hw: tb.wide });
    }
  }
  if (extra?.people) {
    for (const p of extra.people) {
      const px = p.at[0]!, pz = p.at[2] ?? p.at[1]!;
      circles.push({ id: p.id, kind: p.kind ?? "driver", x: px, z: pz, r: .35 * UNIT, vehR: .42 * UNIT });
    }
  }

  const bridge = Boolean(ground?.inWater(x, z, .2));
  return buildObstacleField(ground, barriers, boxes, circles, bridge);
}

export function clearSpot(to: Spot, c: number, s: number, field: AccidentObstacles): Spot {
  if (!field.pointBlocked(to)) return to;
  for (const rM of [.4, .8, 1.3, 1.9, 2.6]) for (const [al, ac] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const cand: Spot = [to[0] + (c * al - s * ac) * rM * UNIT, to[1] + (s * al + c * ac) * rM * UNIT];
    if (!field.pointBlocked(cand)) return cand;
  }
  return to;
}

/** Shortest collision-free polyline around every obstacle in the shared field. */
export function routeAroundObstacles(from: Spot, rawTo: Spot, c: number, s: number, field: AccidentObstacles, adjustTo = false): Spot[] | undefined {
  const to = adjustTo ? clearSpot(rawTo, c, s, field) : rawTo;
  if (field.pointBlocked(to)) return undefined;
  const ic = new Set(field.boxes.filter(b => pointHitsBox(from, b, BODY)));
  const ip = new Set(field.circles.filter(o => (from[0] - o.x) ** 2 + (from[1] - o.z) ** 2 < o.r * o.r));
  const ib = ic.size ? ic : undefined, io = ip.size ? ip : undefined;
  if (!field.segBlocked(from, to, ib, io)) return [from, to];
  const minX = Math.min(from[0], to[0]) - 6 * UNIT, maxX = Math.max(from[0], to[0]) + 6 * UNIT;
  const minZ = Math.min(from[1], to[1]) - 6 * UNIT, maxZ = Math.max(from[1], to[1]) + 6 * UNIT;
  const nodes: Spot[] = [from, to], push = (p: Spot) => { if (!field.pointBlocked(p)) nodes.push(p); }, pad = BODY + .08 * UNIT;
  for (const b of field.boxes) {
    if (b.x < minX - 4 || b.x > maxX + 4 || b.z < minZ - 4 || b.z > maxZ + 4) continue;
    const pl = b.hl + pad, pw = b.hw + pad, rx = -b.fz, rz = b.fx;
    for (const sl of [-1, 0, 1]) for (const sw of [-1, 0, 1]) if (sl || sw) push([b.x + b.fx * sl * pl + rx * sw * pw, b.z + b.fz * sl * pl + rz * sw * pw]);
  }
  for (const o of field.circles) {
    if (o.x < minX || o.x > maxX || o.z < minZ || o.z > maxZ) continue;
    const r = o.r + .12 * UNIT;
    push([o.x + r, o.z]); push([o.x - r, o.z]); push([o.x, o.z + r]); push([o.x, o.z - r]);
  }
  const dx = to[0] - from[0], dz = to[1] - from[1], along = dx * c + dz * s, across = -dx * s + dz * c;
  push([from[0] + c * along, from[1] + s * along]); push([from[0] - s * across, from[1] + c * across]);
  const n = nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[0] = 0;
  for (let step = 0; step < n; step++) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i]! < best) { best = dist[i]!; u = i; }
    if (u < 0 || u === 1) break;
    done[u] = 1;
    const pu = nodes[u]!;
    for (let v = 0; v < n; v++) {
      if (done[v]) continue;
      const pv = nodes[v]!, edge = Math.hypot(pv[0] - pu[0], pv[1] - pu[1]);
      if (dist[u]! + edge >= dist[v]! || edge > 30 * UNIT || field.segBlocked(pu, pv, u === 0 ? ib : undefined, u === 0 ? io : undefined)) continue;
      dist[v] = dist[u]! + edge; prev[v] = u;
    }
  }
  if (prev[1]! < 0) return undefined;
  const out: Spot[] = [];
  for (let cur = 1; cur >= 0; cur = prev[cur]!) out.push(nodes[cur]!);
  return out.reverse();
}

const shiftOut: [number, number] = [0, 0];
/** Computes a small lateral shift (world units along route normal) to keep a vehicle clear of sim, street-tile, and survey parked cars. */
export function parkedClearNudge(
  x: number, z: number, heading: number, hlM: number, hwM: number, passSign: number,
  map: CityMap | undefined, parked?: readonly ObstacleVehicle[],
): number {
  const c = Math.cos(heading), s = Math.sin(heading), hl = hlM * UNIT, hw = hwM * UNIT, pad = .08 * UNIT;
  const near: { x: number; z: number; fx: number; fz: number; hl: number; hw: number; survey?: boolean }[] = [];
  if (parked) for (const pk of parked) {
    if (!pk.at || !pk.parked || pk.mode === "walk" || pk.mode === "cart" || pk.mode === "signal") continue;
    if (Math.abs(pk.at[0]! - x) > 6 || Math.abs(pk.at[2]! - z) > 6) continue;
    const [phl, phw] = vehicleHalfExtents(pk), ph = pk.heading ?? 0;
    near.push({ x: pk.at[0]!, z: pk.at[2]!, fx: Math.cos(ph), fz: Math.sin(ph), hl: phl, hw: phw });
  }
  if (map) {
    const idx = streetIndex(map.city);
    if (idx) {
      const col = Math.floor((x - idx.origin[0]) / idx.tileSize), row = Math.floor((z - idx.origin[1]) / idx.tileSize);
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
        const tile = streetTile(map.city, col + dc, row + dr);
        if (!tile) continue;
        for (const car of tile.cars) if (Math.abs(car.at[0] - x) <= 6 && Math.abs(car.at[1] - z) <= 6) {
          const { fx, fz } = carAxes(car.yaw), [l, w] = streetCarDims(car.kind);
          near.push({ x: car.at[0], z: car.at[1], fx, fz, hl: l * .5 * UNIT, hw: w * .5 * UNIT });
        }
      }
    }
    if (surveyChanges() > 0) {
      shiftOut[0] = shiftOut[1] = 0;
      surveyShift(map.city, "roadShift", x, z, shiftOut, performance.now() + 5000);
      const sx = x + shiftOut[0], sz = z + shiftOut[1], seen = new Set<object>();
      for (const ox of [-6, 6]) for (const oz of [-6, 6]) {
        const tile = surveyAt(map.city, sx + ox, sz + oz);
        if (!tile || seen.has(tile)) continue;
        seen.add(tile);
        for (const o of tile.objects) if (o.kind === "car" && Math.abs(o.at[0] - sx) <= 6 && Math.abs(o.at[1] - sz) <= 6) {
          const spec = PARKED_CARS[o.detail % 8] ?? PARKED_CARS[0];
          near.push({ x: o.at[0] - shiftOut[0], z: o.at[1] - shiftOut[1], fx: Math.cos(o.yaw), fz: Math.sin(o.yaw), hl: spec.length * .5 * UNIT, hw: (spec.model === "van" ? 2.04 : 1.90) * .5 * UNIT, survey: true });
        }
      }
    }
  }
  if (!near.length) return 0;
  const maxOv = (off: number, p: number): number => near.reduce((m, b) => Math.max(m, boxOverlap(x - s * off, z + c * off, c, s, hl, hw, b.x, b.z, b.fx, b.fz, b.hl, b.hw, p)), 0);
  if (maxOv(0, pad) <= 0) return 0;
  let bestOff = 0, bestOv = maxOv(0, 0);
  for (const m of [.18, .35, .55, .80, 1.05, 1.40, 1.85, 2.30]) for (const sg of [passSign, -passSign]) {
    const off = sg * m * UNIT, ov = maxOv(off, pad);
    if (ov <= 0) return off;
    const raw = maxOv(off, 0);
    if (raw < bestOv) { bestOv = raw; bestOff = off; }
  }
  return bestOff;
}
