import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";

test("faces whose light rounds to one colour share one paint, so the paint cache grows with colours, not faces", () => {
  const solids = citySolids(), corner: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
  for (let i = 0; i < 1000; i++) solids.face(corner, "#808080", .9 + i * 1e-7);
  solids.face(corner, "#808080", .5);
  const paints = new Set(solids.faces.map((face) => face.paint));
  assert.equal(paints.size, 2);
  assert.deepEqual(solids.faces[0]?.paint.rgb, [115 / 255, 115 / 255, 115 / 255]);
});
