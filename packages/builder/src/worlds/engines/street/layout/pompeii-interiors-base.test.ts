// Guard tests for Pompeii AD 79 interiors across all 1,508 buildings plus Amsterdam, Rome and Athens controls.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  amsterdamSociety, athensSociety, pompeiiSociety, romeSociety,
} from "../../../../simulation/cities/index.ts";
import { floorInWorld } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import type { StreetBuilding } from "./street-scene.ts";

const BANNED_POMPEII_TITLES = new Set([
  "Canal house", "Apartment block", "Office building", "Church", "Shop", "Workshop",
  "Warehouse", "Railway station", "Houseboat", "Ruin",
]);

const BANNED_POMPEII_LABELS = new Set([
  "Offices", "Meeting room", "Break room", "Stock room", "Stores", "Storage",
  "Sacristy", "Nave", "Burgerzaal", "Office 1", "Office 2", "Office 3", "Ruins",
]);

const NON_CIVIC_USES = new Set([
  "bakery", "fullonica", "textiles", "thermopolium", "cafe", "bar", "restaurant",
  "lupanar", "hospitium", "market", "shop", "grocery", "pharmacy", "mall", "taberna",
  "workshop", "works", "depot", "granary", "baths", "temple", "church",
  "theater", "cinema", "stadium", "fire-station", "police", "palaestra", "bank", "museum",
]);

const FORBIDDEN_DESK_PATTERN =
  /oven|kitchen|culina|bedroom|cubiculum|cell|lupanar|bath|caldarium|tepidarium|frigidarium|bakery|mill|fullon|thermopol|taberna|mensa\s*ponderaria|watch|castellum|eumachia|temple|sanctuary|theatre|theater|amphitheat|palaestra|hospitium/i;

function everyPompeiiBuilding(): { society: StreetBuilding[]; visits: StreetBuilding[] } {
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const map = cityMap("pompeii");
  const skip = scene.mapSkip ?? new Set<number>();
  const visits = mapVisits(map, skip);
  const society = [...scene.buildings.values()].filter((b) => b.frame && b.plan?.floors?.length);
  const mapList: StreetBuilding[] = [];
  for (const mb of map.buildings) {
    if (mb.hidden || mb.outline || mb.partOf !== undefined || skip.has(mb.index)) continue;
    const opened = visits.open(mapBuildingId(mb.index));
    if (opened?.building.frame && opened.building.plan?.floors?.length) mapList.push(opened.building);
  }
  return { society, visits: mapList };
}

test("every Pompeii building with an interior has Roman architecture, zero modern kit fixtures and zero modern titles", () => {
  const { society, visits } = everyPompeiiBuilding();
  const all = [...society, ...visits];
  assert.ok(society.length >= 70, `expected >= 70 society buildings, got ${society.length}`);
  assert.ok(visits.length >= 1400, `expected >= 1400 map visits, got ${visits.length}`);

  const failures: string[] = [];
  for (const b of all) {
    if (b.cityArchitecture !== "roman") failures.push(`${b.id} (${b.name}): missing cityArchitecture=roman`);
    if (BANNED_POMPEII_TITLES.has(b.name)) failures.push(`${b.id}: banned modern title "${b.name}"`);
    for (let fi = 0; fi < b.plan.floors.length; fi++) {
      const fl = floorInWorld(b, fi);
      const kits = fl.fixtures?.length ?? 0;
      if (kits > 0) {
        failures.push(`${b.id} (${b.name}) f${fi}: ${kits} modern kit fixtures`);
      }
      for (const lb of fl.labels) {
        if (BANNED_POMPEII_LABELS.has(lb.name)) {
          failures.push(`${b.id} (${b.name}) f${fi}: banned modern room label "${lb.name}"`);
        }
      }
    }
    if (failures.length >= 25) break;
  }
  assert.deepEqual(failures, [], `Pompeii interior violations:\n${failures.join("\n")}`);
});

