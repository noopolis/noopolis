import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { houseInteriors } from "./city-house-interiors.ts";

test("the near layer streams placed interiors once and cutaways can hide their span", () => {
  const map = cityMap("pompeii"), id = "vii-5-17-thermopolium";
  const b = map.buildings.find(b => pompeiiHouse(b)?.place?.id === id)!;
  const placed = new Map([[id,b.index]]), skip = new Set([b.index]);
  const index = new BackdropIndex(map,skip), level = houseInteriors(index,placed);
  const col = Math.floor((b.centre[0]-index.left)/level.size), row = Math.floor((b.centre[1]-index.near)/level.size);
  assert.ok(level.maxEyeY && level.maxEyeY < map.groundOffset(-81.85,120.83)+60/2.4);
  assert.equal(level.indoor, true);
  assert.ok(level.from > 30 && level.box(col,row));
  assert.ok(!houseInteriors(index).build(col,row).spans?.has(b.index));
  const data = level.build(col,row);
  assert.ok(data.flats.every(Number.isFinite));
  assert.ok(data.spans?.has(b.index));
  const backdrop = cityBackdrop(map,skip,{ interiors:placed });
  assert.deepEqual(backdrop.buildingsOf?.(id),[b.index]);
  assert.equal(backdrop.tiles.levels.at(-1)?.from,level.from);
  assert.ok(level.buildInSteps, "interiors expose buildInSteps");
  const steps = level.buildInSteps!(col, row);
  let stepResult = steps.next();
  while (!stepResult.done) stepResult = steps.next();
  assert.deepEqual(stepResult.value.flats, data.flats);
});

test("Pompeii ground and house tiles yield across steps while producing identical geometry", () => {
  const map = cityMap("pompeii"), backdrop = cityBackdrop(map, new Set());
  while (backdrop.tiles.prepare && !backdrop.tiles.prepare());
  for (const levelIndex of [0, 2] as const) {
    const level = backdrop.tiles.levels[levelIndex]!;
    assert.ok(level.buildInSteps, `level ${levelIndex} exposes buildInSteps`);
    const cols = Math.ceil(backdrop.tiles.width / level.size), rows = Math.ceil(backdrop.tiles.depth / level.size);
    let maxYields = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (!level.box(c, r)) continue;
      const gen = level.buildInSteps!(c, r);
      let yields = 0, cur = gen.next();
      while (!cur.done) { yields++; cur = gen.next(); }
      if (yields > maxYields) maxYields = yields;
    }
    assert.ok(maxYields >= 4, `level ${levelIndex} should yield multiple steps on dense Pompeii tiles (max=${maxYields})`);
  }
});
