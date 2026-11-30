import { test } from "vitest";
import assert from "node:assert/strict";
import { demo, teamFields, validateSociety } from "@noopolis/model";
import { absolute, buildScene, port } from "./layout.js";
import { wireObstacles, wireRoute, reserveRoute } from "../editor/index.js";

test("one character can be reached from two frames or a focused group", () => {
  const s = demo(),
    all = buildScene(s);
  assert.equal(all.actors.filter((p) => p.id === "ada").length, 1);
  assert.equal(all.shared[0].group.id, "research");
  assert.equal(all.shared[0].node, all.byId.get("ada").node);
  s.people.find((p) => p.id === "ada").position = { x: 302, y: 211 };
  const research = buildScene(s, "research");
  assert.equal(research.byId.get("ada").group.id, "research");
  assert.notEqual(research.byId.get("ada").x, 302);
  assert.ok(research.actors.some((p) => p.id === "imani"));
});

test("moving a group carries its local tiles and their wire endpoints", () => {
  const s = demo(),
    initial = buildScene(s);
  const member = initial.byId.get("maya"),
    earlier = absolute(member),
    wire = port(member, "out");
  s.teams[0].position = { x: 43, y: -17 };
  const moved = buildScene(s).byId.get("maya");
  assert.deepEqual(absolute(moved), { x: earlier.x + 43, y: earlier.y - 17 });
  assert.deepEqual(port(moved, "out"), { x: wire.x + 43, y: wire.y - 17 });
  s.teams[0].position.x = Infinity;
  assert.throws(() => validateSociety(s));
});

test("a team of teams encloses its subgroup in a focused view", () => {
  const s = demo();
  s.teams.push(teamFields("studio", "Studio"));
  s.teams[0].parentId = "studio";
  const frame = buildScene(s, "studio");
  assert.equal(frame.byId.get("studio").nested, 1);
  assert.equal(frame.byId.get("studio").count, 1);
  const studio = frame.byId.get("studio"),
    engineering = frame.byId.get("engineering");
  assert.equal(engineering.parent, studio);
  assert.ok(engineering.x > 0 && engineering.y >= studio.childTop);
  assert.ok(engineering.x + engineering.w < studio.w && engineering.y + engineering.h < studio.h);
  assert.equal(frame.edges.filter((e) => e.kind === "parent").length, 0);
});

test("additional ties between the same two actors can be selected separately", () => {
  const scene = buildScene(demo());
  const edge = scene.edges.find((e) => e.rel?.id === "maya-ada");
  const obstacles = wireObstacles(scene),
    used = [],
    first = wireRoute(edge, obstacles);
  reserveRoute(first, used);
  const second = wireRoute(edge, obstacles, used, 1);
  assert.notDeepEqual(first, second);
  assert.deepEqual(first[0], second[0]);
  assert.deepEqual(first.at(-1), second.at(-1));
});
