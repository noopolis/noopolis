import assert from "node:assert/strict";
import { test } from "vitest";
import { stitchCircuitPaths } from "./city-transit-stitch.ts";

// A line out along x on its track at z = 0.55 and back on its other track at z = -0.55.
const out = (): number[][] => [[0, 0, 4, 0.55, 0], [1, 100, 4, 0.55, 0]];
const back = (): number[][] => [[0, 100, 4, -0.55, Math.PI], [1, 0, 4, -0.55, Math.PI]];

test("a rail line crosses over before the platform it turns back at instead of crabbing at the buffer", () => {
  const paths = [out(), back()];
  stitchCircuitPaths(paths, true);
  const [arrive, leave] = paths as [number[][], number[][]];
  // The courses still meet exactly, as Simfile requires, on the track the train leaves on.
  assert.deepEqual(arrive.at(-1)?.slice(1, 4), [100, 4, -0.55]);
  assert.deepEqual(arrive.at(-1)?.slice(1), leave[0]?.slice(1));
  // It crosses over gently: between rows it never drifts sideways by more than a tenth of how far it runs.
  for (let i = 1; i < arrive.length; i++) {
    const [, ax = 0, , az = 0] = arrive[i - 1]!, [, bx = 0, , bz = 0] = arrive[i]!;
    assert.ok(Math.abs(bz - az) <= 0.1 * Math.abs(bx - ax), `row ${i} steps ${Math.abs(bz - az).toFixed(2)} across`);
    if (i < arrive.length - 1) assert.ok(Math.abs(Math.sin(arrive[i]![4]!)) < 0.1, `row ${i} heads across the track`);
  }
  assert.deepEqual(arrive[0]?.slice(1, 4), [0, 4, 0.55]);
});

test("a bus still turns round at the end of its line onto its return", () => {
  const paths = [out(), back()];
  stitchCircuitPaths(paths);
  assert.deepEqual(paths[0]!.at(-1)?.slice(1, 5), [100, 4, -0.55, Math.PI]);
});

test("short rail legs still meet after both platform crossovers change heading", () => {
  const paths = [out(), back()];
  for (const path of paths) for (const row of path) row[1]! /= 10;
  stitchCircuitPaths(paths, true);
  for (const [i, path] of paths.entries()) {
    assert.deepEqual(path.at(-1)?.slice(1), paths[1 - i]![0]!.slice(1));
  }
});
