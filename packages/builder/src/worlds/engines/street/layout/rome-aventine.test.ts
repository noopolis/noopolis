// Verifies the AD 320 Rome Aventine, Emporium, Testaccio and Piscina Publica (Regiones XII-XIII) district build:
// all 30 source places, flagship Insula Emporii, 2 southern Aurelian Wall gates (Porta Ostiensis and pre-1538 Porta
// Ardeatina) and 13 southern Aurelian Wall segments at true Lanciani/SITAR locations and scale, SITAR-calibrated AD
// 320 plain & valley levels vs surveyed hill summits, AD 320 phase guards (buried Domus di Vigna Guidi, dry Piscina
// Publica square, pre-Honorian 7.5 m Aurelian curtain, 35 m circular domed Baths of Caracalla caldarium, 36.4 m white
// Luna marble Pyramid of Cestius), Emporium bank proximity, honest status tags, bespoke interiors with statues (zero
// pews/desks/monitors/teal), 23 Aventine material finishes, 7 safe CIL VI inscriptions, and <= 84k inline vertex budget.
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
import { ROME_AVENTINE_INSCRIPTIONS } from "./rome-aventine-inscriptions.ts";
import { ROME_PAINTINGS_DATA } from "./rome-paintings-data.ts";
import { resolveRomePaintings } from "./rome-paintings-placements.ts";

interface SourcePlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
  district?: string;
}

const AVENTINE_LANDMARK_NAMES = [
  "Baths of Caracalla", "Baths of Caracalla Cistern", "Mithraeum of the Baths of Caracalla",
  "Domus di Vigna Guidi", "Domus Cilonis", "Temple of Bona Dea Subsaxana",
  "Castra Cohortis IV Vigilum", "Porta Naevia", "Servian Wall Piazza Albania", "Servian Wall Santa Balbina",
  "Emporium River Port", "Porticus Aemilia", "Horrea Galbana", "Horrea Lolliana",
  "Monte Testaccio", "Pyramid of Gaius Cestius", "Arco di San Lazzaro", "Insula Emporii",
  "Temple of Diana Aventina", "Temple of Minerva Aventina", "Temple of Juno Regina Aventina",
  "Temple of Ceres, Liber and Libera", "Temple of Mercury", "Dolocenum",
  "Mithraeum beneath Santa Prisca", "Baths of Decius", "Baths of Licinius Sura",
  "Privata Traiani", "Domus Aventino", "Casa Bellezza", "Porta Trigemina",
  "Porta Ostiensis", "Porta Ardeatina",
  "Aurelian Wall Testaccio Tiber", "Aurelian Wall Testaccio South", "Aurelian Wall Testaccio East",
  "Aurelian Wall Cestius West", "Aurelian Wall Cestius East", "Aurelian Wall Ostiensis East",
  "Aurelian Wall San Saba South", "Aurelian Wall Aventine Salient", "Aurelian Wall Vigna Cavalieri",
  "Aurelian Wall Ardeatina West", "Aurelian Wall Ardeatina East", "Aurelian Wall Postern South",
  "Aurelian Wall Appia Approach",
] as const;

