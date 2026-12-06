import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { cityById } from "./city-registry.ts";

describe("Tokyo bespoke landmarks", () => {
  const map = cityMap("tokyo");
  const city = cityById("tokyo");
  const landmarkAreas = city.areas.filter((a) => a.role === "landmark");

  it("draws every configured Tokyo landmark with exterior solids and interior fixtures", () => {
    assert.equal(landmarkAreas.length, 9);
    const visits = mapVisits(map, new Set());
    for (const area of landmarkAreas) {
      const building = map.buildings.find((b) => b.name === area.name && mapLandmark(map, b));
      assert.ok(building, "missing mapped building for " + area.id);
      const landmark = mapLandmark(map, building)!;
      const solids = citySolids();
      const top = landmark.draw(solids, map, building);
      assert.ok(solids.faces.length > 30, area.id + " exterior faces: " + solids.faces.length);
      assert.ok(top > building.base, area.id + " top height");
      const opened = visits.open(mapBuildingId(building.index));
      assert.ok(opened?.building.frame, area.id + " opens in cutaway");
      const fixtures = opened.building.frame.fixtures ?? [];
      assert.ok(fixtures.length >= 1, area.id + " fixture floors");
      assert.ok(fixtures.some((f) => f.faces.length > 0 && f.labels.length > 0), area.id + " interior fixtures and labels");
    }
  });
});
