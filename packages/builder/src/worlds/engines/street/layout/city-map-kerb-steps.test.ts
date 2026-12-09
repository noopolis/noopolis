import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { RoadHit, SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { liftOffCarriageway } from "./city-map-kerb-steps.ts";

// A carriageway 2 units either side of z = 0 between x = 4 and x = 16.
const road = {
  roadHit(x: number, z: number): RoadHit | undefined {
    if (x < 4 || x > 16 || Math.abs(z) >= 2) return undefined;
    return { a: [4, 0], b: [16, 0], half: 2, wayIndex: 0, dist: Math.abs(z), foot: [x, 0] };
  },
} as unknown as SidewalkObstacles;

describe("walks step out of a carriageway to its kerb", () => {
  it("keeps a chord that cuts nothing as one link", () => {
    assert.deepEqual(liftOffCarriageway([[0, 5], [20, 5]], road), [[0, 5], [20, 5]]);
  });

  it("lifts a chord along a carriageway to the kerb with only its turning points", () => {
    const walk = liftOffCarriageway([[0, 0.5], [20, 0.5]], road);
    for (const [x, z] of walk.slice(1, -1)) assert.ok(x < 4 || x > 16 || Math.abs(z) >= 2, `${x},${z} stands clear of the lanes`);
    assert.ok(walk.length <= 6, `${walk.length} points for one stretch along the kerb`);
    assert.deepEqual([walk[0], walk.at(-1)], [[0, 0.5], [20, 0.5]]);
  });

  it("samples a kerb sidewalk more coarsely when asked", () => {
    const fine = liftOffCarriageway([[0, 0.5], [20, 1.5]], road);
    const coarse = liftOffCarriageway([[0, 0.5], [20, 1.5]], road, 2);
    assert.ok(coarse.length <= fine.length);
  });
});
