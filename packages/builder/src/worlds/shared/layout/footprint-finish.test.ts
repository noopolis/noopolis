import { strict as assert } from "node:assert";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import { boardedHall, chequerHall, plankSeams } from "./footprint-finish.ts";
import type { PlanRoom } from "./interior-types.ts";
import type { PlaceFrame } from "./place-frame.ts";

const finish = { floors: { living: "#bd9466", kitchen: "#d0cbc0" }, planks: "#8c6640" };
const room = (type: string, set?: string): PlanRoom => ({ type, name: type, people: [], ...(set && { set }) });
const draw = (r: PlanRoom): { faces: number; along: number; across: number } => {
  const m = citySolids();
  plankSeams(m, r, [0, 4, 0, 3], 1, .13, finish);
  const thin = (axis: number) => m.faces.filter((f) => {
    const values = f.points.map((p) => p[axis]!);
    return Math.max(...values) - Math.min(...values) < .03;
  }).length;
  return { faces: m.faces.length, along: thin(2), across: thin(0) };
};

test("a living room's floor is planked with staggered board ends, a kitchen's tiled with grout both ways", () => {
  const living = draw(room("living"));
  assert.ok(living.along >= 6 && living.across >= 10, "seams along the boards and their staggered ends: " + JSON.stringify(living));
  const kitchen = draw(room("kitchen")), diner = draw(room("living", "diner"));
  assert.ok(kitchen.along >= 8 && kitchen.across >= 11, "grout both ways: " + JSON.stringify(kitchen));
  assert.deepEqual(diner, kitchen, "a kitchen-diner is tiled as a kitchen");
  assert.equal(draw(room("office")).faces, 0);
});

test("hall and floor finishes return cleanly on non-positive scale instead of looping", () => {
  for (const scale of [0, -0.08]) {
    const frame: PlaceFrame = {
      x: 0, z: 0, yaw: 0, rings: [[[-10, -.7], [10, -.7], [10, .7], [-10, .7]]], levels: [0, 3],
      layout: { scale, room: [4, 4], rows: 2, hall: [-1, 1], hallRun: [-10, 10], stairX: 10 },
    };
    const m = citySolids();
    chequerHall(m, frame, ["#dfd4be", "#b87454"], .1);
    boardedHall(m, frame, .1, finish);
    plankSeams(m, room("living"), [0, 4, 0, 3], scale, .1, finish);
    plankSeams(m, room("kitchen"), [0, 4, 0, 3], scale, .1, finish);
    assert.equal(m.faces.length, 0);
  }
});
