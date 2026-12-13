import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { fixtureFootprint, fixtureSheet, isFixtureName, footprintFloor, footprintGrid, indoorWalk, toPlan, toWorld, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { PALACIO_RAGGIO } from "./buenos-aires-landmark-raggio.ts";
import { cityMap } from "./city-map-data.ts";
import { homePlan } from "./city-map-homes.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { pointInRing, ringCentre } from "./city-map-plane.ts";
import { cityById } from "./city-registry.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";
import type { StreetRoom } from "./street-scene.ts";

const ID = "buenos-aires-almagro", city = cityById(ID), map = cityMap(ID);
const anchor = city.definition.anchors["home-mara-julian"]!;
const at = city.projection.point("at" in anchor ? anchor.at : [0, 0]);
const block = map.buildings.find((b) => !b.hidden && b.partOf === undefined && pointInRing(at, b.rings[0] ?? []))!;
const person = { id: "p", name: "P" } as unknown as StreetRoom["people"][number];

test("the Almagro couple's home is in Palacio Raggio on its point, among neighbours", () => {
  assert.equal(anchor.storey, 3);
  assert.equal(block?.name, "Palacio Raggio", "the point stands on Palacio Raggio");
  assert.ok(block.top * 2.4 > 5.2 + 3 * 3, "the palace stands taller than its household's storey (metres)");
  const [x, z] = ringCentre(block.rings[0]!);
  const neighbours = map.buildings.filter((b) => b !== block && !b.hidden && b.partOf === undefined &&
    Math.hypot(b.centre[0] - x, b.centre[1] - z) < 20);
  assert.ok(neighbours.length >= 4, neighbours.length + " neighbours");
});

test("a household on a storey lives there, with the neighbours' flats below", () => {
  const grid = footprintGrid({ rings: block.rings, door: block.rings[0]![0]!, base: .34, eave: block.top, kind: "house", scale: RESIDENT_SCALE });
  const household: StreetRoom[] = [{ type: "bedroom", name: "Bedroom", people: [person] }];
  const ground = homePlan(city, block, grid, household)!, raised = homePlan(city, block, grid, household, 3)!;
  const holds = (rooms: readonly { people: readonly { id: string }[] }[]): boolean => rooms.some((r) => r.people.some((p) => p.id === "p"));
  assert.equal(ground.floors.findIndex(holds), 0);
  assert.equal(raised.storey, 3);
  assert.equal(raised.floors.length, ground.floors.length);
  assert.equal(raised.floors.findIndex(holds), 3);
  for (const floor of raised.floors.slice(0, 3)) assert.ok(floor.some((r) => r.type === "living"), "a neighbour's flat below");
  // A storey above the roof puts the household on the top floor.
  const top = homePlan(city, block, grid, household, 99)!;
  assert.equal(top.storey, top.floors.length - 1);
  assert.equal(top.floors.findIndex(holds), top.floors.length - 1);
});

test("the couple open, sit and cook on their own floor, not in a neighbour's flat", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = streetContext(project)()!.city;
  const home = scene.places.get("home-mara-julian")!;
  assert.ok(Math.hypot(home.building.x - block.centre[0], home.building.z - block.centre[1]) < 12, "the home is the block on its point");
  assert.equal(home.floor, 3);
  assert.equal(home.building.frame?.guestFloor, 3);
  // The flat stands behind Raggio's third row of French windows: a 5.2 m ground floor, then 3 m storeys.
  assert.ok(Math.abs((home.building.frame?.levels[3] ?? 0) * 2.4 - (5.2 + 2 * 3)) < .01, "the third floor at its true height");
  const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
  for (const member of home.members)
    for (const minute of [420, 13 * 60]) assert.equal(locate.houseSpot(home.id, member.id, minute)?.inside.floor, 3, member.id + " at " + minute);
});

