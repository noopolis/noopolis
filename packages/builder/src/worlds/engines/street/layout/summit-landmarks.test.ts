// Verifies the Évian and Doral summit landmarks: each mapped landmark finds its builder, draws finite geometry that
// stays over its own footprint, and lays out a walkable interior program with designed fixtures.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityById } from "./city-registry.ts";

for (const id of ["evian", "doral"]) {
  test(id + " summit landmarks draw finite geometry over their footprints and plan their interiors", () => {
    const city = cityById(id), map = cityMap(id);
    for (const areaId of Object.keys(city.definition.landmarks)) {
      const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
      assert.ok(area, "missing landmark area " + areaId);
      const building = map.buildings.find((b) => b.name === area.name);
      assert.ok(building, "missing mapped building " + area.name);
      const landmark = mapLandmark(map, building);
      assert.ok(landmark, "missing builder for " + area.name);
      const solids = citySolids();
      const top = landmark.draw(solids, map, building);
      assert.ok(solids.faces.length > 10 && top > 1, area.name + " drew " + solids.faces.length + " faces to " + top);
      const ring = building.rings[0] ?? [];
      const reach = Math.max(...ring.map(([x, z]) => Math.hypot(x - building.centre[0], z - building.centre[1]))) * 1.5 + 4;
      for (const face of solids.faces)
        for (const [x = NaN, y = NaN, z = NaN] of face.points) {
          assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), area.name + " has a non-finite vertex");
          assert.ok(Math.hypot(x - building.centre[0], z - building.centre[1]) <= reach, area.name + " reaches past its footprint to " + [x, z]);
          assert.ok(y > -10 && y < top + 80, area.name + " vertex height " + y);
        }
      const plan = landmark.plan(map, building, []);
      assert.ok(plan.floors.length >= 1 && plan.what.length > 10, area.name + " plan");
    }
  });
}
