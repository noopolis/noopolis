import assert from "node:assert/strict";
import test from "node:test";
import { blankProject, projectFromTemplate, reusableProjects } from "./projects.js";
import { captureTemplate, placeTemplate } from "./templates.js";
import { sceneKind, skinCatalog, sceneBranch } from "./scene-kind.js";
import { summitWorld } from "./summit-worlds.js";
import { cityLayout } from "./city-layout.js";
import { buildingLayout } from "./building-layout.js";
import { europeanDistrict } from "./european-district.js";
import { evianReplay } from "./summit-replay.js";
import { validTrip, teamFields } from "./model.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { validateSociety } from "./validation.js";
import { designFiles, openDesign } from "./io.js";
import { strToU8, zipSync } from "fflate";

test("each city inherits architecture and keeps its own override through ZIP export and reuse", async () => {
  const world = romanEmpire();
  const rome = world.teams.find(t => t.id === "rome");
  const ostia = world.teams.find(t => t.id === "ostia");
  assert.equal(sceneBranch(world, rome.id).cityArchitecture, "roman");
  ostia.cityArchitecture = "modern";
  const files = designFiles(world);
  const bytes = zipSync(Object.fromEntries(Object.entries(files).map(([path, contents]) => [path, strToU8(contents)])));
  const reopened = await openDesign(new File([bytes], "roman-empire.zip"));
  assert.equal(sceneBranch(reopened, ostia.id).cityArchitecture, "modern");
  assert.equal(sceneBranch(reopened, rome.id).cityArchitecture, "roman");
  const outer = blankProject("Another world", "society", "metropolis", "modern");
  const id = placeTemplate(outer, captureTemplate(world, rome));
  assert.equal(sceneBranch(outer, id).cityArchitecture, "roman");
  assert.equal(sceneBranch(outer, id).people.length, sceneBranch(world, rome.id).people.length);
  delete world.cityArchitecture;
  assert.equal(sceneBranch(world, rome.id).cityArchitecture, "roman");
  ostia.cityArchitecture = "unknown";
  assert.throws(() => validateSociety(world), /invalid society design/);
});

test("project defaults and explicit skins survive reuse inside a larger world", () => {
  const org = blankProject("Lab", "organization", "summit");
  assert.equal(sceneKind(org), "summit");
  const lab = projectFromTemplate(captureTemplate(org, org.teams[0]));
  assert.equal(sceneKind(lab), "summit");
  assert.equal(sceneKind(blankProject("Office", "organization")), "building");
  assert.ok(skinCatalog.some((s) => s.id === "hierarchy"));
  const world = blankProject("Europe", "society", "city"),
    g7 = summitWorld("G7");
  const id = placeTemplate(world, captureTemplate(g7, g7));
  const venue = world.teams.find((t) => t.id === id);
  assert.equal(venue.sceneRenderer, "summit");
  const country = world.teams.find((t) => t.parentId === id);
  const city = cityLayout(world);
  assert.equal(city.places.size, 1);
  assert.equal(city.places.get(id).members.length, 9);
  const branch = sceneBranch(world, country.id);
  assert.equal(branch.id, id);
  assert.equal(sceneKind(branch), "summit");
  assert.equal(buildingLayout(branch).rooms.length, 8);
  assert.ok(branch.people.every((p) => world.people.includes(p)));
  assert.equal(sceneBranch(world, world.id), world);
});

test("a whole saved society composes as a group and carries its nested places to an independent copy", () => {
  const outer = blankProject("World", "society", "city"),
    inner = europeanDistrict();
  outer.cityLandscape = "canal";
  const [preset] = reusableProjects({ societies: [outer, inner] }, outer.id);
  const id = placeTemplate(outer, preset);
  const district = outer.teams.find((g) => g.parentId === id && g.sceneRenderer === "city");
  const copy = sceneBranch(outer, district.id);
  assert.equal(copy.cityLandscape, "park");
  assert.equal(copy.people.length, 17);
  const building = copy.teams.find((g) => g.sceneRenderer === "summit");
  assert.equal(buildingLayout(sceneBranch(outer, building.id)).rooms.length, 8);
  assert.equal(outer.cityLandscape, "canal");
  assert.equal(new Set(outer.people.map((p) => p.id)).size, 17);
});

