import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { narrowPassages } from "./live-passages.ts";

describe("narrow passages", () => {
  it("puts one alternating disc on each short crossing and none on long crossings or other walkways", () => {
    const nodes = [[0, 0, 0, 0], [1, 0, 0, 0], [10, 0, 0, 0], [10, 0, 8, 0], [20, 0, 0, 0], [20.5, 0, 0, 0]];
    const links = [
      [1, 0, "walk/crossing/a", { lanes: 3 }], [0, 1, "walk/crossing/a", { lanes: 3 }],
      [2, 3, "walk/crossing/b", { lanes: 3 }],
      [4, 5, "walk/sidewalk/c"],
      [1, 2],
    ];
    assert.deepEqual(narrowPassages({ nodes, links }), [{ node: 0, radius: 6, approach: 16, alternate: 6 }]);
    assert.deepEqual(narrowPassages({}), []);
    // A crossing that already has a disc, such as one over a road, keeps it.
    assert.deepEqual(narrowPassages({ nodes, links, conflicts: [{ node: 0, radius: 1.6, approach: 14 }] }), []);
  });
});
