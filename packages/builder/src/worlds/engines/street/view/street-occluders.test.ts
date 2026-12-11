import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "../../../shared/layout/index.ts";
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

// A camera turned a little off square, from the south and slightly west (-x).
function turnedView(yaw: number): AxisView {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return {
    right: [Math.cos(yaw), 0, -Math.sin(yaw)],
    down: [s * Math.sin(yaw), -c, s * Math.cos(yaw)],
    front: [c * Math.sin(yaw), s, c * Math.cos(yaw)],
    scale: 20, ox: 400, oy: 300, w: 800, h: 600,
  };
}

function house(id: string, x0: number, x1: number, z0: number, z1: number, height: number, first: number): StreetBuilding {
  return {
    id, kind: "home", x: (x0 + x1) / 2, z: (z0 + z1) / 2,
    shell: { width: x1 - x0, depth: z1 - z0, base: 0, height, first, end: first + 10 },
  } as unknown as StreetBuilding;
}

// A row of houses wall to wall along a street to the south (+z), a row behind them and a house across the back of the
// one in front. The open house is "home"; the east neighbour has a shallower plan, so its middle stands nearer the
// camera than the open floor's though no line of sight to that floor runs through it.
const row = new Map<string, StreetBuilding>([
  house("home", -4, 4, -4, 4, 12, 0),
  house("front", -4, 4, 4, 12, 9, 10),
  house("west", -12, -4, -4, 4, 12, 20),
  house("east", 4, 12, -1, 4, 12, 30),
  house("back", -4, 4, -12, -4, 14, 40),
  house("back-west", -12, -4, -12, -4, 14, 50),
  house("back-east", 4, 12, -12, -4, 14, 60),
].map((b) => [b.id, b]));

test("an open floor fades only the houses between it and the camera, never those behind or on its far side", () => {
  const ring: [number, number][] = [[-4, -4], [4, -4], [4, 4], [-4, 4]];
  const square = occludingBuildings(row, view, { ring, floor: 3 }, "home");
  assert.deepEqual([...square.ids].sort(), ["front"], "seen square on, only the house in front hides the floor");
  const turned = occludingBuildings(row, turnedView(-0.1), { ring, floor: 3 }, "home");
  // Turned toward the west, the west neighbour hides a strip of the floor along their shared wall; the east one does not.
  assert.deepEqual([...turned.ids].sort(), ["front", "west"]);
});

test("a person by the back wall fades only what stands between them and the camera, not the houses behind or beside", () => {
  const result = occludingBuildings(row, view, { ring: [], floor: 3, agent: [2.5, 3.6, -3.7] }, "home");
  assert.deepEqual([...result.ids], ["front"]);
});
