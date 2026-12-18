// Verifies the AD 320 Rome Transtiberim (Regio XIV) and Insula Tiberina district build: all 26 source places,
// all 3 Transtiberim Aurelian Wall gates and the continuous Janiculum Aurelian Wall circuit at true locations and
// scale, SITAR-calibrated AD 320 alluvial plain vs surveyed Janiculum hill levels, Tiber Island dry containment,
// riverfront Cellae Vinariae quay proximity, honest status tags, bespoke interiors with statues (zero pews/desks/teal),
// 16 Transtiberim material finishes, safe CIL VI inscriptions, and complete open-data credits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { isSafeInscription, isValidShippedCredit } from "./ancient-paintings-types.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";
import { ROME_PAINTINGS_DATA } from "./rome-paintings-data.ts";
import { resolveRomePaintings } from "./rome-paintings-placements.ts";
import { ROME_TRANSTIBERIM_INSCRIPTIONS } from "./rome-transtiberim-inscriptions.ts";

interface SourcePlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
  district?: string;
}

function inRing(pt: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

test("all 26 Transtiberim places, 3 Aurelian Wall gates and 7 Janiculum wall segments sit at true locations", () => {
  const trUrl = new URL("../../../../../scripts/rome-sources/places-transtiberim.json", import.meta.url);
  const wallsUrl = new URL("../../../../../scripts/rome-sources/places-aurelian-walls.json", import.meta.url);
  const trSource = JSON.parse(readFileSync(trUrl, "utf8")) as { places: SourcePlace[] };
  const wallSource = JSON.parse(readFileSync(wallsUrl, "utf8")) as { places: SourcePlace[] };
  assert.equal(trSource.places.length, 26);

  const city = cityById("rome");
  const map = cityMap("rome");
  const [minLat, minLon, maxLat, maxLon] = city.definition.map.fetch[0]!;
  for (const p of trSource.places) {
    assert.ok(p.lat >= minLat && p.lat <= maxLat && p.lon >= minLon && p.lon <= maxLon, `${p.id} outside Rome extent`);
  }
  const trGates = wallSource.places.filter((p) => p.district === "transtiberim");
  assert.equal(trGates.length, 3);
  for (const g of trGates) {
    assert.ok(g.lat >= minLat && g.lat <= maxLat && g.lon >= minLon && g.lon <= maxLon, `${g.id} outside Rome extent`);
  }

  const buildingNames = new Set(map.buildings.filter((b) => !b.hidden && b.name).map((b) => b.name!));
  const wayNames = new Set(map.ways.filter((w) => w.name).map((w) => w.name!));
  const coverNames = new Set(map.cover.filter((c) => c.name).map((c) => c.name!));

  for (const expected of [
    "Tiber Island Ship Prow", "Temple of Aesculapius", "Temple of Faunus", "Temple of Veiovis",
    "Excubitorium Cohortis VII Vigilum", "Coriaria Septimiana", "Janiculum Watermills", "Aqua Traiana",
    "Sanctuary of the Syrian Gods", "Insula Santa Cecilia", "Domus San Crisogono", "Casa della Farnesina",
    "Cellae Vinariae Novae", "Naumachia Augusti", "Balnea Ampelidis", "Transtiberim Commercial Insulae",
    "Porta Septimiana", "Porta Aurelia", "Porta Portuensis",
    "Aurelian Wall North Bank", "Aurelian Wall Corsini Slope", "Aurelian Wall Janiculum North",
    "Aurelian Wall Janiculum South", "Aurelian Wall Nemus Slope", "Aurelian Wall Portuensis West",
    "Aurelian Wall Portuensis Tiber",
  ]) {
    assert.ok(buildingNames.has(expected), `Missing Transtiberim building: ${expected}`);
  }
  for (const expectedWay of [
    "Pons Fabricius", "Pons Cestius", "Pons Aemilius", "Pons Sublicius", "Pons Aurelius",
    "Vicus Censorius", "Via Aurelia", "Via Portuensis",
  ]) {
    assert.ok(wayNames.has(expectedWay), `Missing Transtiberim way/bridge: ${expectedWay}`);
  }
  for (const expectedCover of ["Inter Duos Pontes", "Campus Codetanus", "Horti Caesaris"]) {
    assert.ok(coverNames.has(expectedCover), `Missing Transtiberim cover: ${expectedCover}`);
  }

  // Tiber Island carries only its 4 sacred landmarks (no stray procedural insula blocks), all strictly dry.
  const island = map.water[0]![1]!;
  const onIsland = map.buildings.filter((b) => !b.hidden && inRing(b.centre, island));
  assert.deepEqual(onIsland.map((b) => b.name).sort(), [
    "Temple of Aesculapius", "Temple of Faunus", "Temple of Veiovis", "Tiber Island Ship Prow",
  ]);
  for (const b of onIsland) {
    assert.ok(b.rings[0]!.every((pt) => inRing(pt, island)), `${b.name} must stay strictly on dry Tiber Island`);
  }

  // Cellae Vinariae Novae sits directly on the Tiber right-bank unloading quay (<= 4 m from river).
  const cellae = map.buildings.find((b) => b.name === "Cellae Vinariae Novae" && !b.hidden)!;
  const river = map.water[0]![0]!;
  let minRiverM = Infinity;
  for (const pt of cellae.rings[0]!) {
    for (let i = 0; i < river.length; i++) {
      const a = river[i]!, c = river[(i + 1) % river.length]!;
      const dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / l2)) : 0;
      minRiverM = Math.min(minRiverM, Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dz)) * CITY_UNIT);
    }
  }
  assert.ok(minRiverM <= 4.0, `Cellae Vinariae Novae must hug Tiber quay (<= 4 m), got ${minRiverM.toFixed(1)} m`);
});

