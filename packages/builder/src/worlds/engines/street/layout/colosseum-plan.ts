// The Colosseum after its measured drawings, in metres: heights count from the floor of the ground arcade, depths from the
// outside wall inwards. Outside 188 x 155.6 m and 48.5 m high, arena 83 x 48 m and 1.3 m below the arcade floor, seats in
// four ranks with walkways between them (Golvin's plan and section, Duc's elevation, Bomgardner, Wilson Jones).
import { pointInRing } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { landmarkBaseY, landmarkFrame, type LandmarkFrame } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import type { Point3 } from "./street-path-types.ts";

const TAU = Math.PI * 2;

/** Half axes of the outside wall and of the arena, and how deep the stands are on the short axis. */
export const HALF_A = 94, HALF_B = 77.8, ARENA_A = 41.5, ARENA_B = 24, DEPTH = HALF_B - ARENA_B;
export const BAYS = 80;
export const TOP = 48.5, SAND = -1.3;

/** Bays count from the east gate over the south: the four gates stand on the axes. */
const SOUTH = 20, NORTH = 60;
/** The side of the emperor is disputed. This constant alone moves his box, gate, seats and signs, and with them those of
 * the giver of the games to the other side; the reasons are in docs/cities/rome/colosseum.md. */
const EMPEROR: number = NORTH;
export const GATE = { dead: 0, emperor: EMPEROR, parade: 40, giver: SOUTH + NORTH - EMPEROR };
/** Which way the emperor's side lies on the short axis: 1 south, -1 north. */
export const EMPEROR_SIDE = GATE.emperor === SOUTH ? 1 : -1;

/** The number over a gate: they begin just east of the south gate and run anticlockwise; the four gates have none. */
export function gateNumber(bay: number): number | undefined {
  const i = ((bay % BAYS) + BAYS) % BAYS;
  if (i % 20 === 0) return undefined;
  const steps = (SOUTH - i + BAYS) % BAYS;
  return steps - Math.floor(steps / 20);
}

/** The bays that hold something, from its places in one quarter counted from the short axis. */
export function mirrored(places: readonly number[]): number[] {
  const all = new Set<number>();
  for (const n of places) for (const axis of [GATE.emperor, GATE.giver]) for (const side of [-1, 1]) all.add((axis + side * n + BAYS) % BAYS);
  return [...all].sort((a, b) => a - b);
}

/** One storey of the outside wall: the sill and crown of its arches, its columns and the top of its cornice. */
export interface Storey { readonly from: number; readonly sill: number; readonly crown: number; readonly half: number; readonly column: readonly [number, number]; readonly top: number; readonly order: "tuscan" | "ionic" | "corinthian"; readonly floor: number }
export const STOREYS: readonly Storey[] = [
  { from: 0, sill: 0, crown: 7.05, half: 2.1, column: [0, 8.6], top: 10.9, order: "tuscan", floor: 0 },
  { from: 10.9, sill: 12.9, crown: 19.35, half: 2.1, column: [12.9, 20.6], top: 22.7, order: "ionic", floor: 12 },
  { from: 22.7, sill: 24.6, crown: 31, half: 2.1, column: [24.6, 32.4], top: 34.5, order: "corinthian", floor: 24 },
];

/** A flight of seat rows: from its inner lower edge to its outer upper one. `radius` is measured on the short axis. */
export interface Rank { readonly id: "podium" | "first" | "second" | "third" | "wood"; readonly rows: number; readonly radius: readonly [number, number]; readonly height: readonly [number, number] }
export const RANKS: readonly Rank[] = [
  { id: "podium", rows: 3, radius: [26, 28.1], height: [2.6, 4] },
  { id: "first", rows: 20, radius: [28.1, 43.6], height: [4, 12.9] },
  { id: "second", rows: 19, radius: [47.3, 61.8], height: [15, 24.5] },
  { id: "third", rows: 7, radius: [64.4, 69.1], height: [31.5, 34.8] },
  { id: "wood", rows: 11, radius: [70.9, 76], height: [37, 42.5] },
];
/** Radii and heights between the ranks: the podium, the walkways, the walls behind them and the colonnade. */
export const PODIUM = { front: 24, parapet: 3, floor: 2.6 } as const;
export const WALKWAY = { from: 43.6, to: 46.9, floor: 12.9, top: 15 } as const;
export const HIGH_WALL = { radius: 63, from: 24.5, top: 31.5 } as const;
export const COLONNADE = { wall: 69.6, columns: 70.25, floor: 37, capital: 47.2, roof: 48.2, back: 77.2 } as const;

