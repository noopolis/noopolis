import { test } from "vitest";
import assert from "node:assert/strict";
import { cityMap } from "./city-map-data.ts";
import { crowdWindowPoses, redWindowFigures } from "./red-window-figures.ts";

test("Amsterdam's red windows are occupied at 22:00 and empty at 10:00", () => {
  const figures = redWindowFigures(cityMap("amsterdam"));
  const night = crowdWindowPoses(figures, new Set(), 22 * 60).length;
  const morning = crowdWindowPoses(figures, new Set(), 10 * 60).length;
  assert.ok(figures.length >= 200 && figures.length <= 320, "lit " + figures.length);
  assert.equal(night, figures.length);
  assert.equal(morning, 0);
});
