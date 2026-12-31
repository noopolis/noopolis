import assert from "node:assert/strict";
import { test } from "vitest";
import { measuringZoom } from "../../../core/index.ts";
import { percentile } from "./zoom-stats.ts";

test("the field check moves the camera only on an explicit request", () => {
  for (const search of ["", "?zoomStats", "?zoomStats=0", "?look=detailed", "?measure=1"]) {
    assert.equal(measuringZoom(search), false);
  }
  assert.equal(measuringZoom("?project=test&zoomStats=1"), true);
});

test("the phone and desktop measurements use nearest ranks on 45 frames", () => {
  const gaps = Array.from({ length: 45 }, (_, i) => 45 - i);
  assert.equal(percentile(gaps, .5), 23);
  assert.equal(percentile(gaps, .95), 43);
});
