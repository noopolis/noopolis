import assert from "node:assert/strict";
import { test } from "vitest";
import type { MeshFace } from "../../../shared/layout/index.ts";
import { shotSolids } from "./street-shot-solids.ts";

const face = (points: number[][], extra: Partial<MeshFace> = {}): MeshFace => ({ points, paint: { css: "#888", rgb: [136, 136, 136], emissive: false }, owner: "stop", ...extra });
// A shelter's back pane: upright, across x = 1, two units tall; the citySurfaceIndex skips such faces, the solids keep them.
const pane = face([[1, 0, -1], [1, 0, 1], [1, 2, 1], [1, 2, -1]]);

test("an upright pane hides what stands behind it, not what stands before or beside it", () => {
  const solids = shotSolids([pane], [0, 0, 0], 5);
  assert.equal(solids.count, 2);
  assert.equal(solids.blocks([0, 1, 0], [2, 1, 0]), true);
  assert.equal(solids.blocks([0, 1, 0], [.9, 1, 0]), false, "the sight stops short of the pane");
  assert.equal(solids.blocks([0, 1, 0], [2, 1, 3]), false, "past its end");
  assert.equal(solids.blocks([0, 3, 0], [2, 3, 0]), false, "over its top");
});

test("people, faces out of reach and the floor everyone stands on hide nobody", () => {
  const body = face([[1, 0, -1], [1, 0, 1], [1, 2, 1]], { figure: "ana" });
  const floor = face([[-5, 0, -5], [5, 0, -5], [5, 0, 5], [-5, 0, 5]]);
  const far = face([[40, 0, -1], [40, 0, 1], [40, 2, 1]]);
  assert.equal(shotSolids([body, floor, far], [0, 0, 0], 5, .05).count, 0);
});
