import { test } from "vitest";
import assert from "node:assert/strict";
import { civicPlaces, validateSociety } from "@noopolis/model";
import { gridSociety } from "../catalog/index.ts";
import { cityLayout } from "../../worlds/contract/index.ts";
import { placeCivicPlaces } from "../world/world-civic-places.ts";

test("the world builder places civic kinds on lots in the busiest neighborhood, each staffed by a resident", () => {
  const project = gridSociety(10);
  const placed = placeCivicPlaces(project, ["city-hall", "temple"], { temple: "Templum" });
  validateSociety(placed);
  assert.equal(project.teams.length + 2, placed.teams.length, "the original project is unchanged");
  const added = placed.teams.slice(project.teams.length);
  const hall = added.find((team) => team.buildingUse === "city-hall"), temple = added.find((team) => team.buildingUse === "temple");
  assert.ok(hall && temple);
  assert.match(temple.name, /Templum$/);
  for (const place of [hall, temple]) {
    const staff = placed.people.filter((person) => person.teamIds.includes(place.id));
    assert.equal(staff.length, 1, place.name + " has one staff member");
    assert.equal(staff[0]?.role, civicPlaces[place.buildingUse === "temple" ? "temple" : "city-hall"].staff);
    const commutes = staff[0]?.trips?.filter((trip) => trip.id === "out" || trip.id === "back") ?? [];
    assert.ok(commutes.length >= 2 && commutes.every((trip) => trip.from === place.name || trip.to === place.name), "the staff commute there");
  }
  const lots = cityLayout(placed).places;
  assert.equal(lots.get(hall.id)?.use, "city-hall", "the city hall stands on its own lot");
  assert.equal(lots.get(temple.id)?.district, hall.cityDistrict);
});

test("civic places need residents to staff them", () => {
  const project = gridSociety(1);
  assert.throws(() => placeCivicPlaces(project, ["city-hall", "courthouse", "bank", "museum", "baths"]), /staff/);
});
