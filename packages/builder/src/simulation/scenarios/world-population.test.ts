import assert from "node:assert/strict";
import { test } from "vitest";
import { cityLayout } from "../../worlds/contract/index.ts";
import { validateSociety, teamFields, sceneKind, isHousehold, type Society } from "@noopolis/model";
import { blankProject } from "../catalog/index.ts";
import { populationInfo, resizeWorldPopulation, sealWorldPopulation } from "../world/world-population.ts";
import { at, find, must, tripsOf } from "../world/world-test-support.ts";

test("a blank society gains real occupied houses, a workplace and distinct residents", () => {
  const original = blankProject("Workshop village");
  const options = { houses: 2, agents: 4, routines: false };
  const project = resizeWorldPopulation(original, options);
  assert.equal(original.people.length, 0);
  assert.deepEqual(project, resizeWorldPopulation(original, options));
  assert.equal(resizeWorldPopulation(project, options), project);
  validateSociety(project);
  assert.equal(sceneKind(project), "city");
  const places = [...cityLayout(project).places.values()];
  assert.deepEqual(places.filter(p => p.kind === "house").map(p => "bedrooms" in p.plan ? p.plan.bedrooms : undefined), [2, 2]);
  const office = find(places, p => p.kind === "office").plan;
  assert.equal("desks" in office ? office.desks : undefined, 4);
  assert.equal(populationInfo(project).minAgents, 0);
  assert.deepEqual(resizeWorldPopulation(project, { houses: 0, agents: 0 }), original);
});

test("organization staff join the existing rooms", () => {
  const source = blankProject("Newsroom", "organization");
  source.teams.push(teamFields("desk", "News desk", source.rootGroupId), teamFields("field", "Field reporting", source.rootGroupId));
  const project = resizeWorldPopulation(source, { agents: 4, routines: false });
  assert.deepEqual(project.teams, source.teams);
  assert.deepEqual(project.people.map(p => p.teamIds[0]), ["desk", "field", "desk", "field"]);
  assert.deepEqual(project.teams.filter(isHousehold), []);
  assert.throws(() => resizeWorldPopulation(project, { houses: 1 }), /house/i);
  validateSociety(project);
});

test("sealing routine composition permits shrinking unchanged additions and protects authored changes", () => {
  const blank = blankProject("Coppice");
  const built = resizeWorldPopulation(blank, { houses: 2, agents: 4, routines: false });
  const copy = structuredClone(built);
  const p = at(copy.people, 0), q = at(copy.people, 1), other = at(copy.people, 2);
  const trip = { id: "out", from: at(p.teamIds, 0), to: at(p.teamIds, 1), departure: "08:00", mode: "Walk", minutes: 10, channels: [] };
  p.trips = [trip];
  q.story = "A local volunteer with an authored history.";
  q.trips = [{ ...trip, from: at(q.teamIds, 0) }];
  const sealed = sealWorldPopulation(copy, [p.id, q.id]);
  assert.equal(populationInfo(sealed).minAgents, 1);
  assert.equal(populationInfo(copy).minAgents, 2);
  const edited = structuredClone(sealed);
  edited.relations.push({ id: "mentor", from: q.id, to: other.id, type: "Mentors", note: "A new tie." });
  const info = populationInfo(edited);
  assert.equal(info.minAgents, 2);
  assert.equal(info.minHouses, 2);
  assert.throws(() => resizeWorldPopulation(edited, { agents: 1 }), /at least 2 agents/);
  const reduced = resizeWorldPopulation(edited, { agents: 2 });
  assert.deepEqual(reduced.people, [q, other]);
  assert.deepEqual(reduced.relations, edited.relations);
  assert.equal(sealWorldPopulation(reduced, []), reduced);
  validateSociety(reduced);
});

test("resizing alone infers inhabited homes on a blank city and preserves IDs through save and regrowth", () => {
  const blank = blankProject("Courtyard");
  const first = resizeWorldPopulation(blank, { agents: 7, routines: false });
  assert.equal(populationInfo(first).houses, 2);
  const saved: Society = JSON.parse(JSON.stringify(first));
  const more = resizeWorldPopulation(saved, { houses: 8, routines: false });
  assert.equal(more.people.length, 8);
  assert.ok([...cityLayout(more).places.values()].filter(p => p.kind === "house").every(p => p.members.length));
  const reduced = resizeWorldPopulation(more, { houses: 2, agents: 7, routines: false });
  assert.deepEqual(reduced, first);
  assert.throws(() => resizeWorldPopulation(blank, { houses: 2, agents: 1 }), /Each new house/);
  for (const invalid of [513, 1.3, -1, "4"]) assert.throws(() => resizeWorldPopulation(blank, { agents: invalid }));
});

test("a mode change keeps unedited residents removable, and keeps independently edited routes protected", () => {
  const original = resizeWorldPopulation(blankProject("Market"), { agents: 4 });
  const edited = structuredClone(original);
  tripsOf(at(edited.people, 1))[0].minutes += 7;
  const after = structuredClone(edited);
  for (const p of after.people) for (const t of must(p.trips)) t.mode = "Horse";
  const sealed = sealWorldPopulation(after, after.people.map(p => p.id), edited);
  assert.equal(populationInfo(sealed).minAgents, 1);
  const shrunk = resizeWorldPopulation(sealed, { agents: 1 });
  assert.deepEqual(shrunk.people, [after.people[1]]);
  assert.equal(tripsOf(at(edited.people, 1))[0].minutes, tripsOf(at(original.people, 1))[0].minutes + 7);
});

test("editing the only generated home cannot leave an unexportable empty leaf when reducing agents", () => {
  const project = resizeWorldPopulation(blankProject("Garden"), { houses: 1, agents: 3, routines: false });
  const home = at(project.teams, 0);
  home.name = "The gardener's house";
  assert.equal(populationInfo(project).minHouses, 1);
  assert.equal(populationInfo(project).minAgents, 1);
  assert.throws(() => resizeWorldPopulation(project, { agents: 0 }), /at least 1 agents?/);
  const reduced = resizeWorldPopulation(project, { agents: 1 });
  assert.ok(at(reduced.people, 0).teamIds.includes(home.id));
});

test("generated identities skip collisions with authored members and a saved park", () => {
  const source = blankProject("Hill");
  source.teams.push({ ...teamFields("population-workplace-1", "Depot"), mapSymbol: "office", groupType: "Organization" });
  source.outdoorPlaces = [{ kind: "park", id: "population-home-1", name: "Square", district: source.id }];
  source.people.push({ id: "population-agent-1", name: "Beryl-002", role: "", story: "", goal: "", instructions: "", tools: [], teamIds: ["population-workplace-1"] });
  const out = resizeWorldPopulation(source, { houses: 1, agents: 2, routines: false });
  validateSociety(out);
  assert.equal(at(out.people, 1).id, "population-agent-3");
  assert.equal(must(out.teams.at(-1)).id, "population-home-2");
  assert.deepEqual(out.people[0], source.people[0]);
});
