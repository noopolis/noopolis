import { describe, expect, it } from "vitest";
import {
  DRIVABLE_WAY_KINDS, farOutsideOutline, segmentAllowed, shouldFlushOffOutline, splitTracedRun,
  type SpatialLineIndex, type TransitBakeContext,
} from "./city-transit-split.ts";
import type { P } from "./city-map-geometry.ts";

// Square map outline: [0, 200] x [0, 200].
const outline: P[] = [[0, 0], [200, 0], [200, 200], [0, 200]];

function simpleIndex(lines: readonly (readonly P[])[]): SpatialLineIndex {
  return {
    near(p: P, limit = Infinity) {
      let best = Infinity;
      for (const pts of lines) {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]!, b = pts[i]!;
          const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
          const d = Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
          if (d < best) best = d;
        }
      }
      return best <= limit ? { distance: best } : null;
    },
  };
}

function makeContext(opts: { rails?: P[][]; trams?: P[][]; ways?: P[][] } = {}): TransitBakeContext {
  return {
    outline,
    railIdx: simpleIndex(opts.rails ?? []),
    tramIdx: simpleIndex(opts.trams ?? []),
    wayIdx: simpleIndex(opts.ways ?? []),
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

  it("splits underground off-outline loops by default (Paris Metro 8 case) and keeps them joined when opted in (Tokyo Hibiya case)", () => {
    const ctx = makeContext();
    // Same off-outline loop (> MAX_OFF_MAP_LENGTH 80 and > MAX_OFF_MAP_DEPTH 25) that splits surface trams.
    const offMapLoop: P[] = [[20, 20], [20, 0], [20, -42], [140, -42], [140, 0], [140, 20]];
    expect(segmentAllowed(offMapLoop, { mode: "subway", underground: true }, ctx)).toBe(false);
    expect(shouldFlushOffOutline([80, -38], { underground: true }, outline)).toBe(true);

    const optIn = { allowOffOutlineUnderground: true };
    expect(segmentAllowed(offMapLoop, { mode: "subway", underground: true }, ctx, optIn)).toBe(true);
    expect(shouldFlushOffOutline([80, -38], { underground: true }, outline, optIn)).toBe(false);
    expect(shouldFlushOffOutline([80, -38], {}, outline, optIn)).toBe(true);
    // An underground segment with an endpoint outside the outline is still rejected.
    expect(segmentAllowed([[20, -40], [140, 20]], { mode: "subway", underground: true }, ctx, optIn)).toBe(false);

    const stops = ["Higashi-Ginza", "Hatchobori", "Kayabacho", "Kodemmacho"];
    const snapped: P[] = [[20, 40], [20, 20], [140, 20], [140, 40]];
    const traced = {
      snappedStops: snapped,
      segments: [
        [[20, 40], [20, 20]] as P[],
        offMapLoop,
        [[140, 20], [140, 40]] as P[],
      ],
      segmentLayers: [[-1, -1], [-1, -1, -1, -1, -1, -1], [-1, -1]],
    };
    expect(splitTracedRun(stops, traced, { mode: "subway", underground: true }, ctx).map((r) => r.stops))
      .toEqual([["Higashi-Ginza", "Hatchobori"], ["Kayabacho", "Kodemmacho"]]);

    const joined = splitTracedRun(stops, traced, { mode: "subway", underground: true }, ctx, optIn);
    expect(joined.map((r) => r.stops)).toEqual([stops]);
    expect(joined[0]?.layers?.length).toBe(joined[0]?.path.length);
  });
});
