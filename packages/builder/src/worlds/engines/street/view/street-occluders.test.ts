import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "../../../shared/layout/scene-camera.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import { occludingBuildings } from "./street-occluders.ts";

function boxBuilding(id: string, x: number, z: number, height: number, first: number, end: number): StreetBuilding {
  return {
    id,
    kind: "work",
    x,
    z,
    shell: { width: 8, depth: 8, base: 0, height, first, end },
  } as unknown as StreetBuilding;
}

const tilt = 0.5;
const view: AxisView = {
  right: [1, 0, 0],
  down: [0, -Math.cos(tilt), Math.sin(tilt)],
  front: [0, Math.sin(tilt), Math.cos(tilt)],
  scale: 20,
  ox: 400,
  oy: 300,
  w: 800,
  h: 600,
};

test("occludingBuildings fades society buildings between camera and focused agent while leaving others solid", () => {
  const buildings = new Map<string, StreetBuilding>([
    ["agent-home", boxBuilding("agent-home", 0, 0, 12, 0, 100)],
    ["front-tower", boxBuilding("front-tower", 0, 16, 26, 100, 220)],
    ["rear-tower", boxBuilding("rear-tower", 0, -16, 30, 220, 340)],
    ["side-tower", boxBuilding("side-tower", 24, 16, 30, 340, 460)],
  ]);

  const result = occludingBuildings(buildings, view, {
    ring: [[-4, -4], [4, -4], [4, 4], [-4, 4]],
    floor: 3,
    agent: [0, 3.6, 0],
  }, "agent-home");

  assert.deepEqual([...result.ids], ["front-tower"]);
  assert.deepEqual(result.spans, [[100, 220]]);
});
