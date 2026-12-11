import { test } from "vitest";
import assert from "node:assert/strict";
import { absolute, buildScene, demo, TILE, type Society } from "@noopolis/model";
import { labelPosition, wireObstacles, wireRoute, reserveRoute, type Box, type Segment } from "./wire-routing.ts";

const meets = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
// How many tie labels sit on someone's face, with labels sized as the canvas draws them.
function labelsOnFaces(s: Society): number {
  const scene = buildScene(s), obstacles = wireObstacles(scene), used: Segment[] = [], taken: Box[] = [];
  const faces = scene.actors.filter((t) => !t.shared).map((t) => {
    const { x, y } = absolute(t);
    return { left: x + (t.w - TILE.portrait) / 2, right: x + (t.w + TILE.portrait) / 2, top: y, bottom: y + TILE.portrait };
  });
  let covered = 0;
  for (const edge of scene.edges) {
    if (!edge.rel) continue;
    const points = wireRoute(edge, obstacles, used);
    reserveRoute(points, used);
    const w = edge.rel.type.length * 8 + 26, h = 22, p = labelPosition(points, w, h, obstacles.blocks, taken);
    if (faces.some((face) => meets({ left: p.x - w / 2, right: p.x + w / 2, top: p.y - h / 2, bottom: p.y + h / 2 }, face))) covered++;
  }
  return covered;
}

test("tie labels never cover a face, even between neighbours in one team", () => {
  const s = demo();
  const team = s.teams[1];
  assert.ok(team);
  const members = s.people.filter((p) => p.teamIds.includes(team.id));
  for (let i = 0; i + 1 < members.length; i++) {
    const from = members[i], to = members[i + 1];
    if (from && to) s.relations.push({ id: "neighbour-" + i, from: from.id, to: to.id, type: "Works with", note: "" });
  }
  assert.ok(s.relations.length > 3);
  assert.equal(labelsOnFaces(s), 0);
});

test("additional ties between the same two actors can be selected separately", () => {
  const scene = buildScene(demo());
  const edge = scene.edges.find((e) => e.rel?.id === "maya-ada");
  assert.ok(edge);
  const obstacles = wireObstacles(scene),
    used: Segment[] = [],
    first = wireRoute(edge, obstacles);
  reserveRoute(first, used);
  const second = wireRoute(edge, obstacles, used, 1);
  assert.notDeepEqual(first, second);
  assert.deepEqual(first[0], second[0]);
  assert.deepEqual(first.at(-1), second.at(-1));
});