test("Raggio routes the couple through a clear French door and climbs the rounded end of the building", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = streetContext(project)()!.city, home = scene.places.get("home-mara-julian")!;
  const building = home.building, frame = building.frame!;
  const floors = frame.levels.slice(1).map((_, i) => footprintFloor({ ...building, frame }, i));
  const route = indoorWalk(building, i => floors[i]!);
  for (const floor of floors.slice(0, -1)) {
    const path = floor.stairs!.path!;
    assert.ok(path.length >= 16);
    for (const { at: [x, , z] } of path) assert.ok(pointInRing([x - frame.x, z - frame.z], frame.stairHall!));
    assert.ok(Math.abs(path.at(-1)!.at[1] - floors[floor.index + 1]!.base) < 1e-6);
  }
  const floor = floors[3]!, rooms = building.plan.floors[3]!;
  const room = (type: string) => floor.passages.find(p => rooms[p.room!]?.type === type)!;
  const kitchen = room("kitchen"), lounge = room("living");
  assert.ok(lounge.bounds[1] - lounge.bounds[0] > kitchen.bounds[1] - kitchen.bounds[0]);
  const appliances = floor.fixtures.filter(f => ["fridge", "cooker-60", "sink-60"].includes(f.name));
  assert.equal(appliances.length, 3);
  assert.ok(appliances.every(f => Math.abs(f.at[0]! - kitchen.bounds[1]) < .3), "galley against the service partition");
  const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
  assert.ok(!kitchen.balconies && !room("bedroom").balconies);
  const [dx, , dz] = toWorld(frame, lounge.balconies![0]!.balcony!.door);
  assert.ok(Math.hypot(dx + 274.052, dz - 319.06) < .35, `street door at ${dx}, ${dz}`);
  const cushions = floor.fixtures.filter(f => f.name === "sofa-seat");
  assert.equal(cushions.length, 2);
  const centre = cushions[0]!.at.map((v, i) => (v + cushions[1]!.at[i]!) / 2);
  const [sx, , sz] = toWorld(frame, centre);
  assert.ok(Math.hypot(sx + 273.005, sz - 317.207) < .2, "sofa at the marked spot");
  const tv = floor.fixtures.find(f => f.name === "tv-unit")!;
  const [tx, , tz] = toWorld(frame, tv.at);
  assert.ok(Math.hypot(tx + 275.327, tz - 318.189) < .25 && tv.at[1]! > floor.base + .15, "mounted on the marked wall");
  assert.ok(cushions.every(f => Math.cos(f.heading - tv.heading) < -.99), "both cushions face the TV");
  assert.ok(floor.fixtures.some(f => {
    const [x, , z] = toWorld(frame, f.at);
    return f.name === "dining-table" && Math.hypot(x + 271.984, z - 316.766) < .25;
  }), "table tennis behind the sofa");
  for (const passage of [lounge]) {
    assert.ok(passage.balconies?.length);
    for (const { at: [x, , z] } of passage.balconies) for (const fixture of floor.fixtures) {
      if (!isFixtureName(fixture.name) || fixture.name === "rug") continue;
      const [l, r, n, f] = fixtureFootprint(fixture.name, [fixture.at[0]!, fixture.at[1]!, fixture.at[2]!], fixture.heading, fixture.scale);
      assert.ok(x < l - .14 || x > r + .14 || z < n - .14 || z > f + .14, fixture.name + " blocks a balcony door");
    }
  }
  const spots = home.members.map(p => locate.houseSpot(home.id, p.id, 21 * 60 + 1)!);
  assert.notDeepEqual(spots[0]!.at, spots[1]!.at);
  for (const spot of spots) {
    const [x, , z] = spot.at;
    assert.ok(!pointInRing([x, z], block.rings[0]!), "standing outside");
    const trip = route(undefined, { ...spot, at: [x, spot.floorY, z] });
    const opening = trip.legs.at(-1)!.a;
    assert.equal(opening.surface, "threshold");
    assert.ok(trip.legs.some(leg => leg.a.surface === "flight"));
    assert.ok(lounge.balconies!.some(p => Math.hypot(...toWorld(frame, p.balcony!.door).map((v, i) => v - opening.at[i]!)) < .001));
  }
});

