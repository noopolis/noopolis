// Verifies the AD 320 Rome Esquiline Part A (Colosseum valley, Velia, Oppian and Subura, Regiones III-IV) district:
// all 18 Part A places built at true scale, honest status tags, walkable 2-floor Colosseum hypogeum + cavea cutaway,
// Basilica Nova Constantine statue, Temple of Venus & Roma twin cellae, Baths of Trajan, Subura insula + shop,
// Arch of Constantine, Moneta + Mithraeum, finishes, stage/outer district tagging, and per-district vertex budget.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { areasOn } from "./city-map-area.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";

const BASE_BUILDINGS_CAELIAN = 7217;
const ESQUILINE_LANDMARK_NAMES = [
  "Ludus Magnus", "Ludus Matutinus", "Ludus Dacicus", "Thermae Titi", "Sette Sale", "Porticus Liviae",
  "Moneta Caesaris", "Templum Pacis", "Meta Sudans", "Arch of Constantine", "Rotunda of Divus Romulus",
  "Horrea Piperataria", "Insula Suburana", "Temple of Tellus", "Fullonica Clivi Suburani", "Pistrinum Argileti",
] as const;

test("Esquiline Part A appends its 16 new/replaced landmarks after Caelian without moving any earlier index", () => {
  const map = cityMap("rome");
  assert.ok(map.districts?.includes("esquiline"), "map records esquiline district stage");
  assert.ok(map.buildings.length > BASE_BUILDINGS_CAELIAN + 16, "Esquiline adds monuments and fabric after Caelian");
  const names = map.buildings.map((b) => b.name);
  assert.equal(names.indexOf("Ludus Magnus"), BASE_BUILDINGS_CAELIAN, "first Esquiline building starts right after Caelian");
  const earlier = new Set(names.slice(0, BASE_BUILDINGS_CAELIAN));
  for (const name of ESQUILINE_LANDMARK_NAMES) {
    assert.ok(names.includes(name), "missing Esquiline building " + name);
    assert.equal(earlier.has(name), false, name + " must not remain active in earlier slots");
  }
  assert.match(map.attribution, /Esquiline Part A/);
});

test("every Esquiline area row carries stage=esquiline and esquiline-district is an outer district", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const staged = city.areas.filter((a) => a.stage === "esquiline");
  assert.equal(staged.length, 17, "esquiline-district plus 16 landmark rows");
  const dist = staged.find((a) => a.id === "esquiline-district");
  assert.ok(dist && dist.role === "district" && dist.outer && dist.late, "esquiline-district must be an outer late district");
  const withStage = areasOn(city, map);
  const withoutStage = areasOn(city, { bounds: map.bounds, ...(map.core && { core: map.core }), ...(map.inner && { inner: map.inner }) });
  assert.ok(withStage.some((a) => a.stage === "esquiline"), "active when map includes esquiline");
  assert.equal(withoutStage.some((a) => a.stage === "esquiline"), false, "dropped when esquiline is hidden");
});

