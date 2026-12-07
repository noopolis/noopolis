import { skins } from "../contract/skins.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { blankProject, projectFromTemplate, reusableProjects, captureTemplate, placeTemplate, registryWorld } from "../../simulation/catalog/index.ts";
import { summitNeighborhood } from "../../simulation/catalog/summit-neighborhood-test-support.ts";
import {
  resolvedArtSet, resolvedSkin, sceneBranch, sceneKind, sceneLayout, setSkin, teamFields, validTrip, validateSociety, type Society, type Team,
} from "@noopolis/model";
import { summitWorld, evianReplay } from "../../simulation/summit/index.ts";
import { cityLayout } from "../shared/layout/city-layout.ts";
import { buildingLayout } from "../shared/layout/building-layout.ts";
import { designFiles, openDesign } from "../../simulation/export/index.ts";
import { strToU8, zipSync } from "fflate";

// A lookup that must hit: the fixtures name places and people that exist.
function found<T>(item: T | null | undefined): T {
  assert.ok(item !== undefined && item !== null, "not found");
  return item;
}

test("each district's skin and layout survive ZIP export and reuse; its looks come from its skin alone", async () => {
  const world = registryWorld("society/rome");
  const forum = found(world.teams.find(t => t.id === "forum-capitoline"));
  const subura = found(world.teams.find(t => t.id === "subura"));
  forum.sceneRenderer = "rome";
  forum.worldLayout = "metropolis";
  subura.sceneRenderer = "rome";
  subura.worldLayout = "metropolis";
  const axes = (s: Society, id: string): string[] => {
    const branch = sceneBranch(s, id);
    return [resolvedSkin(branch), sceneLayout(branch), resolvedArtSet(branch)];
  };
  assert.deepEqual(axes(world, forum.id), ["rome", "metropolis", "roman"]);
  setSkin(world, subura, "city");
  const files = designFiles(world);
  const bytes = zipSync(Object.fromEntries(Object.entries(files).map(([path, contents]) => [path, typeof contents === "string" ? strToU8(contents) : contents])));
  const reopened = await openDesign(new File([bytes], "rome.zip"));
  assert.deepEqual(axes(reopened, subura.id), ["city", "metropolis", "modern"], "a City skin on the Metropolis layout draws modern art");
  assert.deepEqual(axes(reopened, forum.id), ["rome", "metropolis", "roman"]);
  const outer = blankProject("Another world", "society", "metropolis");
  const id = placeTemplate(outer, captureTemplate(world, forum));
  assert.deepEqual(axes(outer, id), ["rome", "metropolis", "roman"]);
  assert.equal(sceneBranch(outer, id).people.length, sceneBranch(world, forum.id).people.length);
  subura.worldLayout = "atlantis";
  assert.throws(() => validateSociety(world), /invalid society design/, "an unknown layout is refused");
});

test("project defaults and explicit skins survive reuse inside a larger world", () => {
  const org = blankProject("Lab", "organization", "summit");
  assert.equal(sceneKind(org), "summit");
  const lab = projectFromTemplate(captureTemplate(org, found(org.teams[0])));
  assert.equal(sceneKind(lab), "summit");
  assert.equal(sceneKind(blankProject("Office", "organization")), "building");
  assert.ok(skins.all.some((s) => s.id === "hierarchy"));
  const world = blankProject("Europe", "society", "city"),
    g7 = summitWorld("G7");
  const id = placeTemplate(world, captureTemplate(g7, g7));
  const venue = found(world.teams.find((t) => t.id === id));
  assert.equal(venue.sceneRenderer, "summit");
  const country = found(world.teams.find((t) => t.parentId === id));
  const city = cityLayout(world);
  assert.equal(city.places.size, 1);
  assert.equal(found(city.places.get(id)).members.length, 9);
  const branch = sceneBranch(world, country.id);
  assert.equal(branch.id, id);
  assert.equal(sceneKind(branch), "summit");
  assert.equal(buildingLayout(branch).rooms.length, 8);
  assert.ok(branch.people.every((p) => world.people.includes(p)));
  assert.equal(sceneBranch(world, world.id), world);
});

