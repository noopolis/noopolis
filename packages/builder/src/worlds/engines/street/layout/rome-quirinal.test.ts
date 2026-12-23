// Verifies the AD 320 Rome district of Regiones VI and VII (Quirinal, Viminal, Pincian and Via Lata): every site stands at its
// true place and height with an honest label and its own builder, every place opens on a furnished inside with its gods, and
// the earlier buildings keep their index. Streets, piers, torches and trees are counted for all of Rome in rome-clearance.test.ts,
// furniture in rome-rooms.test.ts and the staff in rome-esquiline-b.test.ts.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT, cityProjection } from "@noopolis/model";
import { citySolids, footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { files } from "./city-map-files-rome.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";

/** Buildings before the district: the city as the Esquiline and its infill left it. */
const EARLIER = 8207;
/** Building name to its place, honest label and height in metres. */
const SITES = [
  ["Thermae Diocletiani", "qu-thermae-diocletiani", "excavated", 30], ["Exedra Thermarum Diocletiani", null, "excavated", 12],
  ["Bibliotheca Graeca Thermarum", null, "reconstructed", 14], ["Bibliotheca Latina Thermarum", "qu-bibliotheca-diocletiani", "excavated", 14],
  ["Rotunda Thermarum Occidentalis", null, "excavated", 22], ["Rotunda Thermarum Orientalis", null, "excavated", 22],
  ["Cisterna Thermarum Diocletiani", null, "excavated", 8], ["Thermae Constantinianae", "qu-thermae-constantinianae", "excavated", 22],
  ["Templum Serapidis", "qu-serapis", "excavated", 30], ["Porticus Serapidis", null, "reconstructed", 9],
  ["Scalae Serapidis", null, "excavated", 20], ["Aedes Quirini", "qu-quirinus", "reconstructed", 20],
  ["Porticus Quirini", null, "reconstructed", 8], ["Aedes Salutis", "qu-salus", "reconstructed", 15],
  ["Aedes Florae", "qu-flora", "guessed", 12], ["Capitolium Vetus", "qu-capitolium-vetus", "guessed", 14],
  ["Templum Gentis Flaviae", "qu-gens-flavia", "reconstructed", 20], ["Porticus Gentis Flaviae", null, "reconstructed", 8],
  ["Ara Incendii Neroniani", null, "excavated", 2.6], ["Aedes Semonis Sanci", "qu-sancus", "reconstructed", 11],
  ["Aedes Fortunae Primigeniae", "qu-fortuna", "excavated", 16], ["Templum Solis Aureliani", "qu-sol", "reconstructed", 12],
  ["Castra Urbana", "qu-castra-urbana", "reconstructed", 9], ["Forum Suarium", "qu-forum-suarium", "reconstructed", 7],
  ["Porticus Vipsania", "qu-porticus-vipsania", "excavated", 11], ["Statio Cohortis I Vigilum", "qu-castra-vigilum-i", "excavated", 11],
  ["Domus Fori Traiani", "qu-domus-valentini", "excavated", 9], ["Domus Betitii Perpetui", "qu-domus-betitii", "excavated", 9.5],
  ["Domus Lucinae", "qu-domus-lucinae", "excavated", 10], ["Thermae Novati", "qu-thermae-novati", "excavated", 12],
  ["Balneum Naeratii Cerealis", "qu-balneum-naeratii", "excavated", 9], ["Domus Fulvii Maximi", "qu-domus-fulvii", "excavated", 9.5],
  ["Piscinae Aquarum Marciae Tepulae Iuliae", "qu-piscinae-tepulae", "excavated", 7], ["Domus Nummiorum", "qu-domus-nummiorum", "excavated", 9.5],
  ["Domus Valerii Vegeti", "qu-domus-vegeti", "excavated", 9.5], ["Mithraeum Horti Barberini", "qu-mithraeum-barberini", "excavated", 5],
  ["Porticus Miliariensis", null, "excavated", 7], ["Nymphaeum Hortorum Sallustianorum", "qu-horti-sallustiani", "excavated", 16],
  ["Aedes Veneris Erycinae", "qu-venus-erycina", "reconstructed", 16], ["Obeliscus Hortorum Sallustianorum", null, "excavated", 17],
  ["Hemicyclium Hortorum Lucullanorum", null, "excavated", 10], ["Aedificium Octagonum Hortorum Acilianorum", "qu-octagon-pincius", "excavated", 14],
  ["Porta Collina", null, "excavated", 10], ["Porta Viminalis", null, "excavated", 10],
  ["Porta Pinciana", null, "reconstructed", 10.5], ["Porta Salaria", null, "reconstructed", 11],
  ["Porta Nomentana", null, "reconstructed", 11], ["Castra Praetoria", "qu-castra-praetoria", "excavated", 7],
  ["Centuriae Praetoriae", null, "excavated", 7], ["Horrea Castrorum Praetoriorum", "qu-horrea-praetoria", "excavated", 7],
  ["Arcus Gordiani", null, "reconstructed", 14],
] as const;
/** What a visitor must find inside. */
const INSIDE: Readonly<Record<string, readonly RegExp[]>> = {
  "qu-thermae-diocletiani": [/Cold hall/i, /Hot hall/i, /Swimming pool/i, /Hygieia/i],
  "qu-bibliotheca-diocletiani": [/Reading hall/i, /Copyists/i, /Minerva/i],
  "qu-thermae-constantinianae": [/Round hot hall/i, /Constantine/i, /Castor/i, /The Nile/i],
  "qu-thermae-novati": [/Heated rooms/i, /Stokers/i],
  "qu-balneum-naeratii": [/Round sweat room/i, /Fountain court/i],
  "qu-piscinae-tepulae": [/Tanks of the Marcia/i, /Keeper/i],
  "qu-serapis": [/Serapis enthroned/i, /Isis/i, /Cerberus/i],
  "qu-quirinus": [/Quirinus/i, /Hora/i, /Shields/i],
  "qu-salus": [/Salus/i, /Fabius Pictor/i],
  "qu-flora": [/Flora/i, /flowers/i],
  "qu-capitolium-vetus": [/Jupiter/i, /Juno/i, /Minerva/i],
  "qu-gens-flavia": [/Vespasian/i, /Titus/i, /Domitian/i],
  "qu-sancus": [/Semo Sancus/i, /Treaty with Gabii/i],
  "qu-fortuna": [/Fortuna Primigenia/i, /Oak lots/i],
  "qu-sol": [/Sol Invictus/i, /Bel of Palmyra/i, /Wine/i],
  "qu-venus-erycina": [/Venus of Eryx/i, /Cupid/i],
  "qu-mithraeum-barberini": [/Mithras/i, /Cautes/i, /Lion-headed/i],
  "qu-castra-praetoria": [/Milvian Bridge/i, /Mars/i],
  "qu-horrea-praetoria": [/Scale/i, /Grain bins/i],
  "qu-castra-urbana": [/Armoury/i, /Lock-up/i, /Constantine/i],
  "qu-forum-suarium": [/Butchers/i, /Pig pens/i, /Hercules/i],
  "qu-castra-vigilum-i": [/Pumps/i, /Vulcan/i, /Vinegar/i],
  "qu-porticus-vipsania": [/Map of the world/i, /Booksellers/i],
  "qu-horti-sallustiani": [/Fountain hall/i, /Dying Gaul/i, /Kitchen/i],
  "qu-octagon-pincius": [/Summer house/i, /Silvanus/i],
  "qu-domus-valentini": [/coloured marble/i, /Kitchen/i, /Lar/i],
  "qu-domus-betitii": [/Water organ/i, /Bronze tablets/i],
  "qu-domus-lucinae": [/Prayer hall/i, /baptism/i],
  "qu-domus-fulvii": [/Wax masks/i, /Silver/i],
  "qu-domus-nummiorum": [/Two couches/i, /Bacchus/i],
  "qu-domus-vegeti": [/olive farms/i, /Money chest/i],
};

const map = cityMap("rome");
const byName = (name: string): MapBuilding => {
  const b = map.buildings.find((x) => x.name === name && !x.hidden);
  assert.ok(b, "missing " + name);
  return b;
};

test("the Quirinal is laid after everything of the Esquiline and moves no earlier building", () => {
  assert.deepEqual(map.districts, ["esquiline", "esquiline-b", "quirinal"]);
  assert.equal(map.buildings.findIndex((b) => b.name === SITES[0][0]), EARLIER);
  SITES.forEach(([name], i) => assert.equal(map.buildings[EARLIER + i]?.name, name));
  const staged = cityById("rome").areas.filter((a) => a.stage === "quirinal"), district = staged.find((a) => a.id === "quirinal-district");
  assert.ok(district?.role === "district" && district.outer && district.late);
  assert.ok(staged.length > SITES.length, "the district, its sites, its walls and its aqueduct");
});

test("every building the society lives and works in still stands", () => {
  const anchors = [...JSON.stringify(cityById("rome")).matchAll(/"building":"([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(anchors.length > 60, `${anchors.length} anchors`);
  const standing = new Set(map.buildings.filter((b) => !b.hidden && (b.rings[0]?.length ?? 0) > 2).map((b) => b.name));
  assert.deepEqual(anchors.filter((name) => !standing.has(name)), []);
});

test("every site has an honest label, its true height, finishes and a builder of its own", () => {
  let vertices = 0;
  for (const [name, , status, heightM] of SITES) {
    const b = byName(name), mark = mapLandmark(map, b);
    assert.equal(b.status, status, name);
    assert.ok(Math.abs((b.top - b.base) * CITY_UNIT - heightM) < 0.3, `${name} is ${((b.top - b.base) * CITY_UNIT).toFixed(1)} m high`);
    assert.ok(buildingFinishes("rome", name), "finishes of " + name);
    assert.ok(mark, "builder of " + name);
    const mesh = citySolids();
    mark.draw(mesh, map, b);
    assert.ok(mesh.faces.length > 30, `${name} drew ${mesh.faces.length} faces`);
    vertices += mesh.vertexCount;
  }
  assert.ok(vertices < 470_000, `Quirinal landmark vertices: ${vertices}`);
});

test("the great sites stand where the buildings on their remains stand today", () => {
  const proj = cityProjection(files.map.origin as readonly [number, number]);
  // Published points of today's buildings, never copied from the baked sites.
  const anchors: readonly (readonly [name: string, today: string, lat: number, lon: number, withinM: number])[] = [
    ["Thermae Diocletiani", "Santa Maria degli Angeli", 41.9032, 12.497, 50], ["Rotunda Thermarum Occidentalis", "San Bernardo alle Terme", 41.9036, 12.4942, 20],
    ["Thermae Novati", "Santa Pudenziana", 41.8983, 12.4956, 25], ["Domus Lucinae", "San Marcello al Corso", 41.8987, 12.4817, 30], ["Domus Fori Traiani", "Palazzo Valentini", 41.8965, 12.484, 40],
    ["Domus Betitii Perpetui", "Palazzo delle Esposizioni", 41.8997, 12.4899, 50], ["Nymphaeum Hortorum Sallustianorum", "Piazza Sallustio", 41.908, 12.497, 30],
  ];
  for (const [name, today, lat, lon, withinM] of anchors) {
    const [x, z] = byName(name).centre, [ax, az] = proj.project(lat, lon), off = Math.hypot(x - ax, z - az) * CITY_UNIT;
    assert.ok(off <= withinM, `${name} stands ${off.toFixed(1)} m from ${today}`);
  }
});

test("every place of the Quirinal opens on a furnished inside with its gods and its trade", () => {
  const scene = cityMapScene(romeSociety(), false, false);
  for (const [, place] of SITES) {
    if (!place) continue;
    const b = scene.buildings.get(place);
    assert.ok(b, "scene building of " + place);
    const floor = footprintFloor(b as Parameters<typeof footprintFloor>[0], 0);
    assert.ok(floor.faces.length >= 120, `${place} drew ${floor.faces.length} faces`);
    for (const want of INSIDE[place] ?? []) assert.ok(floor.labels.some((l) => want.test(l.name)), `${place} has no label ${String(want)}`);
    assert.ok((b.frame?.layout.scale ?? 0) >= 0.55, `${place} draws its people at scale ${b.frame?.layout.scale.toFixed(2)}`);
  }
});