test("the neighborhood, its employers and its homes use the same people and their actual trips", () => {
  const world = europeanDistrict();
  const neighborhood = sceneBranch(world, "lakeside");
  const town = cityLayout(neighborhood);
  assert.deepEqual(
    [...town.places.values()]
      .filter((p) => p.childSkin)
      .map((p) => p.use)
      .sort(),
    ["airport", "hospital", "summit"],
  );
  const home = town.places.get("quill-household"),
    hospital = town.places.get("hospital");
  const resident = home.members.find((p) => p.id === "quill-3");
  assert.ok(hospital.members.includes(resident));
  const wards = buildingLayout(sceneBranch(world, hospital.id));
  assert.ok(wards.rooms.find((r) => r.groupId === "clinical-team").people.includes(resident));
  assert.ok(home.plan.rooms.some((room) => room.people.includes(resident)));
  assert.deepEqual(
    resident.trips.map((t) => t.to),
    [hospital.name, home.name],
  );
  assert.ok(resident.trips.every(validTrip));
  assert.deepEqual(
    summitWorld("G7").teams.map((g) => g.id),
    buildingLayout(sceneBranch(world, "summit-venue")).rooms.map((r) => r.groupId),
  );
});

test("an explicitly skinned group stays a single entrance in its parent, including empty districts", () => {
  const project = blankProject("Campus", "organization", "city");
  const district = {
    ...teamFields("district", "First quarter", project.rootGroupId, "green"),
    groupType: "Organization",
    sceneRenderer: "city",
  };
  project.teams.push(district);
  const outside = cityLayout(project);
  assert.equal(outside.places.size, 0);
  assert.ok(outside.districts.get(district.id).bounds.every(Number.isFinite));
  const world = summitWorld("G7");
  project.sceneRenderer = "building";
  const venue = placeTemplate(project, captureTemplate(world, world), project.rootGroupId);
  const exterior = buildingLayout(project);
  assert.deepEqual(
    exterior.rooms.map((r) => r.groupId),
    [district.id, venue],
  );
  assert.equal(buildingLayout(sceneBranch(project, venue)).rooms.length, 8);
  const commission = buildingLayout(evianReplay()).rooms.find((r) => r.groupId === "commission-canada");
  assert.equal(commission.depth, 2);
  assert.deepEqual(commission.path, ["canada", "commission-canada"]);
});

test("team types select their registered engine while an explicit parent skin keeps its scope", async () => {
  const { createRendererRegistry } = await import("./renderers/registry.js");
  const { rendererRegistry } = await import("./renderers/index.js");
  const fakeMount = () => {};
  const resolve = rendererRegistry.bind(Object.fromEntries(skinCatalog.map(skin => [skin.engine, fakeMount])));
  const team = blankProject("Desk", "team");
  team.teams.push({ ...teamFields("studio", "Studio", team.rootGroupId), groupType: "Organization" });
  assert.equal(resolve(team).id, "hierarchy");
  const branch = sceneBranch(team, "studio");
  assert.equal(resolve(branch).id, "building");
  assert.equal(resolve(branch).mount, fakeMount);
  team.sceneRenderer = "hierarchy";
  assert.equal(sceneBranch(team, "studio"), team);
  team.teams[1].sceneRenderer = "summit";
  assert.equal(resolve(sceneBranch(team, "studio")).id, "summit");
  assert.throws(() => rendererRegistry.bind({}), /Missing drawing engine/);
  const repeated = { id: "house", engine: "city", matches: () => true };
  assert.throws(() => createRendererRegistry([repeated, repeated], "house"), /duplicate/);
});
