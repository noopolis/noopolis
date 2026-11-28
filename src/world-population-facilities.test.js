import test from "node:test";
import assert from "node:assert/strict";
import { cityLayout } from "./city-layout.js";
import { blankProject } from "./projects.js";
import { populationInfo, resizeWorldPopulation } from "./world-population.js";
import { validateSociety } from "./model.js";

const facilities = { school: true, park: true };
test("three houses and nine residents can share a real school and park in the first edit", () => {
  const original = blankProject("Lime village");
  const result = resizeWorldPopulation(original, { houses: 3, agents: 9, facilities, routines: false });
  validateSociety(result);
  assert.deepEqual(populationInfo(result).facilities, facilities);
  assert.equal(result.people.length, 9);
  const sites = [...cityLayout(result).places.values()];
  const parks = sites.filter(site => site.kind === "park"), schools = sites.filter(site => site.kind === "school");
  assert.equal(parks.length, 1);
  assert.equal(schools.length, 1);
  const school = schools[0];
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
  prior.people[0].instructions = "Open the production log.";
  const expanded = resizeWorldPopulation(prior, { facilities, routines: false });
  assert.deepEqual(expanded.people.slice(0, prior.people.length), prior.people);
  assert.deepEqual(expanded.teams.slice(0, prior.teams.length), prior.teams);
  assert.equal(expanded.people.length, prior.people.length + 1);
  assert.equal(expanded.people.at(-1).role, "Teacher");
  assert.equal(expanded.people.filter(p => p.householdRole === "child").length, 0);
});

test("a single school worker suffices and an empty park can stand alone", () => {
  const blank = blankProject("One block");
  assert.throws(() => resizeWorldPopulation(blank, { agents: 0, facilities: { school: true } }), /school.*(?:staff|teacher)/i);
  const one = resizeWorldPopulation(blank, { houses: 1, agents: 1, facilities, routines: false });
  assert.equal(one.people[0].role, "Teacher");
  assert.equal(one.people[0].householdRole, "adult");
  assert.equal(one.teams.length, 2);
  assert.throws(() => resizeWorldPopulation(one, { agents: 0, houses: 0 }), /at least 1 agent/);
  const park = resizeWorldPopulation(blank, { facilities: { park: true } });
  assert.deepEqual(populationInfo(park).facilities, { school: false, park: true });
  assert.equal(park.people.length, 0);
  assert.equal(park.teams.length, 0);
});
