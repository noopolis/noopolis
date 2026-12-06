import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { COVER_KINDS, type BuildingUse } from "../layout/city-map-format.ts";
import { cityPalette } from "./city-palettes.ts";
import type { Rgb } from "./city-backdrop-sink.ts";

const sampleBuilding = (use: BuildingUse, top = 6): MapBuilding => ({
  index: 0,
  rings: [[[0, 0], [4, 0], [4, 4], [0, 4]]],
  use,
  roof: "flat",
  top,
  base: 0,
  year: 1995,
  centre: [2, 2],
  box: [0, 4, 0, 4],
});

const validRgb = (c: Rgb): boolean => c.length === 3 && c.every((v) => Number.isFinite(v) && v >= 0 && v <= 1);

describe("cityPalette", () => {
  test("returns distinct palettes for amsterdam and tokyo and defaults unknown cities to amsterdam", () => {
    const ams = cityPalette("amsterdam");
    const tyo = cityPalette("tokyo");
    assert.strictEqual(cityPalette(undefined), ams);
    assert.strictEqual(cityPalette("unknown-city"), ams);
    assert.notDeepEqual(tyo.ground.water.color, ams.ground.water.color);
    assert.notDeepEqual(tyo.ground.asphalt.color, ams.ground.asphalt.color);
    assert.equal(ams.gableUnknownHouses, true);
    assert.equal(tyo.gableUnknownHouses, false);
    assert.equal(ams.signatureRedWindows, true);
    assert.equal(tyo.signatureRedWindows, false);
    assert.equal(ams.detail.style, "amsterdam");
    assert.equal(tyo.detail.style, "tokyo");
    assert.equal(ams.detail.quayBollards, true);
    assert.equal(tyo.detail.quayBollards, false);
  });

  test("produces valid RGB colours for every building use, roof pitch, tree seed and cover kind", () => {
    const uses: readonly BuildingUse[] = ["house", "shop", "civic", "church", "works", "station", "houseboat", "ruin"];
    for (const id of ["amsterdam", "tokyo"]) {
      const pal = cityPalette(id);
      for (const kind of COVER_KINDS) assert.ok(validRgb(pal.ground.cover[kind].color), id + " cover " + kind);
      for (const use of uses) {
        for (const top of [3, 8, 24]) {
          const b = sampleBuilding(use, top);
          for (const seed of [0, 7, 19, 42]) {
            assert.ok(validRgb(pal.wallColor(b, seed)), `${id} wall ${use} ${top}`);
            assert.ok(validRgb(pal.roofColor(b, seed, true)), `${id} pitched ${use}`);
            assert.ok(validRgb(pal.roofColor(b, seed, false)), `${id} flat ${use}`);
          }
        }
      }
      for (let seed = 0; seed < 12; seed++) assert.ok(validRgb(pal.treeColor(seed)), `${id} tree ${seed}`);
    }
  });
});
