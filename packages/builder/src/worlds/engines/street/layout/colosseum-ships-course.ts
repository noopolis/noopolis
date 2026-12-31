// The courses of the two fleets: where each ship is, which way it points and how it lies at a second of the show. One half
// of the arena is written down; the other is the same turned half round and, in the fight, some seconds later. Metres along
// the axes of the arena: u east, v south; a heading of 0 looks east and grows towards the south.
import { HULL, SHOW } from "./colosseum-ships-plan.ts";

export interface ShipAt {
  readonly u: number; readonly v: number; readonly heading: number;
  /** Metres a second ahead; astern below zero. */
  readonly speed: number;
  /** Rolled to its right (radians) and sunk under its own waterline (metres). */
  readonly list: number; readonly sunk: number;
}
export type Role = "rams" | "struck" | "boards" | "boarded";
export interface Ship {
  readonly id: number;
  /** 0 the western fleet, 1 the eastern. */
  readonly fleet: 0 | 1;
  readonly role: Role;
  /** The ship it fights. */
  readonly foe: number;
  /** When it leaves its dock, and seconds its fight starts after the signal. */
  readonly enters: number; readonly late: number;
}

type Key = readonly [t: number, u: number, v: number, heading: number];
const EVERY = 6.6, LATE = 20, OUT = 52, PI = Math.PI;
/** From the dock into the line, for a ship of the western fleet that goes to the north side; then the fight. */
const OUTER: readonly Key[] = [[0, -OUT, 0, 0], [6, -38, 0, 0], [10, -31, -4.2, -.75], [14, -24.5, -10.2, -.5], [17, -22, -11.6, 0]];
const INNER: readonly Key[] = [[0, -OUT, 0, 0], [6, -38, 0, 0], [11, -28, -3.1, -.3], [15, -21, -4, 0]];
/** Seconds after the signal: when the ram strikes, and when the two that lie side by side are bound together. */
export const STRIKE = 18, BOUND = 24;
const REACH = HULL.long / 2 + HULL.ram;
const FIGHT: Readonly<Record<Role, readonly Key[]>> = {
  rams: [[0, -21, -4, 0], [6, -13, -4.8, 0], [12, -10.5, -5, 0], [STRIKE, 13 - HULL.wide / 2 - REACH + .25, -5, 0], [20, 5.5, -5, 0], [23, 5.4, -5, 0], [31, -5, -5, 0], [36, -6, -5, 0], [66, -6, -5, 0], [76, -21, -4, 0]],
  boards: [[0, -22, -11.6, 0], [8, -14, -12.6, 0], [18, -2, -13, 0], [BOUND, 0, -13, 0], [66, 0, -13, 0], [80, -22, -11.6, 0]],
  // These two are the eastern ships of this half.
  struck: [[0, 21, -4, PI], [6, 16, -4.6, PI - .2], [13, 13, -6, PI / 2], [STRIKE, 13, -6, PI / 2], [20, 13.6, -6, PI / 2 + .05], [68, 13.6, -6, PI / 2 + .05], [78, 21, -4, PI]],
  boarded: [[0, 22, -11.6, PI], [6, 13, -14.8, PI + .12], [12, 4.5, -16, PI], [BOUND - 2, 1, -16.1, PI], [68, 1, -16.1, PI], [73, 4, -16.3, PI], [82, 22, -11.6, PI]],
};
/** Seconds from the signal until every ship is back in its line. */
const SIGNAL_LONG = 82;

/** Ship 0 to 3 is the western fleet from north to south, 4 to 7 the eastern from north to south. */
export const SHIPS: readonly Ship[] = ([["boards", 4, 0], ["rams", 5, 2], ["struck", 6, 3], ["boarded", 7, 1], ["boarded", 0, 1], ["struck", 1, 3], ["rams", 2, 2], ["boards", 3, 0]] as const)
  .map(([role, foe, turn], id): Ship => ({ id, fleet: id < 4 ? 0 : 1, role, foe, enters: SHOW.enter + turn * EVERY, late: id === 2 || id === 3 || id > 5 ? LATE : 0 }));
/** The seconds of the show at which the two rams strike. */
export const STRIKES: readonly number[] = [SHOW.fight + STRIKE, SHOW.fight + STRIKE + LATE];

