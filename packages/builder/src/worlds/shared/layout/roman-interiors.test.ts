import assert from "node:assert/strict";
import { test } from "vitest";
import { buildingLayout } from "./building-layout.ts";
import { metropolisScene } from "../../engines/street/layout/street-models.ts";
import { buildingFloor } from "./building-floor.ts";
import { cutawayBuilder } from "../three/city-cutaway.ts";
import { registryWorld } from "../../../simulation/catalog/index.ts";
import { sceneBranch } from "@noopolis/model";
import type { Person, Society, Team } from "@noopolis/model";
import type { CitySolids } from "./city-solids.ts";
import type { CutawayPlace } from "./interior-types.ts";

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
  const project = registryWorld("society/roman-empire");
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
    const project = registryWorld("society/roman-empire");
    const workplace = need(project.teams.find(t => t.id === id + "-workplace"), id + " workplace");
    const check = () => {
      const floor = interior(project, id, workplace.id);
      assert.equal(hasMonitor(floor), false, workplace.name);
      assert.deepEqual(Object.fromEntries(floor.seats.map(s => [s.p.id, s.station])), stations);
    };
    check();
    workplace.name = "Warehouse A";
    check();
    const original = need(registryWorld("society/roman-empire").teams.find(t => t.id === workplace.id), workplace.id);
    workplace.name = original.name;
    delete workplace.buildingUse;
    check();
  }
});

test("custom roles use the workplace's tools across names and architectural overrides within one apartment building", () => {
  const project = registryWorld("society/roman-empire");
  const person = need(project.people.find(p => p.id === "modius-04"), "modius-04");
  person.role = "Storekeeper";
  assert.equal(need(interior(project, "ostia", "ostia-workplace").seats.find(s => s.p === person), "seat").station, "Grain measure");
  const home = need(project.teams.find(t => t.id === "ostia-household"), "ostia-household");
  project.teams.push({ ...home, id: "another-home", cityArchitecture: "modern" });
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
  const project = registryWorld("society/roman-empire");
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
  work.cityArchitecture = "modern";
  assert.ok(hasMonitor(floorFor()));
  assert.ok(hasMonitor(interior(project, "ostia", work.id)));
});
