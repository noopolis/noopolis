import { test } from "vitest";
import assert from "node:assert/strict";
import { demo, teamFields } from "../project/model.ts";
import { validateSociety } from "../project/validation.ts";
import type { Person, Society, Team } from "../project/schema.ts";
import { absolute, buildScene, isTile, port, type CanvasBox, type CanvasFrame, type CanvasScene, type CanvasTile } from "./canvas-layout.ts";

const box = (scene: CanvasScene, id: string): CanvasBox => {
  const found = scene.byId.get(id);
  assert.ok(found, "no box " + id);
  return found;
};
const tile = (scene: CanvasScene, id: string): CanvasTile => {
  const found = box(scene, id);
  assert.ok(isTile(found));
  return found;
};
const frame = (scene: CanvasScene, id: string): CanvasFrame => {
  const found = box(scene, id);
  assert.ok(!isTile(found));
  return found;
};
const person = (s: Society, id: string): Person => {
  const found = s.people.find((p) => p.id === id);
  assert.ok(found);
  return found;
};
const firstTeam = (s: Society): Team => {
  const [team] = s.teams;
  assert.ok(team);
  return team;
};

test("one character can be reached from two frames or a focused group", () => {
  const s = demo(),
    all = buildScene(s);
  assert.equal(all.actors.filter((p) => p.id === "ada").length, 1);
  assert.equal(all.shared[0]?.group.id, "research");
  assert.equal(all.shared[0]?.node, box(all, "ada").node);
  person(s, "ada").position = { x: 302, y: 211 };
  const research = buildScene(s, "research");
  assert.equal(tile(research, "ada").group.id, "research");
  assert.notEqual(tile(research, "ada").x, 302);
  assert.ok(research.actors.some((p) => p.id === "imani"));
});

test("moving a group carries its local tiles and their wire endpoints", () => {
  const s = demo(),
    initial = buildScene(s);
  const member = box(initial, "maya"),
    earlier = absolute(member),
    wire = port(member, "out");
  const team = firstTeam(s);
  team.position = { x: 43, y: -17 };
  const moved = box(buildScene(s), "maya");
  assert.deepEqual(absolute(moved), { x: earlier.x + 43, y: earlier.y - 17 });
  assert.deepEqual(port(moved, "out"), { x: wire.x + 43, y: wire.y - 17 });
  team.position.x = Infinity;
  assert.throws(() => validateSociety(s));
});

test("a team of teams encloses its subgroup in a focused view", () => {
  const s = demo();
  s.teams.push(teamFields("studio", "Studio"));
  firstTeam(s).parentId = "studio";
  const scene = buildScene(s, "studio");
  const studio = frame(scene, "studio"),
    engineering = frame(scene, "engineering");
  assert.equal(studio.nested, 1);
  assert.equal(studio.count, 1);
  assert.equal(engineering.parent, studio);
  assert.ok(engineering.x > 0 && engineering.y >= studio.childTop);
  assert.ok(engineering.x + engineering.w < studio.w && engineering.y + engineering.h < studio.h);
  // Enclosure shows parentage; the only lines are ties and shared members.
  assert.ok(scene.edges.every((e) => e.rel || e.kind === "shared"));
});
