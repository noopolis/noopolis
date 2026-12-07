// Verifies every Pompeii AD 79 landmark resolves to its surveyed map building, builds finite exterior solids,
// plans interior rooms/fixtures inside its footprint, and that Pompeii's housing typologies match real homes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { footprintGrid, planFootprint } from "../../../shared/layout/footprint-plan.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { homePlan, typologyOf } from "./city-map-homes.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { cityById } from "./city-registry.ts";

test("every Pompeii landmark resolves to its surveyed building and builds exterior and interior geometry", () => {
  const city = cityById("pompeii");
  const map = cityMap("pompeii");
  const entries = Object.entries(city.definition.landmarks);
  assert.ok(entries.length >= 24, "Pompeii declares monuments and all 7 city gates");

  for (const [areaId, builderId] of entries) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, "landmark area exists: " + areaId);
    const building = map.buildings.find((b) => b.name === area.name && mapLandmark(map, b));
    assert.ok(building, "mapped building exists for " + areaId + " (" + area.name + ")");
    const builder = landmarkBuilders[builderId];
    assert.ok(builder, "builder registered: " + builderId);

    const solids = citySolids();
    solids.tag(areaId);
    const top = builder.draw(solids, map, building);
    assert.ok(Number.isFinite(top) && top > 1.5, areaId + " has positive height");
    assert.ok(solids.faces.length > 10, areaId + " draws exterior faces");

    const plan = builder.plan(map, building, []);
    assert.ok(plan.floors.length >= 1, areaId + " plans floors");
    const fp = planFootprint({
      rings: building.rings, door: building.rings[0]![0]!, base: 0.34, eave: plan.eave,
      kind: building.use === "house" ? "house" : "office", scale: RESIDENT_SCALE,
      floors: plan.floors, spare: plan.spare, storeys: plan.storeys, rows: 2,
      axis: plan.axis, hall: plan.hall, fixtures: plan.fixtures,
    });
    assert.ok(fp.floors.length >= 1, areaId + " builds floor layout");
  }
});

test("Pompeii typologies classify real domus and tabernae and produce atrium room programs", () => {
  const city = cityById("pompeii");
  const map = cityMap("pompeii");
  const counts = new Map<string, number>();
  for (const b of map.buildings) {
    if (b.hidden || b.outline || b.use !== "house") continue;
    const t = typologyOf(city, b);
    if (t) counts.set(t.id, (counts.get(t.id) ?? 0) + 1);
  }
  assert.ok((counts.get("peristyle-domus") ?? 0) > 10, "large aristocratic peristyle domus matched");
  assert.ok((counts.get("atrium-domus") ?? 0) > 50, "mid-sized atrium domus matched");
  assert.ok((counts.get("taberna-house") ?? 0) > 20, "compact taberna houses matched");

  const sample = map.buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && typologyOf(city, b)?.id === "atrium-domus");
  assert.ok(sample, "found sample atrium-domus building");
  const grid = footprintGrid({ rings: sample.rings, door: sample.rings[0]![0]!, base: 0.34, eave: sample.top, kind: "house", scale: RESIDENT_SCALE });
  const plan = homePlan(city, sample, grid);
  assert.ok(plan, "atrium-domus produces HomePlan");
  assert.ok(plan.floors[0]!.some((r) => r.name.includes("Atrium")), "ground floor includes Atrium");
});

