import { test } from "vitest";
import assert from "node:assert/strict";
import { demo, emptySociety, setAgentMind, teamSnapshot, validateSociety, descendants } from "@noopolis/model";
import { absolute, buildScene } from "@noopolis/model";
import type { Person } from "@noopolis/model";
import { presets } from "./presets.ts";
import { captureTemplate, placeTemplate, templateProject } from "./templates.ts";
import { projectFiles } from "../export/index.ts";
import { at, frameIn, must, textFile } from "./catalog-test-support.ts";

const get = (id: string) => must(presets().find((p) => p.id === "preset-" + id), id);

test("every starter in an empty society exports its people as a populated Spawnfile project once they are LLM agents", () => {
  for (const template of presets()) {
    const s = emptySociety("Empty");
    const id = placeTemplate(s, template);
    const root = must(s.teams.find((t) => t.id === id));
    assert.equal(root.name, template.name);
    const settled = validateSociety(s);
    assert.equal(projectFiles(settled).Spawnfile, undefined, template.id + " ships mechanical NPCs");
    for (const person of settled.people) setAgentMind(person, { body: "llm" });
    const files = projectFiles(settled);
    assert.ok(files["teams/" + id + "/Spawnfile"]);
    for (const person of s.people) assert.match(textFile(files, "agents/" + person.id + "/AGENTS.md"), new RegExp(person.name));
  }
  const squad = get("development");
  assert.deepEqual(squad.people.map((p) => p.role).sort(), [
    "Backend developer",
    "Backend developer",
    "Frontend developer",
    "Project manager",
  ]);
  assert.equal(squad.people.find((p) => p.id === at(squad.teams, 0).leadId)?.role, "Project manager");
});

test("two inserted organizations keep separate identities, leaders, shared memberships and ties", () => {
  const s = demo(),
    original = structuredClone(s),
    template = get("product-studio"),
    before = structuredClone(template);
  const roots = [placeTemplate(s, template, "engineering", { x: 1800, y: 235 }), placeTemplate(s, template)];
  assert.equal(s.teams.find((t) => t.id === roots[0])?.parentId, "engineering");
  const inserted = frameIn(buildScene(s), at(roots, 0));
  assert.equal(absolute(inserted).x, 1800);
  assert.equal(inserted.y, Math.max(235, must(inserted.parent).childTop));
  assert.equal(s.teams.find((t) => t.id === roots[1])?.parentId, null);
  const members = roots.map((root) => {
    const groups = descendants(s, root),
      team = must(s.teams.find((t) => t.id === root));
    assert.ok(groups.has(must(team.leadId)));
    const people = s.people.filter((p) => p.teamIds.some((t) => groups.has(t)));
    assert.equal(people.length, 6);
    assert.equal(people.find((p) => p.name === "Theo Brooks")?.teamIds.length, 2);
    const nodes = new Set([...groups, ...people.map((p) => p.id)]);
    assert.equal(s.relations.filter((r) => nodes.has(r.from) && nodes.has(r.to)).length, template.relations.length);
    return people;
  });
  const [first, second] = [at(members, 0), at(members, 1)];
  assert.ok(first.every((p) => second.every((other) => other.id !== p.id)));
  at(first, 0).name = "Edited after insertion";
  assert.notEqual(at(second, 0).name, at(first, 0).name);
  assert.deepEqual(template, before);
  assert.deepEqual(s.people.slice(0, original.people.length), original.people);
  assert.deepEqual(s.teams.slice(0, original.teams.length), original.teams);
  assert.deepEqual(s.relations.slice(0, original.relations.length), original.relations);
});

test("a whole saved society brings loose people and all its groups into one portable organization", () => {
  const s = demo();
  const guest: Person = {
    ...at(s.people, 1),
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
  const moved = must(target.people.find((p) => p.name === guest.name));
  assert.deepEqual(moved.teamIds, [root]);
  assert.equal(moved.mnemeId, "");
  assert.equal(target.teams.find((t) => t.id === root)?.groupType, "Organization");
  assert.equal(target.relations.length, s.relations.length);
  assert.ok(target.relations.some((r) => r.from === moved.id && r.note === "Archive visit."));
  assert.deepEqual(s, before);
  assert.doesNotThrow(() => projectFiles(validateSociety(target)));
});

test("existing auto-arranged frames stay in place when many preset frames are added", () => {
  const s = demo();
  const framePositions = () => new Map(buildScene(s).frames.map((f) => [f.id, { x: f.x, y: f.y }]));
  at(s.teams, 0).position = { x: 12, y: -5 };
  const original = framePositions();
  assert.ok(must(original.get("design")).x > must(original.get("engineering")).x + 340);
  placeTemplate(s, get("local-newsroom"));
  const after = framePositions();
  for (const [id, p] of original) assert.deepEqual(after.get(id), p);
});

test("legacy favourites get a layout and failed placements leave the canvas intact", () => {
  const s = demo(),
    legacy = teamSnapshot(s, at(s.teams, 0));
  const root = placeTemplate(s, legacy);
  assert.ok(s.teams.find((t) => t.id === root)?.position);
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
    original = buildScene(templateProject(template, "source"));
  const root = absolute(frameIn(built, id)),
    origin = absolute(frameIn(original, template.root));
  for (const t of s.teams) {
    const corner = absolute(frameIn(built, t.id));
    const before = absolute(frameIn(original, must(template.teams.find((v) => v.name === t.name)).id));
    assert.equal(corner.x - root.x, before.x - origin.x);
    assert.equal(corner.y - root.y, before.y - origin.y);
    assert.ok(corner.x <= 100000 && corner.y <= 100000);
  }
  assert.doesNotThrow(() => validateSociety(s));
});
