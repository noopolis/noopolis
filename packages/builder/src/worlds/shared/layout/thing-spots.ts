// Where the things that lie about in an open home are drawn: on the furniture the world names, by the door or on the clear floor. Looks only.
import type { Point3 } from "../../core/index.ts";
import type { PlacedFixture } from "./city-solids.ts";
import type { HomeSeat } from "./dish-spots.ts";
import { fixturePoint, fixtureSheet, isFixtureName } from "./interior-kit.ts";
import type { LooseThing } from "./mind-things.ts";

/** What there is a finished model for; anything else that lies about stays unseen. */
export type ThingModel = "laptop" | "phone" | "book" | "bag" | "packet" | "meal" | "cup";
export interface ThingSpot { what: ThingModel; at: Point3; heading: number; scale: number }

const MODELS: readonly (readonly [ThingModel, RegExp])[] = [
  ["meal", /^(?:plate|bowl|serving) of\b/i], ["cup", /^(?:cup|mug|glass) of\b|^(?:cup|mug)$/i], ["laptop", /\blaptop\b/i],
  ["phone", /^(?:mobile |cell ?)?phone$/i], ["bag", /\b(?:tote|handbag|(?:shopping|shoulder) bag)\b/i],
  ["book", /\b(?:book|novel|paperback|notebook)\b/i], ["packet", /\b(?:pencils?|crayons?|packet|pack)\b/i],
];
export const thingModel = (item: string): ThingModel | undefined => MODELS.find(([, words]) => words.test(item))?.[0];

// What the world calls a surface: the room it is in, the furniture that stands for it, and the kit's height of each.
const TOPS: Readonly<Record<string, number>> = { "dining-table": .76, "cafe-table": .75, desk: .75, "coffee-table": .45, "sofa-seat": .44, fridge: 1.86 };
const TABLES = ["dining-table", "cafe-table"], DESKS = ["desk", "coffee-table", ...TABLES];
const SURFACES: Readonly<Record<string, { room: string; on: readonly string[] }>> = {
  table: { room: "kitchen", on: TABLES }, fridge: { room: "kitchen", on: ["fridge"] },
  desk: { room: "living room", on: DESKS }, "sewing table": { room: "living room", on: DESKS },
  sofa: { room: "living room", on: ["sofa-seat"] }, // The cover moves with whoever sleeps, so a thing on the bed lies on the floor next to it.
  bed: { room: "bedroom", on: [] },
};
// Places along the middle of a top, in parts of its width, and how wide the kit's tops are.
const ALONG = [0, .33, -.33] as const, WIDTH: Readonly<Record<string, number>> = { "sofa-seat": .5, fridge: .5, "cafe-table": .64, "coffee-table": .9, desk: 1.6 }, TABLE = 1.4;
// Steps over the floor from a seat or a door, in metres ahead and to the side, the nearest first.
const STEPS = [.1, .5, .9, 1.3].flatMap((ahead) => [.65, -.65, 1, -1, 1.35, -1.35].map((side) => [ahead, side] as const)).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
// The look's own size in the units of a place, and a metre in that size (as the dishes in dish-spots.ts).
const LOOK = 1.2, METRE = .6;

/** Whether a point of the floor is clear of a piece of furniture by `gap`. */
function clearOf(f: PlacedFixture, at: Point3, gap: number): boolean {
  const [width = 0, , depth = 0] = isFixtureName(f.name) ? fixtureSheet(f.name).size : [.5, 0, .5], turn = f.heading - Math.PI / 2;
  const x = at[0] - f.at[0]!, z = at[2] - f.at[2]!, c = Math.cos(turn), s = Math.sin(turn);
  return Math.abs(x * c + z * s) > width / 2 * f.scale[0]! + gap || Math.abs(z * c - x * s) > depth / 2 * (f.scale[2] ?? f.scale[0]!) + gap;
}

/** Places the things of a home. `seatOf` finds a seat in a room with the room round it; `fixtures` is the furniture of the open floor. */
export function thingSpots(things: readonly LooseThing[], seatOf: (room: string) => HomeSeat | undefined, fixtures: readonly PlacedFixture[]): ThingSpot[] {
  const counts = new Map<string, number>(), floor: Point3[] = [];
  return things.flatMap(({ item, spot }) => {
    const what = thingModel(item), surface = spot === undefined ? undefined : SURFACES[spot], door = spot === "doorway";
    const seat = what && seatOf(surface?.room ?? (door ? "living room" : spot ?? "living room"));
    if (!what || !seat) return [];
    const scale = seat.scale * LOOK, metre = scale * METRE, away = (f: PlacedFixture): number => Math.hypot(f.at[0]! - seat.at[0], f.at[2]! - seat.at[2]);
    const level = fixtures.filter((f) => Math.abs(f.at[1]! - seat.floorY) < metre && seat.holds(f.at)).sort((a, b) => away(a) - away(b));
    for (const name of surface?.on ?? []) {
      // The cushion farthest from the sitter, and the nearest of any other furniture.
      const top = name === "sofa-seat" ? level.findLast((f) => f.name === name) : level.find((f) => f.name === name);
      const key = top?.at.join() ?? "", n = counts.get(key) ?? 0, along = ALONG[n];
      if (!top || along === undefined) continue;
      counts.set(key, n + 1);
      const at = fixturePoint([top.at[0]!, top.at[1]!, top.at[2]!], top.heading, [along * (WIDTH[name] ?? TABLE), TOPS[name]!, 0], top.scale);
      return [{ what, scale, heading: top.heading + Math.PI, at }];
    }
    // By the door along the wall, or on the clear floor nearest to the seat.
    const from = door ? seat.door : seat, c = Math.cos(from.heading), s = Math.sin(from.heading), first = door ? seat.door.side : 1;
    for (const [far, aside] of STEPS) {
      const ahead = (far + .15) * metre, right = aside * first * metre, at = seat.within([from.at[0] + c * ahead - s * right, seat.ground, from.at[2] + s * ahead + c * right], .2 * metre);
      if (level.some((f) => !clearOf(f, at, .15 * metre)) || floor.some((other) => Math.hypot(at[0] - other[0], at[2] - other[2]) < .32 * metre)) continue;
      floor.push(at);
      return [{ what, scale, heading: from.heading, at }];
    }
    return [];
  });
}
