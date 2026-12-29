import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { gableRuns } from "./city-photo-facades.ts";
import { bridgeNotches, closeRoofBehind } from "./city-photo-roof.ts";
import type { Shell } from "./city-backdrop-buildings.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import type { PhotoFacadeEdge } from "../../../shared/three/index.ts";

const ring: [number, number][] = [[0, 0], [4, 0], [4, 5], [0, 5]];
const shell = { building: { index: 1, rings: [ring] }, floor: 0, top: 12 / CITY_UNIT, roof: [0.5, 0.2, 0.1] } as unknown as Shell;
const edge = (flip: boolean): PhotoFacadeEdge => ({ b: 1, e: 0, z: "s", h: 15, flip, uv: [0, 0, 1, 1], rgb: [0, 0, 0], trim: [0, 0, 0], gable: [8, 9, 8], wins: [] });

test("a roof over the photo's gable is closed behind it, from under the gable up to the roof line", () => {
  for (const flip of [false, true]) {
    const sink = new BackdropSink(1 << 8, "amsterdam");
    closeRoofBehind(sink, shell, [edge(flip)]);
    const v = sink.result(), heights = [], depths = [];
    for (let i = 0; i < v.length; i += 6) { heights.push(v[i + 1]! * CITY_UNIT); depths.push(v[i + 2]! * CITY_UNIT); }
    assert.ok(Math.abs(Math.min(...heights) - 6.5) < 1e-3 && Math.abs(Math.max(...heights) - 12) < 1e-3);
    // Behind the photo, on whichever side that is.
    assert.ok(depths.every((d) => Math.abs(d - (flip ? 0.3 : -0.3)) < 1e-3));
  }
});

test("a gable run that crosses the change of the picture's scale is cut there", () => {
  assert.deepEqual(gableRuns([8, 10], 9), [[0, 0.5, 8, 9], [0.5, 1, 9, 10]]);
  assert.deepEqual(gableRuns([8, 10], 8), [[0, 1, 8, 10]]);
  assert.deepEqual(gableRuns([9, 10], Infinity), [[0, 1, 9, 10]]);
});

test("a narrow notch in the surveyed roof line is bridged, a valley and a wide gap stay", () => {
  assert.deepEqual(bridgeNotches([[5, 6], [3, 3], [6, 5]], [1, 0.6, 1]), [[5, 6], [6, 6], [6, 5]]);
  assert.deepEqual(bridgeNotches([[5, 6], [3, 3], [6, 5]], [1, 2, 1]), [[5, 6], [3, 3], [6, 5]]);
  assert.deepEqual(bridgeNotches([[6, 4], [4, 6]], [0.5, 0.5]), [[6, 4], [4, 6]]);
});
