import assert from "node:assert/strict";
import { test } from "vitest";
import { landmarkBuilders, loadLandmarkBuilders } from "./city-landmark-builders-browser.ts";
import { cityBuildingMaterials } from "./city-materials-browser.ts";
import { pompeiiVisitFixtures } from "./pompeii-visit-fixtures-browser.ts";

test("the page registers only the selected city's landmark builders", async () => {
  await loadLandmarkBuilders(["amsterdam"]);
  const amsterdam = Object.keys(landmarkBuilders).sort();
  assert.ok(amsterdam.length > 0);
  assert.equal(cityBuildingMaterials("rome"), undefined);
  assert.ok(amsterdam.every((name) => name.startsWith("amsterdam/")));

  await loadLandmarkBuilders(["rome"]);
  assert.ok(landmarkBuilders["rome/pantheon"]);
  assert.ok(cityBuildingMaterials("rome")?.buildings?.size);
  assert.equal(cityBuildingMaterials("pompeii"), undefined);
  assert.ok(!Object.keys(landmarkBuilders).some((name) => name.startsWith("pompeii/")));
  assert.deepEqual(Object.keys(landmarkBuilders).filter((name) => name.startsWith("amsterdam/")).sort(), amsterdam);
  assert.throws(pompeiiVisitFixtures, /Load Pompeii/);
  await loadLandmarkBuilders(["pompeii"]);
  assert.equal(typeof pompeiiVisitFixtures().sanctuaryVisitFixtures, "function");
  assert.ok(cityBuildingMaterials("pompeii")?.buildings?.size);
});
