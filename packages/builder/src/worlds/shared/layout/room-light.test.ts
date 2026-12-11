import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { floorPlan } from "./city-layout.ts";
import { footprintFloor } from "./footprint-floor.ts";
import { planFootprint } from "./footprint-plan.ts";
import type { PlanRoom } from "./interior-types.ts";
import { roomLight } from "./room-light.ts";

const person = (id: string): Person => ({ id, name: id, role: "Resident", story: "", goal: "", instructions: "", tools: [], teamIds: ["home"] });
function home() {
  const { frame, floors } = planFootprint<PlanRoom>({
    rings: [[[0, 0], [9, 0], [9, 16], [0, 16]]], door: [4.5, 0], base: 0, eave: 3, kind: "house", scale: .8, storeys: 1,
    floors: [floorPlan({ kind: "house", use: "home", members: [person("ana"), person("ben")] }, []).floors.flat()],
    spare: (floor, slot) => ({ type: "living", name: "Spare " + floor + "/" + slot, people: [] }),
  });
  const place = { id: "home", kind: "house", use: "home", unitSites: [], plan: { floors }, frame, x: 4.5, z: 8,
    shell: { width: 9, depth: 16, base: 0, height: 3, first: 0, end: 0 } };
  return { floor: footprintFloor(place, 0), rooms: floors[0] ?? [] };
}

test("a home floor carries its baked light, a corner at a time, and the light varies across it", () => {
  const { floor } = home(), shaded = floor.faces.filter((face) => face.shade);
  assert.ok(shaded.length > 500, "most of a home floor's faces are lit ahead of time");
  for (const face of shaded) assert.equal(face.shade?.length, face.points.length);
  const all = shaded.flatMap((face) => face.shade ?? []);
  assert.ok(Math.max(...all) - Math.min(...all) > .25, "light and shade, not one flat level");
});

test("daylight falls off away from the outer walls, the foot of a wall and the floor under furniture are darker", () => {
  const box = (x0: number, x1: number, z0: number, z1: number, top: number): number[][] =>
    [[x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1], [x0, 0, z0]];
  // A 6 by 6 room with its outer wall along x = 0 and a table from 3 to 4 across, .75 high.
  const light = roomLight([0, 6, 0, 6], [[[0, -10], [0, 10]]], [box(3, 4, 2, 3, .75)], 0, 1);
  assert.ok(light.floor(1, 4.5) > light.floor(5, 4.5), "brighter by the windows");
  assert.ok(light.floor(2.5, .05) < light.floor(2.5, 1.2), "darker at the foot of a wall");
  assert.ok(light.floor(3.5, 2.5) < light.floor(3.5, 4.5) - .2, "a contact shadow under the table");
  assert.ok(light.piece(3.5, .05, 2.5) < light.piece(3.5, .75, 2.5), "a piece darker toward its foot");
});
