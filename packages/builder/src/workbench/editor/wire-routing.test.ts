import { test } from "vitest";
import assert from "node:assert/strict";
import { buildScene, demo } from "@noopolis/model";
import { wireObstacles, wireRoute, reserveRoute, type Segment } from "./wire-routing.ts";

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
