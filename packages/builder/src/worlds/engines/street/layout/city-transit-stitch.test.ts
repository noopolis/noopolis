import assert from "node:assert/strict";
import { test } from "vitest";
import { stitchCircuitPaths } from "./city-transit-stitch.ts";

// A line out along x on its track at z = 0.55 and back on its other track at z = -0.55.
const out = (): number[][] => [[0, 0, 4, 0.55, 0], [1, 100, 4, 0.55, 0]];
const back = (): number[][] => [[0, 100, 4, -0.55, Math.PI], [1, 0, 4, -0.55, Math.PI]];

test("a rail line turns back on the track it came in on and crosses over after it pulls out", () => {
  const paths = [out(), back()];
  stitchCircuitPaths(paths, true);
  const [arrive, leave] = paths as [number[][], number[][]];
  // Nothing crabs at the buffer: the car stands where it arrived, on its own track.
  assert.deepEqual(arrive.at(-1)?.slice(1, 4), [100, 4, 0.55]);
  // The courses still meet exactly, as Simfile requires.
  assert.deepEqual(leave[0], [0, ...arrive.at(-1)!.slice(1)]);
  // It crosses over gently: between rows it never drifts sideways by more than a tenth of how far it runs.
  for (let i = 1; i < leave.length; i++) {
    const [, ax = 0, , az = 0] = leave[i - 1]!, [, bx = 0, , bz = 0] = leave[i]!;
    assert.ok(Math.abs(bz - az) <= 0.1 * Math.abs(bx - ax), `row ${i} steps ${Math.abs(bz - az).toFixed(2)} across`);
    assert.ok(Math.abs(Math.sin(leave[i]![4]!)) < 0.1, `row ${i} heads across the track`);
  }
  assert.deepEqual(leave.at(-1)?.slice(1, 4), [0, 4, -0.55]);
});

test("a bus still turns round at the end of its line onto its return", () => {
  const paths = [out(), back()];
  stitchCircuitPaths(paths);
  assert.deepEqual(paths[0]!.at(-1)?.slice(1, 5), [100, 4, -0.55, Math.PI]);
});
