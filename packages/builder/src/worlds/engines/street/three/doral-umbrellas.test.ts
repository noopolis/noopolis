import { expect, test } from "vitest";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { POOL_SHADES, poolShade } from "./doral-umbrellas.ts";

test("each pool shade has a full underside below the canvas and supports down to the deck", () => {
  expect(POOL_SHADES).toHaveLength(7);
  for (const [x, z] of POOL_SHADES) {
    const mesh = new BackdropSink(1024);
    poolShade(mesh, x, z);
    const v = mesh.data, heights = [0, 0], area = [0, 0];
    let foot = Infinity;
    for (let i = 0; i < mesh.floats; i += 18) {
      const y = (v[i + 1]! - GROUND_Y - .047) * CITY_UNIT;
      foot = Math.min(foot, y);
      const signed = ((v[i + 6]! - v[i]!) * (v[i + 14]! - v[i + 2]!) - (v[i + 12]! - v[i]!) * (v[i + 8]! - v[i + 2]!)) * CITY_UNIT ** 2 / 2;
      if (Math.abs(signed) < .1 || y < 2) continue;
      const side = signed > 0 ? 1 : 0;
      area[side]! += Math.abs(signed);
      heights[side]! += y * Math.abs(signed);
    }
    expect(foot).toBeCloseTo(0, 4);
    expect(area[0]).toBeGreaterThan(5.7);
    expect(area[1]).toBeCloseTo(area[0]!, 3);
    expect((heights[0]! - heights[1]!) / area[0]!).toBeGreaterThan(.03);
  }
});