test("all 30 Aventine places, Insula Emporii, 2 southern Aurelian gates and 13 wall segments sit at true AD 320 locations", () => {
  const avUrl = new URL("../../../../../scripts/rome-sources/places-aventine.json", import.meta.url);
  const wallsUrl = new URL("../../../../../scripts/rome-sources/places-aurelian-walls.json", import.meta.url);
  const avSource = JSON.parse(readFileSync(avUrl, "utf8")) as { places: SourcePlace[] };
  const wallSource = JSON.parse(readFileSync(wallsUrl, "utf8")) as { places: SourcePlace[] };
  assert.equal(avSource.places.length, 30);

  const city = cityById("rome");
  const map = cityMap("rome");
  const [minLat, minLon, maxLat, maxLon] = city.definition.map.fetch[0]!;
  for (const p of avSource.places) {
    assert.ok(p.lat >= minLat && p.lat <= maxLat && p.lon >= minLon && p.lon <= maxLon, `${p.id} outside Rome extent`);
  }
  const avGates = wallSource.places.filter((p) => p.district === "aventine");
  assert.equal(avGates.length, 2);
  for (const g of avGates) {
    assert.ok(g.lat >= minLat && g.lat <= maxLat && g.lon >= minLon && g.lon <= maxLon, `${g.id} outside Rome extent`);
  }

  const buildingNames = new Set(map.buildings.filter((b) => !b.hidden && b.name).map((b) => b.name!));
  const wayNames = new Set(map.ways.filter((w) => w.name).map((w) => w.name!));
  const coverNames = new Set(map.cover.filter((c) => c.name).map((c) => c.name!));

  for (const expected of AVENTINE_LANDMARK_NAMES) {
    assert.ok(buildingNames.has(expected), `Missing Aventine building: ${expected}`);
  }
  for (const expectedWay of [
    "Via Ostiensis", "Clivus Publicius", "Vicus Armilustri", "Vicus Piscinae Publicae",
    "Via Ardeatina", "Via Nova Antoniniana", "Via Appia",
  ]) {
    assert.ok(wayNames.has(expectedWay), `Missing Aventine way: ${expectedWay}`);
  }
  for (const expectedCover of ["Piscina Publica", "Armilustrium", "Horti Thermarum Antoninianarum"]) {
    assert.ok(coverNames.has(expectedCover), `Missing Aventine cover: ${expectedCover}`);
  }

  // Piscina Publica is an open travertine square in AD 320 (pool gone by Festus's time; zero swimming pool water).
  const piscinaCover = map.cover.find((c) => c.name === "Piscina Publica");
  assert.equal(piscinaCover?.kind, "square", "Piscina Publica must be an open square cover, not water");

  // Porta Ardeatina sits on Lanciani's pre-1538 Via Ardeatina crossing (west of the separate east postern at 12.4971).
  const ardArea = city.areas.find((a) => a.id === "porta-ardeatina")!;
  const [, ardLon] = city.projection.unproject(ardArea.at[0], ardArea.at[1]);
  assert.ok(ardLon > 12.4915 && ardLon < 12.4935, `Porta Ardeatina must sit on Lanciani crossing, got lon ${ardLon.toFixed(5)}`);

  // Emporium River Port hugs the dry left bank of the Tiber (<= 6 m from water edge).
  const emp = map.buildings.find((b) => b.name === "Emporium River Port" && !b.hidden)!;
  const river = map.water[0]![0]!;
  let minRiverM = Infinity;
  for (const pt of emp.rings[0]!) {
    for (let i = 0; i < river.length; i++) {
      const a = river[i]!, c = river[(i + 1) % river.length]!;
      const dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / l2)) : 0;
      minRiverM = Math.min(minRiverM, Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dz)) * CITY_UNIT);
    }
  }
  assert.ok(minRiverM <= 6.0, `Emporium River Port must hug Tiber bank (<= 6 m), got ${minRiverM.toFixed(1)} m`);
});

test("Aventine AD 320 terrain calibrates Emporium plain and Via Nova to SITAR while preserving hills and Monte Testaccio", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const elevAsl = (lat: number, lon: number): number => {
    const [x, z] = city.projection.project(lat, lon);
    return map.groundOffset(x, z) * CITY_UNIT + 6.0;
  };
  for (const [site, lat, lon, lo, hi] of [
    ["Emporium River Port", 41.88110, 12.47302, 9.8, 12.6],
    ["Horrea Galbana (Emporium plain)", 41.87945, 12.47575, 12.2, 13.8],
    ["Pyramid of Gaius Cestius", 41.87642, 12.48084, 11.5, 14.2],
    ["Monte Testaccio DTM summit", 41.87605, 12.47542, 36.0, 43.0],
    ["Temple of Diana Aventina (Greater Aventine)", 41.88368, 12.48078, 39.5, 45.5],
    ["Castra Cohortis IV Vigilum (Lesser Aventine)", 41.87860, 12.48564, 38.0, 44.0],
    ["Baths of Caracalla terrace", 41.87928, 12.49308, 24.0, 28.0],
  ] as const) {
    const h = elevAsl(lat, lon);
    assert.ok(h >= lo && h <= hi, `${site} expected ${lo}-${hi} m a.s.l., got ${h.toFixed(2)} m`);
  }
  assert.match(map.attribution, /Aventine/);
  assert.match(map.attribution, /Piscina Publica/);
  assert.match(map.attribution, /CC BY-SA 4\.0/);
});