test("no Pompeii oven, kitchen, bedroom, cell, Lupanar or non-civic venue receives a writing desk", () => {
  const { society, visits } = everyPompeiiBuilding();
  const deskViolations: string[] = [];

  for (const b of [...society, ...visits]) {
    for (let fi = 0; fi < b.plan.floors.length; fi++) {
      const fl = floorInWorld(b, fi);
      const labels = fl.labels.map((l) => l.name).join(" ");
      for (const seat of fl.seats) {
        if (seat.station !== "Writing table") continue;
        const bad = NON_CIVIC_USES.has(b.use)
          || b.kind === "house"
          || FORBIDDEN_DESK_PATTERN.test(`${b.id} ${b.name} ${labels}`);
        if (bad) deskViolations.push(`${b.id} (${b.use} / ${b.name}) f${fi}: [${labels}]`);
      }
    }
  }
  assert.deepEqual(deskViolations, [], `Misplaced writing desks:\n${deskViolations.join("\n")}`);
});

test("control: Amsterdam and Athens keep modern furnishing and titles; Rome keeps Roman interiors", () => {
  // Amsterdam: modern titles and modern kit fixtures stay intact across homes, shops, churches, works and Centraal Station.
  const amsScene = cityMapScene(amsterdamSociety(), false, false);
  const amsMap = cityMap("amsterdam");
  const amsVisits = mapVisits(amsMap, amsScene.mapSkip ?? new Set());
  let amsSocietyFixtures = 0;
  for (const b of amsScene.buildings.values()) {
    if (!b.frame || !b.plan?.floors?.length) continue;
    assert.notEqual(b.cityArchitecture, "roman", `Amsterdam ${b.id} must not be Roman`);
    amsSocietyFixtures += floorInWorld(b, 0).fixtures?.length ?? 0;
  }
  assert.ok(amsSocietyFixtures > 50, `Amsterdam society keeps modern fixtures (${amsSocietyFixtures})`);

  const amsTitles = new Set<string>();
  let amsVisitFixtures = 0;
  for (const use of ["house", "shop", "church", "works", "civic"] as const) {
    const mb = amsMap.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.use === use);
    assert.ok(mb, `Amsterdam has a ${use} building`);
    const opened = amsVisits.open(mapBuildingId(mb.index))!;
    assert.notEqual(opened.building.cityArchitecture, "roman", `Amsterdam map ${use} stays modern`);
    amsTitles.add(opened.building.name);
    amsVisitFixtures += floorInWorld(opened.building, 0).fixtures?.length ?? 0;
  }
  assert.ok(amsVisitFixtures > 10, `Amsterdam visits keep modern fixtures (${amsVisitFixtures})`);
  assert.ok(
    amsTitles.has("Canal house") || amsTitles.has("Apartment block") || amsTitles.has("Shop") || amsTitles.has("Church"),
    `Amsterdam keeps its modern visit titles (${[...amsTitles].join(", ")})`,
  );

  // Athens: modern city keeps its modern kit fixtures and non-Roman architecture.
  const athScene = cityMapScene(athensSociety(), false, false);
  let athFixtures = 0;
  for (const b of athScene.buildings.values()) {
    if (!b.frame || !b.plan?.floors?.length) continue;
    assert.notEqual(b.cityArchitecture, "roman", `Athens ${b.id} stays modern`);
    athFixtures += floorInWorld(b, 0).fixtures?.length ?? 0;
  }
  assert.ok(athFixtures > 20, `Athens keeps its modern fixtures (${athFixtures})`);

  // Rome: classical Roman city keeps Roman architecture and zero modern kits.
  const romeScene = cityMapScene(romeSociety(), false, false);
  const romeMap = cityMap("rome");
  const romeVisits = mapVisits(romeMap, romeScene.mapSkip ?? new Set());
  for (const b of romeScene.buildings.values()) {
    if (!b.frame || !b.plan?.floors?.length) continue;
    assert.equal(b.cityArchitecture, "roman", `Rome ${b.id} carries Roman architecture`);
    assert.equal(floorInWorld(b, 0).fixtures?.length ?? 0, 0, `Rome ${b.id} has zero modern kit fixtures`);
  }
  for (const use of ["house", "shop", "works"] as const) {
    const mb = romeMap.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.use === use);
    if (!mb) continue;
    const opened = romeVisits.open(mapBuildingId(mb.index))!;
    assert.equal(opened.building.cityArchitecture, "roman", `Rome map ${use} carries Roman architecture`);
    assert.equal(floorInWorld(opened.building, 0).fixtures?.length ?? 0, 0, `Rome map ${use} has zero modern kit fixtures`);
  }
});
