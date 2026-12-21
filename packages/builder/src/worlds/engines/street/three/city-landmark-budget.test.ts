// The Pompeii landmark models are drawn into every tile at every zoom, so their triangles are a fixed cost at the city
// pose. Fluted columns once pushed the total from 105k to 267k; they now stand plain here and fine on the near tiles only.
import { describe, expect, test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { drawLandmark, drawsLandmark, landmarkOwner } from "./city-backdrop-landmarks.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";

const trianglesOf = (city: "pompeii"): number => {
  const map = cityMap(city);
  let total = 0;
  for (const b of map.buildings) {
    if (b.partOf !== undefined || b.hidden || !mapLandmark(map, b)) continue;
    const whole = landmarkOwner(map, b, undefined);
    if (!whole || !drawsLandmark(b, whole)) continue;
    const sink = new BackdropSink(1 << 22);
    drawLandmark(sink, map, whole);
    total += sink.floats / 6 / 3;
  }
  return total;
};

describe("landmark model budget", () => {
  // Measured on the base (7ba276bf5): 104,620 triangles. The fine columns before the level of detail made it 267,216.
  test("Pompeii landmark models stay within 20% of the base", () => {
    expect(trianglesOf("pompeii")).toBeLessThan(125_000);
  });
});
