// A home room has one place for each resident. Where its chairs and cushions are fewer, the others stand near them,
// clear of the furniture, of those who sit and of each other. Room metres, as in plan-furnish.ts.
import type { PlacedFixture } from "./city-solids.ts";
import { homeStand, type HomePlace } from "./home-place.ts";
import { fixtureFootprint, isFixtureName, type FixtureName } from "./interior-kit.ts";
import type { InteriorPlace, PlanRoom } from "./interior-types.ts";
import { standingSpots, type Block, type RoomWalk, type Spot } from "./plan-standing.ts";

// Half the floor a sitter's chair and knees take, and how far from a seat the standing ones gather.
const SEAT = .3, NEAR = .9;
const SHARED = new Set(["kitchen", "living"]);

/** How many live in the home that floor `index` belongs to: a flat of a block is its own floor, a house all of them. */
export function residentsAt(place: Pick<InteriorPlace, "use" | "unitSites" | "plan">, index: number): number {
  const floors = place.use === "apartments" && place.unitSites.length > 1 ? [place.plan.floors[index] ?? []] : place.plan.floors;
  return floors.flat().reduce((n, room) => n + (room.type === "bedroom" ? (room.sleepers ?? room.people).length : 0), 0);
}

/** The places a shared room `width` by `depth` still needs for `residents`, beside the seats it has. */
export function standingPlaces(room: PlanRoom, residents: number, places: readonly HomePlace[], width: number, depth: number,
  walk: RoomWalk, fixtures: readonly PlacedFixture[]): HomePlace[] {
  const seats = places.filter((p) => !p.use && !p.window), missing = residents - seats.length;
  if (!SHARED.has(room.type ?? "") || missing <= 0 || !seats.length) return [];
  const blocks: Block[] = [
    ...fixtures.filter((f) => isFixtureName(f.name))
      .map((f) => fixtureFootprint(f.name as FixtureName, [f.at[0] ?? 0, f.at[1] ?? 0, f.at[2] ?? 0], f.heading, f.scale)),
    ...places.map(({ at: [x, , z] }): Block => [x - SEAT, x + SEAT, z - SEAT, z + SEAT]),
  ];
  const mid: Spot = [seats.reduce((sum, p) => sum + p.at[0], 0) / seats.length, seats.reduce((sum, p) => sum + p.at[2], 0) / seats.length];
  const ideal = Array.from({ length: missing }, (_, k): Spot => [mid[0] + (k % 2 ? -1 : 1) * NEAR, mid[1] + NEAR]);
  const spots = standingSpots(ideal, width, -depth / 2, walk, blocks) ?? [];
  return spots.map(([x, z]) => homeStand(x, z, Math.atan2(mid[1] - z, mid[0] - x)));
}
