import { test } from "vitest";
import assert from "node:assert/strict";
import { demo, emptySociety, teamSnapshot, validateSociety, descendants } from "@noopolis/model";
import { absolute, buildScene } from "@noopolis/model";
import { presets } from "./presets.js";
import { captureTemplate, placeTemplate } from "./templates.js";
import { projectFiles } from "../simulation/export/index.ts";

const get = (id) => presets.find((p) => p.id === "preset-" + id);

test("every starter exports as a populated Spawnfile project in an empty society", () => {
  for (const template of presets) {
    const s = emptySociety("Empty");
    const id = placeTemplate(s, template);
    const root = s.teams.find((t) => t.id === id);
    assert.equal(root.name, template.name);
    const files = projectFiles(validateSociety(s));
    assert.ok(files["teams/" + id + "/Spawnfile"]);
    for (const person of s.people) assert.match(files["agents/" + person.id + "/AGENTS.md"], new RegExp(person.name));
  }
  const squad = get("development");
  assert.deepEqual(squad.people.map((p) => p.role).sort(), [
    "Backend developer",
    "Backend developer",
    "Frontend developer",
    "Project manager",
  ]);
  assert.equal(squad.people.find((p) => p.id === squad.teams[0].leadId).role, "Project manager");
});

test("two inserted organizations keep separate identities, leaders, shared memberships and ties", () => {
  const s = demo(),
    original = structuredClone(s),
    template = get("product-studio"),
    before = structuredClone(template);
  const roots = [placeTemplate(s, template, "engineering", { x: 1800, y: 235 }), placeTemplate(s, template)];
  assert.equal(s.teams.find((t) => t.id === roots[0]).parentId, "engineering");
  const inserted = buildScene(s).byId.get(roots[0]);
  assert.equal(absolute(inserted).x, 1800);
  assert.equal(inserted.y, Math.max(235, inserted.parent.childTop));
  assert.equal(s.teams.find((t) => t.id === roots[1]).parentId, null);
  const members = roots.map((root) => {
    const groups = descendants(s, root),
      team = s.teams.find((t) => t.id === root);
    assert.ok(groups.has(team.leadId));
    const people = s.people.filter((p) => p.teamIds.some((t) => groups.has(t)));
    assert.equal(people.length, 6);
    assert.equal(people.find((p) => p.name === "Theo Brooks").teamIds.length, 2);
    const nodes = new Set([...groups, ...people.map((p) => p.id)]);
    assert.equal(s.relations.filter((r) => nodes.has(r.from) && nodes.has(r.to)).length, template.relations.length);
    return people;
  });
  assert.ok(members[0].every((p) => members[1].every((other) => other.id !== p.id)));
  members[0][0].name = "Edited after insertion";
  assert.notEqual(members[1][0].name, members[0][0].name);
  assert.deepEqual(template, before);
  assert.deepEqual(s.people.slice(0, original.people.length), original.people);
  assert.deepEqual(s.teams.slice(0, original.teams.length), original.teams);
  assert.deepEqual(s.relations.slice(0, original.relations.length), original.relations);
});

test("a whole saved society brings loose people and all its groups into one portable organization", () => {
  const s = demo();
  const guest = {
    ...s.people[1],
    id: "guest",
    name: "A visitor",
    teamIds: [],
    mnemeId: "source-only",
    position: { x: 34, y: 52 },
  };
  s.people.push(guest);
  s.relations.push({ id: "visit", from: "guest", to: "ada", type: "Consults", note: "Archive visit." });
  const before = structuredClone(s);
  const saved = captureTemplate(s, s);
  const target = emptySociety("Other society"),
    root = placeTemplate(target, saved);
  const moved = target.people.find((p) => p.name === guest.name);
  assert.deepEqual(moved.teamIds, [root]);
  assert.equal(moved.mnemeId, "");
  assert.equal(target.teams.find((t) => t.id === root).groupType, "Organization");
  assert.equal(target.relations.length, s.relations.length);
  assert.ok(target.relations.some((r) => r.from === moved.id && r.note === "Archive visit."));
  assert.deepEqual(s, before);
  assert.doesNotThrow(() => projectFiles(validateSociety(target)));
});

test("existing auto-arranged frames stay in place when many preset frames are added", () => {
  const s = demo();
  const framePositions = () => new Map(buildScene(s).frames.map((f) => [f.id, { x: f.x, y: f.y }]));
  s.teams[0].position = { x: 12, y: -5 };
  const original = framePositions();
  assert.ok(original.get("design").x > original.get("engineering").x + 340);
  placeTemplate(s, get("local-newsroom"));
  const after = framePositions();
  for (const [id, p] of original) assert.deepEqual(after.get(id), p);
});

test("legacy favourites get a layout and failed placements leave the canvas intact", () => {
  const s = demo(),
    legacy = teamSnapshot(s, s.teams[0]);
  const root = placeTemplate(s, legacy);
  assert.ok(s.teams.find((t) => t.id === root).position);
  const before = structuredClone(s);
  assert.throws(() => placeTemplate(s, legacy, "missing"));
  assert.throws(() => placeTemplate(s, legacy, null, { x: NaN, y: 5 }));
  assert.deepEqual(s, before);
});

test("a large preset keeps its internal spacing near the edge of the canvas", () => {
  const s = emptySociety("At the edge"),
    template = get("product-studio");
  const id = placeTemplate(s, template, null, { x: 100000, y: 100000 });
  const built = buildScene(s),
    original = buildScene({ ...template, id: "source" });
  const root = absolute(built.byId.get(id)),
    origin = absolute(original.byId.get(template.root));
  for (const t of s.teams) {
    const at = absolute(built.byId.get(t.id));
    const before = absolute(original.byId.get(template.teams.find((v) => v.name === t.name).id));
    assert.equal(at.x - root.x, before.x - origin.x);
    assert.equal(at.y - root.y, before.y - origin.y);
    assert.ok(at.x <= 100000 && at.y <= 100000);
  }
  assert.doesNotThrow(() => validateSociety(s));
});
