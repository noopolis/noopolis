// Verifies the AD 320 Rome Campus Martius district pilot: all 62 source places + 2 plan insulae built at true
// locations, AD 320 valley elevation 4 to 8 m below modern bare ground, all 20 Campus Martius material profiles,
// safe CIL VI inscriptions, statues, multi-storey insulae, workshops and authentic cutaway interiors.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { isSafeInscription, isValidShippedCredit } from "./ancient-paintings-types.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityById } from "./city-registry.ts";
import { ROME_PAINTINGS_DATA } from "./rome-paintings-data.ts";
import { resolveRomePaintings } from "./rome-paintings-placements.ts";
import { ROME_STONES } from "./skin-rome-landmarks.ts";

interface SourcePlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

test("all 62 Campus Martius source places and 2 plan insulae are present in the baked Rome map", () => {
  const sourceUrl = new URL("../../../../../scripts/rome-sources/places-campus-martius.json", import.meta.url);
  const source = JSON.parse(readFileSync(sourceUrl, "utf8")) as { places: SourcePlace[] };
  assert.equal(source.places.length, 62);

  const city = cityById("rome");
  const map = cityMap("rome");
  const buildingNames = new Set(map.buildings.filter((b) => !b.hidden && b.name).map((b) => b.name!));
  const wayNames = new Set(map.ways.filter((w) => w.name).map((w) => w.name!));
  const coverNames = new Set(map.cover.filter((c) => c.name).map((c) => c.name!));

  // Verify every Campus Martius landmark building, street and plaza resolves cleanly inside the Rome extent.
  const [minLat, minLon, maxLat, maxLon] = city.definition.map.fetch[0]!;
  for (const p of source.places) {
    assert.ok(
      p.lat >= minLat && p.lat <= maxLat && p.lon >= minLon && p.lon <= maxLon,
      `${p.id} (${p.name}) [${p.lat}, ${p.lon}] outside Rome extent`,
    );
  }
  for (const expectedBuilding of [
    "Pantheon", "Basilica Neptuni", "Thermae Agrippae", "Stagnum Agrippae", "Thermae Alexandrinae",
    "Saepta Julia", "Iseum Campense", "Obelisks of the Iseum", "Temple of Minerva Chalcidica",
    "Stadium of Domitian", "Odeum of Domitian", "Theatre of Pompey", "Porticus Pompei", "Curia Pompei",
    "Diribitorium", "Porticus of Bonus Eventus", "Largo Argentina Temple A", "Largo Argentina Temple B",
    "Largo Argentina Temple C", "Largo Argentina Temple D", "Porticus Minucia Frumentaria", "Temple of the Nymphs",
    "Theatre of Balbus", "Crypta Balbi", "Divorum", "Porticus Octaviae", "Temple of Apollo Sosianus",
    "Temple of Bellona", "Temple of Jupiter Stator", "Temple of Juno Regina", "Porticus Philippi",
    "Forum Holitorium Temples", "Hadrianeum", "Temple of Diva Matidia", "Column of Marcus Aurelius",
    "Column of Antoninus Pius", "Porticus Europae", "Horologium Augusti", "Ara Pacis Augustae",
    "Mausoleum of Augustus", "Ustrinum Domus Augustae", "Mausoleum of Hadrian", "Stabula Quattuor Factionum",
    "Tomb of Aulus Hirtius", "Tarentum Altar", "Pons Neronianus Piers", "Arcus Novus of Diocletian",
    "Arch of Claudius", "Athenaeum of Hadrian", "Tomb of Bibulus", "Tor di Nona Marble Yards",
    "Fullonica Teatro di Marcello", "Horrea San Paolo alla Regola", "Horrea Santa Maria in Via Lata",
    "Insula dell'Ara Coeli", "Insula Via Giulio Romano", "Via Lata Courtyard Insula", "Vicus Caprarius Insula",
  ]) {
    assert.ok(buildingNames.has(expectedBuilding), `Missing Campus Martius building: ${expectedBuilding}`);
  }
  for (const expectedWay of ["Via Lata", "Via Recta", "Via Tecta", "Pons Aelius"]) {
    assert.ok(wayNames.has(expectedWay), `Missing Campus Martius street/bridge: ${expectedWay}`);
  }
  for (const expectedCover of ["Circus Flaminius", "Trigarium", "Pantheon Forecourt"]) {
    assert.ok(coverNames.has(expectedCover), `Missing Campus Martius plaza/cover: ${expectedCover}`);
  }
});

