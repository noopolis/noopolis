import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { shiftOffRails } from "./city-map-rail-walk.ts";

describe("walkers leave the rails", () => {
  it("shifts a walk that runs along a tram bed and keeps a crossing", () => {
    const nearestRail = (x: number, z: number) => Math.abs(z) > 1.5
      ? undefined
      : { foot: [x, 0] as [number, number], half: 1.4, nx: 0, nz: 1, dist: Math.abs(z), dx: 1, dz: 0 };
    const obstacles = {
      nearestRail,
      alongRail: (x: number, z: number, dx: number, dz: number) => Math.abs(dx) >= 0.72 * Math.hypot(dx, dz) ? nearestRail(x, z) : undefined,
      inOtherRoad: () => false,
    } as unknown as SidewalkObstacles;
    const along: [number, number][] = [[0, 0.1], [10, 0.1], [20, 0.1]];
    shiftOffRails(along, obstacles);
    assert.ok(along.some((p) => Math.abs(p[1]) > 1), "the along-track stretch steps off the bed");
    assert.equal(along[0]![0], 0);
    assert.equal(along.at(-1)![0], 20);
    const cross: [number, number][] = [[0, -4], [0, 0], [0, 4]];
    shiftOffRails(cross, obstacles);
    assert.ok(Math.abs(cross[1]![1]) < 0.2, "a crossing point stays on the rails");
  });
});