import assert from "node:assert/strict";
import { test } from "vitest";
import { cutawayAmount, terrainGroundFloats } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { mapBuildingId, mapVisits } from "../layout/city-map-visit.ts";
import { forumPoint } from "../layout/pompeii-forum-frame.ts";
import { buildHorizonDraw } from "./city-backdrop-horizon.ts";

test("the far terrain cannot rise through the paved Forum or above a street camera", () => {
  const map = cityMap("pompeii"), data = buildHorizonDraw(map)!.vertices.read();
  const h = map.horizon!, [l, r, n, f] = h.bounds, stride = terrainGroundFloats;
  function check(x: number, z: number) {
    const col = Math.floor((x - l) * (h.cols - 1) / (r - l)), row = Math.floor((z - n) * (h.rows - 1) / (f - n));
    const offset = (row * (h.cols - 1) + col) * 6 * stride;
    for (const i of [offset, offset + 3 * stride]) {
      const a = i, b = i + stride, c = b + stride;
      const weight = (p: number, q: number) =>
        (data[p]! - x) * (data[q + 2]! - z) - (data[q]! - x) * (data[p + 2]! - z);
      const wa = weight(b, c), wb = weight(c, a), wc = weight(a, b), sum = wa + wb + wc;
      if (Math.min(wa / sum, wb / sum, wc / sum) < -1e-5) continue;
      const y = (wa * data[a + 1]! + wb * data[b + 1]! + wc * data[c + 1]!) / sum;
      assert.ok(y < GROUND_Y + map.groundOffset(x, z), String([x, z, y]));
      return;
    }
    assert.fail("no regional triangle under site");
  }
  for (let u = -26; u <= 20; u += 2) for (let v = -80; v <= 78; v += 2) check(...forumPoint(u, v));
  check(-184.63, 111.57);
  check(-95.36, 79.8);
});

test("the decorated Forum bath interior drops out at city scale", () => {
  const map = cityMap("pompeii"), baths = map.buildings.find((b) => b.name === "Forum Baths")!;
  const place = mapVisits(map, new Set()).open(mapBuildingId(baths.index))!.building;
  const detail = (scale: number) => cutawayAmount(place, {
    w: 1600, h: 1000, right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], ox: 0, oy: 0, scale,
  });
  assert.equal(detail(1), 0);
  assert.equal(detail(30), 1);
});
