// Every AD 320 Imperial Rome landmark builder draws non-empty geometry onto its baked footprint on real terrain,
// produces a valid non-duplicated interior plan where declared, and all 16 anchored households resolve to their
// exact courtyard domus or brick insula typologies and room programs.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, footprintFloor, isFramed, romanHouseRoom } from "../../../shared/layout/index.ts";
import { homeFinish } from "./city-home-finishes.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { typologyOf } from "./city-map-homes.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";
import { romeHouseholds, romeSociety } from "../../../../simulation/cities/index.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { COLOSSEUM_TOP } from "./rome-landmark-arena.ts";
import { ROME_BRICK_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

test("all 272 AD 320 Rome landmarks draw valid geometry, terrain elevation and non-duplicate interiors", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const entries = Object.entries(city.definition.landmarks);
  assert.equal(entries.length, 272);
  assert.ok(Math.abs(COLOSSEUM_TOP * CITY_UNIT - 48.5) < 0.05, "Colosseum height matches published 48.5 m");

  for (const [areaId, builderKey] of entries) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, "missing area for " + areaId);
    const building = map.buildings.find((b) => b.name === area.name && mapLandmark(map, b));
    assert.ok(building, "missing mapped building for " + areaId + " (" + area.name + ")");
    const builder = landmarkBuilders[builderKey];
    assert.ok(builder, "missing builder " + builderKey);

    const mesh = citySolids();
    const top = builder.draw(mesh, map, building);
    // The stairs of Serapis climb the hill, whose top the map gives as their base: they rise 20 m over the street at their foot.
    const stairs = areaId === "scalae-serapidis", base = stairs ? GROUND_Y + Math.min(...building.rings[0]!.map(([x, z]) => map.groundOffset(x, z))) : building.base;
    // The altar of the fire of Nero is no house: an open altar on its steps, 2.6 m high at least.
    const minRise = stairs ? 20 / CITY_UNIT : areaId === "ara-incendii" ? 2.6 / CITY_UNIT : building.use === "ruin" ? 0.5 : 2;
    assert.ok(Number.isFinite(top) && top > base + minRise, `${areaId} top=${top} base=${base}`);
    assert.ok(mesh.vertexCount > 36, `${areaId} vertexCount=${mesh.vertexCount}`);
    if (builder.plan) {
      const plan = builder.plan(map, building, [[{ name: "Hall", type: "office", people: [] }]]);
      assert.ok(plan.floors.length >= 1, `${areaId} floors`);
      assert.ok(plan.floors.every((f) => f.length >= 1), `${areaId} rooms`);
      const fixtures = plan.fixtures({
        x: building.centre[0], z: building.centre[1], yaw: Math.atan2(plan.axis[1], plan.axis[0]),
        rings: [[[-4, -4], [4, -4], [4, 4], [-4, 4]]],
        levels: [...(plan.levels ?? [building.base, building.base + plan.eave])],
        layout: { scale: 1 / CITY_UNIT, room: [4, 4], rows: 2, hall: [-1, 1], hallRun: [-4, 4], stairX: 0 },
      });
      const fixtureLabels = new Set(fixtures.flatMap((ff) => (ff.labels ?? []).map((l) => l.name)));
      for (const floor of plan.floors) {
        for (const r of floor) {
          assert.equal(fixtureLabels.has(r.name), false, `${areaId} duplicates room and fixture label "${r.name}"`);
        }
      }
    }
  }
});

