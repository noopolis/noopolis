// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { buildingLayout } from "../layout/building-layout.ts";
import { metropolisScene } from "../../engines/street/three/street-models.ts";
import { buildingFloor } from "./building-mesh.ts";
import { cutawayBuilder } from "./city-cutaway.ts";
import { registryWorld } from "../../../simulation/catalog/index.ts";
import { sceneBranch } from "@noopolis/model";

function interior(project, cityId, placeId) {
  const city = metropolisScene(sceneBranch(project, cityId));
  const site = city.places.get(placeId);
  const floor = cutawayBuilder(city.mesh)(site.building, site.floor, 1, 0);
  return { ...floor.inside, mesh: floor.mesh, site };
}

function hasMonitor(floor) {
  return floor.seats.some(({ p }) =>
    floor.mesh.owners.get(p.id).faces.some(face => face.paint.css === "rgb(158,198,189)"));
}

test("Ostia's home stages its own residents at a loom and mill", () => {
  const project = registryWorld("society/roman-empire");
  const saved = structuredClone(project);
  const home = interior(project, "ostia", "ostia-household");
  assert.deepEqual(home.seats.map(s => s.p.id).sort(), home.site.members.map(p => p.id).sort());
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
    const workplace = project.teams.find(t => t.id === id + "-workplace");
    const check = () => {
      const floor = interior(project, id, workplace.id);
      assert.equal(hasMonitor(floor), false, workplace.name);
      assert.deepEqual(Object.fromEntries(floor.seats.map(s => [s.p.id, s.station])), stations);
    };
    check();
    workplace.name = "Warehouse A";
    check();
    const original = registryWorld("society/roman-empire").teams.find(t => t.id === workplace.id);
    workplace.name = original.name;
    delete workplace.buildingUse;
    check();
  }
});

test("custom roles use the workplace's tools across names and architectural overrides within one apartment building", () => {
  const project = registryWorld("society/roman-empire");
  const person = project.people.find(p => p.id === "modius-04");
  person.role = "Storekeeper";
  assert.equal(interior(project, "ostia", "ostia-workplace").seats.find(s => s.p === person).station, "Grain measure");
  const home = project.teams.find(t => t.id === "ostia-household");
  project.teams.push({ ...home, id: "another-home", cityArchitecture: "modern" });
  const neighbor = { ...person, id: "another-resident", teamIds: ["another-home"] };
  project.people.push(neighbor);
  const oldFloor = interior(project, "ostia", home.id);
  const newFloor = interior(project, "ostia", "another-home");
  assert.equal(oldFloor.site.building.id, newFloor.site.building.id);
  assert.ok(oldFloor.seats.some(s => s.station === "Hand mill"));
  assert.deepEqual(newFloor.seats.map(s => s.p.id), [neighbor.id]);
  assert.ok(newFloor.labels.some(l => l.name === "Kitchen"));
});

test("a nested building uses the same furnishings as its city, and reads the local architecture override", () => {
  const project = registryWorld("society/roman-empire");
  const work = project.teams.find(t => t.id === "ostia-workplace");
  work.sceneRenderer = "building";
  project.teams.push({ id: "stores", parentId: work.id, name: "Receiving", groupType: "Team" });
  const person = project.people.find(p => p.id === "modius-04");
  person.teamIds.push("stores");
  function floorFor() { return buildingFloor(buildingLayout(sceneBranch(project, work.id)), 0); }
  const standalone = floorFor(), embedded = interior(project, "ostia", work.id);
  for (const floor of [standalone, embedded]) {
    assert.equal(floor.seats.find(s => s.p.id === person.id).station, "Grain measure");
    assert.equal(hasMonitor(floor), false);
  }
  work.buildingUse = "office";
  work.cityArchitecture = "modern";
  assert.ok(hasMonitor(floorFor()));
  assert.ok(hasMonitor(interior(project, "ostia", work.id)));
});
