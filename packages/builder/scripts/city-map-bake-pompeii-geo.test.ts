// Unit tests for Pompeii bake geometry helpers: affine registration, standing wall filtering,
// and perpendicular P-LOD street width measurement.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { BakedBuilding, BakedWay, P } from "./city-map-bake-pompeii-data.ts";
import {
  applyAffinePoint, applyMeasuredStreetWidths, filterStandingWalls, makeRingEntry,
  measuredWayWidthDm, solveRobustAffine,
} from "./city-map-bake-pompeii-geo.ts";

const rect = (x0: number, x1: number, z0: number, z1: number): P[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

test("solveRobustAffine recovers a known affine transform and rejects outliers", () => {
  const trueAx = [1.0005, 0.0012, -0.1] as const;
  const trueAz = [-0.0021, 0.9994, 1.7] as const;
  const pairs: { src: P; dst: P }[] = [];
  for (const x of [-150, -50, 50, 150]) {
    for (const z of [-100, 0, 100]) {
      pairs.push({
        src: [x, z],
        dst: [trueAx[0] * x + trueAx[1] * z + trueAx[2], trueAz[0] * x + trueAz[1] * z + trueAz[2]],
      });
    }
  }
  // Inject two gross outliers (e.g. partial OSM mapping).
  pairs.push({ src: [20, 30], dst: [28, 42] }, { src: [-80, 40], dst: [-92, 55] });
  const fit = solveRobustAffine(pairs);
  assert.equal(fit.pairs, 14);
  assert.equal(fit.inliers, 12);
  assert.ok(fit.rmseM < 0.01, `expected near-zero RMSE on clean inliers, got ${fit.rmseM}`);
  const mapped = applyAffinePoint(fit, [100, -40]);
  assert.ok(Math.abs(mapped[0] - (trueAx[0] * 100 + trueAx[1] * -40 + trueAx[2])) < 1e-4);
  assert.ok(Math.abs(mapped[1] - (trueAz[0] * 100 + trueAz[1] * -40 + trueAz[2])) < 1e-4);
});

test("filterStandingWalls drops segments crossing attested parcels or self-overlapping previous segments", () => {
  const parcel = makeRingEntry(rect(10, 20, 0, 10));
  const seg = (ring: P[]): BakedBuilding => ({ rings: [ring], use: "ruin", roof: "flat", heightDm: 78, baseDm: 0, year: 79 });
  const wallClear = seg(rect(0, 8, 2, 4));
  const wallOverParcel = seg(rect(9, 15, 2, 4));
  const wallSelfOverlap = seg(rect(1, 6, 2.2, 3.8));
  const wallClear2 = seg(rect(22, 30, 2, 4));
  const kept = filterStandingWalls([wallClear, wallOverParcel, wallSelfOverlap, wallClear2], [parcel]);
  assert.equal(kept.length, 2);
  assert.deepEqual(kept[0], wallClear);
  assert.deepEqual(kept[1], wallClear2);
});

test("applyMeasuredStreetWidths measures corridor widths from opposing building facades", () => {
  // Two opposing insulae separated by 8.0 m (8.0 / 2.4 = 3.333 scene units) along z in [-1.667, +1.667].
  const halfGap = 4.0 / CITY_UNIT;
  const northInsula = makeRingEntry(rect(-20, 20, -halfGap - 8, -halfGap));
  const southInsula = makeRingEntry(rect(-20, 20, halfGap, halfGap + 8));
  const ways: BakedWay[] = [
    { kind: "main", flags: 0, layer: 0, name: "Via dell'Abbondanza", widthDm: 54, lanes: 2, points: [[-18, 0], [18, 0]] },
    { kind: "pedestrian", flags: 0, layer: 0, name: "Via Marina", widthDm: 42, lanes: 1, points: [[-18, 0], [18, 0]] },
    { kind: "street", flags: 0, layer: 0, name: "Open Road", widthDm: 36, lanes: 1, points: [[100, 100], [120, 100]] },
  ];
  const summary = applyMeasuredStreetWidths(ways, ways.length, [northInsula, southInsula]);
  assert.equal(summary.measuredWayCount, 2);
  assert.equal(summary.defaultWayCount, 1);
  assert.equal(ways[0]!.widthDm, measuredWayWidthDm("main", 8.0, 54));
  assert.equal(ways[1]!.widthDm, 80);
  assert.equal(ways[2]!.widthDm, 36);
});
