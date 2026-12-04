import assert from "node:assert/strict";
import { test } from "vitest";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { placeAt } from "../../../shared/view/scene-picking.ts";
import { emptySociety, teamFields, worldBranch, validateSociety } from "@noopolis/model";
import { romanCoast } from "./roman-empire-landscape.ts";
import { registryWorld } from "../../../../simulation/catalog/index.ts";
import { romanEmpireScene } from "./roman-empire-scene.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { cutawayBuilder } from "../../../shared/three/city-cutaway.ts";

// A value the scene must hold for the test to go on.
function must<T>(value: T | null | undefined, what = "value"): T {
  assert.ok(value !== null && value !== undefined, what + " exists");
  return value;
}

test("Roman Empire is a valid editable society with real nested cities, families and workplaces", () => {
  const project = registryWorld("society/roman-empire");
  validateSociety(project);
  assert.deepEqual(project, registryWorld("society/roman-empire"));
  assert.equal(project.sceneRenderer, "roman-empire");
  assert.equal(project.worldLayout, "roman-empire");
  for (const id of ["rome", "ostia", "pompeii"]) {
    const city = must(project.teams.find(group => group.id === id));
    assert.equal(city.sceneRenderer, "roman-empire");
    assert.equal(city.worldLayout, "metropolis");
    const children = project.teams.filter(group => group.parentId === city.id);
    assert.deepEqual([...new Set(children.map(group => group.groupType))], ["Household", "Organization"]);
    const has = (person: { teamIds: string[] }, type: string) => children.some(group => group.groupType === type && person.teamIds.includes(group.id));
    assert.ok(project.people.some(person => has(person, "Household") && has(person, "Organization")));
  }
});

test("the empire contains the same pickable household shell and its occupied floors before any navigation", () => {
  const project = registryWorld("society/roman-empire");
  const home = must(project.teams.find(t => t.id === "ostia-household"));
  project.teams.push({ ...home, id: "upper-home", name: "House of the Marcii" });
  const neighbor = { ...must(project.people[0]), id: "marcius", teamIds: ["upper-home"] };
  project.people.push(neighbor);
  const scene = romanEmpireScene(project), lower = scene.places.get(home.id), upper = scene.places.get("upper-home");
  assert.ok(lower && upper, "authored households must already be placed on the regional map");
  assert.equal(lower.building, upper.building);
  assert.notEqual(lower.floor, upper.floor);
  const building = lower.building, shell = must(scene.mesh.owners.get(building.id));
  const cut = must(cutawayBuilder(scene.mesh)(building, upper.floor, 1, 0));
  assert.equal(cut.end - cut.first, shell.faces.reduce((n, f) => n + (f.points.length - 2) * 3, 0));
  assert.deepEqual(cut.inside.seats.map(s => s.p.id), [neighbor.id]);
  assert.ok(cut.inside.seats.every(s => s.at[0] >= (shell.min[0] ?? Infinity) && s.at[0] <= (shell.max[0] ?? -Infinity)));
  const camera = cityCamera(scene.bounds, scene.height, { yaw: 0, tilt: .87, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1100, 780);
  const point = camera.project([building.x, building.shell.base + building.shell.height, building.z]);
  assert.equal(placeAt(scene.mesh, camera, point.x, point.y), building.id);
});

test("the capital is inland, the port touches the coast, and region picks map to real group IDs", () => {
  const project = registryWorld("society/roman-empire"), scene = romanEmpireScene(project);
  const regions = must(scene.regions), capital = must(regions.get("rome")), port = must(regions.get("ostia")), scale = must(scene.scale);
  assert.equal(capital.type, "capital");
  assert.equal(port.type, "port");
  const coast = (z: number) => romanCoast(z / scale) * scale;
  assert.ok(capital.x - coast(capital.z) > 20);
  assert.ok((must(scene.mesh.owners.get(port.pickId)).min[0] ?? Infinity) < coast(port.z));
  const camera = cityCamera(scene.bounds, scene.height,
    { yaw: -.24, tilt: .87, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1000, 680);
  const point = camera.project(must(scene.places.get("rome-workplace")).building.anchor);
  assert.equal(placeAt(scene.mesh, camera, point.x, point.y), "rome-workplace");
  const province = must(regions.get("latium"));
  assert.deepEqual(province.settlements.map(p => p.id), ["rome", "ostia"]);
  assert.deepEqual(must(scene.memberships.get("stylus-02")).map(s => s.id).sort(), ["ostia-workplace", "rome-household", "rome-workplace"]);
  assert.ok(province.bounds[3] - province.bounds[2] < scene.bounds[3] - scene.bounds[2]);
});

test("empty and existing societies render without borrowing preset geography or identities", () => {
  const project = emptySociety("My Society"), blank = romanEmpireScene(project);
  assert.equal(blank.places.size, 0);
  assert.ok(blank.mesh.faces.length > 0);
  project.teams.push(
    teamFields("first", "First"), teamFields("second", "Second", "first"),
    teamFields("third", "Third", "second"), teamFields("last", "Last", "third"),
  );
  const person = { ...must(registryWorld("society/roman-empire").people[0]), teamIds: ["last"] };
  project.people.push(person);
  const scene = romanEmpireScene(project);
  assert.deepEqual([...must(scene.regions).keys()], ["first", "second"]);
  const site = must(must(scene.memberships.get(person.id))[0]);
  assert.deepEqual(site.members, [person]);
  assert.equal(site.building.cityId, "second");
  assert.equal(streetNavigation(scene, project).resolve("last", undefined).site, site);
});

test("an authored town keeps its households and a standalone venue keeps its named rooms", () => {
  const p = emptySociety("Coast");
  p.sceneRenderer = "roman-empire";
  p.teams.push(
    teamFields("town", "Seaside"),
    { ...teamFields("home", "Courtyard", "town"), groupType: "Household" },
    { ...teamFields("market", "Market", "town"), groupType: "Organization", mapSymbol: "office" },
    { ...teamFields("hall", "Council hall"), groupType: "Organization", sceneRenderer: "building" },
    { ...teamFields("archive", "Archive", "hall"), sceneRenderer: "building" },
    teamFields("records", "Public records", "archive"),
  );
  const resident = { ...must(registryWorld("society/roman-empire").people[0]), teamIds: ["home", "records"] };
  p.people.push(resident);
  const scene = romanEmpireScene(p), navigation = streetNavigation(scene, p);
  assert.deepEqual([...must(scene.regions).keys()], ["town", "hall"]);
  assert.equal(must(scene.places.get("market")).building.cityId, "town");
  const { room, site } = navigation.resolve("records", undefined);
  assert.equal(worldBranch(p, "records"), p);
  assert.equal(must(site).id, "hall");
  assert.deepEqual(must(room).people, [resident]);
  assert.deepEqual(must(scene.memberships.get(resident.id)).map(x => x.id), ["home", "hall"]);
});
