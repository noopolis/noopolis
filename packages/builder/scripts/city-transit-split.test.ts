import { describe, expect, it } from "vitest";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import {
  DRIVABLE_WAY_KINDS, farOutsideOutline, segmentAllowed, splitTracedRun,
  type TransitBakeContext,
} from "./city-transit-split.ts";
import type { P } from "./city-map-geometry.ts";

// Square map outline: [0, 200] x [0, 200].
const outline: P[] = [[0, 0], [200, 0], [200, 200], [0, 200]];

function makeContext(opts: { rails?: P[][]; trams?: P[][]; ways?: P[][] } = {}): TransitBakeContext {
  return {
    outline,
    railIdx: lineIndex(opts.rails ?? []),
    tramIdx: lineIndex(opts.trams ?? []),
    wayIdx: lineIndex(opts.ways ?? []),
  };
}

describe("city-transit-split", () => {
  it("allows brief outline grazes (Amsterdam bus-18/22 and Berlin bus-123 cases) without splitting", () => {
    const ctx = makeContext({
      ways: [
        [[10, 10], [10, 0]],
        [[60, 0], [60, 10]],
      ],
    });
    // Dips 18 units outside the north edge for ~56 units (Berlin bus-123 Perleberger Strasse profile).
    const graze: P[] = [[10, 10], [10, 0], [10, -18], [46, -18], [60, 0], [60, 10]];
    expect(segmentAllowed(graze, { mode: "bus" }, ctx)).toBe(true);
    expect(farOutsideOutline([30, -12], outline)).toBe(false);
  });

  it("splits long or deep off-map runs (Florence T2 Piazza della Liberta case)", () => {
    const ctx = makeContext({
      trams: [
        [[20, 40], [20, 0]],
        [[140, 0], [140, 40]],
      ],
    });
    // Leaves the map by 42 units for ~190 units, re-entering further along the edge.
    const offMapLoop: P[] = [[20, 20], [20, 0], [20, -42], [140, -42], [140, 0], [140, 20]];
    expect(segmentAllowed(offMapLoop, { mode: "tram" }, ctx)).toBe(false);
    expect(farOutsideOutline([80, -38], outline)).toBe(true);

    const stops = ["A", "B", "C", "D"];
    const snapped: P[] = [[20, 40], [20, 20], [140, 20], [140, 40]];
    const runs = splitTracedRun(
      stops,
      {
        snappedStops: snapped,
        segments: [
          [[20, 40], [20, 20]],
          offMapLoop,
          [[140, 20], [140, 40]],
        ],
      },
      { mode: "tram" },
      ctx,
    );
    expect(runs.map((r) => r.stops)).toEqual([["A", "B"], ["C", "D"]]);
  });

  it("rejects in-extent bus segments that leave drivable roads (Florence bus-23 Piazza Piave case)", () => {
    // Only drivable ways belong in wayIdx; cycleways and footways are excluded.
    expect(DRIVABLE_WAY_KINDS.has("cycleway")).toBe(false);
    expect(DRIVABLE_WAY_KINDS.has("footway")).toBe(false);
    expect(DRIVABLE_WAY_KINDS.has("steps")).toBe(false);
    expect(DRIVABLE_WAY_KINDS.has("main")).toBe(true);
    expect(DRIVABLE_WAY_KINDS.has("street")).toBe(true);
    expect(DRIVABLE_WAY_KINDS.has("pedestrian")).toBe(true);

    const ctx = makeContext({
      ways: [
        [[20, 50], [60, 50]],
        [[100, 50], [140, 50]],
      ],
    });
    // Cuts 13 units off the drivable road gap inside map.outline.
    const offRoad: P[] = [[60, 50], [75, 63], [85, 63], [100, 50]];
    expect(segmentAllowed(offRoad, { mode: "bus" }, ctx)).toBe(false);
    // Underground lines ignore surface road geometry while inside the outline.
    expect(segmentAllowed(offRoad, { mode: "subway", underground: true }, ctx)).toBe(true);
  });
});
