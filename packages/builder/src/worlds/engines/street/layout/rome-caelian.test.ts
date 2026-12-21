// Verifies the AD 320 Rome Caelian, Lateran and Porta Capena (Regiones I-II) district build: every named place at its
// source location and scale, the AD 320 state (Castra Nova cut down for the Lateran basilica that is half built, a
// pre-Honorian 7.5 m Aurelian curtain), honest status tags, bespoke interiors with the gods' statues, finishes, the
// district rule (every Caelian row late and outer, nothing of the base moved) and the per-district vertex budget.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { CITY_UNIT, cityProjection } from "@noopolis/model";
import { citySolids, footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";
import { CASTRA_COURT_TOP } from "./rome-caelian-monuments.ts";
import { drawArcusNeroniani } from "./rome-landmark-imperial.ts";

interface SourcePlace { id: string; name: string; lat: number; lon: number; status?: string }

const BASE_BUILDINGS = 6476;
const FIRST_CAELIAN = "Claudium";
const CAELIAN_LANDMARK_NAMES = [
  "Claudium", "Macellum Magnum", "Case Romane del Celio", "Castra Peregrina", "Statio Cohortis V Vigilum",
  "Basilica Hilariana", "Arcus Dolabellae et Silani", "Caput Africae", "Basilica Constantiniana", "Lateran Baptistery",
  "Lateran Works", "Castra Nova Equitum Singularium", "Domus Faustae", "Hadrianic Barracks at Amba Aradam",
  "Domus Symmachorum", "Porta Capena", "Temple of Honos and Virtus", "Thermae Severianae", "Arch of Drusus",
  "Sepulcrum Scipionum", "Columbarium of Pomponius Hylas", "Porta Appia", "Porta Latina", "Porta Metronia",
  "Porta Asinaria", "Aurelian Wall Caelian", "Arcus Antoniniani",
] as const;

test("the Caelian places sit inside the extent, in the source count, and are built after the base so no index moves", () => {
  const src = JSON.parse(readFileSync(new URL("../../../../../scripts/rome-sources/places-caelian.json", import.meta.url), "utf8")) as { places: SourcePlace[] };
  assert.equal(src.places.length, 33);
  const city = cityById("rome");
  const map = cityMap("rome");
  const [minLat, minLon, maxLat, maxLon] = city.definition.map.fetch[0]!;
  for (const p of src.places) assert.ok(p.lat >= minLat && p.lat <= maxLat && p.lon >= minLon && p.lon <= maxLon, p.id + " outside the extent");

  const names = map.buildings.map((b) => b.name);
  assert.ok(map.buildings.length > BASE_BUILDINGS + 700, "the Caelian adds its monuments and fabric after the base");
  assert.equal(names.indexOf(FIRST_CAELIAN), BASE_BUILDINGS, "the first Caelian row is the first one past the Aventine");
  const base = new Set(names.slice(0, BASE_BUILDINGS));
  for (const name of CAELIAN_LANDMARK_NAMES) {
    assert.ok(names.includes(name), "missing Caelian building " + name);
    assert.equal(base.has(name), false, name + " must not appear among the base rows");
  }
  const ways = new Set(map.ways.map((w) => w.name));
  for (const way of ["Clivus Scauri", "Via Caelimontana", "Via Tusculana", "Via Latina", "Via Appia"]) assert.ok(ways.has(way), "missing way " + way);
  assert.ok(map.bounds[1] > 900 && map.inner![1] === 467, "the map reaches east, past the Aventine-era inner box");
  assert.match(map.attribution, /Caelian/);
});

test("every Caelian area row is late and outer so the hide switch and the culling drop it without a data revert", () => {
  const areas = JSON.parse(readFileSync(new URL("../../../../../../registry/cities/rome/areas.geo.json", import.meta.url), "utf8")) as
    { features: { properties: { id: string; name: string; late?: boolean; outer?: boolean; stage?: string } }[] };
  const rows = areas.features.map((f) => f.properties).filter((p) => p.outer && !p.stage);
  assert.equal(rows.length, 28, "the district row plus 27 landmark rows");
  for (const p of rows) assert.equal(p.late, true, p.id + " must be late as well");
  const named = new Set(rows.map((p) => p.name));
  for (const name of CAELIAN_LANDMARK_NAMES) assert.ok(named.has(name), name + " has no outer row");
});

test("AD 320 state: Castra Nova cut down, Lateran half built, pre-Honorian wall, true statuses and finishes", () => {
  const map = cityMap("rome");
  const byName = (name: string) => map.buildings.find((b) => b.name === name && !b.hidden)!;
  const high = (name: string) => (byName(name).top - byName(name).base) * CITY_UNIT;

  // Statuses come from the plans: excavated plans stay excavated, the rest cap at reconstructed or attested.
  for (const [name, status] of [
    ["Arcus Dolabellae et Silani", "excavated"], ["Arch of Drusus", "excavated"], ["Sepulcrum Scipionum", "excavated"],
    ["Hadrianic Barracks at Amba Aradam", "excavated"], ["Claudium", "reconstructed"], ["Basilica Constantiniana", "reconstructed"],
    ["Porta Capena", "reconstructed"], ["Thermae Severianae", "guessed"], ["Caput Africae", "guessed"],
    ["Castra Nova Equitum Singularium", "guessed"], ["Aurelian Wall Caelian", "reconstructed"],
  ] as const) assert.equal(byName(name).status, status, name);

  // The Castra Nova was razed after AD 312: only robbed foundations stand where the Lateran basilica is rising.
  assert.equal(byName("Castra Nova Equitum Singularium").use, "ruin");
  assert.ok(high("Castra Nova Equitum Singularium") <= 1.6, "the Castra Nova is cut down to its courses");
  // The basilica is a 28 m nave; the baptistery a domed drum; the works are single-storey sheds.
  assert.ok(high("Basilica Constantiniana") >= 28, "the Lateran nave rises to about 31 m");
  assert.equal(byName("Lateran Baptistery").roof, "dome");
  assert.ok(high("Lateran Works") <= 12, "the works are sheds and kilns");
  // Honorius raised the wall to 12 m after AD 401: in AD 320 the curtain and the gates stay low.
  assert.ok(high("Aurelian Wall Caelian") <= 8.5, "the AD 320 wall is the 7.5 m Aurelian curtain");
  for (const gate of ["Porta Appia", "Porta Latina", "Porta Metronia", "Porta Asinaria"]) assert.ok(high(gate) <= 14, gate + " is pre-Honorian");
  // The base Temple of Divus Claudius and its Neronian arcade are superseded by the Caelian build.
  assert.equal(map.buildings.some((b) => b.name === "Templum Divi Claudii"), false, "the base block temple gives way to the Claudium");

  for (const name of CAELIAN_LANDMARK_NAMES) assert.ok(buildingFinishes("rome", name), "missing finish profile for " + name);
});

test("Caelian interiors are bespoke Roman geometry with the gods' statues, not kit rooms", () => {
  const scene = cityMapScene(romeSociety(), false, false);
  for (const [placeId, label] of [
    ["ca-claudium", /Colossal Divus Claudius/],
    ["ca-macellum", /Tholos with a bronze figure/],
    ["ca-case-romane", /Pistrinum/],
    ["ca-castra-peregrina", /Jupiter Redux/],
    ["ca-basilica-hilariana", /Cybele enthroned/],
    ["ca-lateran", /Altar under the ciborium/],
    ["ca-baptistery", /Sunk font/],
    ["ca-lateran-works", /Lime kilns/],
    ["ca-thermae-severianae", /Domed caldarium/],
    ["ca-honos-virtus", /Spoils of Syracuse/],
  ] as const) {
    const b = scene.buildings.get(placeId);
    assert.ok(b, "missing placed scene building " + placeId);
    const fl = footprintFloor(b as Parameters<typeof footprintFloor>[0], 0);
    // The Case Romane are a walled insula, so its stair and shop walls stay; every open hall has none.
    if (placeId !== "ca-case-romane") assert.equal(fl.partitions.length, 0, placeId + " has no kit partitions");
    assert.ok(fl.faces.length > 50, placeId + " drew too few faces (" + fl.faces.length + ")");
    assert.ok(fl.labels.some((l) => label.test(l.name)), placeId + " is missing a label matching " + String(label));
    assert.ok(!fl.faces.some((f) => f.paint.css === "rgb(158,198,189)"), placeId + " has a modern monitor colour");
    assert.ok(!fl.labels.some((l) => /fastigium|lamb|stags/i.test(l.name)), placeId + " draws a gift dated near or after AD 324");
  }
});

test("AD 320 sources: no Marcus Aurelius at the Lateran, no lamb and stags drawn, the Macellum on S. Stefano Rotondo, the arcade at the Claudium", () => {
  const read = (f: string): { items: { id: string; built?: boolean }[] } => JSON.parse(readFileSync(new URL("../../../../../scripts/rome-sources/" + f, import.meta.url), "utf8"));
  const caelian = read("statues-caelian.json").items;
  assert.equal(caelian.some((s) => s.id === "st-ca-marcus-aurelius"), false);
  assert.equal(caelian.find((s) => s.id === "st-ca-baptistery-lamb-stags")?.built, false);
  assert.equal(read("statues-outer-districts.json").items.find((s) => s.id === "st-out-lateran-fastigium")?.built, false);
  const origin = (JSON.parse(readFileSync(new URL("../../../../../../registry/cities/rome/map.json", import.meta.url), "utf8")) as { origin: [number, number] }).origin;
  const proj = cityProjection(origin);
  const metres = (lat: number, lon: number, p: readonly number[]): number => { const [x, z] = proj.project(lat, lon); return Math.hypot(x - p[0]!, z - p[1]!) * CITY_UNIT; };
  const map = cityMap("rome");
  const macellum = map.buildings.find((b) => b.name === "Macellum Magnum" && !b.hidden)!;
  assert.ok(metres(41.88467, 12.49672, macellum.centre as number[]) < 15, "the Macellum box is centred on the OSM S. Stefano Rotondo");
  const pier = map.buildings.filter((b) => b.name === "Arcus Neroniani" && b.index >= BASE_BUILDINGS).flatMap((b) => b.rings[0] ?? []);
  assert.ok(Math.min(...pier.map((p) => metres(41.88645, 12.49392, p))) < 15, "the arcade reaches the Lanciani pier toward the Claudium");
});

test("the castra barrack walls stand from the ground to their full height", () => {
  const map = cityMap("rome");
  for (const [name, wallM] of [["Castra Peregrina", 9.6], ["Caput Africae", 8.4]] as const) {
    const b = map.buildings.find((x) => x.name === name && !x.hidden)!;
    const lm = mapLandmark(map, b)!;
    const solids = citySolids();
    solids.instances = [];
    const y0 = lm.draw(solids, map, b) - CASTRA_COURT_TOP, wall = wallM / CITY_UNIT;
    const walls = solids.faces.filter((f) => {
      const ys = f.points.map((p) => p[1] ?? 0);
      return Math.abs(Math.min(...ys) - y0) < 0.01 && Math.abs(Math.max(...ys) - (y0 + wall)) < 0.01;
    });
    assert.ok(walls.length >= 4, name + ": no barrack wall runs from the ground (" + y0.toFixed(2) + ") to ground plus " + wallM + " m");
  }
});

test("the Caelian landmarks draw within the per-district inline vertex budget", () => {
  const map = cityMap("rome");
  let total = 0;
  for (const name of CAELIAN_LANDMARK_NAMES) {
    const b = map.buildings.find((x) => x.name === name && !x.hidden)!;
    const lm = mapLandmark(map, b);
    assert.ok(lm, "missing landmark builder for " + name);
    const solids = citySolids();
    solids.instances = [];
    lm.draw(solids, map, b);
    total += solids.vertexCount;
    assert.ok(solids.vertexCount >= 120, name + " drew too few vertices (" + solids.vertexCount + ")");
  }
  // Measured 84,789 for these 28 landmarks (156,387 with every wall and arcade segment of the 83 landmark rows).
  assert.ok(total <= 90_000, "Caelian inline vertex budget exceeded: " + total);
  assert.ok(landmarkBuilders["rome/lateran-basilica"] && landmarkBuilders["rome/claudium"], "Caelian builders are registered");
});

test("a map without the Caelian does not turn base blocks under its landmark points into Caelian landmarks", () => {
  const map = cityMap("rome"), city = cityById("rome");
  assert.ok(map.inner, "the full map records the box before the Caelian");
  const point = city.areas.find((a) => a.id === "claudium" && a.role === "landmark")!.at;
  // An ordinary unnamed block standing on the Claudium point, as the base fabric did before the district replaced it.
  const model = map.buildings.find((b) => !b.name && b.index < BASE_BUILDINGS && b.rings[0])!;
  const half = 20, ring: [number, number][] = [[point[0] - half, point[1] - half], [point[0] + half, point[1] - half], [point[0] + half, point[1] + half], [point[0] - half, point[1] + half]];
  const block = { ...model, rings: [ring], index: map.buildings.length + 1 };
  const full = { ...map, buildings: [...map.buildings.filter((b) => b.name !== "Claudium"), block] };
  const hidden = { ...map, bounds: map.inner!, buildings: [block] };
  assert.ok(mapLandmark(full, block), "with the Caelian in the map its Claudium point makes the block a landmark");
  assert.equal(mapLandmark(hidden, block), undefined, "an ordinary block drawn as the Claudium in a map without the Caelian");
});

test("every landmark area of the Caelian and of the aqueduct arcades resolves to a mapped building within 40 units", () => {
  const map = cityMap("rome"), city = cityById("rome");
  const ids = ["claudium", "domus-faustae", "arcus-antoniniani", "arcus-neroniani"];
  for (const id of ids) {
    const area = city.areas.find((a) => a.id === id && a.role === "landmark")!;
    const near = map.buildings.some((b) => b.name === area.name && !b.hidden
      && Math.hypot(b.centre[0] - area.at[0], b.centre[1] - area.at[1]) < 40 && mapLandmark(map, b) === landmarkBuilders[city.definition.landmarks[id]!]);
    assert.ok(near, id + " has no mapped " + area.name + " within 40 units of its area point");
  }
});

test("a map without the Caelian draws the arcade foot the base arcade always had", () => {
  const map = cityMap("rome"), b = map.buildings.find((x) => x.name === "Arcus Neroniani" && !x.hidden && x.index >= BASE_BUILDINGS)!;
  const without = Object.create(map, { inner: { value: undefined } }) as typeof map;
  const lowestY = (m: typeof map): number => {
    const solids = citySolids();
    solids.instances = [];
    drawArcusNeroniani(solids, m, b);
    return Math.min(...solids.faces.flatMap((face) => face.points.map((p) => p[1] ?? 0)));
  };
  assert.ok(lowestY(map) < lowestY(without), "with the Caelian the pier foot reaches the lowest ground under the pier");
});
