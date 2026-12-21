import { benchmarksEnabled } from "../../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { floorInWorld, inFootprint, rectInside, roomPieces } from "../../../shared/layout/index.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { prismHit, prismOf, type Vec3 } from "./city-map-pick.ts";
import { drawnBuilding } from "./city-map-settle.ts";
import { insidePoint } from "./city-map-plane.ts";
import { mapBuildingId, mapBuildingIndex, mapVisits } from "./city-map-visit.ts";

const map = cityMap("amsterdam"), visits = mapVisits(map, new Set());
const station = map.buildings.find((b) => b.name === "Centraal Station" && b.outline)!;
const pickable = map.buildings.filter(drawnBuilding);
// A fixed spread of buildings across the map.
const sample = (count: number, filter: (b: MapBuilding) => boolean = () => true): MapBuilding[] => {
  const list = pickable.filter(filter);
  return Array.from({ length: Math.min(count, list.length) }, (_, i) => list[Math.floor(i * list.length / count)]!);
};
const unit = ([x, y, z]: Vec3): Vec3 => { const n = Math.hypot(x, y, z); return [x / n, y / n, z / n]; };
const whole = (b: MapBuilding): string => mapBuildingId(b.partOf ?? b.index);

test("looking straight down, the building under a point is the one whose footprint holds it", () => {
  let hits = 0;
  const buildings = sample(400);
  for (const b of buildings) {
    const [x, z] = insidePoint(b.rings[0]!);
    if (!inFootprint([x, z], b.rings)) continue;
    const id = visits.pick([x, 0, z], [0, 1, 0]);
    const found = map.buildings[mapBuildingIndex(id) ?? -1];
    if (id === whole(b)) hits++;
    else assert.ok(found && map.buildingsNear(x, z).some((other) => whole(other) === id && inFootprint([x, z], other.rings)), "another building stands on " + b.index);
  }
  assert.ok(hits > buildings.length * .9, hits + " of " + buildings.length);
});

test("hidden footprints, including bridge supports, cannot be picked as buildings", () => {
  const hidden = map.buildings.filter(b => b.hidden && b.rings[0]?.length);
  assert.ok(hidden.length > 0);
  for (const b of hidden) {
    const [x, z] = insidePoint(b.rings[0]!);
    assert.ok(!map.buildingsNear(x, z).includes(b), "hidden footprint " + b.index);
    if (b.partOf === undefined && !b.parts?.length)
      assert.notEqual(visits.pick([x, 0, z], [0, 1, 0]), mapBuildingId(b.index));
  }
});

test("at an angle, the pick is the nearest building the ray passes through", () => {
  const toward = unit([.35, .8, .5]);
  for (const b of sample(60)) {
    const [x, z] = insidePoint(b.rings[0]!), [floor, top] = prismOf(b), y = (floor + top) / 2;
    if (!inFootprint([x, z], b.rings)) continue;
    const id = visits.pick([x, y, z], toward);
    assert.ok(id, "a ray through " + b.index + " meets it");
    // Walk the ray toward the viewer: no other building holds a point of it nearer than where it leaves the pick.
    const picked = map.buildings[mapBuildingIndex(id) ?? -1]!, last = Math.max(...(picked.parts ?? [picked.index])
      .map((index) => prismHit(map.buildings[index]!, [x, y, z], toward) ?? -Infinity));
    for (let t = last + .05; t <= 60; t += .05) {
      const p: Vec3 = [x + toward[0] * t, y + toward[1] * t, z + toward[2] * t];
      for (const other of map.buildingsNear(p[0], p[2])) {
        const [lo, hi] = prismOf(other);
        assert.ok(other.outline || p[1] < lo || p[1] > hi || !inFootprint([p[0], p[2]], other.rings), b.index + ": " + other.index + " stands nearer than " + id);
      }
    }
  }
});