test("Raggio routes bedroom to en suite and back without the hall, keeps furniture clear of windows, and backs the bed with a solid wall", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = streetContext(project)()!.city, home = scene.places.get("home-mara-julian")!;
  const building = home.building, frame = building.frame!;
  const floor = footprintFloor({ ...building, frame }, 3), rooms = building.plan.floors[3]!;
  const route = indoorWalk(building, () => floor);
  const room = (type: string) => floor.passages.find(p => rooms[p.room!]?.type === type)!;
  const bedroom = room("bedroom"), bath = room("bath"), wc = room("wc"), kitchen = room("kitchen"), lounge = room("living");
  assert.equal(bath.via, bedroom, "en suite opens directly from the bedroom");
  assert.equal(wc.via, undefined, "guest WC opens directly onto the hall");

  // 1. Bedroom -> en-suite bath and bath -> bedroom never enter the hall or touch the bedroom hall door.
  const bedSpot = { at: toWorld(frame, bedroom.homePlaces![0]!.at), aisleX: bedroom.homePlaces![0]!.aisleX, inside: { id: building.id, floor: 3 } };
  const bathSpot = { at: toWorld(frame, bath.homePlaces![0]!.at), aisleX: bath.homePlaces![0]!.aisleX, inside: { id: building.id, floor: 3 } };
  const bathDoor = toWorld(frame, bath.door), bedHallDoor = toWorld(frame, bedroom.door);
  for (const [label, from, to] of [["bed -> bath", bedSpot, bathSpot], ["bath -> bed", bathSpot, bedSpot]] as const) {
    const trip = route(from, to), nodes = [trip.legs[0]!.a, ...trip.legs.map(l => l.b)];
    assert.ok(nodes.every(n => n.surface !== "hall"), label + " avoids the hall");
    assert.ok(nodes.every(n => Math.hypot(n.at[0] - bedHallDoor[0], n.at[2] - bedHallDoor[2]) > .15), label + " avoids the bedroom hall doorway");
    assert.ok(nodes.some(n => Math.hypot(n.at[0] - bathDoor[0], n.at[2] - bathDoor[2]) < .01), label + " uses the en-suite doorway");
  }

  // 2. Bed headboard rests flush against a continuous solid partition along its full width.
  const bed = floor.fixtures.find(f => f.name === "bed")!;
  const [bedL, , bedN, bedF] = fixtureFootprint("bed", [bed.at[0]!, bed.at[1]!, bed.at[2]!], bed.heading, bed.scale);
  const headWall = floor.partitions.filter(([a, b]) => Math.abs(a[0] - b[0]) < .02 && Math.abs(a[0] - bedL) < .15);
  assert.ok(headWall.length > 0, "a solid partition backs the bed headboard");
  assert.ok(Math.min(...headWall.flatMap(([a, b]) => [a[2], b[2]])) <= bedN, "headboard partition covers the north edge of the bed");
  assert.ok(Math.max(...headWall.flatMap(([a, b]) => [a[2], b[2]])) >= bedF, "headboard partition covers the south edge of the bed");

  // 3. Wardrobe is recorded and clear of both bedroom corner windows; every fixture (including bath) clears every 3D window opening.
  const wardrobe = floor.fixtures.find(f => f.name === "wardrobe");
  assert.ok(wardrobe, "wardrobe is recorded in floor fixtures");
  const windows = (frame.windows ?? []).map(([x, z]): [number, number] => [frame.x + x, frame.z + z]);
  const distToBox = (wx: number, wz: number, [l, r, n, f]: readonly [number, number, number, number]): number =>
    Math.hypot(Math.max(l - wx, 0, wx - r), Math.max(n - wz, 0, wz - f));
  const wBox = fixtureFootprint("wardrobe", [wardrobe.at[0]!, wardrobe.at[1]!, wardrobe.at[2]!], wardrobe.heading, wardrobe.scale);
  for (const [wx, wz] of windows) assert.ok(distToBox(wx, wz, wBox) > .55, "wardrobe stays clear of window");

  // Project each storey-3 window opening into plan coordinates and check 3D clearance against sill and jambs.
  const openings = PALACIO_RAGGIO.windows!(map, block).filter(w => w.storey === 2).map(w => {
    const c = toPlan(frame, [w.at[0], 0, w.at[1]]);
    const e = toPlan(frame, [w.at[0] + w.u[0], 0, w.at[1] + w.u[1]]);
    const o = toPlan(frame, [w.at[0] + w.n[0], 0, w.at[1] + w.n[1]]);
    return { cx: c[0], cz: c[2], ux: e[0] - c[0], uz: e[2] - c[2], nx: o[0] - c[0], nz: o[2] - c[2], hw: w.hw, sill: w.y0, head: w.y1 };
  });
  const obstructsWindow = (box: readonly [number, number, number, number], y0: number, y1: number): boolean => {
    const [l, r, n, f] = box, corners: [number, number][] = [[l, n], [r, n], [r, f], [l, f]];
    return openings.some(w => {
      if (y1 <= w.sill || y0 >= w.head) return false;
      const along = corners.map(([x, z]) => (x - w.cx) * w.ux + (z - w.cz) * w.uz);
      const inward = corners.map(([x, z]) => -((x - w.cx) * w.nx + (z - w.cz) * w.nz));
      return Math.max(...along) > -w.hw && Math.min(...along) < w.hw && Math.min(...inward) < .35 && Math.max(...inward) > -.05;
    });
  };
  for (const fixture of floor.fixtures) {
    if (!isFixtureName(fixture.name) || fixture.name === "rug") continue;
    const box = fixtureFootprint(fixture.name, [fixture.at[0]!, fixture.at[1]!, fixture.at[2]!], fixture.heading, fixture.scale);
    const y0 = fixture.at[1]!, y1 = y0 + fixtureSheet(fixture.name).size[1]! * fixture.scale[1]!;
    assert.equal(obstructsWindow(box, y0, y1), false, fixture.name + " obstructs a window opening");
  }
  const bathFixtures = floor.fixtures.filter(f => f.at[0]! >= bath.bounds[0] && f.at[0]! <= bath.bounds[1] && f.at[2]! >= bath.bounds[2] && f.at[2]! <= bath.bounds[3]);
  assert.deepEqual(bathFixtures.map(f => f.name).sort(), ["basin", "shower", "toilet"], "en-suite bathroom fixtures are explicitly checked");
  // Positive control: a basin mounted against the east bathroom window above the sill must fail the obstruction check.
  const eastWin = openings.find(w => w.cz > bath.bounds[2] && w.cz < bath.bounds[3] && Math.abs(w.cx - bath.bounds[1]) < .15)!;
  assert.ok(eastWin, "en-suite bathroom has an east window opening");
  const blockedBasin = fixtureFootprint("basin", [eastWin.cx - .18, floor.base, eastWin.cz], Math.PI, [.44, .59, .47]);
  assert.equal(obstructsWindow(blockedBasin, floor.base, floor.base + fixtureSheet("basin").size[1]! * .59), true, "obstruction check catches a basin blocking the bathroom window");

  // 4. Furniture-clear approaches keep galley diners/cook, sofa sitters and bed-edge sitters apart.
  const segDist = (p: readonly number[], a: readonly number[], b: readonly number[]): number => {
    const dx = b[0]! - a[0]!, dz = b[2]! - a[2]!, len = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0]! - a[0]!) * dx + (p[2]! - a[2]!) * dz) / len));
    return Math.hypot(p[0]! - a[0]! - dx * t, p[2]! - a[2]! - dz * t);
  };
  const chairs = kitchen.homePlaces!.filter(p => p.rest?.kind === "table");
  const sink = kitchen.homePlaces!.find(p => p.use === "sink")!, stove = kitchen.homePlaces!.find(p => p.use === "stove")!;
  const farChair = chairs[0]!, nearChair = chairs[1]!;
  const chairOut = route({ at: toWorld(frame, farChair.at), aisleX: farChair.aisleX, inside: { id: building.id, floor: 3 } }, bathSpot);
  const nearWorld = toWorld(frame, nearChair.at);
  assert.ok(chairOut.legs.every(l => segDist(nearWorld, l.a.at, l.b.at) > .4), "far diner leaves clear of opposite diner");
  const sinkOut = route({ at: toWorld(frame, sink.at), aisleX: sink.aisleX, inside: { id: building.id, floor: 3 } }, bathSpot);
  const stoveWorld = toWorld(frame, stove.at);
  assert.ok(sinkOut.legs.every(l => segDist(stoveWorld, l.a.at, l.b.at) > .4), "sink route stays clear of stove");
  const sofaSeats = lounge.homePlaces!.filter(p => p.rest?.kind === "sofa");
  const sofaOut = route({ at: toWorld(frame, sofaSeats[1]!.at), aisleX: sofaSeats[1]!.aisleX, inside: { id: building.id, floor: 3 } }, bathSpot);
  const otherSofa = toWorld(frame, sofaSeats[0]!.at);
  assert.ok(sofaOut.legs.every(l => segDist(otherSofa, l.a.at, l.b.at) > .3), "sofa route stays clear of opposite cushion");
  const bedSeats = bedroom.homePlaces!.filter(p => p.resident);
  const bedOut = route({ at: toWorld(frame, bedSeats[1]!.at), aisleX: bedSeats[1]!.aisleX, inside: { id: building.id, floor: 3 } },
    { at: toWorld(frame, sofaSeats[0]!.at), aisleX: sofaSeats[0]!.aisleX, inside: { id: building.id, floor: 3 } });
  const otherBed = toWorld(frame, bedSeats[0]!.at);
  assert.ok(bedOut.legs.every(l => segDist(otherBed, l.a.at, l.b.at) > .35), "bed-edge route stays clear of opposite bed-edge");
});