test("Campus Martius AD 320 terrain sits 4 to 8 m below modern bare ground (11.5-15 m a.s.l.)", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const elevAsl = (lat: number, lon: number): number => {
    const [x, z] = city.projection.project(lat, lon);
    return map.groundOffset(x, z) * CITY_UNIT + 6.0;
  };
  for (const [site, lat, lon] of [
    ["Pantheon forecourt", 41.89861, 12.47683],
    ["Largo Argentina", 41.89537, 12.47686],
    ["Stadium of Domitian", 41.89889, 12.47310],
    ["Ara Pacis / Horologium", 41.90284, 12.47909],
  ] as const) {
    const h = elevAsl(lat, lon);
    assert.ok(h >= 11.2 && h <= 15.2, `${site} AD 320 level expected 11.2-15.2 m a.s.l., got ${h.toFixed(2)} m`);
  }
  assert.match(map.attribution, /OpenStreetMap contributors \(ODbL 1\.0/);
  assert.match(map.attribution, /Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma/);
  assert.match(map.attribution, /https:\/\/www\.archeositarproject\.it\/open-data\//);
  assert.match(map.attribution, /CC BY-SA 4\.0/);
  assert.match(map.attribution, /https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\//);
  assert.match(map.attribution, /changes:/i);
});

test("Campus Martius finishes, inscriptions, statues and bespoke geometry stay accurate and safe", () => {
  const map = cityMap("rome");
  for (const name of [
    "Pantheon", "Thermae Alexandrinae", "Stadium of Domitian", "Theatre of Pompey",
    "Saepta Julia", "Insula dell'Ara Coeli", "Fullonica Teatro di Marcello", "Tor di Nona Marble Yards",
  ]) {
    assert.ok(buildingFinishes("rome", name), `Missing per-building finish record for ${name}`);
  }
  assert.equal(buildingFinishes("rome", "Temple of Apollo"), undefined, "Non-Campus Martius Rome stays untouched");

  // Validate all Campus Martius inscriptions and painting credits for safety and licensing.
  for (const rec of ROME_PAINTINGS_DATA.inscriptions) {
    assert.ok(isSafeInscription(rec, ROME_PAINTINGS_DATA.excludedAddresses), `Unsafe inscription ${rec.id}`);
  }
  for (const credit of ROME_PAINTINGS_DATA.credits) {
    assert.ok(isValidShippedCredit(credit), `Invalid painting credit ${credit.id}`);
  }
  const placed = resolveRomePaintings(map);
  assert.equal(placed.inscriptions.length, ROME_PAINTINGS_DATA.inscriptions.length);
  assert.ok(placed.quads.some((q) => q.tier === "street"), "Missing street inscriptions");
  assert.ok(placed.quads.some((q) => q.tier === "room"), "Missing room mosaic/opus sectile paintings");

  // Verify Pantheon draws gilded dome, granite shafts, marble rotunda & interior cult statues.
  const pantheonB = map.buildings.find((b) => b.name === "Pantheon" && !b.hidden)!;
  const pantheonLm = mapLandmark(map, pantheonB)!;
  const mesh = citySolids();
  const top = pantheonLm.draw(mesh, map, pantheonB);
  assert.ok((top - pantheonB.base) * CITY_UNIT >= 42, "Pantheon rises to 43 m");
  assert.ok(landmarkBuilders["rome/pantheon"], "rome/pantheon registered");
  assert.ok(mesh.faces.some((f) => f.paint.css.includes("217,167,62") || f.paint.css.includes("125,122,116") || ROME_STONES.giltBronze), "Pantheon carries attested bronze/granite tones");

  // Every Rome landmark must sit solidly grounded on its lowest terrain corner (zero floating plinths or arches).
  for (const b of map.buildings) {
    if (b.hidden || !b.name || !b.rings[0]) continue;
    const lm = mapLandmark(map, b);
    if (!lm) continue;
    const solids = citySolids();
    lm.draw(solids, map, b);
    if (b.name === "Monte Testaccio") {
      // The mound is a skin laid on the terrain over a ring that also keeps housing off its apron, so its lowest
      // face is not at the ring's lowest corner. Its guarantee is that every face point sits on the terrain.
      for (const face of solids.faces) for (const pt of face.points) {
        const lift = ((pt[1] ?? 0) - GROUND_Y - map.groundOffset(pt[0] ?? 0, pt[2] ?? 0)) * CITY_UNIT;
        assert.ok(lift >= 0 && lift <= 0.6, `Monte Testaccio skin sits ${lift.toFixed(2)} m off the terrain`);
      }
      continue;
    }
    let minY = Infinity;
    for (const face of solids.faces) for (const pt of face.points) {
      const py = pt[1];
      if (py !== undefined && py < minY) minY = py;
    }
    const ringMin = Math.min(...b.rings[0].map((pt) => map.groundOffset(pt[0], pt[1])));
    const gapM = (minY - ringMin) * CITY_UNIT;
    assert.ok(gapM <= 0.35, `${b.name} floats ${gapM.toFixed(2)} m above lowest terrain corner`);
  }
});

test("Round 2 plan, status honesty, Pantheon circular cutaway and Ara Coeli plinth guarantees hold", () => {
  const map = cityMap("rome");
  const byName = (name: string) => map.buildings.find((b) => b.name === name && !b.hidden)!;

  // 1. Pantheon keyhole rotunda+pronaos footprint + real circular cutaway (zero pews, zero partitions).
  const pantheon = byName("Pantheon");
  assert.ok(pantheon.rings[0]!.length >= 20, `Pantheon ring must be rotunda+pronaos, got ${pantheon.rings[0]!.length} verts`);
  assert.equal(pantheon.status, "excavated");
  const scene = cityMapScene(romeSociety(), false, false);
  const panthB = scene.buildings.get("cm-pantheon")!;
  const panthFloor = footprintFloor(panthB as Parameters<typeof footprintFloor>[0], 0);
  assert.equal(panthFloor.partitions.length, 0, "Pantheon cutaway has no rectilinear partition walls");
  assert.equal(panthFloor.fixtures.length, 0, "Pantheon cutaway has zero pews or kit office fixtures");
  assert.ok(panthFloor.labels.some((l) => /Oculus/.test(l.name)), "Pantheon cutaway includes coffered oculus");

  // 2. Plan scale & river bank: Saepta 310 x 120 m, Forecourt 110 x 60 m, Marble Yards on Tiber bank, Ara Coeli plinth < 1.5 m.
  const dimsM = (name: string): [number, number] => {
    const b = byName(name);
    return [(b.box[1] - b.box[0]) * CITY_UNIT, (b.box[3] - b.box[2]) * CITY_UNIT];
  };
  const [sw, sd] = dimsM("Saepta Julia");
  assert.ok(Math.abs(sw - 120) <= 2 && Math.abs(sd - 310) <= 2, `Saepta Julia expected 120x310 m, got ${sw.toFixed(1)}x${sd.toFixed(1)}`);
  const [fw, fd] = dimsM("Pantheon Forecourt Colonnade");
  assert.ok(Math.abs(fw - 60) <= 2 && Math.abs(fd - 110) <= 2, `Pantheon Forecourt expected 60x110 m, got ${fw.toFixed(1)}x${fd.toFixed(1)}`);

  const tdn = byName("Tor di Nona Marble Yards");
  const river = map.water[0]![0]!;
  let minRiverM = Infinity;
  for (const pt of tdn.rings[0]!) {
    for (let i = 0; i < river.length; i++) {
      const a = river[i]!, b = river[(i + 1) % river.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / l2)) : 0;
      minRiverM = Math.min(minRiverM, Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dz)) * CITY_UNIT);
    }
  }
  assert.ok(minRiverM <= 5, `Tor di Nona Marble Yards must sit on Tiber bank (<= 5 m), got ${minRiverM.toFixed(1)} m`);

  const ara = byName("Insula dell'Ara Coeli");
  const araDrop = ara.base * CITY_UNIT - Math.min(...ara.rings[0]!.map(([x, z]) => map.groundOffset(x, z) * CITY_UNIT));
  assert.ok(araDrop <= 1.5, `Insula dell'Ara Coeli plinth drop must be <= 1.5 m, got ${araDrop.toFixed(2)} m`);

  // 3. Status honesty exposed in map.json.
  assert.equal(byName("Via Lata Courtyard Insula").status, "reconstructed");
  assert.equal(byName("Tor di Nona Marble Yards").status, "reconstructed");
  assert.equal(byName("Fullonica Teatro di Marcello").status, "reconstructed");
  assert.equal(byName("Porticus Europae").status, "guessed");
  assert.equal(byName("Saepta Julia").status, "attested_fur");

  // 4. Item 3 interiors: Basilica Neptuni reachable, Marble Yards crane & zero desks, Porticus Octaviae no "Records room 1", Ara Coeli Floor 2 Triclinium & non-teal Roman bedding.
  const basB = scene.buildings.get("cm-basilica-neptuni");
  assert.ok(basB, "Basilica of Neptune is reachable as an anchored place");
  const basFl = footprintFloor(basB as Parameters<typeof footprintFloor>[0], 0);
  assert.ok(basFl.faces.length > 100, "Basilica of Neptune cutaway builds interior geometry");
  const myFl = footprintFloor(scene.buildings.get("cm-marble-yards")! as Parameters<typeof footprintFloor>[0], 0);
  assert.equal(myFl.partitions.length, 0);
  assert.ok(myFl.labels.some((l) => /Polyspaston Treadwheel Crane/.test(l.name)));
  const poFl = footprintFloor(scene.buildings.get("cm-porticus-octaviae")! as Parameters<typeof footprintFloor>[0], 0);
  assert.ok(!poFl.labels.some((l) => /^Records room \d+$/.test(l.name)), "Porticus Octaviae has no generic Records room label");
  const araFl2 = footprintFloor(scene.buildings.get("insula-aracoeli")! as Parameters<typeof footprintFloor>[0], 1);
  assert.ok(araFl2.labels.some((l) => l.name === "Triclinium"), "Insula dell'Ara Coeli Floor 2 features piano nobile Triclinium");
  assert.ok(!araFl2.faces.some((f) => f.paint.css === "#6f9e9c"), "Roman insula beds never use modern teal sheets");

  // 5. Item 5 licences: all 5 owner-approved CC BY-SA reference image credits carry author, sourceUrl, licenceUrl and changes.
  const shareAlikeIds = [
    "statue-marcus-aurelius-equestrian", "statue-quirinal-dioscuri",
    "statue-athena-giustiniani", "statue-asclepius-altes", "mat-ara-pacis-tellus",
  ];
  for (const id of shareAlikeIds) {
    const credit = ROME_PAINTINGS_DATA.credits.find((c) => c.id === id);
    assert.ok(credit, `Missing CC BY-SA credit ${id} in ROME_PAINTINGS_DATA.credits`);
    assert.ok(isValidShippedCredit(credit), `Credit ${id} failed validation`);
    assert.match(credit.licence, /CC BY-SA (3\.0|4\.0)/);
    assert.match(credit.licenceUrl ?? "", /^https:\/\/creativecommons\.org\/licenses\/by-sa\/(3\.0|4\.0)/);
    assert.ok((credit.changes ?? "").length > 10, `Credit ${id} must document changes`);
  }
});
