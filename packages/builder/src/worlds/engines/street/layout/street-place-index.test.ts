import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis, registryWorld, skinExample } from "../../../../simulation/catalog/index.ts";
import { romanRegionalFixture } from "./roman-regional-test-fixture.ts";
import { romanEmpireScene } from "./roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { createPlaceIndex, searchPlaces } from "./street-place-index.ts";
import type { TrackedVehicle } from "./street-place-index.ts";
import type { Society } from "@noopolis/model";
import { must } from "../../../shared/layout/layout-test-support.ts";

type Transport = NonNullable<Society["liveSession"]>["publicTransport"];

test("the two-household pilot can find the two distinct floors and their agents at the same building", () => {
  const project = canalMetropolis(2);
  const person = must(project.people[0]);
  person.name = "Écho René-12";
  const city = metropolisScene(project);
  const { entries, byId } = createPlaceIndex(city, project);
  const home = must(city.places.get("home-alder")), other = must(city.places.get("home-amber")), stack = home.building;
  assert.equal(other.building, stack);
  assert.deepEqual([must(byId.get(home.id)).floor, must(byId.get(other.id)).floor], [0, 1]);
  for (const id of [home.id, other.id, stack.id, person.id])
    assert.deepEqual([must(byId.get(id)).x, must(byId.get(id)).z], [stack.x, stack.z]);
  assert.equal(must(byId.get(person.id)).siteId, home.id);
  assert.match(must(byId.get(home.id)).detail, /Floor 1/);
  assert.notDeepEqual([home.x, home.z], [stack.x, stack.z], "the logical unit also has an older neighborhood layout position");
  assert.deepEqual(searchPlaces(entries, "RENE   echo", "agent").map(e => e.id), [person.id]);
  assert.equal(must(searchPlaces(entries, "ECHO-RENÉ 12", "all")[0]).id, person.id);
  assert.deepEqual(searchPlaces(entries, "Lockside", "neighborhood").map(e => e.id), ["lockside"]);
  assert.equal(must(searchPlaces(entries, "lockside", "all")[0]).id, "lockside");
  assert.equal(searchPlaces(entries, "unknown anywhere").length, 0);
  assert.equal(searchPlaces(entries, "", "all"), entries);
});

test("the finder lists the terminal and each actual stop or platform of installed services", () => {
  const project = canalMetropolis(2);
  const cases: [Transport, string[]][] = [[{}, []], [{ buses: {} }, ["bus"]], [{ rail: { mode: "tram" } }, ["tram"]],
    [{ buses: {}, rail: { mode: "train" } }, ["bus", "train"]]];
  for (const [services, modes] of cases) {
    must(project.liveSession).publicTransport = services;
    const city = metropolisScene(project);
    const { entries } = createPlaceIndex(city, project);
    const transit = searchPlaces(entries, "", "transit");
    assert.deepEqual([...new Set(transit.map(e => e.mode))].sort(), modes);
    assert.equal(transit.length, must(city.transit).stations.size);
    assert.ok(transit.slice(0, modes.length).every(e => e.terminal));
    for (const stop of transit) {
      const furniture = must(must(city.transit).stations.get(stop.id));
      assert.deepEqual([stop.x, stop.z], [furniture.at[0], furniture.at[2]]);
      assert.equal(stop.terminal, furniture.terminal);
      assert.ok(city.mesh.owners.has(stop.id));
      assert.match(stop.detail, /Lockside/);
    }
    assert.deepEqual(searchPlaces(entries, "rail terminal", "transit").map(e => e.mode), modes.filter(mode => mode !== "bus"));
  }
});

