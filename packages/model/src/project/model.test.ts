import { test } from "vitest";
import assert from "node:assert/strict";
import { compileProject } from "../export/project-export.ts";
import type { ProjectFiles, Society } from "./schema.ts";
import { demo, speakerColor, teamSnapshot, uid, useSnapshot } from "./model.ts";
import { validateSociety } from "./validation.ts";
import { setAgentMind } from "./agent-body.ts";

// The common-ground demo draws as a hierarchy, so no street session is involved.
const projectFiles = (s: Society): ProjectFiles => compileProject(s, () => ({}));
const text = (files: ProjectFiles, name: string): string => String(files[name]);

test("two team memberships refer to a single agent source", () => {
  const s = demo();
  for (const p of s.people) setAgentMind(p, { body: "llm" });
  const files = projectFiles(s);
  assert.equal(s.people.filter((p) => p.id === "ada").length, 1);
  assert.match(text(files, "teams/design/Spawnfile"), /\.\.\/\.\.\/agents\/ada/);
  assert.match(text(files, "teams/research/Spawnfile"), /\.\.\/\.\.\/agents\/ada/);
  assert.match(text(files, "agents/ada/AGENTS.md"), /neighbourhood archive/);
});

test("a favourite is a reusable snapshot with internal leadership and relationships", () => {
  const s = demo(),
    team = s.teams.find((t) => t.id === "engineering");
  assert.ok(team);
  const template = teamSnapshot(s, team);
  const original = structuredClone(template);
  const copy = useSnapshot(s, template, "design");
  validateSociety(s);
  const cloned = s.teams.find((t) => t.id === copy);
  assert.ok(cloned);
  assert.notEqual(cloned.leadId, team.leadId);
  assert.ok(s.people.find((p) => p.id === cloned.leadId)?.teamIds.includes(copy));
  assert.ok(s.relations.some((r) => r.type === "Mentors" && r.from !== "inez"));
  assert.deepEqual(template, original);
});

test("incomplete projects remain editable drafts, and cycles fail validation", () => {
  const s = demo();
  const [first] = s.teams;
  assert.ok(first);
  s.people = s.people.filter((p) => !p.teamIds.includes("engineering"));
  s.relations = [];
  first.mode = "swarm";
  first.leadId = null;
  assert.doesNotThrow(() => validateSociety(s));
  // An empty group is a place, not an agent team: the export leaves it out instead of failing.
  assert.ok(!Object.keys(projectFiles(s)).some((path) => path.startsWith("teams/engineering/")));
  first.parentId = first.id;
  assert.throws(() => validateSociety(s));
});

test("the schema accepts what the friendly rules accept, such as a forecast or a network that omits fields", () => {
  const s = demo();
  s.liveWeather = { mode: "scripted", pattern: ["sun", "rain"], interval: 3 };
  s.networks = [{ provider: "moltnet" }];
  assert.equal(validateSociety(s), s);
});

test("legacy designs load and an edited daily trip survives a design round trip", () => {
  const s = demo(),
    maya = s.people[0],
    trip = maya?.trips?.[0];
  assert.ok(maya && trip);
  delete maya.traits;
  delete maya.portrait;
  delete maya.trips;
  assert.doesNotThrow(() => validateSociety(s));
  maya.trips = [{ ...trip, departure: "23:30", minutes: 90 }];
  assert.deepEqual(validateSociety(JSON.parse(JSON.stringify(s))).people[0]?.trips, maya.trips);
  maya.trips[0] = { ...trip, departure: "24:13" };
  assert.throws(() => validateSociety(s));
});

test("a relationship's strength is a whole number from 1 to 5, kept through validation", () => {
  const s = demo();
  const [a, b] = s.people;
  if (!a || !b) throw Error("The demo needs two agents.");
  s.relations = [{ id: "tie-strength", from: a.id, to: b.id, type: "Trusts", note: "", strength: 3 }];
  assert.equal(validateSociety(structuredClone(s)).relations[0]?.strength, 3);
  for (const strength of [0, 6, 2.5]) {
    s.relations = [{ id: "tie-strength", from: a.id, to: b.id, type: "Trusts", note: "", strength }];
    assert.throws(() => validateSociety(structuredClone(s)));
  }
});

test("people of one group each talk in a speaker colour of their own, kept across copies of the design", () => {
  const person = (id: string) => ({ id, name: id, role: "", teamIds: ["cafe"], tools: [], story: "", goal: "", instructions: "" });
  const s = { ...demo(), people: ["crema", "max", "dev", "gus"].map(person) };
  const colours = s.people.map((p) => speakerColor(s, p.id));
  assert.equal(new Set(colours).size, 4, colours.join(" "));
  for (const colour of colours) assert.match(colour, /^speaker-[1-6]$/);
  assert.deepEqual(structuredClone(s).people.map((p) => speakerColor(s, p.id)), colours);
  assert.match(speakerColor(s, "a-stranger"), /^speaker-[1-6]$/);
});

test("an id cut in the middle of a long name never holds two dashes in a row", () => {
  assert.match(uid("G20 Summit, Trump National Doral 2"), /^g20-summit-trump-national-doral-[0-9a-f]{8}$/);
  assert.match(uid(" Berlin "), /^berlin-[0-9a-f]{8}$/);
  assert.match(uid("---"), /^node-[0-9a-f]{8}$/);
});
