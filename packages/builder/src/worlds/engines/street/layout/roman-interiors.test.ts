import assert from "node:assert/strict";
import { test } from "vitest";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { metropolisScene } from "./street-models.ts";
import { buildingFloor } from "../../../shared/layout/building-floor.ts";
import { cutawayBuilder } from "../../../shared/three/city-cutaway.ts";
import { emptySociety, sceneBranch, teamFields } from "@noopolis/model";
import type { Person, Society, Team } from "@noopolis/model";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { CutawayPlace } from "../../../shared/layout/interior-types.ts";

function romanTownsFixture(): Society {
  const s = emptySociety("Roman Towns");
  s.projectType = "society";
  s.sceneRenderer = "rome";
  s.worldLayout = "rome";
  const town = (id: string, name: string): Team => ({
    ...teamFields(id, name), groupType: "Circle", mapSymbol: "district", sceneRenderer: "rome", worldLayout: "metropolis",
  });
  const person = (id: string, role: string, teamIds: string[]): Person => ({
    id, name: id.toUpperCase(), role, story: "", goal: "", instructions: "", teamIds, householdRole: "adult", traits: [], tools: [],
  });
  s.teams.push(
    town("rome", "Rome"),
    { ...teamFields("rome-household", "House of the Fabii", "rome"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("rome-workplace", "Archive", "rome"), groupType: "Organization", mapSymbol: "office", buildingUse: "archive" },
    town("ostia", "Ostia"),
    { ...teamFields("ostia-household", "House of the Claudii", "ostia"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("ostia-workplace", "Harbor Granary", "ostia"), groupType: "Organization", mapSymbol: "office", buildingUse: "granary" },
    town("pompeii", "Pompeii"),
    { ...teamFields("pompeii-household", "House of the Vettii", "pompeii"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("pompeii-workplace", "Fullers' Workshop", "pompeii"), groupType: "Organization", mapSymbol: "office", buildingUse: "textiles" },
  );
  s.people.push(
    person("tessera-01", "Clerk", ["rome-household", "rome-workplace"]),
    person("stylus-02", "Surveyor", ["rome-household", "rome-workplace", "ostia-workplace"]),
    person("anchora-03", "Harbor clerk", ["ostia-household", "ostia-workplace"]),
    person("modius-04", "Grain steward", ["ostia-household", "ostia-workplace"]),
    person("tinctor-05", "Dyer", ["pompeii-household", "pompeii-workplace"]),
    person("mercator-06", "Cloth merchant", ["pompeii-household", "pompeii-workplace"]),
  );
  return s;
}

// A lookup that must hit: the test world always has the place, team or person it names.
function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error("Missing " + what);
  return value;
}

function interior(project: Society, cityId: string, placeId: string) {
  const city = metropolisScene(sceneBranch(project, cityId));
  const site = need(city.places.get(placeId), placeId);
  // The mesh builders have given the building its shell span by now.
  const floor = need(cutawayBuilder(city.mesh)(site.building as CutawayPlace, site.floor, 1, 0), "cutaway of " + placeId);
  return { ...floor.inside, mesh: floor.mesh, site };
}

function hasMonitor(floor: { seats: { p: Person }[]; mesh: CitySolids }): boolean {
  return floor.seats.some(({ p }) =>
    need(floor.mesh.owners.get(p.id), p.id).faces.some(face => face.paint.css === "rgb(158,198,189)"));
}

test("Ostia's home stages its own residents at a loom and mill", () => {
  const project = romanTownsFixture();
  const saved = structuredClone(project);
  const home = interior(project, "ostia", "ostia-household");
  assert.deepEqual(home.seats.map(s => s.p.id).sort(), need(home.site, "site").members.map(p => p.id).sort());
  assert.deepEqual(home.seats.map(s => s.station).sort(), ["Hand mill", "Upright loom"]);
  assert.ok(home.labels.some(l => l.name.includes("Hearth")));
  assert.deepEqual(project, saved);
});

test("Roman workplaces furnish the declared trade and reopen older saved cities", () => {
  const expected = {
    rome: { "tessera-01": "Writing table", "stylus-02": "Survey rods" },
    ostia: { "anchora-03": "Writing table", "modius-04": "Grain measure", "stylus-02": "Survey rods" },
    pompeii: { "tinctor-05": "Dye vat", "mercator-06": "Cloth counter" },
  };
  for (const [id, stations] of Object.entries(expected)) {
    const project = romanTownsFixture();
    const workplace = need(project.teams.find(t => t.id === id + "-workplace"), id + " workplace");
    const check = () => {
      const floor = interior(project, id, workplace.id);
      assert.equal(hasMonitor(floor), false, workplace.name);
      assert.deepEqual(Object.fromEntries(floor.seats.map(s => [s.p.id, s.station])), stations);
    };
    check();
    workplace.name = "Warehouse A";
    check();
    const original = need(romanTownsFixture().teams.find(t => t.id === workplace.id), workplace.id);
    workplace.name = original.name;
    delete workplace.buildingUse;
    check();
  }
});

test("custom roles use the workplace's tools across names and architectural overrides within one apartment building", () => {
  const project = romanTownsFixture();
  const person = need(project.people.find(p => p.id === "modius-04"), "modius-04");
  person.role = "Storekeeper";
  assert.equal(need(interior(project, "ostia", "ostia-workplace").seats.find(s => s.p === person), "seat").station, "Grain measure");
  const home = need(project.teams.find(t => t.id === "ostia-household"), "ostia-household");
  project.teams.push({ ...home, id: "another-home", worldLayout: "city" });
  const neighbor = { ...person, id: "another-resident", teamIds: ["another-home"] };
  project.people.push(neighbor);
  const oldFloor = interior(project, "ostia", home.id);
  const newFloor = interior(project, "ostia", "another-home");
  assert.equal(need(oldFloor.site, "site").building.id, need(newFloor.site, "site").building.id);
  assert.ok(oldFloor.seats.some(s => s.station === "Hand mill"));
  assert.deepEqual(newFloor.seats.map(s => s.p.id), [neighbor.id]);
  assert.ok(newFloor.labels.some(l => l.name === "Kitchen"));
});

test("a nested building uses the same furnishings as its city, and reads the local architecture override", () => {
  const project = romanTownsFixture();
  const work = need(project.teams.find(t => t.id === "ostia-workplace"), "ostia-workplace");
  work.sceneRenderer = "building";
  project.teams.push({ id: "stores", parentId: work.id, name: "Receiving", groupType: "Team" } as Team);
  const person = need(project.people.find(p => p.id === "modius-04"), "modius-04");
  person.teamIds.push("stores");
  function floorFor() { return buildingFloor(buildingLayout(sceneBranch(project, work.id)), 0); }
  const standalone = floorFor(), embedded = interior(project, "ostia", work.id);
  for (const floor of [standalone, embedded]) {
    assert.equal(need(floor.seats.find(s => s.p.id === person.id), "seat").station, "Grain measure");
    assert.equal(hasMonitor(floor), false);
  }
  work.buildingUse = "office";
  work.worldLayout = "building";
  assert.ok(hasMonitor(floorFor()));
  assert.ok(hasMonitor(interior(project, "ostia", work.id)));
});
