import assert from "node:assert/strict";
import { test } from "vitest";
import type { BufferGeometry } from "three";
import { STREET_CAR_IDS } from "./street-car-catalog.ts";
import { loadCarModel } from "./street-car-models.ts";
import { streetCarPart } from "./street-car-paint.ts";

// Cut the front rim at a radius that passes through every spoke, outside the hub and inside the barrel.
function spokes(body: BufferGeometry) {
  const pos = body.getAttribute("position"), faces = body.getIndex()!, rows = body.getAttribute("carPart");
  const tyre = streetCarPart("car_tyre"), alloy = streetCarPart("car_rim");
  let low = Infinity, high = -Infinity, front = -Infinity, back = Infinity, side = 0;
  for (let k = 0; k < faces.count; k++) {
    const i = faces.getX(k);
    if (rows.getX(i) !== tyre || pos.getX(i) < 0 || pos.getZ(i) < 0) continue;
    low = Math.min(low, pos.getY(i)); high = Math.max(high, pos.getY(i));
    back = Math.min(back, pos.getZ(i)); front = Math.max(front, pos.getZ(i));
    side = Math.max(side, pos.getX(i));
  }
  const y = (low + high) / 2, z = (front + back) / 2, radius = .413 * (high - low) / 2, angles = new Set<number>();
  for (let k = 0; k < faces.count; k += 3) {
    const first = faces.getX(k);
    if (rows.getX(first) !== alloy || pos.getX(first) < side - .06 || pos.getZ(first) < 0) continue;
    for (let j = 0; j < 3; j++) {
      const a = faces.getX(k + j), b = faces.getX(k + (j + 1) % 3);
      const u = pos.getY(a) - y, v = pos.getZ(a) - z, s = pos.getY(b) - y, t = pos.getZ(b) - z;
      const r = Math.hypot(u, v), end = Math.hypot(s, t);
      if ((r > radius) === (end > radius)) continue;
      const f = (radius - r) / (end - r);
      angles.add(Math.round(180 / Math.PI * Math.atan2(v + f * (t - v), -u - f * (s - u))));
    }
  }
  assert.ok(angles.size >= 16, "visible rim, spokes and openings");
  return [...angles];
}

test("all four levels show the same spokes in the same places", async () => {
  for (const id of STREET_CAR_IDS) {
    const { body } = await loadCarModel(id, "close", false);
    const reference = spokes(body);
    body.dispose();
    for (const lod of ["near", "mid", "far"] as const) {
      const { body } = await loadCarModel(id, lod, false);
      const seen = spokes(body);
      for (const [a, b] of [[reference, seen], [seen, reference]] as const) {
        for (const x of a) assert.ok(b.some(y => 180 - Math.abs(180 - Math.abs(x - y)) <= 5), id + " " + lod + " " + x);
      }
      body.dispose();
    }
  }
});