test("Rome map carries the Lazio DTM relief across the seven hills and valleys with elevated building bases", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  assert.equal(map.hasTerrain, true, "Rome map has terrain grid");
  assert.ok(map.maxGroundOffset * CITY_UNIT >= 35, "Rome relief >= 35 m");
  const elevAt = (lat: number, lon: number): number => {
    const [x, z] = city.projection.project(lat, lon);
    return map.groundOffset(x, z) * CITY_UNIT;
  };
  const forum = elevAt(41.8924, 12.4854);
  const tiber = elevAt(41.8895, 12.4785);
  assert.ok(tiber < 2, `Tiber datum ${tiber.toFixed(1)} m`);
  assert.ok(forum < 8, `Forum valley ${forum.toFixed(1)} m`);
  for (const [hill, lat, lon] of [
    ["Capitoline", 41.8931, 12.4827],
    ["Palatine", 41.8892, 12.4875],
    ["Oppian", 41.8935, 12.4962],
    ["Caelian", 41.8858, 12.4945],
    ["Aventine", 41.8835, 12.4810],
    ["Quirinal", 41.8978, 12.4865],
  ] as const) {
    const h = elevAt(lat, lon);
    assert.ok(h - forum >= 20, `${hill} (${h.toFixed(1)} m) rises at least 20 m above Forum (${forum.toFixed(1)} m)`);
  }
  const elevated = map.buildings.filter((b) => b.base > 0.05).length;
  assert.ok(elevated > map.buildings.length * 0.9, `expected > 90% of buildings with non-zero baseM, got ${elevated}/${map.buildings.length}`);
});

test("all 42 Roman households resolve to their exact domus or insula typology and interiors", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const homes = map.buildings.filter((b) => b.use === "house" && !b.outline && !b.hidden);
  const byType = new Map<string, number>();
  for (const b of homes) {
    const t = typologyOf(city, b);
    if (t) byType.set(t.id, (byType.get(t.id) ?? 0) + 1);
  }
  assert.ok((byType.get("roman-domus") ?? 0) > 100, "domus count");
  assert.ok((byType.get("roman-insula") ?? 0) > 500, "insula count");
  assert.ok(homeFinish("roman-domus"));
  assert.ok(homeFinish("roman-insula"));

  const project = romeSociety();
  const layout = cityMapLayout(project);
  const homeSites = layout.placed.filter((p) => p.site.place.kind === "house");
  assert.equal(homeSites.length, 42);
  const byId = new Map(homeSites.map((p) => [p.site.place.id, p]));
  for (const hh of romeHouseholds) {
    const placed = byId.get(hh.id);
    assert.ok(placed, `missing placed home for ${hh.id}`);
    assert.ok(placed.finish, `${hh.id} must have an interior finish`);
    assert.ok(placed.footprint, `${hh.id} footprint`);
    const b = placed.site.building;
    assert.ok(b, `${hh.id} must resolve to a baked building`);
    const typ = typologyOf(city, b);
    const allRooms = placed.footprint.floors().flat().map((r) => r.name);
    if (hh.kind === "domus") {
      assert.equal(typ?.id, "roman-domus", `${hh.id} (${b.name}) must resolve to roman-domus, got ${typ?.id}`);
      assert.ok(b.rings.length > 1, `${hh.id} (${b.name}) must have a courtyard ring`);
      assert.ok(allRooms.includes("Atrium"), `${hh.id} must have an Atrium`);
      assert.ok(allRooms.includes("Tablinum"), `${hh.id} must have a Tablinum`);
      assert.ok(allRooms.includes("Triclinium"), `${hh.id} must have a Triclinium`);
      for (const forbidden of ["Taberna", "Horreum", "Weaving room"]) {
        assert.equal(allRooms.includes(forbidden), false, `${hh.id} must not be dressed with ${forbidden}`);
      }
      // Verify rendered Roman room labels keep Atrium/Tablinum/Triclinium/Culina instead of falling back to Weaving room.
      const dummy = citySolids();
      for (const r of placed.footprint.floors()[0] ?? []) {
        const rendered = romanHouseRoom(dummy, r, 0, 0);
        assert.notEqual(rendered.label, "Weaving room", `${hh.id} room ${r.name} must not render as Weaving room`);
        assert.notEqual(rendered.label, "Hearth and hand mill", `${hh.id} room ${r.name} must not render as Hearth and hand mill`);
      }
    } else {
      assert.equal(typ?.id, "roman-insula", `${hh.id} (${b.name}) must resolve to roman-insula, got ${typ?.id}`);
      assert.ok((b.top - b.base) * CITY_UNIT >= 15, `${hh.id} insula must be at least 15 m tall`);
      assert.ok(allRooms.includes("Taberna"), `${hh.id} insula must have ground Taberna`);
      assert.ok(allRooms.includes("Cenaculum"), `${hh.id} insula must have upper Cenaculum`);
    }
  }
});

