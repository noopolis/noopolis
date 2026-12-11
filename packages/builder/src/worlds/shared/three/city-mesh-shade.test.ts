import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../layout/index.ts";
import { asMesh } from "./city-mesh.ts";

test("a mesh multiplies each corner's colour by its baked light, and leaves a lamp's glow alone", () => {
  const solids = citySolids();
  solids.surface([[0, 0, 0], [1, 0, 0], [1, 0, 1]], { css: "rgb(200,100,50)", rgb: [.8, .4, .2], emissive: false }, null, null, [1, .5, .25]);
  solids.surface([[0, 0, 0], [1, 0, 0], [1, 0, 1]], { css: "rgb(200,100,50)", rgb: [.8, .4, .2], emissive: true }, null, null, [.5, .5, .5]);
  const v = asMesh(solids).vertices, round = (n: number | undefined): number => Math.round((n ?? 0) * 100) / 100;
  assert.deepEqual([v[3], v[9], v[15]].map(round), [.8, .4, .2]);
  assert.deepEqual([v[21], v[27], v[33]].map(round), [.8, .8, .8]);
});

test("a window's view out keeps its outlook mark under a baked light", () => {
  const solids = citySolids();
  solids.surface([[0, 0, 0], [1, 0, 0], [1, 0, 1]], { css: "rgb(200,100,50)", rgb: [.8, .4, .2], emissive: false, outlook: true }, null, null, [.5, .5, .5]);
  const v = asMesh(solids).vertices, round = (n: number | undefined): number => Math.round((n ?? 0) * 100) / 100;
  assert.deepEqual([v[3], v[4], v[5]].map(round), [.8, -1.4, .2]);
});
