import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, teamFields } from "@noopolis/model";
import { composeStreetNetwork, joinRegionalPaths, streetNetwork } from "./street-network.ts";
import { createStreetRouter } from "../three/street-paths.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import type { Team } from "@noopolis/model";
import type { Point3 } from "./street-path-types.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import type { RouterCity } from "../three/street-scene.ts";

test("a new city's homes and offices generate routes from geometry after each layout edit", () => {
  const project = { ...emptySociety("Hill market"), projectType: "society" };
  const team = (id: string, name: string, type: string): Team => ({ ...teamFields(id, name), groupType: type });
  const home = team("hazel", "Hazel house", "Household");
  const studio = { ...team("kiln", "Pottery studio", "Organization"), buildingUse: "workshop" };
  const gallery = { ...team("gallery", "Art gallery", "Organization"), buildingUse: "office" };
  project.teams.push(home, studio, gallery);
  for (const build of [neighborhoodScene, metropolisScene]) {
    function generated() {
      const scene = build(project), house = must(scene.places.get(home.id)).building, work = must(scene.places.get(studio.id)).building;
      const path = must(createStreetRouter(scene)(house.id, work.id, "Walk"));
      assert.deepEqual(path.at(0).at, house.entrance);
      const end = path.at(1).at;
      assert.ok(end.every((n: number, i: number) => Math.abs(n - must(work.entrance[i])) < .0001));
      return end;
    }
    const initial = generated();
    project.teams = [home, gallery, studio];
    assert.notDeepEqual(generated(), initial);
    project.teams = [home, studio, gallery];
  }
});

test("a custom pedestrian courtyard composes with a region without road lanes or transit", () => {
  const courtyard = streetNetwork({ stops: { bus: [] } }), region = streetNetwork();
  const entry: Point3 = [0, 0, 0], porch: Point3 = [0, 0, 4], door: Point3 = [3, 0, 4];
  courtyard.walk.link(entry, porch, "courtyard");
  courtyard.walk.link(porch, door, "doorway");
  courtyard.ports.set("observatory", { walk: door });
  courtyard.gate = entry;
  const place = ([x, y, z]: Point3): Point3 => [x + 17, y + 2, z + 9];
  composeStreetNetwork(region, courtyard, "science-quad", place);
  const picnic: Point3 = [21, 2, 6];
  joinRegionalPaths(region, [{ from: "science-quad", to: "picnic", points: [place(entry), picnic] }], at => at);
  const route = createStreetRouter({ streetPaths: region } as RouterCity);
  const visit = must(route("observatory", "picnic", "walk"));
  assert.deepEqual(visit.at(0).at, place(door));
  assert.deepEqual(visit.at(1).at, picnic);
  assert.deepEqual(visit.legs.map(l => l.surface), ["doorway", "courtyard", "regional-road"]);
  assert.equal(route("observatory", "picnic", "Car"), null);
});

test("nested settlements keep the transport supplied by their own street components", () => {
  const county = streetNetwork(), world = streetNetwork();
  const settlements: [string, string][] = [["quay", "roman"], ["orchard", "modern"], ["ridge", "modern"]];
  for (const [i, [name, architecture]] of settlements.entries()) {
    const project = { ...emptySociety(name), cityArchitecture: architecture };
    project.teams.push({ ...teamFields(name + "-home", "House"), groupType: "Household" });
    const { streetPaths } = neighborhoodScene(project);
    composeStreetNetwork(county, streetPaths, name, ([x, y, z]: Point3): Point3 => [x + 100 * i, y, z]);
  }
  composeStreetNetwork(world, county, "valley", ([x, y, z]: Point3): Point3 => [x, y, z + 25]);
  const routes = createStreetRouter({ streetPaths: world } as RouterCity);
  assert.deepEqual(routes.services.filter(s => s.mode === "rail").map(s => s.id).sort(),
    ["rail-service/valley/orchard", "rail-service/valley/ridge"]);
  assert.ok(routes.services.every(s => s.mode === "rail"));
  assert.ok(must(world.stops.bus).every(stop => stop.city !== "valley/quay"));
});
