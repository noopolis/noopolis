import { test } from "vitest";
import assert from "node:assert/strict";
import { demo, teamSnapshot, useSnapshot, validateSociety } from "@noopolis/model";
import { projectFiles } from "../export/index.js";

test("two team memberships refer to a single agent source", () => {
  const s = demo(),
    files = projectFiles(s);
  assert.equal(s.people.filter((p) => p.id === "ada").length, 1);
  assert.match(files["teams/design/Spawnfile"], /\.\.\/\.\.\/agents\/ada/);
  assert.match(files["teams/research/Spawnfile"], /\.\.\/\.\.\/agents\/ada/);
  assert.match(files["agents/ada/AGENTS.md"], /neighbourhood archive/);
});

test("a favourite is a reusable snapshot with internal leadership and relationships", () => {
  const s = demo(),
    team = s.teams.find((t) => t.id === "engineering");
  const template = teamSnapshot(s, team);
  const original = structuredClone(template);
  const copy = useSnapshot(s, template, "design");
  validateSociety(s);
  const cloned = s.teams.find((t) => t.id === copy);
  assert.notEqual(cloned.leadId, team.leadId);
  assert.ok(s.people.find((p) => p.id === cloned.leadId).teamIds.includes(copy));
  assert.ok(s.relations.some((r) => r.type === "Mentors" && r.from !== "inez"));
  assert.deepEqual(template, original);
});

test("incomplete projects remain editable drafts, and cycles fail validation", () => {
  const s = demo();
  s.people = s.people.filter((p) => !p.teamIds.includes("engineering"));
  s.relations = [];
  s.teams[0].mode = "swarm";
  s.teams[0].leadId = null;
  assert.doesNotThrow(() => validateSociety(s));
  assert.throws(() => projectFiles(s), /empty/);
  s.teams[0].parentId = s.teams[0].id;
  assert.throws(() => validateSociety(s));
});

test("legacy designs load and an edited daily trip survives a design round trip", () => {
  const s = demo(),
    maya = s.people[0],
    trip = maya.trips[0];
  delete maya.traits;
  delete maya.portrait;
  delete maya.trips;
  assert.doesNotThrow(() => validateSociety(s));
  maya.trips = [{ ...trip, departure: "23:30", minutes: 90 }];
  assert.deepEqual(validateSociety(JSON.parse(JSON.stringify(s))).people[0].trips, maya.trips);
  maya.trips[0].departure = "24:13";
  assert.throws(() => validateSociety(s));
});