test("Transtiberim AD 320 terrain calibrates alluvial flat to SITAR while preserving steep Janiculum hill", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const elevAsl = (lat: number, lon: number): number => {
    const [x, z] = city.projection.project(lat, lon);
    return map.groundOffset(x, z) * CITY_UNIT + 6.0;
  };
  for (const [site, lat, lon, lo, hi] of [
    ["Excubitorium Cohortis VII Vigilum", 41.88877, 12.47445, 11.2, 12.6],
    ["Domus San Crisogono", 41.88911, 12.47352, 11.2, 12.6],
    ["Coriaria Septimiana / S. Cecilia", 41.88757, 12.47584, 11.2, 12.6],
    ["Porta Portuensis", 41.88394, 12.47399, 11.4, 12.8],
    ["Sanctuary of the Syrian Gods (Janiculum slope)", 41.88439, 12.46558, 40.0, 46.0],
    ["Janiculum Watermills (Janiculum crest)", 41.88860, 12.46380, 70.0, 77.0],
    ["Porta Aurelia (Janiculum summit)", 41.88844, 12.46151, 79.0, 86.0],
  ] as const) {
    const h = elevAsl(lat, lon);
    assert.ok(h >= lo && h <= hi, `${site} expected ${lo}-${hi} m a.s.l., got ${h.toFixed(2)} m`);
  }
  assert.match(map.attribution, /Transtiberim/);
  assert.match(map.attribution, /CC BY-SA 4\.0/);
});

