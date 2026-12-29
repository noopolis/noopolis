// Waiting at the nearest free kerb keeps a person or a bicycle outside the moving line of a crash.
import { CITY_UNIT } from "@noopolis/model";
import type { CrashAppearance } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE, WALK_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { CityMap } from "./city-map-data.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";

interface Vehicle {
  readonly at?: ArrayLike<number> | undefined;
  readonly mode?: string | undefined;
  readonly heading?: number | undefined;
  readonly damage?: Partial<Pick<CrashAppearance, "driver" | "right" | "dents">> | undefined;
  readonly tow?: unknown;
  readonly response?: unknown;
  readonly waiting?: unknown;
  readonly moving?: boolean | undefined;
}
const UNIT = 1 / CITY_UNIT;

type Spot = [number, number];
interface Exit { door: Spot; pavement: Spot }
const destinations = new WeakMap<object, Exit>();

/** Stop furniture needs far more room than a person. Check the actual walk against trunks
 * and posts and the destination against walls, traffic and tracks. Use the kerb on bridges. */
function wayOut(x: number, z: number, c: number, s: number, side: number, map?: CityMap): Exit | undefined {
  const ground = map && stopClearanceIndex(map);
  const obstacles = ground?.localObstacles([x, z], 5).trees.slice() ?? [];
  if (map) for (const { kind, at } of map.furniture) {
    if (kind !== "crossing" && Math.abs(at[0] - x) < 5 && Math.abs(at[1] - z) < 5) obstacles.push(at);
  }
  const bridge = ground?.inWater(x, z, .2);
  let edge: Exit | undefined;
  for (let n = 0; n < 15; n++) for (const shift of [0, -.3, .3, -.55, .55]) {
    const d = (1.75 + n * .45) * UNIT * side;
    const a = x - s * d + c * shift, b = z + c * d + s * shift;
    const blocked = ground?.pointViolations(a, b) ?? [];
    if (blocked.some(k => k === "building" || k === "tram" || k === "rail" || (k === "water" && !bridge))) continue;
    if (blocked.includes("water")) {
      const road = ground?.nearestRoad(a, b);
      if (!road || road.dist > road.half + .4) continue;
    }
    const offset = shift * .5;
    const door: Spot = [x - s * side * 1.7 * UNIT + c * offset, z + c * side * 1.7 * UNIT + s * offset];
    const pavement: Spot = [a, b];
    if (ground?.segmentHitsBuilding(door, pavement) || obstacles.some(p => projectOnSegment(p, door, pavement).distance < .21)) continue;
    if (n >= 2 && !blocked.includes("road")) return { door, pavement };
    if (!edge || (n <= 3 && shift === 0)) edge = { door, pavement };
  }
  return edge;
}

function stepOut(car: Vehicle, map?: CityMap) {
  const state = car.damage?.driver;
  if (!car.at || !state || state === "gone") return [];
  const h = car.heading ?? 0, c = Math.cos(h), s = Math.sin(h), side = car.damage?.right ? -1 : 1;
  const x = car.at[0]!, z = car.at[2]!, key = car.damage?.dents;
  let exit = key && destinations.get(key);
  if (!exit) {
    exit = wayOut(x, z, c, s, side, map);
    if (!exit) return [];
    if (map && key) destinations.set(key, exit);
  }
  const { door: [px, pz], pavement: end } = exit;
  const dx = end[0] - px, dz = end[1] - pz, turn = state.returningIn ?? Infinity;
  const distance = Math.min(state.elapsed, turn) * 1.25 * UNIT, fraction = Math.min(1, distance / Math.hypot(dx, dz));
  const moving = fraction < 1;
  const heading = moving ? Math.atan2(dz, dx) + (turn < state.elapsed ? Math.PI : 0) : Math.atan2(z - end[1], x - end[0]);
  return [{ id: state.id, mode: "walk", at: [px + dx * fraction, WALK_Y, pz + dz * fraction], heading,
    moving, stride: moving ? distance : 0, scale: PEOPLE_SCALE }];
}

export const driversOnFoot = (vehicles: readonly Vehicle[], map?: CityMap) => vehicles.flatMap(v => stepOut(v, map));

export function bystanders(vehicles: readonly Vehicle[], map?: CityMap) {
  const hazards = vehicles.filter(v => v.at && (v.damage || v.tow));
  if (!hazards.length) return;
  const near = (x: number, z: number, range: number) => hazards.some(v => Math.abs(x - v.at![0]!) < range && Math.abs(z - v.at![2]!) < range);
  const local = vehicles.flatMap(v => {
    if (!v.at || !near(v.at[0]!, v.at[2]!, 36)) return [];
    const h = v.heading ?? 0;
    return [{ x: v.at[0]!, z: v.at[2]!, c: Math.cos(h), s: Math.sin(h), ahead: v.moving ? 5 * UNIT : 0,
      half: (v.tow ? 4.65 : v.mode === "bus" ? 7 : v.mode === "van" ? 3.1 : 2.6) * UNIT }];
  });
  const waiting: [number, number][] = [];
  const inLane = (x: number, z: number, r: number, anticipate = true) => local.find(p => {
    const dx = x - p.x, dz = z - p.z, along = dx * p.c + dz * p.s;
    return along > -p.half - r && along < p.half + r + (anticipate ? p.ahead : 0) && Math.abs(dx * p.s - dz * p.c) < 1.15 * UNIT + r;
  });
  const drivers = driversOnFoot(hazards, map);
  const avoid = (at: ArrayLike<number>, cycle: boolean): number[] | undefined => {
    const x = at[0]!, y = at[1]!, z = at[2]!;
    if (Math.abs(y - .32) > .6 || !near(x, z, 28)) return;
    // Passing traffic has already given way to these drivers. Do not push them
    // across the street for a car approaching a different lane.
    const driver = drivers.some(w => w.at[0] === x && w.at[2] === z);
    const r = (cycle ? 1.12 : .46) * UNIT, car = inLane(x, z, r, !driver);
    if (!car) return;
    const side = Math.sign((z - car.z) * car.c - (x - car.x) * car.s) || 1;
    const ground = map && stopClearanceIndex(map);
    for (let n = 1; n <= 24; n++) for (const sign of [side, -side]) {
      const px = x - car.s * n * .25 * sign, pz = z + car.c * n * .25 * sign;
      if (inLane(px, pz, r) || waiting.some(([a, b]) => Math.hypot(a - px, b - pz) < 2 * r)) continue;
      if (ground && (ground.pointViolations(px, pz).length || ground.segmentHitsBuilding([x, z], [px, pz]))) continue;
      waiting.push([px, pz]);
      const first = hazards[0]!.at!;
      return [px, y, pz, cycle ? at[3]! : Math.atan2(first[2]! - pz, first[0]! - px), 0];
    }
    return [];
  };
  return Object.assign(avoid, { drivers });
}
