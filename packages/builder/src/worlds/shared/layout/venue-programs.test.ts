import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import { furnishVenue } from "./venue-programs.ts";

// Every room a guest comes to sets out places for them, even in the smallest room it is given: a grid lot's room
// (6.6 m across, 5.4 m from the back wall to the strip kept clear by the door) and a narrow room on a real footprint.
const GUEST_ROOMS = ["bakery", "cafe", "bar", "lounge", "dining", "grocery", "grocery-aisles", "shop", "pharmacy", "clinic", "exam",
  "reading", "stacks", "community-hall", "activity", "gym", "studio", "cinema", "classroom"];

test("every guest room of a venue lays out places for its guests in a grid lot's room and in a narrow one", () => {
  const empty: string[] = [];
  for (const [w, depth] of [[6.6, 5.4], [4.5, 5]] as const) for (const type of GUEST_ROOMS) {
    const room = furnishVenue({ m: citySolids(), x: 0, w, back: -depth / 2, front: depth / 2, door: 0 }, { type, name: type, people: [] });
    if (!room?.guests.length) empty.push(w + " m " + type);
  }
  assert.deepEqual(empty, []);
});
