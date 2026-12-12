import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import {
  floorInWorld, citySurfaceIndex, streetLocator, streetNavigation, floorVisitorSpaces, visitorReservations,
} from "../../../shared/layout/index.ts";
import type { Anchor, Placed } from "../../../shared/layout/index.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import type { StreetScene } from "./street-scene.ts";

const need = <T>(value: T | null | undefined): T => {
  assert.ok(value !== undefined && value !== null);
  return value;
};
const gap = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot((a[0] ?? NaN) - (b[0] ?? NaN), (a[2] ?? NaN) - (b[2] ?? NaN));
const locator = (city: StreetScene, design: Society) => streetLocator(city, design, streetNavigation(city, design).resolve);
// A guest the locator put somewhere on stage.
const stage = (anchor: Anchor): Placed => {
  assert.ok(!anchor.offstage);
  return anchor;
};
// Every person visits the named place, once.
const visit = (project: Society, place: string, people = project.people): void => {
  for (const p of people) p.trips = [{ id: "visit", from: "Home", to: place, departure: "09:00", minutes: 30, mode: "walk", channels: [] }];
};

test("park visitors occupy different reachable bays, clear of the benches and through paths", () => {
  for (const render of [metropolisScene, neighborhoodScene]) {
    const project = gridSociety(8, { layout: "metropolis" });
    const sample = project.people.slice(0, 8);
    visit(project, "North Park", sample);
    const city: StreetScene = render(project), park = need(city.places.get("north-park")).building;
    const locate = locator(city, project), reverse = locator(city, project);
    const visitors = sample.map(p => stage(locate("north-park", p.id)));
    for (const [i, visitor] of visitors.entries()) {
      const path = need(visitor.parkPath);
      assert.deepEqual(need(path[0]).from, park.stay);
      assert.deepEqual(need(path.at(-1)).to, visitor.at);
      assert.ok(path.every(e => e.surface === "park-path"));
      assert.equal(need(city.streetPaths.walk.nodeAt(visitor.at)).out.size, 1);
      for (const other of visitors.slice(0, i)) assert.ok(gap(visitor.at, other.at) > .8 * (city.residentScale ?? 1));
    }
    for (const [i, p] of [...sample.entries()].reverse())
      assert.deepEqual(stage(reverse("north-park", p.id)).at, need(visitors[i]).at);
  }
});

test("when the park fills, visitors stand on reachable public ground away from transit stops", () => {
  const project = gridSociety(12, { layout: "metropolis" });
  visit(project, "North Park");
  const city: StreetScene = metropolisScene(project), park = need(city.places.get("north-park")).building;
  const surface = citySurfaceIndex(city.bounds, city.mesh.faces), stops = Object.values(city.streetPaths.stops).flat();
  const locate = locator(city, project), visitors = project.people.map(p => stage(locate("north-park", p.id)));
  assert.equal(visitors.filter(v => v.outside).length, visitors.length - need(park.rest).length);
  assert.ok(visitors.some(v => v.outside));
  for (const [i, visitor] of visitors.entries()) {
    assert.ok(visitors.slice(0, i).every(p => gap(visitor.at, p.at) > .8 * (city.residentScale ?? 1)));
    if (!visitor.outside) continue;
    const [x, y, z] = visitor.at;
    assert.ok(Math.abs(surface.sample(x, z, false, y + 1) - y) < .03);
    assert.ok(stops.every(s => gap(s.walk, visitor.at) >= 9.4 * (city.residentScale ?? 1)));
    const path = need(visitor.parkPath);
    assert.deepEqual(need(path[0]).from, park.stay);
    assert.deepEqual(need(path.at(-1)).to, visitor.at);
    assert.ok(path.some(e => e.section), "the route uses the declared city footways");
  }
});

test("visitors find separate clear spots in a furnished home and leave assigned resident positions available", () => {
  const project = gridSociety(3, { layout: "metropolis" }), residents = project.people.filter(p => p.teamIds.includes("home-1"));
  const guests = project.people.filter(p => !residents.includes(p));
  visit(project, "Household 1", guests);
  const city: StreetScene = metropolisScene(project), building = need(city.places.get("home-1")).building;
  const floor = floorInWorld(building, 0), geometry = citySurfaceIndex(city.bounds, floor.faces);
  const locate = locator(city, project), reverse = locator(city, project);
  const visitors = guests.map(p => stage(locate("home-1", p.id)));
  const seats = residents.map(p => {
    const position = stage(locate("home-1", p.id)), seat = need(floor.seats.find(s => s.p.id === p.id));
    assert.ok(position.seated);
    assert.deepEqual(position.at, [seat.at[0], floor.base, seat.at[2]]);
    return position.at;
  });
  for (const [i, visitor] of visitors.entries()) {
    assert.equal(visitor.seated, false);
    assert.deepEqual(visitor.inside, { id: building.id, floor: 0 });
    const path = need(visitor.guestPath);
    assert.deepEqual(path.at(-1), visitor.at);
    assert.ok(need(visitor.indoor)(undefined, visitor)(1).at.every((v, axis) => Math.abs(v - (visitor.at[axis] ?? NaN)) < 1e-8));
    assert.ok(seats.every(at => gap(at, visitor.at) >= .7 * floor.sy));
    assert.ok(visitors.slice(0, i).every(p => gap(p.at, visitor.at) >= .78 * floor.sy));
    for (const at of path.slice(1)) {
      const height = geometry.sample(at[0], at[2], false, floor.base + 1.5 * floor.sy);
      assert.ok(height <= floor.base + .23 * floor.sy, "the approach avoids furniture");
    }
  }
  for (const [i, guest] of [...guests.entries()].reverse())
    assert.deepEqual(stage(reverse("home-1", guest.id)).at, need(visitors[i]).at);
});

test("guest floors get ready in steps before anyone is placed; a full room offers its floor's other rooms in order", () => {
  const project = gridSociety(3, { layout: "metropolis" });
  const city: StreetScene = metropolisScene(project), floor = floorInWorld(need(city.places.get("north-press")).building, 0);
  let built = 0;
  const rooms = floorVisitorSpaces(floor, function* () { built++; yield; yield; return floor.faces; });
  const [first, ...others] = floor.passages, room = rooms(need(first));
  assert.ok(others.length > 0);
  visit(project, "Press room");
  const reserve = visitorReservations(project, (key) => key === "Press room" ? room : undefined);
  assert.ok([...reserve.ready()].length >= 3, "the floor is built over several steps");
  assert.equal(built, 1);
  for (const person of project.people) assert.ok(reserve(room, person.id));
  assert.equal(built, 1, "placing the guests builds nothing more");
  assert.deepEqual([...need(room.extra)()], others.flatMap((passage) => rooms(passage).points()));
});

test("a guest whose floor is not worked out yet waits a frame, then stands where one placed at once would", () => {
  const project = gridSociety(3, { layout: "metropolis" }), guest = need(project.people.find(p => !p.teamIds.includes("home-1")));
  const city: StreetScene = metropolisScene(project), navigation = streetNavigation(city, project);
  const deferred = streetLocator(city, project, navigation.resolve, true);
  const waiting = deferred("home-1", guest.id);
  assert.ok(waiting.offstage && waiting.pending, "an unplanned guest is not placed in the frame that asks");
  assert.ok([...deferred.catchUp()].length > 1, "the floor is worked out over more than one step");
  const later = stage(deferred("home-1", guest.id)), atOnce = stage(locator(city, project)("home-1", guest.id));
  assert.deepEqual([later.at, later.guestPath, later.inside], [atOnce.at, atOnce.guestPath, atOnce.inside]);
});
