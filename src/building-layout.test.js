import assert from "node:assert/strict";
import test from "node:test";
import { sceneKind } from "./scene-kind.js";
import { buildingLayout } from "./building-layout.js";
import { summitWorld } from "./summit-worlds.js";
import { evianReplay } from "./summit-replay.js";
import { canalWard } from "./canal-ward.js";
import { projectFromTemplate } from "./projects.js";
import { presets } from "./presets.js";

test("saved summit societies have real delegation rooms even after renaming", () => {
  for (const [forum, delegates, people] of [
    ["G7", 8, 9],
    ["G20", 21, 23],
  ]) {
    const s = summitWorld(forum);
    delete s.sceneRenderer;
    for (const g of s.teams) delete g.summitRole;
    s.name = "Forum";
    s.id = "saved-copy";
    assert.equal(sceneKind(s), "summit");
    const b = buildingLayout(s);
    assert.equal(b.rooms.length, delegates);
    assert.equal(b.rooms.flatMap((r) => r.people).length, people);
    assert.equal(b.rooms.find((r) => r.name === "European Union").people.length, 2);
    assert.ok(b.rooms.every((r) => s.teams.some((t) => t.id === r.groupId && t.name === r.name)));
    assert.equal(b.floors.length, forum === "G7" ? 1 : 3);
  }
  const replay = evianReplay();
  assert.equal(sceneKind(replay), "summit");
  const venue = buildingLayout(replay);
  assert.equal(venue.rooms.filter((r) => r.delegation).length, 8);
  assert.deepEqual(venue.rooms.find((r) => r.groupId === "commission-canada").parents, ["Canada"]);
  assert.deepEqual(
    new Set(buildingLayout(replay).rooms.flatMap((r) => r.people.map((p) => p.id))),
    new Set(replay.people.map((p) => p.id)),
  );
  assert.equal(sceneKind(canalWard(3)), "city");
});

test("one building fits every member and nested department, including a shared employee", () => {
  const s = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
  assert.equal(sceneKind(s), "building");
  s.people[0].teamIds.push(s.people.at(-1).teamIds[0]);
  const b = buildingLayout(s);
  assert.ok(b.floors.length > 1);
  const roster = b.rooms.flatMap((r) => r.people.map((p) => p.id));
  assert.equal(roster.length, 200);
  assert.equal(new Set(roster).size, 200);
  assert.ok(b.floors.every((f) => f.length && f.every((r) => r.people.length <= 8)));
  assert.equal(new Set(b.rooms.map((r) => r.groupId)).size, 5);
});
