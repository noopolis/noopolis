import assert from "node:assert/strict";
import test from "node:test";
import { emptySociety, teamFields } from "./model.js";
import { composeStreetNetwork, joinRegionalPaths, streetNetwork } from "./street-network.js";
import { createStreetRouter } from "./street-paths.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";

test("a new city's homes and offices generate routes from geometry after each layout edit", () => {
  const project = { ...emptySociety("Hill market"), projectType: "society" };
  const team = (id, name, type) => ({ ...teamFields(id, name), groupType: type });
  const home = team("hazel", "Hazel house", "Household");
  const studio = { ...team("kiln", "Pottery studio", "Organization"), buildingUse: "workshop" };
  const gallery = { ...team("gallery", "Art gallery", "Organization"), buildingUse: "office" };
  project.teams.push(home, studio, gallery);
  for (const build of [neighborhoodScene, metropolisScene]) {
    function generated() {
      const scene = build(project), house = scene.places.get(home.id).building, work = scene.places.get(studio.id).building;
      const path = createStreetRouter(scene)(house.id, work.id, "Walk");
      assert.deepEqual(path.at(0).at, house.entrance);
      const end = path.at(1).at;
      assert.ok(end.every((n, i) => Math.abs(n - work.entrance[i]) < .0001));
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
  const entry = [0, 0, 0], porch = [0, 0, 4], door = [3, 0, 4];
  courtyard.walk.link(entry, porch, "courtyard");
  courtyard.walk.link(porch, door, "doorway");
  courtyard.ports.set("observatory", { walk: door });
  courtyard.gate = entry;
  const place = ([x, y, z]) => [x + 17, y + 2, z + 9];
  composeStreetNetwork(region, courtyard, "science-quad", place);
  const picnic = [21, 2, 6];
  joinRegionalPaths(region, [{ from: "science-quad", to: "picnic", points: [place(entry), picnic] }], at => at);
  const route = createStreetRouter({ streetPaths: region });
  const visit = route("observatory", "picnic", "walk");
  assert.deepEqual(visit.at(0).at, place(door));
  assert.deepEqual(visit.at(1).at, picnic);
  assert.deepEqual(visit.legs.map(l => l.surface), ["doorway", "courtyard", "regional-road"]);
  assert.equal(route("observatory", "picnic", "Car"), null);
});

test("nested settlements keep the transport supplied by their own street components", () => {
  const county = streetNetwork(), world = streetNetwork();
  for (const [i, [name, architecture]] of [["quay", "roman"], ["orchard", "modern"], ["ridge", "modern"]].entries()) {
    const project = { ...emptySociety(name), cityArchitecture: architecture };
    project.teams.push({ ...teamFields(name + "-home", "House"), groupType: "Household" });
    const { streetPaths } = neighborhoodScene(project);
    composeStreetNetwork(county, streetPaths, name, ([x, y, z]) => [x + 100 * i, y, z]);
  }
  composeStreetNetwork(world, county, "valley", ([x, y, z]) => [x, y, z + 25]);
  const routes = createStreetRouter({ streetPaths: world });
  assert.deepEqual(routes.services.filter(s => s.mode === "rail").map(s => s.id).sort(),
    ["rail-service/valley/orchard", "rail-service/valley/ridge"]);
  assert.ok(routes.services.some(s => s.mode === "cart" && s.id.startsWith("valley/quay/")));
  assert.ok(routes.services.some(s => s.mode === "drive" && s.id.startsWith("valley/ridge/")));
  assert.ok(world.stops.bus.every(stop => stop.city !== "valley/quay"));
});