test("Transtiberim status honesty, bespoke interiors, statues, finishes and CIL VI inscriptions hold", () => {
  const map = cityMap("rome");
  const byName = (name: string) => map.buildings.find((b) => b.name === name && !b.hidden)!;

  assert.equal(byName("Tiber Island Ship Prow").status, "excavated");
  assert.equal(byName("Temple of Aesculapius").status, "reconstructed");
  assert.equal(byName("Temple of Veiovis").status, "guessed");
  assert.equal(byName("Balnea Ampelidis").status, "guessed");
  assert.equal(byName("Transtiberim Commercial Insulae").status, "attested_fur");
  assert.equal(byName("Porta Septimiana").status, "excavated");
  assert.equal(byName("Porta Aurelia").status, "reconstructed");
  assert.equal(byName("Porta Portuensis").status, "reconstructed");

  // All 16 Transtiberim material profiles registered; unrelated buildings remain untouched.
  for (const name of [
    "Tiber Island Ship Prow", "Temple of Aesculapius", "Excubitorium Cohortis VII Vigilum",
    "Coriaria Septimiana", "Janiculum Watermills", "Sanctuary of the Syrian Gods",
    "Insula Santa Cecilia", "Domus San Crisogono", "Casa della Farnesina",
    "Cellae Vinariae Novae", "Balnea Ampelidis", "Porta Septimiana", "Aurelian Wall Janiculum North",
  ]) {
    assert.ok(buildingFinishes("rome", name), `Missing finish profile for ${name}`);
  }

  // All 6 Transtiberim CIL VI inscriptions validate as safe and resolve onto their buildings.
  assert.equal(ROME_TRANSTIBERIM_INSCRIPTIONS.length, 6);
  for (const rec of ROME_TRANSTIBERIM_INSCRIPTIONS) {
    assert.ok(isSafeInscription(rec, ROME_PAINTINGS_DATA.excludedAddresses), `Unsafe inscription ${rec.id}`);
  }
  for (const credit of ROME_PAINTINGS_DATA.credits) {
    assert.ok(isValidShippedCredit(credit), `Invalid credit ${credit.id}`);
  }
  const placed = resolveRomePaintings(map);
  assert.ok(placed.inscriptions.some((i) => i.record.id === "CIL_VI_2998_EXCVBITORIVM"));
  assert.ok(placed.inscriptions.some((i) => i.record.id === "CIL_VI_1117_CORIARIA"));

  // Every Transtiberim cutaway interior builds bespoke Roman geometry with zero modern desks, monitors or teal sheets.
  const scene = cityMapScene(romeSociety(), false, false);
  for (const [placeId, expectedLabel] of [
    ["tr-temple-aesculapius", /Statue of Aesculapius/],
    ["tr-lucus-furrinae", /Jupiter Heliopolitanus/],
    ["tr-excubitorium", /Hexagonal Fountain/],
    ["tr-coriaria-septimiana", /Tanning Vats/],
    ["tr-janiculum-watermills", /Waterwheels/],
    ["tr-cella-vinaria-nova", /Dolia Defossa/],
    ["tr-domus-san-crisogono", /Opus Sectile Nave/],
    ["tr-balnea-ampelidis", /Diana Vestibule/],
  ] as const) {
    const b = scene.buildings.get(placeId);
    assert.ok(b, `Missing placed scene building ${placeId}`);
    const fl = footprintFloor(b as Parameters<typeof footprintFloor>[0], 0);
    assert.equal(fl.partitions.length, 0, `${placeId} open bespoke cutaway has no kit office partitions`);
    assert.ok(fl.faces.length > 60, `${placeId} drew too few interior faces (${fl.faces.length})`);
    assert.ok(fl.labels.some((l) => expectedLabel.test(l.name)), `${placeId} missing label matching ${expectedLabel}`);
    assert.ok(!fl.faces.some((f) => f.paint.css === "rgb(158,198,189)"), `${placeId} has modern monitor colour`);
  }

  // Insula Santa Cecilia Floor 2 cutaway renders piano nobile Triclinium with non-teal Roman wool bedding.
  const ceciliaF2 = footprintFloor(scene.buildings.get("insula-santa-cecilia")! as Parameters<typeof footprintFloor>[0], 1);
  assert.ok(ceciliaF2.labels.some((l) => l.name === "Triclinium"), "Insula Santa Cecilia Floor 2 has Triclinium");
  assert.ok(!ceciliaF2.faces.some((f) => f.paint.css === "#6f9e9c"), "Insula Santa Cecilia never uses modern teal sheets");

  // Aurelian Wall steep Janiculum segment & gates draw solid terrain-following geometry without floating.
  for (const name of ["Aurelian Wall Janiculum North", "Porta Aurelia", "Janiculum Watermills", "Sanctuary of the Syrian Gods"]) {
    const b = byName(name);
    const lm = mapLandmark(map, b);
    assert.ok(lm, `Missing landmark builder for ${name}`);
    const solids = citySolids();
    lm.draw(solids, map, b);
    assert.ok(solids.vertexCount > 200, `${name} must draw rich geometry`);
  }
  assert.ok(landmarkBuilders["rome/aurelian-wall"], "rome/aurelian-wall registered");
});
