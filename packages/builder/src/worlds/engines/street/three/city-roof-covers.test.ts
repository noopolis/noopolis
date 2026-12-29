import { expect, it } from "vitest";
import { CLAY_HUE, RoofCover } from "../../../shared/three/index.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { roofCovers } from "./city-roof-covers.ts";

it("leaves about one old Amsterdam roof in ten the pale clay of the air photos", () => {
  // The shader tells the clay by its hue alone (roof-cover-chunks.ts), so a new red in the palette moves this share.
  let clay = 0, weathered = 0;
  const houses = 4000;
  for (let index = 0; index < houses; index++) {
    const { cover, color: [r, g] } = roofCovers({ index, use: "house", year: 1700 } as MapBuilding).pitched;
    if (cover !== RoofCover.pantile) continue;
    if (g / r > CLAY_HUE[1]) clay++;
    else if (g / r < CLAY_HUE[0]) weathered++;
  }
  expect(clay / houses).toBeGreaterThan(0.05);
  expect(clay / houses).toBeLessThan(0.15);
  expect(weathered).toBeGreaterThan(clay * 2);
});
