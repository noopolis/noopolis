// Fast per-stop local obstacle queries and OBB clearance checks against pre-fetched neighborhood geometry.
// Pure layout geometry (no three.js, no DOM).
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import { RAIL_BALLAST_HALF, TRAM_BED_HALF } from "./city-map-way-width.ts";
import {
  STOP_BARRIER_CLEARANCE, STOP_BUILDING_CLEARANCE, STOP_CELL, STOP_CROSSING_CLEARANCE, STOP_CYCLEWAY_CLEARANCE,
  STOP_DOOR_CLEARANCE, STOP_MUTUAL_CLEARANCE, STOP_PARKED_CAR_CLEARANCE, STOP_RAIL_CLEARANCE,
  STOP_ROAD_CLEARANCE, STOP_TRAM_CLEARANCE, STOP_TREE_CLEARANCE, STOP_WATER_CLEARANCE, stopCellKey,
  type LocalObstacles, type PlacedStopBox,
} from "./city-stop-clearance.ts";
import { inTheWay, STOP_VEHICLE_CLEARANCE, type PassingVehicle } from "./city-stop-vehicle.ts";
import type { MapRings } from "./city-map-data.ts";
import type { Point2 } from "./street-path-types.ts";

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

/** True if `(x, z)` lies inside a building in `local`. */
export const localInBuilding = (local: LocalObstacles, x: number, z: number): boolean => local.buildings.some(({ rings }) => inRings(rings, x, z));

/** Whether houses hide the stop from somebody at `(x, z)`, as in a closed courtyard; the corner of a house does not. */
export function localBehindHouse(local: LocalObstacles, [x, z]: Point2, [rx, rz]: Point2): boolean {
  const far = Math.hypot(rx - x, rz - z), steps = Math.ceil(far / 0.2);
  let inside = 0;
  for (let i = 1; i < steps; i++) if (local.hiding.some(({ rings }) => inRings(rings, x + (rx - x) * i / steps, z + (rz - z) * i / steps))) inside++;
  return inside * far / steps > 1.05;
}

/** True if `(x, z)` violates any clearance in `local`; `beside` is the extra margin to buildings and passing vehicles; `strict` blocks cycleways, barriers, doors and parked cars. */
export function localPointBlocked(local: LocalObstacles, x: number, z: number, extraMargin = 0, beside = extraMargin, strict = true): boolean {
  const rClear = STOP_ROAD_CLEARANCE + extraMargin;
  for (const seg of local.roads) {
    const lim = seg.half + rClear;
    if (x < seg.minX - lim || x > seg.maxX + lim || z < seg.minZ - lim || z > seg.maxZ + lim) continue;
    if (projectOnSegment([x, z], seg.a, seg.b).distance < lim) return true;
  }
  if (strict) {
    const cyClear = STOP_CYCLEWAY_CLEARANCE + extraMargin;
    for (const seg of local.cycleways) {
      const lim = seg.half + cyClear;
      if (x < seg.minX - lim || x > seg.maxX + lim || z < seg.minZ - lim || z > seg.maxZ + lim) continue;
      if (projectOnSegment([x, z], seg.a, seg.b).distance < lim) return true;
    }
    const barLim = STOP_BARRIER_CLEARANCE + extraMargin;
    for (const seg of local.barriers) {
      if (x < seg.minX - barLim || x > seg.maxX + barLim || z < seg.minZ - barLim || z > seg.maxZ + barLim) continue;
      if (projectOnSegment([x, z], seg.a, seg.b).distance < barLim) return true;
    }
    const doorClear = STOP_DOOR_CLEARANCE + extraMargin, doorClear2 = doorClear * doorClear;
    for (const d of local.doors) {
      const dx = x - d[0], dz = z - d[1];
      if (dx * dx + dz * dz < doorClear2) return true;
    }
    const carExtra = STOP_PARKED_CAR_CLEARANCE - STOP_VEHICLE_CLEARANCE + extraMargin;
    if (local.parkedCars.some((c) => inTheWay(c, x, z, carExtra))) return true;
  }
  const tLim = TRAM_BED_HALF + STOP_TRAM_CLEARANCE + extraMargin;
  const hLim = RAIL_BALLAST_HALF + STOP_RAIL_CLEARANCE + extraMargin;
  for (const seg of local.rails) {
    const lim = seg.kind === "tram" ? tLim : hLim;
    if (x < seg.minX - lim || x > seg.maxX + lim || z < seg.minZ - lim || z > seg.maxZ + lim) continue;
    if (projectOnSegment([x, z], seg.a, seg.b).distance < lim) return true;
  }
  const nearVehicles = local.vehicleGrid
    ? local.vehicleGrid.get(stopCellKey(Math.floor(x / STOP_CELL), Math.floor(z / STOP_CELL)))
    : local.vehicles;
  if (nearVehicles?.some((v) => inTheWay(v, x, z, beside))) return true;
  const bClear = STOP_BUILDING_CLEARANCE + beside;
  for (const b of local.buildings) {
    const [l, r, n, f] = b.box;
    if (x < l - bClear || x > r + bClear || z < n - bClear || z > f + bClear) continue;
    if (inRings(b.rings, x, z) || distToRing(x, z, b.rings[0]!) < bClear) return true;
  }
  const wClear = STOP_WATER_CLEARANCE + extraMargin;
  for (const w of local.waters) {
    const [l, r, n, f] = w.box;
    if (x < l - wClear || x > r + wClear || z < n - wClear || z > f + wClear) continue;
    for (const [a, b] of w.edges) {
      if (projectOnSegment([x, z], a, b).distance < wClear) return true;
    }
    if (inRings(w.rings, x, z)) return true;
  }
  const cClear = STOP_CROSSING_CLEARANCE + extraMargin, cClear2 = cClear * cClear;
  for (const c of local.crossings) {
    const dx = x - c[0], dz = z - c[1];
    if (dx * dx + dz * dz < cClear2) return true;
  }
  const treeClear = STOP_TREE_CLEARANCE + extraMargin, treeClear2 = treeClear * treeClear;
  for (const t of local.trees) {
    const dx = x - t[0], dz = z - t[1];
    if (dx * dx + dz * dz < treeClear2) return true;
  }
  return false;
}

