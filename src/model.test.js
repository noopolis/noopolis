import test from "node:test";
import assert from "node:assert/strict";
import { demo, teamSnapshot, useSnapshot, validateSociety } from "./model.js";
import { projectFiles } from "./spawnfile.js";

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