test("AD 320 state, true statuses, finishes and vertex budget for Esquiline Part A", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const byName = (name: string) => map.buildings.find((b) => b.name === name && !b.hidden)!;
  const high = (name: string) => (byName(name).top - byName(name).base) * CITY_UNIT;

  for (const [name, status] of [
    ["Amphitheatrum Flavium", "excavated"], ["Ludus Magnus", "excavated"], ["Ludus Matutinus", "attested_fur"],
    ["Ludus Dacicus", "attested_fur"], ["Thermae Traiani", "excavated"], ["Thermae Titi", "reconstructed"],
    ["Sette Sale", "excavated"], ["Porticus Liviae", "attested_fur"], ["Moneta Caesaris", "reconstructed"],
    ["Basilica Maxentii", "excavated"], ["Temple of Venus and Roma", "excavated"], ["Templum Pacis", "excavated"],
    ["Meta Sudans", "excavated"], ["Arch of Constantine", "excavated"], ["Rotunda of Divus Romulus", "excavated"],
    ["Horrea Piperataria", "reconstructed"], ["Insula Suburana", "reconstructed"], ["Temple of Tellus", "reconstructed"],
  ] as const) assert.equal(byName(name).status, status, name);

  assert.ok(high("Arch of Constantine") >= 20, "Arch of Constantine rises to 21 m");
  assert.ok(high("Meta Sudans") >= 16, "Meta Sudans rises to 17 m");
  assert.equal(byName("Rotunda of Divus Romulus").roof, "dome", "Rotunda of Divus Romulus has a dome");

  let eqVerts = 0;
  for (const name of ESQUILINE_LANDMARK_NAMES) {
    assert.ok(buildingFinishes("rome", name), "missing finish profile for " + name);
    const b = byName(name);
    const lm = mapLandmark(map, b);
    assert.ok(lm, "missing landmark builder for " + name);
    const mesh = citySolids();
    lm.draw(mesh, map, b);
    eqVerts += mesh.vertexCount;
  }
  assert.ok(eqVerts < 150_000, `Esquiline Part A landmark vertex budget exceeded: ${eqVerts}`);
  const src = JSON.parse(readFileSync(new URL("../../../../../scripts/rome-sources/places-esquiline.json", import.meta.url), "utf8")) as { places: unknown[] };
  assert.equal(src.places.length, 32, "32 total Esquiline places (18 Part A built, 14 Part B deferred)");
  assert.ok(landmarkBuilders["rome/arch-constantine"] && city.definition.landmarks["arch-constantine"]);
});

test("Esquiline Part A cutaway interiors: Colosseum 2-floor hypogeum + cavea, Basilica Nova, Venus & Roma, Trajan, Subura insula + shop", () => {
  const scene = cityMapScene(romeSociety(), false, false);
  // Colosseum has 2 walkable floors: Floor 0 Hypogeum & Ambulatories, Floor 1 Cavea by Rank.
  const col = scene.buildings.get("rome-amphitheater");
  assert.ok(col, "missing Colosseum scene building");
  const colF0 = footprintFloor(col as Parameters<typeof footprintFloor>[0], 0);
  const colF1 = footprintFloor(col as Parameters<typeof footprintFloor>[0], 1);
  assert.ok(colF0.labels.some((l) => /Hypogeum/i.test(l.name)), "Colosseum floor 0 shows Hypogeum");
  assert.ok(colF1.labels.some((l) => /Imperial Pulvinar/i.test(l.name)), "Colosseum floor 1 shows Cavea by rank");

  // Insula Suburana has 2 floors: Floor 0 Thermopolium + Sandaliarius shop, Floor 1 Cenaculum flats.
  const ins = scene.buildings.get("eq-insula-suburana");
  assert.ok(ins, "missing Insula Suburana scene building");
  const insF0 = footprintFloor(ins as Parameters<typeof footprintFloor>[0], 0);
  const insF1 = footprintFloor(ins as Parameters<typeof footprintFloor>[0], 1);
  assert.ok(insF0.labels.some((l) => /Thermopolium/i.test(l.name)), "Insula Suburana floor 0 has ground-floor shop");
  assert.ok(insF1.labels.some((l) => /cenaculum/i.test(l.name)), "Insula Suburana floor 1 has upper apartments");

  for (const [placeId, label] of [
    ["basilica-maxentius", /Constantine I/],
    ["temple-venus-roma", /Roma Aeterna/],
    ["rome-thermae", /Frigidarium/],
    ["ludus-magnus", /training posts/i],
    ["eq-templum-pacis", /Forma Urbis/],
    ["eq-moneta", /Mithraeum/],
    ["eq-sette-sale", /cocciopesto/i],
    ["eq-porticus-liviae", /Concordia/],
    ["eq-rotunda-romulus", /Divus Valerius Romulus/],
    ["eq-horrea-piperataria", /Pepper/i],
    ["eq-temple-tellus", /Map of Italy/],
  ] as const) {
    const b = scene.buildings.get(placeId);
    assert.ok(b, "missing placed scene building " + placeId);
    const fl = footprintFloor(b as Parameters<typeof footprintFloor>[0], 0);
    assert.ok(fl.faces.length > 40, `${placeId} drew too few faces (${fl.faces.length})`);
    assert.ok(fl.labels.some((l) => label.test(l.name)), `${placeId} missing label ${String(label)}`);
  }
});
