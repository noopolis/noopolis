// The fine columns of Pompeii's landmarks draw on a level of their own, close to the eye, and carry the flutes and bases the
// landmark's plain model leaves out.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { landmarkColumnLevel } from "./city-landmark-columns.ts";

const map = cityMap("pompeii");
const [left, , near] = map.bounds;
const SIZE = 48;

test("the Temple of Jupiter's porch has fine columns on the column level, each far finer than a plain stand-in", () => {
  const level = landmarkColumnLevel(map, left, near, SIZE, 100);
  const jupiter = map.buildings.find((b) => !b.hidden && b.name === "Temple of Jupiter");
  assert.ok(jupiter);
  const column = Math.floor((jupiter.centre[0] - left) / SIZE), row = Math.floor((jupiter.centre[1] - near) / SIZE);
  let triangles = 0;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!level.box(column + dc, row + dr)) continue;
    const tile = level.build(column + dc, row + dr);
    triangles += tile.flats.length / 6 / 3;
    assert.ok(tile.spans && tile.spans.size > 0, "the columns belong to the landmark's span");
  }
  assert.ok(triangles >= 12 * 200, "twelve fine columns of the porch and cella: " + triangles);
  assert.ok(level.from >= 40, "only close to the eye");
});