test.skipIf(!benchmarksEnabled())("picking stays cheap enough for every hover", () => {
  const toward = unit([.3, .75, .6]), rays = sample(2000).map((b) => b.centre);
  const start = performance.now();
  for (const [x, z] of rays) visits.pick([x, 0, z], toward);
  const each = (performance.now() - start) / rays.length;
  assert.ok(each < .5, each.toFixed(3) + " ms a pick");
});

test("any building opens with floors on its own footprint, furnished by what it is", () => {
  const byUse = (use: string): MapBuilding[] => sample(6, (b) => b.use === use && b.partOf === undefined);
  const rooms = (b: MapBuilding): string[][] => visits.open(mapBuildingId(b.index))!.building.plan.floors.map((floor) => floor.map((room) => room.type ?? ""));
  // A home has its living room and kitchen, and every floor is part of it (a flat, its bedrooms or its attic).
  const home = new Set(["living", "kitchen", "bedroom", "bath", "wc", "attic", "storage"]);
  for (const house of byUse("house")) {
    assert.ok(["living", "kitchen"].every((type) => rooms(house).flat().includes(type)), "a home in " + house.index);
    for (const floor of rooms(house)) assert.ok(floor.length && floor.every((type) => home.has(type)), "home rooms on every floor of " + house.index);
  }
  for (const shop of byUse("shop")) assert.ok(rooms(shop)[0]!.includes("shop-floor"));
  for (const office of byUse("civic")) assert.ok(rooms(office).flat().includes("spare-office"));
  for (const church of byUse("church")) assert.deepEqual(rooms(church).map((floor) => floor[0]), ["nave"]);
  for (const boat of byUse("houseboat")) assert.equal(rooms(boat).length, 1);
  for (const works of byUse("works")) assert.ok(rooms(works)[0]!.includes("workshop"));
  for (const b of [...byUse("house"), ...byUse("church"), ...byUse("works"), ...byUse("station")]) {
    const { building, shell } = visits.open(mapBuildingId(b.index))!;
    assert.equal(building.members.length, 0);
    assert.ok(shell.owners.get(building.id)?.faces.length, "its walls to cut away");
    building.plan.floors.forEach((floor, index) => {
      for (const { rect, room } of roomPieces(building.frame!, floor)) assert.ok(rectInside(rect, building.frame!.rings), b.index + " " + room.name);
      assert.ok(floorInWorld(building, index).faces.length, "floor " + index + " of " + b.index + " draws");
    });
  }
});

test("Centraal Station opens on a concourse of passages under the tracks, and its platforms above", () => {
  const { building } = visits.open(mapBuildingId(station.index))!;
  assert.equal(visits.open(mapBuildingId(station.parts![0]!))?.building.id, building.id, "a part opens the whole station");
  const [concourse = [], platforms = []] = building.plan.floors;
  assert.equal(building.plan.floors.length, 2);
  for (const type of ["ticket-hall", "shop-floor", "cafe", "waiting", "passage"]) assert.ok(concourse.some((room) => room.type === type), type);
  assert.equal(platforms.length, 0);
  const [below, above] = building.frame!.fixtures!;
  assert.ok(below!.faces.length > 100, "stairs up from the passages");
  assert.ok(above!.labels.length >= 4 && above!.labels.every((label, i) => label.name === "Platform " + (i + 1)), "numbered platforms");
  const floor = floorInWorld(building, 1);
  assert.ok(floor.labels.some((label) => label.name === "Platform 1") && floor.faces.length > above!.faces.length);
});

test("opening a building leaves the map as it was", () => {
  const before = JSON.stringify(map.buildings.slice(station.index - 5, station.index + 5));
  visits.open(mapBuildingId(station.index));
  for (const b of sample(20)) visits.open(mapBuildingId(b.index));
  assert.equal(JSON.stringify(map.buildings.slice(station.index - 5, station.index + 5)), before);
  assert.equal(mapVisits(map, new Set([station.index])).pick([215, 0, -255], [0, 1, 0]), null, "a place is not a map building");
});