test("Aventine AD 320 phase guards, status honesty, interiors, statues, finishes, inscriptions and <=84k budget hold", () => {
  const map = cityMap("rome");
  const byName = (name: string) => map.buildings.find((b) => b.name === name && !b.hidden)!;

  // Honest status labels from plans-aventine-*.json.
  assert.equal(byName("Baths of Caracalla").status, "excavated");
  assert.equal(byName("Porticus Aemilia").status, "excavated");
  assert.equal(byName("Horrea Galbana").status, "attested_fur");
  assert.equal(byName("Horrea Lolliana").status, "attested_fur");
  assert.equal(byName("Temple of Diana Aventina").status, "reconstructed");
  assert.equal(byName("Temple of Ceres, Liber and Libera").status, "reconstructed");
  assert.equal(byName("Dolocenum").status, "excavated");
  assert.equal(byName("Pyramid of Gaius Cestius").status, "excavated");
  assert.equal(byName("Porta Ostiensis").status, "reconstructed");
  assert.equal(byName("Porta Ardeatina").status, "reconstructed");
  // The plan caps the label: typological plans bake "reconstructed", published-plan reconstructions at most "attested_fur".
  for (const name of ["Castra Cohortis IV Vigilum", "Privata Traiani", "Baths of Decius", "Domus Cilonis",
    "Servian Wall Piazza Albania", "Servian Wall Santa Balbina", "Aurelian Wall Cestius East"]) {
    assert.equal(byName(name).status, "reconstructed", name);
  }

  // AD 320 phase guards:
  // 1) Domus di Vigna Guidi buried under Baths of Caracalla terrace since AD 212 (ruin, <= 1.5 m, noDoor, zero household).
  const vigna = byName("Domus di Vigna Guidi");
  assert.equal(vigna.use, "ruin", "Domus di Vigna Guidi must be a buried ruin in AD 320");
  assert.ok((vigna.top - vigna.base) * CITY_UNIT <= 1.6, "Domus di Vigna Guidi must stay <= 1.5 m buried stubs");
  assert.equal(mapLandmark(map, vigna)?.noDoor, true, "Domus di Vigna Guidi must have no active door");

  // 2) Southern Aurelian Wall pre-Honorian 7.5 m curtain (not 12 m Honorian) and GPU-instanced projecting towers.
  const wallE = byName("Aurelian Wall Ostiensis East");
  assert.ok((wallE.top - wallE.base) * CITY_UNIT <= 8.5, "AD 320 southern Aurelian Wall must stand at ~7.5 m");
  const wallSolids = citySolids();
  wallSolids.instances = [];
  mapLandmark(map, wallE)!.draw(wallSolids, map, wallE);
  assert.ok(wallSolids.instances.length >= 6, `Aurelian Wall must GPU-instance towers, got ${wallSolids.instances.length}`);

  // 3) Pyramid of Gaius Cestius true 36.4 m white marble pyramid height & Baths of Caracalla 38 m domed caldarium.
  const pyr = byName("Pyramid of Gaius Cestius");
  assert.ok((pyr.top - pyr.base) * CITY_UNIT >= 35.5, "Pyramid of Cestius must rise to ~36.4 m");
  const caracalla = byName("Baths of Caracalla");
  assert.equal(caracalla.roof, "dome", "Baths of Caracalla must declare dome roof for circular caldarium");
  assert.ok((caracalla.top - caracalla.base) * CITY_UNIT >= 36.0, "Baths of Caracalla must rise to ~38 m");

  // All 23 Aventine material profiles registered under rome.buildings.
  for (const name of [
    "Baths of Caracalla", "Baths of Decius", "Baths of Licinius Sura", "Emporium River Port",
    "Porticus Aemilia", "Horrea Galbana", "Horrea Lolliana", "Monte Testaccio",
    "Pyramid of Gaius Cestius", "Temple of Diana Aventina", "Temple of Ceres, Liber and Libera",
    "Dolocenum", "Mithraeum beneath Santa Prisca", "Mithraeum of the Baths of Caracalla",
    "Castra Cohortis IV Vigilum", "Domus Cilonis", "Domus Aventino", "Privata Traiani",
    "Domus di Vigna Guidi", "Insula Emporii", "Servian Wall Piazza Albania", "Porta Ostiensis",
    "Aurelian Wall Ostiensis East",
  ]) {
    assert.ok(buildingFinishes("rome", name), `Missing finish profile for ${name}`);
  }

  // All 7 Aventine CIL VI inscriptions validate as safe and resolve onto their buildings.
  assert.equal(ROME_AVENTINE_INSCRIPTIONS.length, 7);
  for (const rec of ROME_AVENTINE_INSCRIPTIONS) {
    assert.ok(isSafeInscription(rec, ROME_PAINTINGS_DATA.excludedAddresses), `Unsafe inscription ${rec.id}`);
  }
  for (const credit of ROME_PAINTINGS_DATA.credits) {
    assert.ok(isValidShippedCredit(credit), `Invalid credit ${credit.id}`);
  }
  const placed = resolveRomePaintings(map);
  assert.ok(placed.inscriptions.some((i) => i.record.id === "CIL_VI_1374_CESTIUS"));
  assert.ok(placed.inscriptions.some((i) => i.record.id === "CIL_VI_30855_GALBANA"));
  assert.ok(placed.inscriptions.some((i) => i.record.id === "CIL_VI_406_DOLOCENUM"));

  // Every Aventine placed cutaway interior builds bespoke Roman geometry with zero modern monitors or teal sheets.
  const scene = cityMapScene(romeSociety(), false, false);
  assert.equal(scene.buildings.has("domus-vigna-guidi"), false, "buried Domus di Vigna Guidi must host zero household");
  for (const [placeId, expectedLabel] of [
    ["av-thermae-caracallae", /Farnese Hercules/],
    ["av-emporium", /Treadwheel crane/],
    ["av-porticus-aemilia", /Suspensurae Annona/],
    ["av-horrea-galbana", /Bronze Modius/],
    ["av-temple-diana", /Cult statue of Diana/],
    ["av-dolocenum", /Jupiter Dolichenus/],
    ["av-mithraeum-santa-prisca", /Mithras Tauroctony/],
    ["av-mithraeum-caracalla", /Fossa Sanguinis/],
    ["av-castra-vigilum-iv", /Bronze Siphones/],
  ] as const) {
    const b = scene.buildings.get(placeId);
    assert.ok(b, `Missing placed scene building ${placeId}`);
    const fl = footprintFloor(b as Parameters<typeof footprintFloor>[0], 0);
    assert.equal(fl.partitions.length, 0, `${placeId} open bespoke cutaway has no kit office partitions`);
    assert.ok(fl.faces.length > 50, `${placeId} drew too few interior faces (${fl.faces.length})`);
    assert.ok(fl.labels.some((l) => expectedLabel.test(l.name)), `${placeId} missing label matching ${expectedLabel}`);
    assert.ok(!fl.faces.some((f) => f.paint.css === "rgb(158,198,189)"), `${placeId} has modern monitor colour`);
  }

  // Insula Emporii Floor 2 cutaway renders Triclinium with non-teal Roman wool bedding.
  const emporiiF2 = footprintFloor(scene.buildings.get("insula-emporii")! as Parameters<typeof footprintFloor>[0], 1);
  assert.ok(emporiiF2.labels.some((l) => l.name === "Triclinium"), "Insula Emporii Floor 2 has Triclinium");
  assert.ok(!emporiiF2.faces.some((f) => f.paint.css === "#6f9e9c"), "Insula Emporii never uses modern teal sheets");

  // All 46 Aventine landmarks stay within the per-district inline vertex budget (<= 84,000: the 80,000 of the first
  // build plus the river barges at the Emporium and the terrain-following Monte Testaccio sherd skin).
  let avInline = 0;
  for (const name of AVENTINE_LANDMARK_NAMES) {
    const b = byName(name);
    const lm = mapLandmark(map, b);
    assert.ok(lm, `Missing landmark builder for ${name}`);
    const solids = citySolids();
    solids.instances = [];
    lm.draw(solids, map, b);
    avInline += solids.vertexCount;
    const minVerts = name === "Domus di Vigna Guidi" ? 120 : 180;
    assert.ok(solids.vertexCount >= minVerts, `${name} drew too few vertices (${solids.vertexCount})`);
  }
  assert.ok(avInline <= 84_000, `Aventine per-district inline vertex budget (<=84k) exceeded: ${avInline}`);
  assert.ok(landmarkBuilders["rome/baths-of-caracalla"], "rome/baths-of-caracalla registered");
});