test("households, mapped workplaces, unplaced agents and park names survive in a small neighborhood", () => {
  const project = registryWorld("society/european-summit-district");
  const civic = must(project.people.find(p => p.role));
  const city = neighborhoodScene(project);
  const unplaced = { id: "yet-to-place", name: "Unplaced agent", role: "Editor", teamIds: [] };
  const { entries, byId } = createPlaceIndex(city, { ...project, people: [...project.people, unplaced] });
  assert.ok(byId.has(civic.id));
  assert.equal(entries.length, new Set(entries.map(e => e.id)).size);
  assert.ok(entries.filter(e => e.type === "neighborhood").every(e => Number.isFinite(e.x)));
  assert.deepEqual(searchPlaces(entries, unplaced.name).map(e => e.id), [unplaced.id]);
  assert.deepEqual([must(byId.get(unplaced.id)).x, must(byId.get(unplaced.id)).z, must(byId.get(unplaced.id)).siteId], [null, null, undefined]);
  for (const building of city.buildings.values()) {
    const entry = must(byId.get(building.id));
    assert.equal(entry.type, building.kind === "park" ? "park" : "building");
    assert.deepEqual([entry.x, entry.z], [building.x, building.z]);
  }
});

test("a composed regional scene uses placed settlement coordinates and includes every member once", () => {
  const project = romanRegionalFixture(), city = romanEmpireScene(project);
  const { entries, byId } = createPlaceIndex(city, project);
  assert.equal(entries.filter(e => e.type === "agent").length, project.people.length);
  for (const region of must(city.regions).values()) {
    const entry = must(byId.get(region.id));
    assert.equal(entry.type, "region");
    assert.deepEqual([entry.x, entry.z], [region.x, region.z]);
  }
  const family = must(city.places.get("ostia-household")), entry = must(byId.get(family.id));
  assert.deepEqual([entry.x, entry.z], [family.building.x, family.building.z]);
  assert.equal(searchPlaces(entries, family.name, "building").length, 1);
  assert.equal(must(searchPlaces(entries, "ostia grain steward", "agent")[0]).id, "modius-04");
  assert.deepEqual(searchPlaces(entries, "", "transit"), []);
});

test("the 200-agent public skin preview exposes the same terminals, neighborhoods and members as its editable preset", () => {
  const saved = canalMetropolis(50, true), preview = must(skinExample("metropolis")).project;
  const snapshot = (project: Society) => {
    const city = metropolisScene(project), { entries } = createPlaceIndex(city, project);
    assert.equal(entries.filter(e => e.type === "neighborhood").length, 5);
    assert.equal(entries.filter(e => e.type === "agent" && e.siteId).length, 200);
    assert.equal(entries.filter(e => e.type === "park").length, 5);
    const transit = searchPlaces(entries, "", "transit");
    assert.deepEqual(transit.filter(e => e.terminal).map(e => e.name), ["Bus station", "Train station"]);
    assert.equal(transit.filter(e => e.mode === "bus").length, 25); // 24 curb stops and the terminal bay
    assert.equal(transit.filter(e => e.mode === "train").length, 8);
    assert.deepEqual(searchPlaces(entries, "terminal", "transit").slice(0, 2), transit.slice(0, 2));
    return entries.map(e => [e.id, e.x, e.z, e.siteId, e.terminal]);
  };
  assert.deepEqual(snapshot(preview), snapshot(saved));
});

test("a resident, a private car and the public bus have separately searchable identities", () => {
  const project = canalMetropolis(1), city = metropolisScene(project);
  const driver = must(project.people[0]), car = { vehicleId: driver.id, mode: "drive", driver: driver.id, at: [3, 0, 1] };
  const bus = { vehicleId: "bus/river/1", mode: "bus", service: "river", at: [2, 0, 6] };
  const vehicles = new Map<string, TrackedVehicle>([car, bus].map((v): [string, TrackedVehicle] => [v.vehicleId, v]));
  const { entries, byId } = createPlaceIndex(city, project, vehicles);
  assert.equal(must(byId.get(driver.id)).type, "agent");
  const found = must(searchPlaces(entries, "cars " + driver.name, "vehicle")[0]);
  assert.equal(found.vehicleId, driver.id);
  assert.notEqual(found.id, driver.id);
  assert.deepEqual([found.x, found.z], [3, 1]);
  assert.equal(must(searchPlaces(entries, "buses", "vehicle")[0]).name, "Bus 1");
  assert.deepEqual(searchPlaces(createPlaceIndex(city, project).entries, "", "vehicle"), []);
});