/** The two boxes on the short axis: half their width, how deep and how high their platform is, and how far in the seats stand. */
export const BOX = { half: 5.25, deep: 4.1, floor: 4.1, seat: 2.3 } as const;
/** Is this bay of the arena wall behind the front of a box? */
export const boxAt = (bay: number): boolean => [GATE.emperor, GATE.giver].some((gate) => Math.abs(((bay - gate) % BAYS + BAYS * 1.5) % BAYS - BAYS / 2) <= 2);
/** The seats of a box, metres along its front: the first is the high one in the middle. */
export const boxSeats = (emperor: boolean): readonly number[] => emperor ? [0, -1.15, 1.15, -3.35, 3.35] : [0, -1.15, 1.15];

/** How far a row of a rank lies out and how high its seat is: the first row is 0. */
export function rowAt(rank: Rank, row: number): { readonly radius: number; readonly height: number; readonly depth: number } {
  const deep = (rank.radius[1] - rank.radius[0]) / rank.rows, high = (rank.height[1] - rank.height[0]) / rank.rows;
  return { radius: rank.radius[0] + deep * row, height: rank.height[0] + high * (row + 1), depth: deep };
}

/** A door to the seats: at the end of a cutting through the rows, whose near end `radius` is, or in a wall. */
export interface SeatDoor { readonly bay: number; readonly radius: number; readonly floor: number; readonly kind: "slope" | "wall"; readonly serves: Rank["id"] }
// The walls behind the doors run square to the outside, so towards the arena a door lies further round than the arch before it.
const doors = (places: readonly number[], radius: number, floor: number, kind: SeatDoor["kind"], serves: Rank["id"]): SeatDoor[] =>
  mirrored(places).map((bay) => ({ bay, radius, floor, kind, serves }));
export const SEAT_DOORS: readonly SeatDoor[] = [
  ...doors([7, 11, 19], 28.1, 4, "slope", "podium"),
  ...doors([4, 9, 13, 17], 35.075, 8, "slope", "first"),
  ...doors([0, 5, 10, 15, 20], WALKWAY.to, WALKWAY.floor, "wall", "first"),
  ...doors([3, 7, 11, 16], 57.984, 22, "slope", "second"),
  ...doors([0, 5, 9, 14, 20], HIGH_WALL.radius, HIGH_WALL.from, "wall", "second"),
  ...doors([2.5, 6.5, 9.5, 12.5, 15.5, 18.5], COLONNADE.wall, 34.8, "wall", "third"),
  ...doors([2.5, 6.5, 9.5, 12.5, 15.5, 18.5], COLONNADE.back, 42.5, "wall", "wood"),
];
/** A door in a slope lies at the end of a cutting through the rows: this many rows, this wide on each side of its middle. */
export const CUT_ROWS = 5, CUT_HALF = .85;
/** The cutting that crosses a row, by rank and bay: its first row and the floor in it. */
export function cuttingAt(rank: Rank, bay: number): { readonly row: number; readonly floor: number; readonly door: SeatDoor } | undefined {
  const door = SEAT_DOORS.find((d) => d.kind === "slope" && d.bay === bay && d.radius >= rank.radius[0] - .01 && d.radius < rank.radius[1] - .01);
  return door && { row: Math.round((door.radius - rank.radius[0]) / (rank.radius[1] - rank.radius[0]) * rank.rows), floor: door.floor, door };
}
/** The radius of the opening at the end of a door's cutting. */
export function cuttingEnd(door: SeatDoor): number {
  const rank = RANKS.find(({ radius: [from, to] }) => door.radius >= from - .01 && door.radius < to - .01)!;
  return door.radius + CUT_ROWS * rowAt(rank, 0).depth;
}
/** A cutting runs straight, square to the rows at its near end: the bay, as a broken number, that lies `x` metres beside its middle
 * at a radius. Bays themselves run askew to the rows between the axes. */
