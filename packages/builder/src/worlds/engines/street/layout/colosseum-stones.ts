// Where the stones stand that near eyes see as they were carved: the columns of the top colonnade, the doors to the seats
// with their cuttings, and what stands at the foot of each balustrade. Each place is a point, the way its front looks and
// how it differs from its fellows.
import { boxCapitals } from "./colosseum-box.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { straightBefore } from "./colosseum-place.ts";
import { BAYS, COLONNADE, cuttingBay, cuttingEnd, depthOf, rowAt, RANKS, SEAT_DOORS, type ColosseumSite, type Rank, type SeatDoor } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

/** The height of a capital, and the thickness of a shaft under it: those found are 0.9 to 1.5 m high. */
export const CAPITAL = 1.2, SHAFT = .48;
export const ENDS = ["griffin", "dolphin", "scroll"] as const;
export type StoneName = "capital" | (typeof ENDS)[number] | "granite" | "cipollino" | "cutting-first" | "cutting-second" | "gate" | "gate-shut" | "panel";
export interface StonePlace {
  readonly name: StoneName;
  /** The foot of the stone in world units, and the level direction its front looks. */
  readonly at: Point3; readonly front: readonly [number, number];
  /** Times its own size, and how much deeper than its model it reaches back. */
  readonly size: number; readonly deep: number;
  /** Metres up for each metre back: it leans with the slope of the seats. */
  readonly lean?: number;
  /** 0 to 1: which stone it is cut from, and how its veins lie. */
  readonly seed: number;
}

/** The doors at the end of a cutting: they have balustrades, for people could fall there. */
export const CUTTINGS: readonly SeatDoor[] = SEAT_DOORS.filter((door) => door.kind === "slope");
const rankOf = (door: SeatDoor): Rank => RANKS.find(({ radius: [from, to] }) => door.radius >= from - .01 && door.radius < to - .01)!;
/** The slope of the seats beside a cutting: its rise, and how high the first seat lies over the floor of the door. */
export function slopeBeside(door: SeatDoor): { readonly rise: number; readonly first: number; readonly deep: number } {
  const rank = rankOf(door), rise = (rank.height[1] - rank.height[0]) / (rank.radius[1] - rank.radius[0]);
  return { rise, first: rowAt(rank, 0).height + (door.radius - rank.radius[0]) * rise - door.floor, deep: cuttingEnd(door) - door.radius };
}

/** How wide the wall beside a cutting is; and the beast or scroll at its foot: how far beside the middle, and times its own
 * size. A seat is 76 cm deep: it stands free on it, before the next step and the post, at most 90 cm high. */
export const PARAPET = { inner: .85, outer: 1.07, high: .815 } as const, FOOT = { beside: 1.02, size: .74 } as const;

/** Half the width of a door in a wall with its frame. */
export const GATE_REACH = .87;
/** The fields of tendrils in the balustrades: how long and high one is, how high over the slope they begin and how far under the face
 * of the slab, how far back from the front the first begins; and over the door, down from the top of its slab. */
const FIELD = { long: 1.3, size: .97, foot: .185, sunk: .049, begin: .97, over: { size: 1.3, under: .853, out: .021 } } as const;
/** The rows bend and a balustrade is straight: so much less deep is a cutting than its middle line, or the row behind would show. */
const BEND = .09;

const seedOf = (n: number): number => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