test("opened Rome buildings have authentic Roman interiors with zero modern monitors or office desks", () => {
  const scene = cityMapScene(romeSociety(), true, true);
  const monitorColor = "rgb(158,198,189)";
  let checkedBuildings = 0;

  for (const b of scene.buildings.values()) {
    if (!isFramed(b)) continue;
    checkedBuildings++;
    const floors = b.plan.floors;
    for (let f = 0; f < floors.length; f++) {
      const built = footprintFloor(b, f);
      const hasModernMonitor = built.faces.some((face) => face.paint.css === monitorColor);
      assert.equal(hasModernMonitor, false, `${b.id} (${b.name}) floor ${f} rendered a modern monitor`);
      if (f === 0 && b.id === "rome-thermae") {
        const names = floors[0]!.map((r) => r.name);
        for (const seq of ["Apodyterium", "Palaestra", "Natatio", "Frigidarium", "Tepidarium", "Caldarium"]) {
          assert.ok(names.includes(seq), `Baths of Trajan missing ${seq}; got ${names.join(", ")}`);
        }
        assert.ok(names.length <= 16, `Baths of Trajan spawned too many rooms (${names.length})`);
      }
      if (f === 0 && b.id === "rome-basilica") {
        const names = floors[0]!.map((r) => r.name);
        assert.ok(names.includes("North Aisle") && names.includes("South Aisle"), `Basilica Julia aisles: ${names.join(", ")}`);
        assert.ok(built.labels.some((l) => l.name === "Marble Nave"), "Basilica Julia missing Marble Nave fixture");
      }
    }
    if (b.kind === "house" && b.name.includes("Domus")) {
      assert.ok(floors.length <= 2, `${b.id} (${b.name}) spilled onto ${floors.length} floors`);
      const built0 = footprintFloor(b, 0);
      assert.ok(built0.labels.some((l) => l.name === "Peristyle Garden"), `${b.id} missing Peristyle Garden courtyard fixture`);
    }
    if (b.kind === "house" && b.name.includes("Insula")) {
      assert.ok(floors.length >= 2, `${b.id} insula should have multiple storeys`);
      const built0 = footprintFloor(b, 0);
      assert.ok(built0.faces.length > 100, `${b.id} insula ground floor tabernae should have interior furniture (got ${built0.faces.length} faces)`);
    }
  }
  assert.ok(checkedBuildings >= 25, `expected at least 25 framed Rome buildings, checked ${checkedBuildings}`);
});