export function cuttingBay(door: SeatDoor, radius: number, x = 0): number {
  const depth = depthOf(door.radius), [u0, v0] = ovalPoint(door.bay, depth), { a, b } = axes(depth), nu = u0 / a ** 2, nv = v0 / b ** 2, l = Math.hypot(nu, nv);
  const beside = (bay: number): number => { const [u, v] = ovalPoint(bay, depthOf(radius)); return ((v - v0) * nu - (u - u0) * nv) / l; };
  let bay = door.bay;
  for (let i = 0; i < 4; i++) { const at = beside(bay), step = beside(bay + .05) - at; bay += (x - at) / step * .05; }
  return bay;
}
/** The stairs between the seats, by rank: they lead from the doors, so nobody climbs over the rows. */
export const AISLES: Readonly<Record<Rank["id"], readonly number[]>> = {
  podium: mirrored([7, 11, 19]), first: mirrored([0, 2, 4, 6, 9, 11, 13, 15, 17, 20]), second: mirrored([0, 3, 5, 7, 9, 11, 14, 16, 20]),
  third: mirrored([2.5, 6.5, 9.5, 12.5, 15.5, 18.5]), wood: mirrored([2.5, 6.5, 9.5, 12.5, 15.5, 18.5]),
};
/** The small doors of the staff in the arena wall: fourteen, one under each box and three in every quarter. */
export const ARENA_DOORS = mirrored([0, 2.6, 9.2, 15]);
/** The numbered arches people use for each rank, after the stairs behind them. */
export const ENTRY_BAYS: Readonly<Record<Rank["id"], readonly number[]>> = {
  podium: mirrored([1, 19]), first: mirrored([7, 11, 15]), second: mirrored([4, 8, 12, 16]),
  third: mirrored([2, 5, 9, 13, 17]), wood: mirrored([3, 6, 10, 14, 18]),
};

const STEPS = 960;
const angles = new Map<number, Float64Array>();
/** The angles of evenly spaced places round the oval `depth` metres inside the wall, a twelfth of a bay apart. */
function ringAngles(depth: number): Float64Array {
  const key = Math.round(depth * 100);
  let ring = angles.get(key);
  if (ring) return ring;
  const { a, b } = axes(depth), fine = STEPS * 4, along = new Float64Array(fine + 1);
  for (let i = 1; i <= fine; i++) {
    const p = (i - 1) / fine * TAU, q = i / fine * TAU;
    along[i] = along[i - 1]! + Math.hypot(a * (Math.cos(q) - Math.cos(p)), b * (Math.sin(q) - Math.sin(p)));
  }
  ring = new Float64Array(STEPS + 1);
  for (let i = 0, j = 0; i <= STEPS; i++) {
    const want = i / STEPS * along[fine]!;
    while (j < fine - 1 && along[j + 1]! < want) j++;
    const span = along[j + 1]! - along[j]! || 1;
    ring[i] = (j + Math.min(1, (want - along[j]!) / span)) / fine * TAU;
  }
  angles.set(key, ring);
  return ring;
}

/** The half axes of the oval `depth` metres inside the wall. */
export const axes = (depth: number): { a: number; b: number } => ({ a: HALF_A - depth * (HALF_A - ARENA_A) / DEPTH, b: HALF_B - depth });