test("a whole saved society composes as a group and carries its nested places to an independent copy", () => {
  const outer = blankProject("World", "society", "city"),
    inner = summitNeighborhood();
  outer.cityLandscape = "canal";
  const [preset] = reusableProjects({ societies: [outer, inner], favourites: [] }, outer.id);
  const id = placeTemplate(outer, preset);
  const district = found(outer.teams.find((g) => g.parentId === id && g.sceneRenderer === "city"));
  const copy = sceneBranch(outer, district.id);
  assert.equal(copy.cityLandscape, "park");
  assert.equal(copy.people.length, 17);
  const building = found(copy.teams.find((g) => g.sceneRenderer === "summit"));
  assert.equal(buildingLayout(sceneBranch(outer, building.id)).rooms.length, 8);
  assert.equal(outer.cityLandscape, "canal");
  assert.equal(new Set(outer.people.map((p) => p.id)).size, 17);
});

test("the neighborhood, its employers and its homes use the same people and their actual trips", () => {
  const world = summitNeighborhood();
  const neighborhood = sceneBranch(world, "lakeside");
  const town = cityLayout(neighborhood);
  assert.deepEqual(
    [...town.places.values()]
      .filter((p) => p.childSkin)
      .map((p) => p.use)
      .sort(),
    ["airport", "hospital", "summit"],
  );
  const home = found(town.places.get("quill-household")),
    hospital = found(town.places.get("hospital"));
  const resident = found(home.members.find((p) => p.id === "quill-3"));
  assert.ok(hospital.members.includes(resident));
  const wards = buildingLayout(sceneBranch(world, hospital.id));
  assert.ok(found(wards.rooms.find((r) => r.groupId === "clinical-team")).people.includes(resident));
  assert.ok(home.plan.rooms.some((room) => room.people.includes(resident)));
  assert.deepEqual(
    found(resident.trips).map((t) => t.to),
    [hospital.name, home.name],
  );
  assert.ok(found(resident.trips).every(validTrip));
  assert.deepEqual(
    summitWorld("G7").teams.map((g) => g.id),
    buildingLayout(sceneBranch(world, "summit-venue")).rooms.map((r) => r.groupId),
  );
});

test("an explicitly skinned group stays a single entrance in its parent, including empty districts", () => {
  const project = blankProject("Campus", "organization", "city");
  const district: Team = {
    ...teamFields("district", "First quarter", project.rootGroupId, "green"),
    groupType: "Organization",
    sceneRenderer: "city",
  };
  project.teams.push(district);
  const outside = cityLayout(project);
  assert.equal(outside.places.size, 0);
  assert.ok(found(outside.districts.get(district.id)).bounds.every(Number.isFinite));
  const world = summitWorld("G7");
  project.sceneRenderer = "building";
  const venue = placeTemplate(project, captureTemplate(world, world), project.rootGroupId);
  const exterior = buildingLayout(project);
  assert.deepEqual(
    exterior.rooms.map((r) => r.groupId),
    [district.id, venue],
  );
  assert.equal(buildingLayout(sceneBranch(project, venue)).rooms.length, 8);
  const commission = found(buildingLayout(evianReplay()).rooms.find((r) => r.groupId === "commission-canada"));
  assert.equal(commission.depth, 2);
  assert.deepEqual(commission.path, ["canada", "commission-canada"]);
});

test("team types select their registered engine while an explicit parent skin keeps its scope", async () => {
  const { createRendererRegistry } = await import("@noopolis/model");
  const fakeMount = () => {};
  const bound = skins.bind(Object.fromEntries(skins.all.map(skin => [skin.engine, fakeMount])));
  const resolve = (project: Society) => found(bound(project));
  const team = blankProject("Desk", "team");
  team.teams.push({ ...teamFields("studio", "Studio", team.rootGroupId), groupType: "Organization" });
  assert.equal(resolve(team).id, "hierarchy");
  const branch = sceneBranch(team, "studio");
  assert.equal(resolve(branch).id, "building");
  assert.equal(resolve(branch).mount, fakeMount);
  team.sceneRenderer = "hierarchy";
  assert.equal(sceneBranch(team, "studio"), team);
  found(team.teams[1]).sceneRenderer = "summit";
  assert.equal(resolve(sceneBranch(team, "studio")).id, "summit");
  assert.throws(() => skins.bind({}), /Missing drawing engine/);
  const repeated = { id: "house", engine: "street" as const, artSet: "modern", camera: () => ({ yaw: 0, tilt: 0 }), keepsRoot: () => false };
  assert.throws(() => createRendererRegistry([repeated, repeated], "house", () => "house"), /duplicate/);
});
