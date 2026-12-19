// Verifies every Pompeii AD 79 landmark resolves to its surveyed map building, builds finite exterior solids,
// plans interior rooms/fixtures inside its footprint, and that Pompeii's housing typologies match real homes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, footprintGrid, inFootprint, planFootprint, pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { homePlan, typologyOf } from "./city-map-homes.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y, RESIDENT_SCALE } from "./city-map-levels.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { cityById } from "./city-registry.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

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

  // Basilica of Pompeii: open 5-space P-LOD plan with 28-column nave, aisles, raised tribunal and chalcidicum.
  const basBuilding = map.buildings.find((b) => b.name === "Basilica of Pompeii");
  assert.ok(basBuilding, "Basilica building found");
  const basBuilder = landmarkBuilders["pompeii/basilica"]!;
  const basPlan = basBuilder.plan(map, basBuilding, []);
  const basFp = planFootprint({
    rings: basBuilding.rings, door: basBuilding.rings[0]![0]!, base: 0.34, eave: basPlan.eave,
    kind: "office", scale: RESIDENT_SCALE, floors: basPlan.floors, spare: basPlan.spare,
    storeys: basPlan.storeys, rows: 2, axis: basPlan.axis, hall: basPlan.hall, fixtures: basPlan.fixtures,
    ...(basPlan.openFloors && { openFloors: basPlan.openFloors }),
    ...(basPlan.fill !== undefined && { fill: basPlan.fill }),
  });
  const basFix = basFp.frame.fixtures?.[0];
  assert.ok((basFix?.faces.length ?? 0) >= 1000, "Basilica draws full 28-column nave, tribunal and chalcidicum");
  const basLabels = (basFix?.labels ?? []).map((l) => l.name);
  assert.ok(basLabels.includes("28-Column Open Nave"), "Basilica labels 28-column nave");
  assert.ok(basLabels.includes("Judicial Tribunal (Suggestus)"), "Basilica labels western tribunal");
  assert.ok(basLabels.includes("Chalcidicum Vestibule"), "Basilica labels eastern chalcidicum");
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

test("Triangular Forum leaves outdoor plaza unburied at terrain grade and bath domes clear gable roofs", () => {
  const map = cityMap("pompeii");
  // 1. Triangular Forum is outdoor: true; no solid slab may sit above ground across open plaza walker spots.
  const tf = map.buildings.find((b) => b.name === "Triangular Forum");
  assert.ok(tf, "Triangular Forum building found");
  const tfSolids = citySolids();
  landmarkBuilders["pompeii/triangular-forum"]!.draw(tfSolids, map, tf);
  const openPlaza: readonly Point2[] = [
    [-18, 126], [-22, 127], [-28, 110], [-22, 108], [-27, 123], [-15, 125], [-19, 129],
  ];
  for (const pt of openPlaza) {
    const grade = GROUND_Y + map.groundOffset(pt[0], pt[1]);
    for (const face of tfSolids.faces) {
      const ring = face.points.map(([x, , z]): Point2 => [x!, z!]);
      if (ring.length >= 3 && pointInRing(pt, ring)) {
        const maxY = Math.max(...face.points.map((p) => p[1]!));
        assert.ok(maxY <= grade + 0.05, `Triangular Forum face covers outdoor plaza at ${pt} (y=${maxY.toFixed(2)} vs grade=${grade.toFixed(2)})`);
      }
    }
  }

  // 2. Bath domes must stay horizontally clear of gabled terracotta roof slopes (no dome clipping through roof ridge).
  const parseHex = (h: string): [number, number, number] => [
    parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255,
  ];
  const sameColor = (rgb: readonly number[], h: string): boolean => {
    const c = parseHex(h);
    return Math.hypot(rgb[0]! - c[0], rgb[1]! - c[1], rgb[2]! - c[2]) < 0.02;
  };
  for (const [name, id] of [["Balneae et palaestra", "pompeii/palaestra-baths"], ["Central Baths", "pompeii/central-baths"]] as const) {
    const b = map.buildings.find((x) => x.name === name);
    assert.ok(b, name + " building found");
    const m = citySolids();
    landmarkBuilders[id]!.draw(m, map, b);
    const roofSlopes = m.faces.filter((f) =>
      sameColor(f.paint.rgb, C.terracotta) && Math.max(...f.points.map((p) => p[1]!)) - Math.min(...f.points.map((p) => p[1]!)) > 0.3);
    const domeFaces = m.faces.filter((f) =>
      sameColor(f.paint.rgb, C.terracottaDark) && Math.max(...f.points.map((p) => p[1]!)) - Math.min(...f.points.map((p) => p[1]!)) > 0.15);
    // The Central Baths were a building site in AD 79 (Mau 1899 ch. XXIX), so only the finished baths need a roof and dome.
    if (name !== "Central Baths") assert.ok(roofSlopes.length >= 2 && domeFaces.length >= 4, `${name} draws both gable roof and dome`);
    for (const df of domeFaces) {
      const dRing = df.points.map(([x, , z]): Point2 => [x!, z!]);
      const cx = dRing.reduce((s, p) => s + p[0], 0) / dRing.length;
      const cz = dRing.reduce((s, p) => s + p[1], 0) / dRing.length;
      for (const rf of roofSlopes) {
        const rRing = rf.points.map(([x, , z]): Point2 => [x!, z!]);
        assert.equal(rRing.length >= 3 && (pointInRing([cx, cz], rRing) || dRing.some((p) => pointInRing(p, rRing))), false,
          `${name} dome clips gable roof slope`);
      }
    }
  }

  // 3. All 5 district landmarks stay strictly inside their P-LOD footprints (<= 0.1 m overhang).
  for (const [name, id] of [
    ["Temple of Venus", "pompeii/temple-of-venus"],
    ["Central Baths", "pompeii/central-baths"],
    ["Balneae et palaestra", "pompeii/palaestra-baths"],
    ["Area et porticus of Vibius Vinicus", "pompeii/samnite-palaestra"],
    ["Triangular Forum", "pompeii/triangular-forum"],
  ] as const) {
    const b = map.buildings.find((x) => x.name === name)!;
    const m = citySolids();
    landmarkBuilders[id]!.draw(m, map, b);
    let maxOverM = 0;
    for (const f of m.faces) {
      for (const [x, , z] of f.points) {
        if (!inFootprint([x!, z!], b.rings)) {
          maxOverM = Math.max(maxOverM, nearestOnRing([x!, z!], b.rings[0]!).distance * 2.4);
        }
      }
    }
    assert.ok(maxOverM <= 0.1, `${name} overhangs P-LOD footprint by ${maxOverM.toFixed(2)} m`);
  }
});
