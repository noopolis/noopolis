import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { splitConflictApproaches } from "./city-traffic-conflict-split.ts";

describe("conflict approach split", () => {
  it("cuts a walk link short of a disc and keeps its walkable width on both pieces", () => {
    const nav = {
      nodes: [[0, 0, 0, 0], [10, 0, 0, 0]],
      links: [[0, 1, "walk/sidewalk/a", { classes: ["w"], width: 2.4 }]],
      conflicts: [{ node: 1, radius: 1.6 }],
    };
    const links = splitConflictApproaches(nav, new Set(["0>1"]), new Map());
    assert.equal(links.length, 2);
    for (const link of links) assert.deepEqual(link[3], { classes: ["w"], width: 2.4 });
  });
});
