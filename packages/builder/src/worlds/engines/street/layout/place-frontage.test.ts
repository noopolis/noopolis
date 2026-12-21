import assert from "node:assert/strict";
import { test } from "vitest";
import { frontageYaw, lensHeading } from "./place-frontage.ts";

const grid = (entrance: [number, number, number]) => ({ x: 0, z: 0, shell: { width: 10, depth: 10 }, entrance });

test("a building on the grid faces its door: the lens points from the door into the building", () => {
  for (const door of [[0, 0, 20], [0, 0, -20], [20, 0, 0], [-20, 0, 0]] as const) {
    const yaw = frontageYaw(grid([...door]));
    assert.ok(yaw !== undefined);
    const [hx = 0, hz = 0] = lensHeading(yaw);
    assert.ok(hx * door[0] + hz * door[2] < 0, `the lens points away from the door at ${door.join(",")}`);
    assert.ok(Math.abs(Math.hypot(hx, hz) - 1) < 1e-9);
  }
});

test("a door at the middle says nothing about the side", () => {
  assert.equal(frontageYaw(grid([0, 0, 0])), undefined);
});