/** Ways in go out again backwards: a galley backs water into its dock. The last one in is the first one out. */
const lastIn = SHOW.enter + 3 * EVERY;
function keysOf(ship: Ship): readonly Key[] {
  const inner = ship.role === "rams" || ship.role === "struck", west: readonly Key[] = inner ? INNER : OUTER;
  // The way in is written for a western ship on the north side: turn the others into place.
  const north = ship.id % 4 < 2, way = west.map(([t, u, v, h]): Key => ship.fleet ? [t, -u, north ? v : -v, PI - (north ? h : -h)] : [t, u, north ? v : -v, north ? h : -h]);
  const half = FIGHT[ship.role].map(([t, u, v, h]): Key => (ship.late ? [t, -u, -v, h + PI] : [t, u, v, h]));
  const turned = half.map(([t, u, v, h]): Key => [t, u, v, near(h, way.at(-1)![3])]);
  const fight = turned.map(([t, u, v, h]): Key => [SHOW.fight + (t > 60 ? t : t + ship.late), u, v, h]);
  const out = SHOW.fight + SIGNAL_LONG + (lastIn - ship.enters) + .5, long = way.at(-1)![0];
  return [...way.map(([t, u, v, h]): Key => [ship.enters + t, u, v, h]), ...fight, ...[...way].reverse().map(([t, u, v, h]): Key => [out + (long - t) * .9, u, v, h])];
}
const near = (h: number, to: number): number => h + 2 * PI * Math.round((to - h) / (2 * PI));

const keys = SHIPS.map(keysOf);
/** When the last ship is back in its dock. */
export const HOME = Math.max(...keys.map((k) => k.at(-1)![0]));

/** A smooth way through the keys that never swings past one: the slope is none where the way turns back. */
function through(list: readonly Key[], k: 1 | 2 | 3, i: number, x: number, long: number): readonly [value: number, rate: number] {
  const slope = (n: number): number => {
    const a = list[n - 1], b = list[n]!, c = list[n + 1];
    if (!a || !c) return 0;
    const d0 = (b[k] - a[k]) / Math.max(.01, b[0] - a[0]), d1 = (c[k] - b[k]) / Math.max(.01, c[0] - b[0]);
    return d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1);
  };
  const a = list[i]![k], b = list[i + 1]![k], m0 = slope(i) * long, m1 = slope(i + 1) * long, x2 = x * x, x3 = x2 * x;
  return [a * (2 * x3 - 3 * x2 + 1) + m0 * (x3 - 2 * x2 + x) + b * (3 * x2 - 2 * x3) + m1 * (x3 - x2), (a * (6 * x2 - 6 * x) + m0 * (3 * x2 - 4 * x + 1) + b * (6 * x - 6 * x2) + m1 * (3 * x2 - 2 * x)) / long];
}

/** Where a ship is at this second of the show, or undefined while it lies in its dock. */
export function shipAt(ship: Ship, t: number): ShipAt | undefined {
  const list = keys[ship.id]!;
  if (t < list[0]![0] || t >= list.at(-1)![0]) return undefined;
  let i = 0;
  while (list[i + 1]![0] <= t) i++;
  const long = Math.max(.01, list[i + 1]![0] - list[i]![0]), x = (t - list[i]![0]) / long;
  const [u, du] = through(list, 1, i, x, long), [v, dv] = through(list, 2, i, x, long), [heading] = through(list, 3, i, x, long);
  return { u, v, heading, speed: du * Math.cos(heading) + dv * Math.sin(heading), ...lying(ship, t) };
}

/** A struck ship rolls away from the ram, comes back, fills and settles on the floor of the basin on its hurt side. */
function lying(ship: Ship, t: number): { list: number; sunk: number } {
  const own = ship.role === "struck", hit = SHOW.fight + ship.late + STRIKE, since = t - hit;
  if (since < 0 || (!own && ship.role !== "rams")) return { list: 0, sunk: 0 };
  const swing = Math.exp(-since * .5) * Math.sin(since * 1.9);
  if (!own) return { list: swing * .05, sunk: 0 };
  // The ram comes from its right when it lies across the way of the other.
  const filled = 1 - Math.exp(-Math.max(0, since - 1.5) * .16);
  return { list: -swing * .2 + filled * .3, sunk: filled * .62 };
}

/** Metres a ship has rowed since it left its dock, astern counted back: the strokes of its oars follow it. */
export function rowed(ship: Ship, t: number): number {
  const table = tables[ship.id] ??= [], begin = keys[ship.id]![0]![0], at = Math.max(0, t - begin) / STEP, i = Math.floor(at);
  while (table.length < i + 2) {
    const n = table.length;
    table.push(n ? table[n - 1]! + (shipAt(ship, begin + (n - .5) * STEP)?.speed ?? 0) * STEP : 0);
  }
  return table[i]! + (table[i + 1]! - table[i]!) * (at - i);
}
const STEP = .1, tables: number[][] = [];
