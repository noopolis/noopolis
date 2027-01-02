import assert from "node:assert/strict";
import { test } from "vitest";
import { ferryPiers, walkReach } from "./walk-reach.ts";

// Three shores: the main one (nodes 0-2), one across the water (3-4) and one further on (5-6), plus a door (7).
const nodes = [[0, 0, 0], [10, 0, 0], [20, 0, 0], [200, 0, 0], [210, 0, 0], [400, 0, 0], [410, 0, 0], [20, 0, 5]];
const links = [[0, 1, "walk/street"], [1, 2, "walk/street"], [3, 4, "walk/quay"], [5, 6, "walk/quay"], [2, 7, "walk/entry/door"],
  [4, 5, "road/bridge"]];

test("places bind to the largest walk network, and to every shore a ferry joins to it", () => {
  assert.deepEqual(walkReach(nodes, links), [0, 1, 2, 7]);
  assert.deepEqual(walkReach(nodes, links, [[[5, 0], [205, 0]]]), [0, 1, 2, 7, 3, 4]);
  // A second line from the far shore onwards joins through the first, whichever order the lines come in.
  assert.deepEqual(walkReach(nodes, links, [[[205, 0], [405, 0]], [[5, 0], [205, 0]]]).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
  // A pier with no walk network within reach joins nothing.
  assert.deepEqual(walkReach(nodes, links, [[[5, 0], [300, 0]]]), [0, 1, 2, 7]);
  assert.deepEqual(walkReach(nodes, links, [], { entries: false }), [0, 1, 2]);
});

test("a world's ferry piers are where each leg's course starts; other services have none", () => {
  const services = {
    ferry: { mode: "ferry", stops: [{ path: [[0, 5, 0, 1], [9, 50, 0, 1]] }, { path: [[9, 200, 0, 3]] }] },
    bus: { mode: "bus", stops: [{ path: [[0, 7, 0, 7]] }] },
  };
  assert.deepEqual(ferryPiers(services), [[[5, 1], [200, 3]]]);
  assert.deepEqual(ferryPiers(undefined), []);
});

test("station access stops at the curb while visitors can reach a doorway and park seats", () => {
  const paths = [...links, [2, 3, "walk/entrance/shop"], [3, 5, "walk/doorway/shop"], [2, 6, "walk/park-path/square"]];
  assert.ok(walkReach(nodes, paths).includes(5));
  assert.deepEqual(walkReach(nodes, paths, [], { streetsOnly: true }), [0, 1, 2]);
  assert.deepEqual(walkReach(nodes, paths, [[[5, 0], [205, 0]]], { streetsOnly: true }), [0, 1, 2, 3, 4]);
});

test("indoor passages cannot outweigh the street or extend its entry links", () => {
  const paths = [[0, 1, "walk/sidewalk/a"], [1, 2, "walk/entry/a"], [2, 3, "walk/door/a"],
    [3, 4, "walk/threshold/a"], [4, 5, "walk/stairs/a"], [5, 6, "walk/stairs/a"], [6, 7, "walk/stairs/a"]];
  assert.deepEqual(walkReach(nodes, paths, [], { indoors: false }), [0, 1, 2]);
  assert.deepEqual(walkReach(nodes, paths, [], { entries: false, indoors: false }), [0, 1]);
  assert.equal(walkReach(nodes, paths).length, 8, "every other run keeps them");
});
