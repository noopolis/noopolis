import assert from "node:assert/strict";
import { test } from "vitest";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import { edgeKey, keepJoiningEdges } from "./city-map-prune.ts";
import type { Point3 } from "./street-path-types.ts";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("keepJoiningEdges matches StreetGraph.paths on tied 501..4000-node graphs", () => {
  for (const directed of [false, true]) {
    const rand = mulberry32(4242 + (directed ? 1 : 0));
    const graph = new StreetGraph(directed);
    const cols = 25, rows = 24, points: Point3[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) points.push([c * 2, 0, r * 2]);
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
    const terminals = [points[0]!, points[17]!, points[180]!, points[350]!, points[599]!];
    const actual = keepJoiningEdges(graph, terminals);
    const expected = new Set<string>();
    for (const [i, from] of terminals.entries()) {
      const paths = graph.paths(from);
      for (const [j, to] of terminals.entries()) {
        if (j === i || (!directed && j <= i)) continue;
        for (const edge of paths.to(to) ?? []) {
          expected.add(edgeKey(edge.from, edge.to));
          if (!directed) expected.add(edgeKey(edge.to, edge.from));
        }
      }
    }
    assert.deepEqual([...actual].sort(), [...expected].sort());
  }
});
