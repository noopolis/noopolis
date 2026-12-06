import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "./scene-camera.ts";
import { ghostReach, rayOccludesPrism } from "./occluder-ray.ts";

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
