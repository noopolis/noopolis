import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { RoadHit, SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { kerbSamples, liftOffCarriageway } from "./city-map-kerb-steps.ts";
import type { Point2 } from "./street-path-types.ts";

// A carriageway 2 units either side of z = 0 between x = 4 and x = 16.
const road = {
  roadHit(x: number, z: number): RoadHit | undefined {
    if (x < 4 || x > 16 || Math.abs(z) >= 2) return undefined;
    return { a: [4, 0], b: [16, 0], half: 2, wayIndex: 0, dist: Math.abs(z), foot: [x, 0] };
  },
} as unknown as SidewalkObstacles;

// A tiny street map: that carriageway crossed by a narrower one 1.5 units either side of x = 10.
const streets = [{ a: [4, 0], b: [16, 0], half: 2 }, { a: [10, -10], b: [10, 10], half: 1.5 }] as const;
const crossing = {
  roadHit(x: number, z: number): RoadHit | undefined {
    let best: RoadHit | undefined;
    streets.forEach(({ a, b, half }, wayIndex) => {
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      const foot: Point2 = [a[0] + dx * t, a[1] + dz * t], dist = Math.hypot(x - foot[0], z - foot[1]);
      if (dist < half && (!best || dist < best.dist)) best = { a: [...a], b: [...b], half, wayIndex, dist, foot };
    });
    return best;
  },
} as unknown as SidewalkObstacles;

const length = (walk: readonly Point2[]): number =>
  walk.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - walk[i]![0], p[1] - walk[i]![1]), 0);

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

  it("never walks further for keeping only the turning points of the full lift", () => {
    let walks = 0;
    for (let x = -2; x <= 20; x += 1.7) for (let z = -8; z <= 8; z += 1.3) {
      for (const end of [[20, 0.4], [0, -0.7], [10.3, 9], [12, -1], [3, 3]] as Point2[]) for (const spacing of [1, 2]) {
        const points: Point2[] = [[x, z], end, [end[0] + 2, end[1] - 1]];
        const full = points.flatMap((p, i) => [p, ...(kerbSamples(points, crossing, spacing)[i] ?? []).map((s) => s.at)]);
        const kept = liftOffCarriageway(points, crossing, spacing);
        const at = `${JSON.stringify(points)} at ${spacing}`;
        assert.ok(length(kept) <= length(full) + 1e-9, `${at}: ${length(kept)} > ${length(full)}`);
        for (const p of kept) assert.ok(full.some((q) => q[0] === p[0] && q[1] === p[1]), `${at}: ${p} is a point of the full lift`);
        walks++;
      }
    }
    assert.ok(walks > 1000, `${walks} walks`);
  });
});
