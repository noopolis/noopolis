import { expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { drawRoofModel } from "../layout/city-map-roof-draw.ts";
import { roofHeight } from "../layout/city-map-roof-model.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { triangulate, type Point3 } from "./city-backdrop-sink.ts";
import { STOREY } from "./city-backdrop-wall-pieces.ts";

const east = [3230, 3254, 3256, 3259, 3294, 3307], west = [3654, 3655, 3659];
const north = [3271, 3273, 3276, 3280], south = [3652];
type Side = { a: Point2; b: Point2; top: readonly [number, number] };

// A high edge must have a wall all the way up to it. Ignore planes hidden under a higher piece.
function supported(sides: Side[], x: number, z: number, y: number): boolean {
  return sides.some(({ a, b, top }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < .02 && Math.abs(y - top[0] - t * (top[1] - top[0])) < .065;
  });
}

it("closes every roof over the square with slopes or windowed setback walls", async () => {
  const { buildings } = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
  const blank: number[] = [], loose: number[] = [];
  for (const id of [...east, ...west, ...north, ...south]) {
    const building = buildings[id]!, model = shellOf(building, building, "berlin").model!;
    const slopes: Point3[][] = [], sides: Side[] = [];
    drawRoofModel(model, building.rings, 0, {
      slope(a, b, c) { slopes.push([a, b, c]); },
      side(a, b, low, top) {
        const left = top[0] - low[0], right = top[1] - low[1];
        // raisedSide fits windows only when both ends can take a full storey.
        if (Math.max(left, right) * CITY_UNIT > 1 && Math.min(left, right) < STOREY) blank.push(id);
        sides.push({ a, b, top });
      },
    }, triangulate);
    if (id === 3280 || id === 3259) {
      const survey = id === 3280 ? 28.4 : 24;
      expect(sides.length).toBeGreaterThan(0);
      for (const { top } of sides) for (const h of top) expect(h * CITY_UNIT).toBeCloseTo(survey, 1);
    }
    for (const face of slopes) for (const [j, a] of face.entries()) {
      const b = face[(j + 1) % 3]!, c = face[(j + 2) % 3]!;
      const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
      if (length < .01) continue;
      const out = Math.sign(dx * (c[2] - a[2]) - dz * (c[0] - a[0])) * .004 / length;
      const count = Math.ceil(length * CITY_UNIT);
      for (let k = 0; k < count; k++) {
        const t = (k + .5) / count, x = a[0] + t * dx, z = a[2] + t * dz, y = a[1] + t * (b[1] - a[1]);
        const across: Point2 = [x + dz * out, z - dx * out];
        if (roofHeight(model, ...across) >= y - .07 || !inFootprint(across, building.rings)) continue;
        if (!supported(sides, x, z, y)) loose.push(id);
      }
    }
  }
  expect([...new Set(blank)]).toEqual([]);
  expect([...new Set(loose)]).toEqual([]);
});
