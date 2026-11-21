import test from "node:test";
import assert from "node:assert/strict";
import { demo, teamFields, validateSociety } from "./model.js";
import { absolute, buildScene, port, curve } from "./layout.js";
import { wirePath } from "./wires.js";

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

test("a team of teams has visible subgroups and a directed parent link", () => {
  const s = demo();
  s.teams.push(teamFields("studio", "Studio"));
  s.teams[0].parentId = "studio";
  const frame = buildScene(s, "studio");
  assert.equal(frame.byId.get("studio").nested, 1);
  assert.equal(frame.byId.get("studio").count, 1);
  assert.ok(frame.edges.some((e) => e.kind === "parent" && e.a.id === "studio" && e.b.id === "engineering"));
});

test("additional ties between the same two actors can be selected separately", () => {
  const scene = buildScene(demo());
  const edge = scene.edges.find((e) => e.rel?.id === "maya-ada");
  assert.notEqual(wirePath(edge, curve(edge), new Map(), 0), wirePath(edge, curve(edge), new Map(), 1));
});
