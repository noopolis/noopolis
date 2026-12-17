import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { addNarrowPassages, narrowPassages } from "./live-passages.ts";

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

  it("adds the passages after the discs a navigation already has, and only where crowds flow in groups", () => {
    const nodes = [[0, 0, 0, 0], [1, 0, 0, 0], [10, 0, 0, 0]];
    const links = [[0, 1, "walk/crossing/a", { lanes: 3 }]];
    const road = { node: 2, radius: 1.6, approach: 14 };
    const grouped = { nodes, links, conflicts: [road], flow_groups: true };
    addNarrowPassages(grouped);
    assert.deepEqual(grouped.conflicts, [road, { node: 0, radius: 6, approach: 16, alternate: 6 }]);
    const loose = { nodes, links, conflicts: [road] };
    addNarrowPassages(loose);
    assert.deepEqual(loose.conflicts, [road]);
  });
});