test("AD 320 Rome landmarks preserve attested material distinctions, living-era features and bounded geometry cost", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const drawByArea = (areaId: string) => {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, `missing area ${areaId}`);
    const building = map.buildings.find((b) => b.name === area.name && mapLandmark(map, b));
    assert.ok(building, `missing building ${areaId}`);
    const builder = landmarkBuilders[city.definition.landmarks[areaId]!];
    assert.ok(builder, `missing builder for ${areaId}`);
    const mesh = citySolids();
    builder.draw(mesh, map, building);
    return mesh;
  };
  // CitySolids bakes directional face lighting (typically 0.65..1.0) into face.paint.css, so match scaled RGB channels.
  const hasMaterial = (mesh: ReturnType<typeof citySolids>, hex: string): boolean => {
    const n = Number.parseInt(hex.slice(1), 16);
    const tr = (n >> 16) & 255, tg = (n >> 8) & 255, tb = n & 255;
    for (const face of mesh.faces) {
      const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(face.paint.css);
      if (!m) continue;
      const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
      const k = tr > 0 ? r / tr : tg > 0 ? g / tg : tb > 0 ? b / tb : 1;
      if (k >= 0.55 && k <= 1.05 && Math.abs(r - tr * k) <= 2 && Math.abs(g - tg * k) <= 2 && Math.abs(b - tb * k) <= 2) {
        return true;
      }
    }
    return false;
  };

  // Curia Julia: ashlar-scored stucco upper walls and patinated bronze doors (not bare brick ruins).
  const curia = drawByArea("curia-julia");
  assert.ok(hasMaterial(curia, ROME_STONES.stucco), "Curia Julia should use cream ashlar-scored stucco");
  assert.ok(hasMaterial(curia, ROME_STONES.bronze), "Curia Julia should use patinated bronze doors");

  // Basilica of Maxentius: stuccoed ashlar exterior, Constantinian red porphyry porch, gilded bronze nave roof.
  const maxentius = drawByArea("basilica-maxentius");
  assert.ok(hasMaterial(maxentius, ROME_STONES.stucco), "Basilica of Maxentius should use stuccoed exterior");
  assert.ok(hasMaterial(maxentius, ROME_STONES.porphyry), "Basilica of Maxentius should have Constantinian porphyry porch");
  assert.ok(hasMaterial(maxentius, ROME_STONES.giltBronze), "Basilica of Maxentius should have gilded bronze nave roof");

  // Temple of Saturn: grey Mons Claudianus granite front columns and pink Aswan granite flank columns.
  const saturn = drawByArea("temple-saturn");
  assert.ok(hasMaterial(saturn, ROME_STONES.greyGranite), "Temple of Saturn should have grey granite front shafts");
  assert.ok(hasMaterial(saturn, ROME_STONES.pinkGranite), "Temple of Saturn should have pink granite flank shafts");

  // Colosseum: deployed cream linen velarium awning and Pompeian red interior porticus soffit.
  const colosseum = drawByArea("colosseum");
  assert.ok(hasMaterial(colosseum, ROME_STONES.velarium), "Colosseum should depict deployed linen velarium awning");
  assert.ok(hasMaterial(colosseum, ROME_STONES.pompeianRed), "Colosseum should include Pompeian red porticus plaster");

  // Basilica Ulpia: giallo antico Forum porches and gilded bronze roof.
  const ulpia = drawByArea("basilica-ulpia");
  assert.ok(hasMaterial(ulpia, ROME_STONES.gialloAntico), "Basilica Ulpia should have giallo antico Forum porches");
  assert.ok(hasMaterial(ulpia, ROME_STONES.giltBronze), "Basilica Ulpia should have gilded bronze roof");

  // Septizodium: three-storey Severan nymphaeum facade (not a plain block) with polychrome orders, water basin and central statue.
  const septizodium = drawByArea("septizodium");
  assert.ok(septizodium.faces.length > 500, `Septizodium should draw full architectural facade, got ${septizodium.faces.length} faces`);
  assert.ok(hasMaterial(septizodium, ROME_STONES.greyGranite), "Septizodium should have grey granite first-tier columns");
  assert.ok(hasMaterial(septizodium, ROME_STONES.gialloAntico), "Septizodium should have giallo antico second-tier columns");
  assert.ok(hasMaterial(septizodium, ROME_STONES.stucco), "Septizodium should have stuccoed Palatine backing wall");
  assert.ok(hasMaterial(septizodium, ROME_STONES.giltBronze), "Septizodium should have central imperial statue");
  assert.ok(hasMaterial(septizodium, ROME_BRICK_LOOK.water), "Septizodium should include front nymphaeum water basin");

  // Guard total vertex budget across all 76 Rome landmarks (core 18 + 58 Campus Martius) so render/load costs stay bounded.
  const coreIds = new Set([
    "colosseum", "circus-maximus", "curia-julia", "basilica-julia", "basilica-aemilia", "basilica-maxentius",
    "temple-saturn", "temple-jupiter", "tabularium", "basilica-ulpia", "temple-mars-ultor", "temple-venus-roma",
    "palatine-palace", "baths-of-trajan", "theatre-marcellus", "arcus-neroniani", "colossus", "septizodium",
  ]);
  let coreVerts = 0, totalVerts = 0;
  for (const areaId of Object.keys(city.definition.landmarks)) {
    const v = drawByArea(areaId).vertexCount;
    totalVerts += v;
    if (coreIds.has(areaId)) coreVerts += v;
  }
  assert.ok(coreVerts < 300_000, `Core Rome landmark vertex budget exceeded: ${coreVerts}`);
  assert.ok(totalVerts < 1_650_000, `Total Rome landmark vertex budget exceeded: ${totalVerts}`);
});
