// The arches under a real map's bridges where its canals lie below the street (city-canal-level.ts). A bridge way's deck
// stands over each stretch of water it crosses on a brick arch from quay wall to quay wall: its underside a flattened
// curve (a superellipse) from just over the water at the walls to a deck's thickness under the street at the crown.
// Pure geometry, shared by the view, which draws each arch's faces and soffit, and the boat planner, which keeps every
// boat clear under them.
import { boxCells, ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { BRIDGE_Y } from "./city-map-levels.ts";
import { deckWidth } from "./city-map-way-width.ts";

// How thick a deck stands over its arch's crown, how high the arch springs from the water, and how far it reaches into
// the quay wall at either end.
export const DECK_THICK = 0.25 / CITY_UNIT, SPRING = 0.3 / CITY_UNIT, ABUTMENT = 0.15;
// The steps the arch's curve is drawn and sampled in along the deck.
const STEP = 1;

export interface BridgeArch {
  way: number;
  flat?: boolean;
  // The deck's middle line from one quay to the other, in STEP pieces, and how far along it each point lies.
  points: Point2[];
  along: number[];
  half: number;
  // The water line under it and the underside's height over the water at the crown.
  water: number;
  rise: number;
  box: readonly [number, number, number, number];
}

// The cell side water areas are filed by.
const WATER_CELL = 32;
interface Water { box: readonly [number, number, number, number]; rings: readonly (readonly Point2[])[] }
const waters = new WeakMap<CityMap, (x: number, z: number) => readonly Water[]>();

/** Whether a point lies on the map's water: inside a water area's outline and out of its islands. */
export function onWater(map: CityMap, x: number, z: number): boolean {
  let near = waters.get(map);
  if (!near) waters.set(map, (near = boxCells(map.water.map((rings) => {
    const xs = (rings[0] ?? []).map((p) => p[0]), zs = (rings[0] ?? []).map((p) => p[1]);
    return { box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const, rings };
  }), (water) => water.box, WATER_CELL)));
  return near(x, z).some(({ box: [l, r, n, f], rings }) => x >= l && x <= r && z >= n && z <= f && ringsHold(rings, x, z));
}

/** The underside's height over the water at a fraction of the arch's span (0 and 1 at the walls). */
export function archLift(arch: BridgeArch, t: number): number {
  if (arch.flat) return arch.rise;
  const u = Math.min(1, Math.abs(2 * t - 1));
  return SPRING + (arch.rise - SPRING) * Math.cbrt(1 - u * u * u);
}

const arches = new WeakMap<CityMap, Map<number, BridgeArch[]>>();

/** Every arch of the map's bridges over water lying at `water`, keyed by the water level asked for. */
export function bridgeArches(map: CityMap, water: number): BridgeArch[] {
  const steps = bridgeArchSteps(map, water);
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
}

/** The same, a few dozen bridges a step. */
export function* bridgeArchSteps(map: CityMap, water: number): Generator<void, BridgeArch[]> {
  let byLevel = arches.get(map);
  if (!byLevel) arches.set(map, (byLevel = new Map()));
  const known = byLevel.get(water);
  if (known) return known;
  const list: BridgeArch[] = [], rise = BRIDGE_Y - DECK_THICK - water;
  for (const [index, way] of map.ways.entries()) {
    if (index % 400 === 399) yield;
    if (!(way.flags & WAY_BRIDGE) || way.flags & WAY_TUNNEL || way.points.length < 2 || rise <= SPRING) continue;
    const pts = subdivide(way.points), wet = pts.slice(1).map((p, i) => onWater(map, (p[0] + pts[i]![0]) / 2, (p[1] + pts[i]![1]) / 2));
    for (let i = 0; i < wet.length;) {
      if (!wet[i]) { i++; continue; }
      let j = i;
      while (j < wet.length && wet[j]) j++;
      const run = extend(pts.slice(i, j + 1));
      if (run.length >= 3) {
        const arch = archOf(index, run, deckWidth(way) / 2, water, rise);
        const span = way.bridge;
        if (span?.movable || span?.structure === "beam" || span?.structure === "truss") arch.flat = true;
        list.push(arch);
      }
      i = j;
    }
  }
  byLevel.set(water, list);
  return list;
}

/** The lowest arch underside over a point, or Infinity where no arch stands over it. */
export function undersideAt(arches: readonly BridgeArch[], x: number, z: number): number {
  let low = Infinity;
  for (const arch of gridOf(arches).get(cellOf(x, z)) ?? []) {
    const [l, r, n, f] = arch.box;
    if (x < l || x > r || z < n || z > f) continue;
    const { points, along, half } = arch, total = along.at(-1)!;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      const t = ((x - a[0]) * dx + (z - a[1]) * dz) / (len * len);
      if (t < 0 || t > 1) continue;
      if (Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / len > half) continue;
      // Straight between the steps, as the soffit is drawn.
      const lift = archLift(arch, along[i]! / total) * (1 - t) + archLift(arch, along[i + 1]! / total) * t;
      low = Math.min(low, arch.water + lift);
    }
  }
  return low;
}

// The arches filed by the cells their boxes cover.
const CELL = 8, grids = new WeakMap<readonly BridgeArch[], Map<number, BridgeArch[]>>();
const cellOf = (x: number, z: number): number => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
function gridOf(arches: readonly BridgeArch[]): Map<number, BridgeArch[]> {
  let grid = grids.get(arches);
  if (grid) return grid;
  grids.set(arches, (grid = new Map()));
  for (const arch of arches) {
    const [l, r, n, f] = arch.box;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++)
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
        const list = grid.get(i * 65536 + j);
        if (list) list.push(arch); else grid.set(i * 65536 + j, [arch]);
      }
  }
  return grid;
}

function archOf(way: number, points: Point2[], half: number, water: number, rise: number): BridgeArch {
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  const box = [Math.min(...xs) - half, Math.max(...xs) + half, Math.min(...zs) - half, Math.max(...zs) + half] as const;
  return { way, points, along, half, water, rise, box };
}

// A wet run reaches a little into the quay walls at both ends.
function extend(run: Point2[]): Point2[] {
  const out = [...run], push = (from: Point2, toward: Point2): Point2 => {
    const dx = from[0] - toward[0], dz = from[1] - toward[1], len = Math.hypot(dx, dz) || 1;
    return [from[0] + dx / len * ABUTMENT, from[1] + dz / len * ABUTMENT];
  };
  if (out.length >= 2) {
    out.unshift(push(out[0]!, out[1]!));
    out.push(push(out.at(-1)!, out.at(-2)!));
  }
  return out;
}

function subdivide(points: readonly Point2[]): Point2[] {
  const out: Point2[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}
