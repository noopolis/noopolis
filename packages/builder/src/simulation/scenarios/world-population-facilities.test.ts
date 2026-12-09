import { test } from "vitest";
import assert from "node:assert/strict";
import { cityLayout } from "../../worlds/contract/index.ts";
import { blankProject } from "../catalog/index.ts";
import { populationInfo, resizeWorldPopulation } from "../world/world-population.ts";
import { validateSociety } from "@noopolis/model";
import { at, find, must } from "../world/world-test-support.ts";

const facilities = { school: true, park: true };
const noVenues = { mall: false, restaurant: false, cafe: false, cinema: false, gym: false, clinic: false, grocery: false };
test("three houses and nine residents can share a real school and park in the first edit", () => {
  const original = blankProject("Lime village");
  const result = resizeWorldPopulation(original, { houses: 3, agents: 9, facilities, routines: false });
  validateSociety(result);
  assert.deepEqual(populationInfo(result).facilities, { ...facilities, ...noVenues });
  assert.equal(result.people.length, 9);
  const sites = [...cityLayout(result).places.values()];
  const parks = sites.filter(site => site.kind === "park"), schools = sites.filter(site => site.kind === "school");
  assert.equal(parks.length, 1);
  assert.equal(schools.length, 1);
  const school = at(schools, 0);
  assert.ok(school.members.some(p => p.role === "Teacher" && p.householdRole === "adult"));
  assert.ok(school.members.some(p => p.householdRole === "child" && result.people.some(adult =>
    adult.householdRole === "adult" && adult.teamIds[0] === p.teamIds[0] && !adult.teamIds.includes(school.id))));
  assert.ok(sites.some(site => site.kind === "office" && site.members.length));
  assert.equal(resizeWorldPopulation(result, { facilities }), result);
  assert.equal(resizeWorldPopulation(result, { facilities: { school: false, park: false } }), result);
  assert.deepEqual(original.outdoorPlaces, undefined);
});

test("installing a school in a saved neighborhood keeps its existing residents and their memberships", () => {
  const prior = resizeWorldPopulation(blankProject("Garden"), { agents: 4, routines: false });
  at(prior.people, 0).instructions = "Open the production log.";
  const expanded = resizeWorldPopulation(prior, { facilities, routines: false });
  assert.deepEqual(expanded.people.slice(0, prior.people.length), prior.people);
  assert.deepEqual(expanded.teams.slice(0, prior.teams.length), prior.teams);
  assert.equal(expanded.people.length, prior.people.length + 1);
  assert.equal(at(expanded.people, -1).role, "Teacher");
  assert.equal(expanded.people.filter(p => p.householdRole === "child").length, 0);
});

test("a single school worker suffices and an empty park can stand alone", () => {
  const blank = blankProject("One block");
  assert.throws(() => resizeWorldPopulation(blank, { agents: 0, facilities: { school: true } }), /school.*(?:staff|teacher)/i);
  const one = resizeWorldPopulation(blank, { houses: 1, agents: 1, facilities, routines: false });
  assert.equal(at(one.people, 0).role, "Teacher");
  assert.equal(at(one.people, 0).householdRole, "adult");
  assert.equal(one.teams.length, 2);
  assert.throws(() => resizeWorldPopulation(one, { agents: 0, houses: 0 }), /at least 1 agent/);
  const park = resizeWorldPopulation(blank, { facilities: { park: true } });
  assert.deepEqual(populationInfo(park).facilities, { school: false, park: true, ...noVenues });
  assert.equal(park.people.length, 0);
  assert.equal(park.teams.length, 0);
});

test("a placed restaurant and mall each take a neighbor as staff, and their plugs bring guests", async () => {
  const { applyWorldActivities } = await import("../world/world-activities.ts");
  const { applyDailyRoutines } = await import("../world/daily-routines.ts");
  const town = resizeWorldPopulation(blankProject("Quay town"), { houses: 4, agents: 12, facilities: { school: true, restaurant: true, mall: true }, routines: false });
  validateSociety(town);
  assert.deepEqual(populationInfo(town).facilities, { ...noVenues, school: true, park: false, mall: true, restaurant: true });
  const venues = town.teams.filter(team => ["restaurant", "mall"].includes(String(team.buildingUse)));
  assert.deepEqual(venues.map(team => team.buildingUse).sort(), ["mall", "restaurant"]);
  for (const venue of venues) {
    const staff = town.people.filter(person => person.teamIds.includes(venue.id));
    // The first neighbor opens the place; later residents may join its staff.
    assert.equal(staff[0]?.role, venue.buildingUse === "mall" ? "Shop assistant" : "Cook");
  }
  assert.throws(() => resizeWorldPopulation(blankProject("Empty quay"), { agents: 0, facilities: { restaurant: true, mall: true } }), /staff/);
  applyDailyRoutines(town);
  const lively = applyWorldActivities(town, { restaurantMeals: true });
  const lunch = lively.people.flatMap(person => must(person.trips)).filter(trip => trip.id === "lunch");
  assert.ok(lunch.length >= 2 && lunch.every(trip => trip.to === find(venues, v => v.buildingUse === "restaurant").id));
});
