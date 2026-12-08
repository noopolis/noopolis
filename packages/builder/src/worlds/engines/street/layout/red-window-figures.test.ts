import { test } from "vitest";
import assert from "node:assert/strict";
import { cityMap } from "./city-map-data.ts";
import { crowdWindowPoses, redWindowFigures } from "./red-window-figures.ts";

test("Amsterdam's red windows are occupied at 22:00 and empty at 10:00", () => {
  const figures = redWindowFigures(cityMap("amsterdam"));
  const night = crowdWindowPoses(figures, new Set(), 22 * 60).length;
  const morning = crowdWindowPoses(figures, new Set(), 10 * 60).length;
  assert.ok(figures.length >= 200 && figures.length <= 320, "lit " + figures.length);
  const inside = figures.filter((figure) => {
    const building = cityMap("amsterdam").buildings.find((item) => figure.id.startsWith("win." + item.index + "."));
    if (!building) return false;
    const [, , edgeText] = figure.id.split(".");
    const edge = Number(edgeText);
    const ring = building.rings[0] ?? [];
    const a = ring[edge], b = ring[(edge + 1) % ring.length];
    if (!a || !b) return false;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const nx = dz / len, nz = -dx / len;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    return (figure.at[0] - mx) * nx + (figure.at[2] - mz) * nz < -0.2;
  });
  assert.equal(inside.length, figures.length);
  assert.equal(night, figures.length);
  assert.equal(morning, 0);
});
