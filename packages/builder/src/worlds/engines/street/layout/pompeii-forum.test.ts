import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { forumPoint } from "./pompeii-forum-frame.ts";

test("the complete Forum terrace stays level within 1 cm and preserves the surrounding relief", () => {
  const map = cityMap("pompeii");
  for (let u = -26; u <= 21; u++) {
    for (let v = -80; v <= 80; v++) {
      const h = map.groundOffset(...forumPoint(u, v)) * CITY_UNIT;
      assert.ok(Math.abs(h - 26) < 0.005, String([u, v, h]));
    }
  }
  assert.ok(Math.abs(map.groundOffset(0, -100) * CITY_UNIT - 32) < 0.5);
  assert.ok(Math.abs(map.groundOffset(-184, 111) * CITY_UNIT - 24) < 0.5);
});
