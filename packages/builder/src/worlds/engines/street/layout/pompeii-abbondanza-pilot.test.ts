// Targeted pilot controls for Via dell'Abbondanza east of Via Stabiana (street -> facade -> doorway -> Casa dei Ceii & Vetutius Placidus).
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { streetSurvey } from "./ancient-street-survey.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { housePlotId, pompeiiHouse } from "./pompeii-house-plan.ts";
import { resolvePompeiiPaintings } from "./pompeii-paintings-placements.ts";
import { POMPEII_ROOM_MAPPINGS } from "./pompeii-paintings-rooms.ts";

const map = cityMap("pompeii");

function buildingByPlot(plotId: string) {
  const hit = map.buildings.find((b) => housePlotId(b) === plotId);
  assert.ok(hit, `expected baked Pompeii plot ${plotId}`);
  return hit;
}

test("Via dell'Abbondanza east of Via Stabiana carries surveyed kerbs, stepping stones, fountains and water towers", () => {
  const survey = streetSurvey(map)!;
  assert.ok(survey, "Pompeii street survey loaded");

  // Kerbs must continue east of Via Stabiana fronting Casa dei Ceii (cx ~ 27) and Vetutius Placidus (cx ~ 58).
  const eastKerb = survey.kerbs("Via dell'Abbondanza", 58, 10);
  assert.ok(eastKerb, "Via dell'Abbondanza east kerb provenance present at I.8.8");
  assert.equal(eastKerb.source, "OSM way 192397270");

  // Documented eastern Via dell'Abbondanza crossings, fountains, and water towers from street-furniture-*.json.
  const catalogueIds = new Set(survey.sites.map((s) => s.catalogue?.id).filter(Boolean));
  for (const id of [
    "ss-abbondanza-citarista",
    "ss-abbondanza-paquius",
    "ss-abbondanza-i8-i9",
    "ss-abbondanza-i12",
    "ss-abbondanza-nocera",
    "fountain-osm-318033598",
    "fountain-osm-318033917",
    "fountain-osm-318033918",
    "fountain-via-nocera-abbondanza",
    "wt-11-abbondanza-e",
    "wt-12-abbondanza-nocera",
  ]) {
    assert.ok(catalogueIds.has(id), `expected eastern Via dell'Abbondanza street fixture ${id}`);
  }
});

test("Vetutius Placidus (I.8.8-9) and Bakery of Modestus (VII.1.36) carry framed masonry doorway jambs", () => {
  for (const plotId of ["r1-i8-p9", "r7-i1-p36"]) {
    const b = buildingByPlot(plotId);
    const plan = pompeiiHouse(b)!;
    const mesh = pompeiiHouseMesh(plan, true, undefined, { building: b });
    const jambOwners = [...mesh.owners.keys()].filter((k) => k.endsWith("/jambs"));
    assert.ok(jambOwners.length > 0, `expected masonry doorway jambs on ${plotId}`);
  }
});

test("Casa dei Ceii (I.6.15) carries attested First Style drafted-ashlar street facade relief", () => {
  const b = buildingByPlot("r1-i6-p15");
  const plan = pompeiiHouse(b)!;
  const mesh = pompeiiHouseMesh(plan, true, undefined, { building: b });
  const facadeOwner = mesh.owners.get("r1-i6-p15/facade/first-style");
  assert.ok(facadeOwner && facadeOwner.faces.length >= 16, "expected First Style drafted-ashlar facade faces on Casa dei Ceii");
});

test("non-poet Pompeii interiors draw a waterproof red-ochre lower dado band instead of flat monochrome walls", () => {
  const b = buildingByPlot("r1-i8-p9");
  const plan = pompeiiHouse(b)!;
  const mesh = pompeiiHouseMesh(plan, true, undefined, { building: b, wallCap: 3.05 });
  const wallFaces = [...mesh.owners.entries()]
    .filter(([k]) => k.startsWith("r1-i8-p9/1/wall/"))
    .flatMap(([, o]) => o.faces);
  assert.ok(wallFaces.length > 0, "expected interior wall faces in Placidus bar room 1");
  const lowerDado = wallFaces.filter((f) => {
    const [r, g, bVal] = f.paint.rgb;
    return f.paint.finish === "plaster" && r > 0.45 && r > g * 1.6 && g > bVal && Math.max(...f.points.map((p) => p[1] ?? 0)) <= 1.0;
  });
  assert.ok(lowerDado.length > 0, "expected waterproof red-ochre dado band (<= 1.0 m) in Placidus room 1");
});

test("Casa dei Ceii (I.6.15) and Vetutius Placidus (I.8.8-9) bind room wall and floor paintings to real P-LOD surfaces", () => {
  const placed = resolvePompeiiPaintings(map);
  const ceii = buildingByPlot("r1-i6-p15");
  const placidus = buildingByPlot("r1-i8-p9");

  const ceiiQuads = placed.quads.filter((q) => q.buildingIndex === ceii.index && q.tier === "room");
  const placidusQuads = placed.quads.filter((q) => q.buildingIndex === placidus.index && q.tier === "room");
  assert.ok(ceiiQuads.length >= 12, `expected >= 12 room painting quads in Casa dei Ceii, got ${ceiiQuads.length}`);
  assert.ok(placidusQuads.length >= 12, `expected >= 12 room painting quads in Vetutius Placidus, got ${placidusQuads.length}`);

  const mappedPlots = new Set(POMPEII_ROOM_MAPPINGS.map((r) => r.plotId));
  assert.ok(mappedPlots.has("r1-i6-p15"), "Casa dei Ceii recorded in POMPEII_ROOM_MAPPINGS");
  assert.ok(mappedPlots.has("r1-i8-p9"), "Vetutius Placidus recorded in POMPEII_ROOM_MAPPINGS");

  // CIL IV 7241 must sit on a real Placidus facade pier and stay clear of its wide shop doorway.
  const cil7241 = placed.inscriptions.find((x) => x.record.id === "CIL IV 7241");
  assert.ok(cil7241, "CIL IV 7241 placed");
  assert.equal(cil7241.buildingIndex, placidus.index, "CIL IV 7241 bound to Vetutius Placidus building");
});