export function touchesPlacedStop(x: number, z: number, placed: readonly PlacedStopBox[], margin = STOP_MUTUAL_CLEARANCE): boolean {
  for (const other of placed) {
    const dx = x - other.center[0], dz = z - other.center[1], [nx, nz] = other.facing;
    const v = dx * nx + dz * nz, u = dx * nz - dz * nx;
    if (Math.abs(u) <= other.halfU + margin && v >= -other.backV - margin && v <= other.frontV + margin) return true;
  }
  return false;
}

/** Whether the upright box around a stop, which the traffic keeps its lanes away from (`sweptLaneClear`), lies beside the car lanes. */
function boxClearOfLanes(lanes: readonly PassingVehicle[], { center: [cx, cz], facing: [nx, nz], halfU, frontV, backV }: PlacedStopBox): boolean {
  const mid = (frontV - backV) / 2, deep = (frontV + backV) / 2, x = cx + nx * mid, z = cz + nz * mid;
  const halfX = Math.abs(nz) * halfU + Math.abs(nx) * deep, halfZ = Math.abs(nx) * halfU + Math.abs(nz) * deep, steps = Math.ceil(Math.max(halfX, halfZ) / 0.2);
  for (let i = -steps; i <= steps; i++) {
    const u = halfX * i / steps, v = halfZ * i / steps;
    for (const [px, pz] of [[x + u, z - halfZ], [x + u, z + halfZ], [x - halfX, z + v], [x + halfX, z + v]] as const)
      if (lanes.some((lane) => inTheWay(lane, px, pz, 0.1 - STOP_VEHICLE_CLEARANCE))) return false;
  }
  return true;
}

/** Fast local OBB clearance check (allocation-free center and 4 corners first for immediate rejection). */
export function localFootprintClear(local: LocalObstacles, box: PlacedStopBox, placed: readonly PlacedStopBox[], extraMargin = 0.02, beside = extraMargin, strict = true): boolean {
  const [cx, cz] = box.center, [nx, nz] = box.facing;
  const blocked = (x: number, z: number): boolean =>
    touchesPlacedStop(x, z, placed, STOP_MUTUAL_CLEARANCE) || localPointBlocked(local, x, z, extraMargin, beside, strict);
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
  return !strict || !local.lanes?.length || boxClearOfLanes(local.lanes, box);
}

export function localOnCycleway(local: LocalObstacles, x: number, z: number): boolean {
  for (const seg of local.cycleways) {
    const lim = seg.half + STOP_CYCLEWAY_CLEARANCE;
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

/** Soft penalty for outer tree canopy overhang (beyond hard trunk clearance `STOP_TREE_CLEARANCE`). */
export function localTreePenalty(local: LocalObstacles, x: number, z: number): number {
  let pen = 0;
  for (const t of local.trees) {
    const d2 = (x - t[0]) * (x - t[0]) + (z - t[1]) * (z - t[1]);
    if (d2 < 4.41) pen = Math.max(pen, 3.6);
    else if (d2 < 7.84) pen = Math.max(pen, 1.8);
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
