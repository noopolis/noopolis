// The boats sailing a real map's canals where its water lies below the streets (city-canal-level.ts): glass-roofed
// tour boats on the long canals and open sloops on the rest, each canal one route (city-canal-routes.ts) that keeps clear
// of every other. The boats on a route keep one speed, spaced so they never come near each other even round its turns,
// and where each is follows from the clock alone: the same moment always finds them in the same places.
import type { Point2 } from "../../../shared/layout/index.ts";
import { bridgeArchSteps } from "./city-bridge-arches.ts";
import { canalDrop, waterLevel } from "./city-canal-level.ts";
import { canalChains, hullOutline, hullReach, Obstacles, PASS_GAP, poseAt, routeOf, type CanalRoute, type Hull } from "./city-canal-routes.ts";
import type { CityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";

export type CanalBoatModel = "tour-boat" | "tour-boat-green" | "sloep" | "sloep-wood";

interface Kind { hull: Hull; speed: number; models: readonly CanalBoatModel[] }
// Hull sizes in units (their outlines a little over the models'), speeds in units a second: a tour boat at 7 km/h, a
// sloop at 9.
const metres = (m: number): number => m / CITY_UNIT;
export const TOUR: Kind = { hull: { length: metres(20.4), beam: metres(4.4), height: metres(1.45) }, speed: metres(1.95), models: ["tour-boat", "tour-boat-green"] };
export const SLOOP: Kind = { hull: { length: metres(7), beam: metres(2.5), height: metres(1.3) }, speed: metres(2.5), models: ["sloep", "sloep-wood"] };
// A tour boat takes a canal long enough to show it, and at most this many boats sail one route.
const TOUR_RUN = 160, MAX_BOATS = 4;

export interface CanalBoat { route: number; phase: number; model: CanalBoatModel }
export interface CanalFleet { water: number; routes: readonly CanalRoute[]; speeds: readonly number[]; boats: readonly CanalBoat[] }
export interface CanalBoatPose { id: string; model: CanalBoatModel; at: [number, number, number]; heading: number; hull: Hull }

const fleets = new WeakMap<CityMap, CanalFleet>(), planning = new WeakMap<CityMap, Generator<void, CanalFleet>>();

/** The map's canal boats and their routes, planned once (all at once if no step has run them yet). */
export function canalFleet(map: CityMap): CanalFleet {
  while (!planFleetStep(map));
  return fleets.get(map)!;
}

/** One step of planning the map's fleet, a few milliseconds of work; true once the fleet is planned. */
export function planFleetStep(map: CityMap): boolean {
  if (fleets.has(map)) return true;
  let steps = planning.get(map);
  if (!steps) planning.set(map, (steps = plan(map)));
  const next = steps.next();
  if (!next.done) return false;
  fleets.set(map, next.value);
  planning.delete(map);
  return true;
}

/** The fleet if it is planned yet. */
export const plannedFleet = (map: CityMap): CanalFleet | undefined => fleets.get(map);

function* plan(map: CityMap): Generator<void, CanalFleet> {
  const water = waterLevel(map.city);
  if (canalDrop(map.city) <= 0 || map.hasTerrain) return { water, routes: [], speeds: [], boats: [] };
  const obstacles = yield* Obstacles.of(map), arches = yield* bridgeArchSteps(map, water), taken = new Taken(), chains = canalChains(map);
  const routes: CanalRoute[] = [], speeds: number[] = [], boats: CanalBoat[] = [];
  for (const [index, chain] of chains.entries())
    for (const kind of chain.length >= TOUR_RUN ? [TOUR, SLOOP] : [SLOOP]) {
      const route = yield* routeOf(chain, kind.hull, obstacles, arches, water, (p, reach) => taken.clear(p, reach));
      yield;
      if (!route) continue;
      const number = routes.length;
      routes.push(route);
      speeds.push(kind.speed);
      taken.add(route.loop, hullReach(kind.hull));
      for (const phase of yield* spaced(route)) boats.push({ route: number, phase, model: kind.models[(index + boats.length) % kind.models.length]! });
      yield;
      break;
    }
  return { water, routes, speeds, boats };
}

// The places along a route its boats start from: as many as fit at least a turn's sweep apart, checked round one lap.
function* spaced(route: CanalRoute): Generator<void, number[]> {
  const { hull, total } = route, gap = Math.max(hull.length * 3, 2 * hullReach(hull) + hull.length + PASS_GAP);
  const count = Math.max(1, Math.min(MAX_BOATS, Math.floor(total / gap)));
  const phases: number[] = [];
  candidate: for (let k = 0; k < count; k++) {
    const phase = (k * total) / count;
    for (const other of phases) if (!(yield* apartRound(route, phase - other))) continue candidate;
    phases.push(phase);
  }
  return phases;
}

// Whether two boats `offset` apart on a route stay clear of each other all the way round.
function* apartRound(route: CanalRoute, offset: number): Generator<void, boolean> {
  for (let s = 0; s < route.total; s += 0.25) {
    if (s > 0 && s % 64 === 0) yield;
    const a = poseAt(route, s), b = poseAt(route, s + offset);
    if (hullsMeet(a.at, a.heading, b.at, b.heading, route.hull, route.hull, PASS_GAP / 8)) return false;
  }
  return true;
}

/** Every boat's place and heading at a moment of the session clock, in seconds. */
export function canalBoatPoses(fleet: CanalFleet, seconds: number): CanalBoatPose[] {
  return fleet.boats.map((boat, i) => {
    const route = fleet.routes[boat.route]!, { at, heading } = poseAt(route, boat.phase + fleet.speeds[boat.route]! * seconds);
    return { id: "canal-boat-" + i, model: boat.model, at: [at[0], fleet.water, at[1]], heading, hull: route.hull };
  });
}

/** Whether two hulls' outlines, each `grow` wider, overlap (separating axes). */
export function hullsMeet(p: Point2, hp: number, q: Point2, hq: number, a: Hull, b: Hull, grow = 0): boolean {
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) > Math.hypot(a.length, a.beam) / 2 + Math.hypot(b.length, b.beam) / 2 + 2 * grow) return false;
  const one = hullOutline(p, hp, a, grow), two = hullOutline(q, hq, b, grow);
  for (const heading of [hp, hp + Math.PI / 2, hq, hq + Math.PI / 2]) {
    const ax = Math.cos(heading), az = Math.sin(heading), span = (pts: Point2[]): [number, number] => {
      const d = pts.map(([x, z]) => x * ax + z * az);
      return [Math.min(...d), Math.max(...d)];
    };
    const [l1, r1] = span(one), [l2, r2] = span(two);
    if (r1 < l2 || r2 < l1) return false;
  }
  return true;
}

// The loops of the routes planned so far, filed by cell, each point with how far its boats reach from it.
class Taken {
  private readonly cells = new Map<number, [number, number, number][]>();
  private static readonly CELL = 8;

  add(loop: readonly Point2[], reach: number): void {
    for (const [x, z] of loop) {
      const k = this.key(x, z), list = this.cells.get(k);
      if (list) list.push([x, z, reach]); else this.cells.set(k, [[x, z, reach]]);
    }
  }

  clear(p: Point2, reach: number): boolean {
    const c = Taken.CELL, i0 = Math.floor(p[0] / c), j0 = Math.floor(p[1] / c), span = Math.ceil((reach + 2 * c) / c);
    for (let i = i0 - span; i <= i0 + span; i++)
      for (let j = j0 - span; j <= j0 + span; j++)
        for (const [x, z, other] of this.cells.get(i * 65536 + j) ?? [])
          if (Math.hypot(x - p[0], z - p[1]) < reach + other + PASS_GAP) return false;
    return true;
  }

  private key(x: number, z: number): number {
    return Math.floor(x / Taken.CELL) * 65536 + Math.floor(z / Taken.CELL);
  }
}
