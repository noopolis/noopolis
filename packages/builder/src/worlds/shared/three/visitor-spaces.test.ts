// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "../../../simulation/catalog/index.ts";
import { floorInWorld } from "./city-cutaway.ts";
import { citySurfaceIndex } from "../layout/city-surfaces.ts";
import { streetLocator } from "./live-anchors.ts";
import { metropolisScene, neighborhoodScene } from "../../engines/street/three/street-models.ts";
import { streetNavigation } from "../view/street-world-navigation.ts";

const gap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const locator = (city, design) => streetLocator(city, design, streetNavigation(city, design).resolve);

test("park visitors occupy different reachable bays, clear of the benches and through paths", () => {
  for (const render of [metropolisScene, neighborhoodScene]) {
    const project = canalMetropolis(3);
    for (const p of project.people) p.trips = [{ from: "Home", to: "Lockside Park" }];
    const city = render(project), park = city.places.get("lockside-park").building;
    const locate = locator(city, project), reverse = locator(city, project);
    const visitors = project.people.map(p => locate("lockside-park", p.id));
    for (const [i, visitor] of visitors.entries()) {
      assert.deepEqual(visitor.parkPath[0].from, park.stay);
      assert.deepEqual(visitor.parkPath.at(-1).to, visitor.at);
      assert.ok(visitor.parkPath.every(e => e.surface === "park-path"));
      assert.equal(city.streetPaths.walk.nodeAt(visitor.at).out.size, 1);
      for (const other of visitors.slice(0, i)) assert.ok(gap(visitor.at, other.at) > .8 * city.residentScale);
    }
    for (const [i, p] of [...project.people.entries()].reverse())
      assert.deepEqual(reverse("lockside-park", p.id).at, visitors[i].at);
  }
});

test("when the park fills, visitors stand on reachable public ground away from transit stops", () => {
  const project = canalMetropolis(12);
  for (const p of project.people) p.trips = [{ from: "Home", to: "Lockside Park" }];
  const city = metropolisScene(project), park = city.places.get("lockside-park").building;
  const surface = citySurfaceIndex(city.bounds, city.mesh.faces), stops = Object.values(city.streetPaths.stops).flat();
  const locate = locator(city, project), visitors = project.people.map(p => locate("lockside-park", p.id));
  assert.equal(visitors.filter(v => v.outside).length, visitors.length - park.rest.length);
  assert.ok(visitors.some(v => v.outside));
  for (const [i, visitor] of visitors.entries()) {
    assert.ok(visitors.slice(0, i).every(p => gap(visitor.at, p.at) > .8 * city.residentScale));
    if (!visitor.outside) continue;
    const [x, y, z] = visitor.at;
    assert.ok(Math.abs(surface.sample(x, z, false, y + 1) - y) < .03);
    assert.ok(stops.every(s => gap(s.walk, visitor.at) >= 9.4 * city.residentScale));
    assert.deepEqual(visitor.parkPath[0].from, park.stay);
    assert.deepEqual(visitor.parkPath.at(-1).to, visitor.at);
    assert.ok(visitor.parkPath.some(e => e.section), "the route uses the declared city footways");
  }
});

test("visitors find separate clear spots in a furnished home and leave assigned resident positions available", () => {
  const project = canalMetropolis(3), residents = project.people.filter(p => p.teamIds.includes("home-alder"));
  const guests = project.people.filter(p => !residents.includes(p));
  for (const p of guests) p.trips = [{ from: "Home", to: "Alder household" }];
  const city = metropolisScene(project), building = city.places.get("home-alder").building;
  const floor = floorInWorld(building, 0), geometry = citySurfaceIndex(city.bounds, floor.faces);
  const locate = locator(city, project), reverse = locator(city, project);
  const visitors = guests.map(p => locate("home-alder", p.id));
  const seats = residents.map(p => {
    const position = locate("home-alder", p.id), seat = floor.seats.find(s => s.p.id === p.id);
    assert.ok(position.seated);
    assert.deepEqual(position.at, [seat.at[0], floor.base, seat.at[2]]);
    return position.at;
  });
  for (const [i, visitor] of visitors.entries()) {
    assert.equal(visitor.seated, false);
    assert.deepEqual(visitor.inside, { id: building.id, floor: 0 });
    assert.deepEqual(visitor.guestPath.at(-1), visitor.at);
    assert.ok(visitor.indoor(undefined, visitor)(1).at.every((v, axis) => Math.abs(v - visitor.at[axis]) < 1e-8));
    assert.ok(seats.every(at => gap(at, visitor.at) >= .7 * floor.sy));
    assert.ok(visitors.slice(0, i).every(p => gap(p.at, visitor.at) >= .78 * floor.sy));
    for (const at of visitor.guestPath.slice(1)) {
      const height = geometry.sample(at[0], at[2], false, floor.base + 1.5 * floor.sy);
      assert.ok(height <= floor.base + .23 * floor.sy, "the approach avoids furniture");
    }
  }
  for (const [i, guest] of [...guests.entries()].reverse())
    assert.deepEqual(reverse("home-alder", guest.id).at, visitors[i].at);
});
