// Where used plates and cups stand in an open home: before the seat of whoever ate at the table, on the sofa table, beside
// the sink once they are taken to the kitchen, and with no table near, on the floor by the seat. Looks only.
import type { Point3 } from "../../core/index.ts";
import type { PlacedFixture } from "./city-solids.ts";
import { FLOOR } from "./furniture.ts";
import { houseRoomSpot, memberRoom, type HouseRoutineSpot } from "./house-routines.ts";
import type { WalkFloor } from "./indoor-walk-types.ts";
import type { LocatedBuilding, LocatedSite } from "./live-anchor-types.ts";
import type { LeftDish } from "./mind-dishes.ts";
import { toHouseRoomType } from "./mind-home-spots.ts";
import { headingToWorld, toPlan, toWorld } from "./place-frame.ts";

export interface DishSpot { what: LeftDish["what"]; at: Point3; heading: number; scale: number }

/** A seat and the room round it: the height of the floor its furniture stands on, its door with the way in and the hand that has more wall, whether a point lies in it, and the nearest point `edge` inside its walls. */
export interface HomeSeat extends HouseRoutineSpot {
  ground: number;
  door: { at: Point3; heading: number; side: number };
  holds(at: readonly number[]): boolean;
  within(at: Point3, edge: number): Point3;
}

/** The seat `personId` has in a room, or the first of the household's for a guest. */
export function seatIn(site: LocatedSite | undefined, personId: string, room: string, readFloor: (building: LocatedBuilding, floor: number) => WalkFloor): HomeSeat | undefined {
  const type = toHouseRoomType(room), first = site?.members[0]?.id;
  if (!site || !type || !first) return undefined;
  const who = site.members.some((m) => m.id === personId) ? personId : first, spot = houseRoomSpot(site, who, type, readFloor), place = spot && memberRoom(site, who, type, readFloor);
  if (!place) return undefined;
  const { frame } = place.floor, { door, bounds: [left, right, near, far] } = place.passage;
  const plan = (at: readonly number[]): readonly number[] => frame ? toPlan(frame, at) : at, clamp = (v: number, a: number, b: number): number => Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
  // Doors open through the front or back wall of a room, the longer part of it to one hand.
  const inward = (near + far) / 2 > door[2] ? 1 : -1, way = inward * Math.PI / 2, side = ((left + right) / 2 > door[0] ? -1 : 1) * inward;
  return { ...spot, ground: place.floor.base + FLOOR * place.floor.sy, door: { at: frame ? toWorld(frame, door) : door, heading: frame ? headingToWorld(frame, way) : way, side },
    holds: (at) => { const [x = 0, , z = 0] = plan(at); return x >= Math.min(left, right) && x <= Math.max(left, right) && z >= Math.min(near, far) && z <= Math.max(near, far); },
    within: (at, edge) => {
      const [x = 0, y = 0, z = 0] = plan(at), moved: Point3 = [clamp(x, Math.min(left, right) + edge, Math.max(left, right) - edge), y, clamp(z, Math.min(near, far) + edge, Math.max(near, far) - edge)];
      return frame ? toWorld(frame, moved) : moved;
    } };
}

// The look's own size in the units of a place, a metre in that size, how far before the seat the plate of a meal stands
// (rest-poses.ts), and the heights of the tops in the kit's metres.
const LOOK = 1.2, METRE = .6, REACH = .33, TOP = { "dining-table": .76, "coffee-table": .45, "sink-60": .9 } as const;
const STACK = .012;
// The plate is made wide for the plain bodies; beside the finished tableware of a flat it takes that size.
const FINE = .63;

/** Places every dish of a home. `seatOf` finds the seat of a person in a room; `fixtures` is the furniture of the open floor.
 * A `laid` dining table already shows a plate and a cup at each place, full or empty. */
export function dishSpots(dishes: readonly LeftDish[], seatOf: (personId: string, room: string) => HomeSeat | undefined,
  fixtures: readonly PlacedFixture[], laid = false): DishSpot[] {
  const counts = new Map<string, number>(), next = (key: string): number => { const n = counts.get(key) ?? 0; counts.set(key, n + 1); return n; };
  return dishes.flatMap(({ what, of, room, sink }) => {
    const seat = seatOf(of, room);
    if (!seat) return [];
    const scale = seat.scale * LOOK, metre = scale * METRE, away = (f: PlacedFixture): number => Math.hypot(f.at[0]! - seat.at[0], f.at[2]! - seat.at[2]);
    const nearest = (name: keyof typeof TOP): PlacedFixture | undefined =>
      fixtures.filter((f) => f.name === name && Math.abs(f.at[1]! - seat.floorY) < metre && away(f) < 5 * metre).sort((a, b) => away(a) - away(b))[0];
    const put = (from: readonly number[], y: number, heading: number, ahead: number, right: number): DishSpot[] => {
      const c = Math.cos(heading), s = Math.sin(heading);
      return [{ what, heading, scale: laid && what === "plate" ? scale * FINE : scale, at: [from[0]! + c * ahead - s * right, y, from[2]! + s * ahead + c * right] }];
    };
    const over = (f: PlacedFixture, name: keyof typeof TOP): number => f.at[1]! + TOP[name] * f.scale[1]!;
    const kitchen = toHouseRoomType(room) === "kitchen", basin = kitchen ? nearest("sink-60") : undefined, table = kitchen ? nearest("dining-table") : undefined;
    if (basin && (sink || !table)) {
      // Plates in a pile on the worktop beside the basin, on the side away from the cooker, and the cups in a row behind.
      const along = (f: PlacedFixture): number => -(f.at[0]! - basin.at[0]!) * Math.sin(basin.heading) + (f.at[2]! - basin.at[2]!) * Math.cos(basin.heading);
      const cooker = fixtures.find((f) => f.name === "cooker-60" && Math.abs(along(f)) < basin.scale[0]! * 1.1 && away(f) < 6 * metre), side = cooker && along(cooker) > 0 ? -1 : 1;
      const key = basin.at.join() + what, n = next(key), width = basin.scale[0]!;
      return what === "plate" ? put(basin.at, over(basin, "sink-60") + n * STACK * scale, basin.heading, .02 * metre, side * .5 * width)
        : put(basin.at, over(basin, "sink-60"), basin.heading, -.16 * metre, side * (.36 + .1 * n) * width);
    }
    const n = next(of + "/" + room + "/" + what);
    if (table && seat.rest?.kind === "table")
      return laid ? [] : what === "plate" ? put(seat.at, over(table, "dining-table") + n * STACK * scale, seat.heading, REACH * scale, .02 * scale)
        : put(seat.at, over(table, "dining-table"), seat.heading, (REACH + .1) * scale, (.17 + .06 * n) * scale);
    const low = kitchen ? undefined : nearest("coffee-table");
    if (low) {
      const k = next(low.at.join()), from = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .22;
      return put(low.at, over(low, "coffee-table"), low.heading, 0, Math.max(-.42, Math.min(.42, from)) * low.scale[0]!);
    }
    return put(seat.at, seat.ground, seat.heading, .12 * scale, (what === "plate" ? .42 : .3) * scale);
  });
}
