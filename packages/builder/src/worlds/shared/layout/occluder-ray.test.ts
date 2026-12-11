import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "./scene-camera.ts";
import { floorFocusHull, ghostReach, prismHullOnce, prismOccludesFloor, prismScreenHull, rayOccludesPrism } from "./occluder-ray.ts";

function southCamera(tilt = 0.5): AxisView {
  return {
    right: [1, 0, 0],
    down: [0, -Math.cos(tilt), Math.sin(tilt)],
    front: [0, Math.sin(tilt), Math.cos(tilt)],
    scale: 20,
    ox: 400,
    oy: 300,
    w: 800,
    h: 600,
  };
}

const boxRing = (cx: number, cz: number, hw: number, hd: number): [number, number][] => [
  [cx - hw, cz - hd],
  [cx + hw, cz - hd],
  [cx + hw, cz + hd],
  [cx - hw, cz + hd],
];

test("rayOccludesPrism detects tall tower between camera and agent, ignores tower behind or beside", () => {
  const view = southCamera(0.45);
  // Agent on floor 2 (y = 5) at origin.
  const agent = [0, 5, 0] as const;

  // Tall Tokyo tower standing south (+z) between camera and agent.
  const inFront = boxRing(0, 20, 4, 4);
  assert.equal(rayOccludesPrism(agent, 0, 30, inFront, view), true);

  // Short building in front that stays below the camera ray height at z = 20 (~5 + 20 * tan(0.45) = 14.6).
  assert.equal(rayOccludesPrism(agent, 0, 10, inFront, view), false);

  // Tall tower behind the agent (-z) never blocks the ray toward the camera (+z).
  const behind = boxRing(0, -15, 4, 4);
  assert.equal(rayOccludesPrism(agent, 0, 60, behind, view), false);

  // Tall tower off to the side (+x = 25) does not intersect the ray.
  const beside = boxRing(25, 20, 4, 4);
  assert.equal(rayOccludesPrism(agent, 0, 60, beside, view), false);
});

test("ghostReach expands at shallow tilts for tall skyscrapers", () => {
  const steep = ghostReach(60, 0, southCamera(0.8));
  const shallow = ghostReach(60, 0, southCamera(0.25));
  assert.ok(shallow > steep, "shallow tilt reaches further than steep tilt");
  assert.ok(shallow > 180, "shallow tilt reaches far enough for a 60-unit skyscraper");
});

test("prismHullOnce works the prism's hull out the first time it is asked for and keeps it", () => {
  const view = southCamera(0.45), ring = boxRing(0, 20, 4, 4);
  const hull = prismHullOnce(ring, 0, 30, view);
  assert.deepEqual(hull(), prismScreenHull(ring, 0, 30, view));
  assert.equal(hull(), hull(), "the same hull every time");
});

test("prismOccludesFloor asks for the building's hull only when the building stands in front of the floor, and the same answer each time", () => {
  const view = southCamera(0.45);
  const room = boxRing(0, 0, 3, 3), floor = floorFocusHull(room, 5, view);
  let asked = 0;
  const counting = (ring: [number, number][], high: number) => {
    const hull = prismHullOnce(ring, 0, high, view);
    return () => { asked++; return hull(); };
  };
  const behind = boxRing(0, -15, 4, 4), front = boxRing(0, 12, 4, 4);
  assert.equal(prismOccludesFloor(floor, 0, 40, behind, view, counting(behind, 40)), false);
  assert.equal(asked, 0, "a building behind the floor is rejected before its hull is worked out");
  const hull = counting(front, 40);
  const answers = [0, 1, 2].map(() => prismOccludesFloor(floor, 0, 40, front, view, hull));
  assert.deepEqual(answers, [true, true, true]);
  assert.equal(answers[0], prismOccludesFloor(floor, 0, 40, front, view), "the default hull gives the same answer");
});

test("rayOccludesPrism leaves a house sharing a wall with the person's room alone when it stands behind or beside them", () => {
  const view = southCamera(0.45), person = [0, 3.6, -3.8] as const;
  assert.equal(rayOccludesPrism(person, 0, 14, boxRing(0, -8, 4, 4), view, 0.21), false, "the house behind the back wall");
  assert.equal(rayOccludesPrism([3.7, 3.6, 0], 0, 14, boxRing(8, 0, 4, 4), view, 0.21), false, "the house beside the party wall");
  assert.equal(rayOccludesPrism(person, 0, 14, boxRing(0, 8, 4, 4), view, 0.21), true, "the house in front");
});