test("House of the Faun uses Roman room names with no duplicates and Basilica has 28 nave columns", () => {
  const map = cityMap("pompeii");
  const faunBuilding = map.buildings.find((b) => b.name === "House of the Faun");
  assert.ok(faunBuilding, "House of the Faun building found");
  const faunBuilder = landmarkBuilders["pompeii/house-of-the-faun"]!;
  const mockOwn = [[
    { type: "living", name: "Living room", people: [] },
    { type: "kitchen", name: "Kitchen", people: [] },
    { type: "bath", name: "Bathroom", people: [] },
    { type: "bedroom", name: "Bedroom", people: [{ id: "marcus-satrius", name: "Marcus Satrius" }] },
  ]] as unknown as Parameters<typeof faunBuilder.plan>[2];
  const faunPlan = faunBuilder.plan(map, faunBuilding, mockOwn);
  const fp = planFootprint({
    rings: faunBuilding.rings, door: faunBuilding.rings[0]![0]!, base: 0.34, eave: faunPlan.eave,
    kind: "house", scale: RESIDENT_SCALE, floors: faunPlan.floors, spare: faunPlan.spare,
    storeys: faunPlan.storeys, rows: 2, axis: faunPlan.axis, hall: faunPlan.hall, fixtures: faunPlan.fixtures,
  });
  const roomNames = fp.floors.flat().map((r) => r.name);
  for (const banned of ["Living room", "Kitchen", "Bathroom", "Bedroom"]) {
    assert.equal(roomNames.includes(banned), false, "no modern room name: " + banned);
  }
  assert.ok(roomNames.some((n) => n.startsWith("Cubiculum")), "household bedroom renamed to Roman Cubiculum");
  assert.ok(roomNames.includes("Tablinum") && roomNames.includes("Culina"), "Roman room names present");
  const fixtureLabels = (fp.frame.fixtures ?? []).flatMap((f) => f.labels.map((l) => l.name));
  assert.equal(new Set(fixtureLabels).size, fixtureLabels.length, "fixture labels are unique");
  for (const lbl of fixtureLabels) {
    assert.equal(roomNames.includes(lbl), false, "fixture label does not duplicate room name: " + lbl);
  }
  assert.ok(fixtureLabels.some((l) => l.includes("Fauces")), "SW fauces populated");
  assert.ok(fixtureLabels.some((l) => l.includes("Tetrastyle")), "second atrium populated");

  // Basilica of Pompeii: 28 giant columns (12 N + 12 S + 2 E + 2 W) + 2 tribunal boxes = 30 boxes (180 faces).
  const basBuilding = map.buildings.find((b) => b.name === "Basilica of Pompeii");
  assert.ok(basBuilding, "Basilica building found");
  const basBuilder = landmarkBuilders["pompeii/basilica"]!;
  const basPlan = basBuilder.plan(map, basBuilding, []);
  const basFp = planFootprint({
    rings: basBuilding.rings, door: basBuilding.rings[0]![0]!, base: 0.34, eave: basPlan.eave,
    kind: "office", scale: RESIDENT_SCALE, floors: basPlan.floors, spare: basPlan.spare,
    storeys: basPlan.storeys, rows: 2, axis: basPlan.axis, hall: basPlan.hall, fixtures: basPlan.fixtures,
  });
  // Each box in citySolids emits 5 faces (top + 4 sides) -> 28 columns + 2 tribunal boxes = 30 * 5 = 150 faces.
  const basFaces = basFp.frame.fixtures?.[0]?.faces.length ?? 0;
  assert.equal(basFaces, 30 * 5, "Basilica draws 28 columns plus 2 tribunal plinths");
});

test("Pompeii horizon places pre-AD 79 Vesuvius, Sarno River and Bay of Naples at real distances and bearings", () => {
  const map = cityMap("pompeii");
  assert.ok(map.hasTerrain, "Pompeii carries in-city DEM terrain");
  assert.ok(map.horizon, "Pompeii carries far regional horizon");
  const hz = map.horizon!;
  let maxH = -1, maxI = 0, seaCells = 0, riverCells = 0;
  for (let i = 0; i < hz.heights.length; i++) {
    if (hz.heights[i]! > maxH) { maxH = hz.heights[i]!; maxI = i; }
    if (hz.biomes[i] === 1) seaCells++;
    if (hz.biomes[i] === 2) riverCells++;
  }
  const r = Math.floor(maxI / hz.cols), c = maxI % hz.cols;
  const [x0, x1, z0, z1] = hz.bounds;
  const px = x0 + ((x1 - x0) * c) / (hz.cols - 1);
  const pz = z0 + ((z1 - z0) * r) / (hz.rows - 1);
  const distM = Math.hypot(px, pz) * 2.4;
  const bearing = ((Math.atan2(px, -pz) * 180) / Math.PI + 360) % 360;
  const heightM = maxH * 2.4;
  assert.ok(distM >= 9000 && distM <= 10500, `Vesuvius summit distance ${distM.toFixed(0)} m is ~9.5-10 km`);
  assert.ok(bearing >= 322 && bearing <= 334, `Vesuvius summit bearing ${bearing.toFixed(1)} deg is NNW`);
  assert.ok(heightM >= 1800 && heightM <= 2000, `pre-AD 79 Vesuvius height ${heightM.toFixed(0)} m matches Cioni et al. 1999`);
  assert.ok(seaCells > 200, "AD 79 Bay of Naples sea cells baked");
  assert.ok(riverCells > 15, "AD 79 Sarno River cells baked");
});