/** Metres along the long axis (east) and the short one (south) of a place `bay` bays round and `depth` metres inside the wall. */
export function ovalPoint(bay: number, depth: number): readonly [number, number] {
  const { a, b } = axes(depth), ring = ringAngles(depth), s = ((bay / BAYS) % 1 + 1) % 1 * STEPS, i = Math.floor(s), t = ring[i]! + (ring[i + 1]! - ring[i]!) * (s - i);
  return [a * Math.cos(t), b * Math.sin(t)];
}
export const depthOf = (radius: number): number => HALF_B - radius;

/** Bay and depth of a place in metres: the inverse of ovalPoint, near enough to test who stands where. */
export function ovalDepth(u: number, v: number): number {
  let lo = -40, hi = DEPTH + 22;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2, { a, b } = axes(mid);
    if ((u / a) ** 2 + (v / b) ** 2 < 1) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The building on its ground: places in world units from bay, depth and height in metres. */
export interface ColosseumSite {
  readonly frame: LandmarkFrame;
  readonly y0: number;
  at(bay: number, depth: number, height: number): Point3;
  /** World units from metres along the axes. */
  put(u: number, v: number, height: number): Point3;
  /** A direction of the world along the axes: east, up, south. */
  along(x: number, y: number, z: number): readonly [number, number, number];
  /** How high the ground stands there over the arcade floor, in metres. */
  ground(bay: number, depth: number): number;
  /** Is there no other building and no street? */
  free(bay: number, depth: number): boolean;
  /** The level direction away from the arena there. */
  outward(bay: number, depth?: number): readonly [number, number];
}

/** Does one of these streets run over this point? */
function onStreet(ways: CityMap["ways"], x: number, z: number): boolean {
  return ways.some((way) => {
    const half = wayHalfWidth(way) + .2;
    return way.points.some(([ax, az], i) => {
      const [bx, bz] = way.points[i + 1] ?? [ax, az], dx = bx - ax, dz = bz - az;
      if (Math.min(ax, bx) - half > x || Math.max(ax, bx) + half < x || Math.min(az, bz) - half > z || Math.max(az, bz) + half < z) return false;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - dx * t, z - az - dz * t) < half;
    });
  });
}

export function colosseumSite(map: CityMap, b: MapBuilding): ColosseumSite {
  const frame = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  // The east end of the long axis and the south end of the short one, whichever way the outline was measured.
  const su = frame.u[0] < 0 ? -1 : 1, sv = frame.v[1] < 0 ? -1 : 1;
  const put = (u: number, v: number, height: number): Point3 => {
    const [x, z] = frame.at(su * u / CITY_UNIT, sv * v / CITY_UNIT);
    return [x, y0 + height / CITY_UNIT, z];
  };
  const reach = (HALF_A + 60) / CITY_UNIT, streets = map.ways.filter(({ points }) => [0, 1].every((k) => {
    const at = points.map((p) => p[k]!), middle = k ? frame.cz : frame.cx;
    return Math.min(...at) < middle + reach && Math.max(...at) > middle - reach;
  }));
  return {
    frame, y0, put,
    along: (x, y, z) => [su * (x * frame.u[0]! + z * frame.u[1]!), y, sv * (x * frame.v[0]! + z * frame.v[1]!)],
    at(bay, depth, height) { const [u, v] = ovalPoint(bay, depth); return put(u, v, height); },
    ground(bay, depth) {
      const [x, , z] = this.at(bay, depth, 0);
      return (map.groundOffset(x, z) - b.base) * CITY_UNIT;
    },
    free(bay, depth) {
      const [x, , z] = this.at(bay, depth, 0);
      return !onStreet(streets, x, z) && !map.buildingsNear(x, z, 1).some((other) => other !== b && pointInRing([x, z], other.rings[0] ?? []));
    },
    outward(bay, depth = 0) {
      const p = this.at(bay - .05, depth, 0), q = this.at(bay + .05, depth, 0), dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
      const n: [number, number] = [dz / l, -dx / l], at = this.at(bay, depth, 0);
      return n[0] * (at[0] - frame.cx) + n[1] * (at[2] - frame.cz) < 0 ? [-n[0], -n[1]] : n;
    },
  };
}
