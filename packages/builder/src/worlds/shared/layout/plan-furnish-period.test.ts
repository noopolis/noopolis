import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import type { PlanRoom } from "./interior-types.ts";
import { furnishPeriod, isPeriodRoom } from "./plan-furnish-period.ts";

const FRONT = 1.5;
const rooms: PlanRoom[] = [
  { type: "living", name: "Front room", people: [], set: "front" }, { type: "living", name: "Front room", people: [], set: "front-piano" },
  { type: "living", name: "Back room", people: [], set: "dining" }, { type: "kitchen", name: "Back room", people: [], set: "diner" },
  { type: "kitchen", name: "Kitchen", people: [], set: "souterrain" }, { type: "kitchen", name: "Kitchen", people: [], set: "galley" },
  { type: "living", name: "Study", people: [], set: "study" }, { type: "attic", name: "Attic", people: [] },
  { type: "attic", name: "Attic", people: [], set: "attic-studio" },
];
const closets: PlanRoom[] = [{ type: "wc", name: "WC", people: [], closet: true }, { type: "bath", name: "Shower room", people: [], closet: true }];

// Every piece stands inside the room, clear of the walls, the door's walk and every other piece; every face lies
// inside the room.
function check(room: PlanRoom, w: number, d: number, door: number, closet: boolean, residents = 0): number {
  const m = citySolids(), back = -d / 2, front = closet ? d / 2 - .15 : d / 2 - FRONT, what = room.name + " " + room.set + " " + w + "x" + d;
  const { blocks } = furnishPeriod({ m, w, d, back, front, walk: { door: [door, d / 2], apron: .9 }, residents }, room, undefined);
  for (const face of m.faces) for (const [x, , z] of face.points)
    assert.ok(Math.abs(x!) <= w / 2 + 1e-6 && Math.abs(z!) <= d / 2 + 1e-6, what + ": a face at " + x!.toFixed(2) + ", " + z!.toFixed(2));
  blocks.forEach(([l, r, n, f], i) => {
    assert.ok(l >= -w / 2 && r <= w / 2 && n >= back && f <= d / 2, what + ": piece " + i + " inside");
    // Only a piece against an end wall away from the door reaches into the strip kept clear by the door side.
    if (f > front + 1e-6) assert.ok(Math.min(Math.abs(l - door), Math.abs(r - door)) > 1.3 && (l < -w / 2 + 1.2 || r > w / 2 - 1.2), what + ": piece " + i + " keeps the walk clear");
    for (const [j, [l2, r2, n2, f2]] of blocks.entries())
      if (j > i) assert.ok(r <= l2 || r2 <= l || f <= n2 || f2 <= n, what + ": pieces " + i + " and " + j + " overlap");
  });
  return blocks.length;
}

test("each period room's furniture stands inside it, clear of the walls, the door's walk and itself, at any size", () => {
  for (const room of rooms) {
    assert.ok(isPeriodRoom(room));
    let pieces = 0;
    for (const w of [2.6, 3.4, 4.2, 5.4, 6.6, 8]) for (const d of [3, 3.4, 4.2, 5.2]) for (const door of [-w / 2 + .8, 0, w / 2 - .8])
      pieces += check(room, w, d, door, false) + check(room, w, d, door, false, 3);
    assert.ok(pieces > 0, room.set + " furnishes something");
  }
});

test("a WC closet holds its pan and little hand basin, a shower room its tray, pan and basin", () => {
  const sizes = (room: PlanRoom): (readonly [number, number])[] => room.type === "wc" ? [[1.05, 1.55], [1.3, 1.8]] : [[1.75, 1.95], [2.2, 2.4]];
  for (const room of closets) for (const [w, d] of sizes(room)) {
    const pieces = check(room, w, d, 0, true);
    assert.equal(pieces, room.type === "wc" ? 2 : 3, room.name + " " + w + "x" + d);
  }
});

test("a front room has its hearth on the party wall, a back room as kitchen-diner its counter and a table", () => {
  const m = citySolids(), area = { m, w: 5.4, d: 3.6, back: -1.8, front: .3, walk: { door: [1.9, 1.8] as [number, number], apron: .9 } };
  const front = furnishPeriod(area, rooms[0]!, undefined).blocks;
  assert.ok(front.some(([l, r, n]) => l < 0 && r > 0 && n < -1.7), "the mantel stands on the back wall's middle");
  const diner = furnishPeriod({ ...area, m: citySolids() }, rooms[3]!, undefined).blocks;
  assert.ok(diner.length >= 3, "fridge, counter and table");
});
