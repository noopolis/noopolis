import assert from "node:assert/strict";
import { test } from "vitest";
import { StreetGraph, type StreetEdge, type StreetNode } from "./street-paths-graph.ts";
import type { Point3 } from "./street-turns.ts";

// Reference linear-queue Dijkstra matching StreetGraph.paths' exact insertion-order tie-breaking.
function referenceQueuePaths(graph: StreetGraph, startPoint: Point3): {
  distance(end: Point3): number;
  to(end: Point3): StreetEdge[] | null;
} {
  const start = graph.nodeAt(startPoint);
  const size = graph.nodes.size;
  const costs = new Float64Array(size).fill(Infinity);
  const via: { node: StreetNode; edge: StreetEdge }[] = [];
  const queue: StreetNode[] = [];
  if (start) {
    costs[start.index] = 0;
    queue.push(start);
  }
  while (queue.length) {
    let best = 0;
    for (let i = 1; i < queue.length; i++) {
      if (costs[queue[i]!.index]! < costs[queue[best]!.index]!) best = i;
    }
    const node = queue.splice(best, 1)[0]!;
    for (const [to, edge] of node.out) {
      const reached = costs[node.index]! + edge.length;
      const known = costs[to.index]!;
      if (reached >= known) continue;
      if (known === Infinity) queue.push(to);
      costs[to.index] = reached;
      via[to.index] = { node, edge };
    }
  }
  return {
    distance: (end) => {
      const n = graph.nodeAt(end);
      return n ? costs[n.index] ?? Infinity : Infinity;
    },
    to: (end) => {
      let node = graph.nodeAt(end)!;
      if (!node || costs[node.index] === Infinity) return null;
      const legs: StreetEdge[] = [];
      while (node !== start) {
        const step = via[node.index]!;
        legs.push(step.edge);
        node = step.node;
      }
      return legs.reverse();
    },
  };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build a >500-node grid with equal-length axis edges (massive equal-cost ties) plus chord shortcuts (triggers cost relaxations / stale heap entries).
function buildTiedGraph(seed: number, cols: number, rows: number, directed: boolean): { graph: StreetGraph; points: Point3[] } {
  const rand = mulberry32(seed);
  const graph = new StreetGraph(directed);
  const points: Point3[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      points.push([c * 2, 0, r * 2]);
    }
  }
  const at = (r: number, c: number): Point3 => points[r * cols + c]!;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols && rand() > 0.08) graph.link(at(r, c), at(r, c + 1), "walk");
      if (r + 1 < rows && rand() > 0.08) graph.link(at(r, c), at(r + 1, c), "walk");
      if (directed && c + 1 < cols && rand() > 0.5) graph.link(at(r, c + 1), at(r, c), "walk");
      if (directed && r + 1 < rows && rand() > 0.5) graph.link(at(r + 1, c), at(r, c), "walk");
      if (r + 1 < rows && c + 1 < cols && rand() > 0.82) graph.link(at(r, c), at(r + 1, c + 1), "walk");
    }
  }
  return { graph, points };
}

test("order-preserving heap in StreetGraph.paths matches linear queue scan on 501..4000-node tied graphs", () => {
  for (const directed of [false, true]) {
    for (let trial = 0; trial < 12; trial++) {
      const { graph, points } = buildTiedGraph(1000 + trial * 37 + (directed ? 7 : 0), 25, 24, directed);
      assert.ok(graph.nodes.size > 500 && graph.nodes.size <= 4000);
      const start = points[(trial * 19) % points.length]!;
      const actual = graph.paths(start);
      const expected = referenceQueuePaths(graph, start);
      for (const end of points) {
        assert.equal(actual.distance(end), expected.distance(end));
        const aLegs = actual.to(end);
        const eLegs = expected.to(end);
        if (eLegs === null) {
          assert.equal(aLegs, null);
        } else {
          assert.ok(aLegs !== null);
          assert.deepEqual(
            aLegs.map((e) => [...e.from, ...e.to]),
            eLegs.map((e) => [...e.from, ...e.to]),
          );
        }
      }
    }
  }
});
