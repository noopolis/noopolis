import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { floorPlan } from "./city-layout.ts";
import { unlitFloorInWorld, floorInWorld } from "./city-floors.ts";
import { citySurfaceIndex } from "./city-surfaces.ts";
import { footprintFloor, footprintFloorInSteps } from "./footprint-floor.ts";
import { finishSteps } from "../../core/index.ts";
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
  return { place, floor: footprintFloor(place, 0), unlit: finishSteps(footprintFloorInSteps(place, 0, undefined, false)), rooms: floors[0] ?? [] };
}

test("a home floor carries its baked light, a corner at a time, and the light varies across it", () => {
  const { floor } = home(), shaded = floor.faces.filter((face) => face.shade);
  assert.ok(shaded.length > 500, "most of a home floor's faces are lit ahead of time");
  for (const face of shaded) assert.equal(face.shade?.length, face.points.length);
  const all = shaded.flatMap((face) => face.shade ?? []);
  assert.ok(Math.max(...all) - Math.min(...all) > .25, "light and shade, not one flat level");
});

test("a floor read only for where people stand skips the bake and stands them at the same heights", () => {
  const { floor, unlit } = home();
  assert.ok(!unlit.faces.some((face) => face.shade), "no light baked");
  assert.ok(unlit.faces.length < floor.faces.length - 100, `the floor is not cut into light cells (${unlit.faces.length} of ${floor.faces.length})`);
  const bounds = [-1, 10, -1, 17], lit = citySurfaceIndex(bounds, floor.faces), plain = citySurfaceIndex(bounds, unlit.faces);
  for (let x = .25; x < 9; x += .5) for (let z = .25; z < 16; z += .5)
    assert.equal(plain.sample(x, z), lit.sample(x, z), `the same floor at ${x}, ${z}`);
});

test("a floor's faces read for where they stand come into the world unlit, standing where the drawn floor does", () => {
  const { place } = home(), drawn = floorInWorld(place, 0).faces, plain = unlitFloorInWorld(place, 0).faces;
  assert.ok(!plain.some((face) => face.shade), "no light baked");
  const bounds = [-1, 10, -1, 17], lit = citySurfaceIndex(bounds, drawn), read = citySurfaceIndex(bounds, plain);
  for (let x = .25; x < 9; x += .5) for (let z = .25; z < 16; z += .5)
    assert.equal(read.sample(x, z), lit.sample(x, z), `the same floor at ${x}, ${z}`);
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
