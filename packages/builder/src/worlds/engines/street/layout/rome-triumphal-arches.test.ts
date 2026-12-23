// The marble arches of Rome stand as the Arch of Constantine does: round columns before the piers, carving on both faces, a
// dedication that reads from the street, and bays that stay open to walk through.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids } from "../../../shared/layout/index.ts";
import { withPlainColumns } from "./ancient-column-style.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";

const map = cityMap("rome");
const arches = [["Arch of Constantine", 3], ["Arcus Novus of Diocletian", 2.4], ["Arch of Claudius", 2.4]] as const;

for (const [name, clear] of arches) test(`${name} is carved on both faces and open to the street`, () => {
  const b = map.buildings.find((o) => o.name === name);
  assert.ok(b, "the arch stands on the map");
  const s = citySolids(), f = landmarkFrame(b.rings[0]!), top = mapLandmark(map, b)!.draw(s, map, b);
  const local = s.faces.map(({ points }) => points.map(([x = 0, y = 0, z = 0]) => ({
      u: ((x - f.cx) * f.u[0] + (z - f.cz) * f.u[1]) * CITY_UNIT, v: ((x - f.cx) * f.v[0] + (z - f.cz) * f.v[1]) * CITY_UNIT, h: (y - map.groundOffset(f.cx, f.cz) - 0.3) * CITY_UNIT, y,
  })));
  assert.ok(local.every((at) => at.every(({ y }) => y <= top + 0.01)), "nothing rises over the height the arch gives");
  // The dedication on the attic: many upright bronze strokes 5 cm high, and as many on one side as on the other.
  const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
  const strokes = local.filter((at) => at[0]!.h > 11 && Math.abs(spread(at.map(({ h }) => h)) - 0.05) < 0.002 && spread(at.map(({ v }) => v)) < 0.002);
  const front = strokes.filter((at) => at[0]!.v > 0).length;
  assert.ok(front > 150 && front * 2 === strokes.length, `${front} of ${strokes.length} strokes face one side`);
  // The backdrop draws columns as light stand-ins without a base; the free columns of an arch would hang in the air.
  const plain = citySolids();
  withPlainColumns(() => mapLandmark(map, b)!.draw(plain, map, b));
  assert.equal(plain.faces.length, s.faces.length, "the columns stay whole in the backdrop");
  // Up to a rider's height no stone stands in the bay in the middle.
  const inWay = local.filter((at) => at.some(({ u, h }) => Math.abs(u) < clear && h > 0.2 && h < 4.5));
  assert.equal(inWay.length, 0, `${inWay.length} faces in the way`);
});