export function stonePlaces(site: ColosseumSite): readonly StonePlace[] {
  const out: StonePlace[] = [], M = CITY_UNIT;
  const inward = (bay: number, radius: number): readonly [number, number] => { const [x, z] = site.outward(bay, depthOf(radius)); return [-x, -z]; };
  for (let bay = 0; bay < BAYS; bay++) {
    const front = inward(bay, COLONNADE.columns), depth = depthOf(COLONNADE.columns), seed = seedOf(bay);
    out.push({ name: seed < .62 ? "granite" : "cipollino", at: site.at(bay, depth, COLONNADE.floor), front, size: 1, deep: 1, seed }, { name: "capital", at: site.at(bay, depth, COLONNADE.capital - CAPITAL), front, size: CAPITAL / 1.1, deep: 1, seed });
  }
  SEAT_DOORS.forEach((door, i) => {
    const at = site.at(door.bay, depthOf(door.radius), door.floor), seed = seedOf(i + 100);
    if (door.kind === "wall") {
      const front = inward(door.bay, door.radius), before = straightBefore(site, door.bay, door.radius, GATE_REACH) / M;
      out.push({ name: door.radius === COLONNADE.back ? "gate-shut" : "gate", at: [at[0] + front[0] * before, at[1], at[2] + front[1] * before], front, size: 1, deep: 1, seed });
      return;
    }
    const { deep, first, rise } = slopeBeside(door), end = site.at(cuttingBay(door, cuttingEnd(door)), depthOf(cuttingEnd(door)), door.floor), long = Math.hypot(end[0] - at[0], end[2] - at[2]), front = [(at[0] - end[0]) / long, (at[2] - end[2]) / long] as const;
    out.push({ name: rankOf(door).id === "second" ? "cutting-second" : "cutting-first", at, front, size: 1, deep: (long * M - BEND) / deep, seed });
    const end_ = ENDS[CUTTINGS.indexOf(door) % ENDS.length]!, rank = rankOf(door), middle_ = depthOf(door.radius + rowAt(rank, 0).depth / 2);
    // A row is straight within its bay, a hand before the ring the door is on, and seldom square to the cutting: a beast stands
    // in the middle of the row, at one distance from the cutting's own middle line.
    const [a, b] = [-.5, .5].map((half) => site.at(door.bay + half, middle_, door.floor + first)) as [Point3, Point3], [ax, az] = [a[0] - at[0], a[2] - at[2]], along = [b[0] - a[0], b[2] - a[2]] as const;
    for (const side of [-1, 1]) {
      const x = side * FOOT.beside / M, k = (x - ax * front[1] + az * front[0]) / (along[0] * front[1] - along[1] * front[0]);
      out.push({ name: end_, at: [a[0] + along[0] * k, a[1], a[2] + along[1] * k], front, size: FOOT.size, deep: 1, seed: seedOf(i * 2 + side + 300) });
    }
    // Tendrils on both faces of the two balustrades, and over the door.
    const stretch = (long * M - BEND) / deep, own = (x: number, y: number, z: number): Point3 => [at[0] + (front[1] * x + front[0] * z) / M, at[1] + y / M, at[2] + (front[1] * z - front[0] * x) / M];
    const rest = (deep * stretch - FIELD.begin - 2 * FIELD.long * FIELD.size) / 3, middle = (PARAPET.inner + PARAPET.outer) / 2 - .01, half = (PARAPET.outer - PARAPET.inner) / 2 + .01 - FIELD.sunk;
    for (const side of [-1, 1]) for (const face of [-1, 1]) for (const k of [0, 1]) {
      const z = -(FIELD.begin + rest + k * (FIELD.long * FIELD.size + rest) + FIELD.long * FIELD.size / 2);
      out.push({ name: "panel", at: own(side * middle + face * half, first - z / stretch * rise + FIELD.foot, z), front: [face * front[0], face * front[1]], size: FIELD.size, deep: 1, lean: face * rise / stretch, seed: seed * .5 + .1 * k });
    }
    out.push({ name: "panel", at: own(0, first + rise * deep + PARAPET.high - FIELD.over.under, -deep * stretch + FIELD.over.out), front: [-front[1], front[0]], size: FIELD.over.size, deep: 1, seed: seed * .5 });
  });
  for (const { at, front } of boxCapitals(site)) out.push({ name: "capital", at, front, size: .4, deep: 1, seed: .4 });
  return out;
}
