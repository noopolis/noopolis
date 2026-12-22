import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { seasonGreenOf } from "../src/worlds/shared/three/scene-material.ts";
import { classifyGroundCell, deshadowGroundColor } from "./city-map-bake-yards-raster.ts";
import { mergeSharedEdges, pickYardTreeKind } from "./city-map-bake-yards-veg.ts";

describe("city-map-bake-yards algorithms", () => {
  it("merges shared erf boundary segments into one continuous polyline", () => {
    const chains = mergeSharedEdges([
      [[0, 0], [2, 0]],
      [[4, 0], [6, 0]],
      [[2, 0], [4, 0]],
    ]);
    assert.equal(chains.length, 1);
    assert.equal(chains[0]?.length, 4);
  });

  it("removes cast shadows and blue haze when recovering yard ground albedo", () => {
    const shaded = Array.from({ length: 12 }, () => [32, 38, 52] as const);
    const sunlit = Array.from({ length: 8 }, () => [128, 118, 108] as const);
    const packed = deshadowGroundColor("stone", [...shaded, ...sunlit]);
    const r = (packed >> 16) & 255;
    const g = (packed >> 8) & 255;
    const b = packed & 255;
    // Recovered sunlit stone stays weathered neutral grey (never dark blue shadow or pale beige).
    assert.ok(r >= 82 && r <= 120 && g >= 80 && r >= b);
    // Narrow courtyard sky-view factor deepens ground tone uniformly without directional bias.
    const deep = deshadowGroundColor("stone", [...shaded, ...sunlit], 0.72);
    assert.ok(((deep >> 16) & 255) < r);
  });

  it("shifts seasonal ground greenness smoothly from 0 in winter to 1 in summer", () => {
    assert.equal(seasonGreenOf(undefined), 1);
    assert.equal(seasonGreenOf(25), 0);
    assert.equal(seasonGreenOf(73), 0);
    assert.ok(seasonGreenOf(108) > 0.3 && seasonGreenOf(108) < 0.7);
    assert.equal(seasonGreenOf(195), 1);
    assert.equal(seasonGreenOf(225), 1);
    assert.equal(seasonGreenOf(340), 0);
  });

  it("classifies lawn, planted bed, wood deck, brick terrace and stone patio from CIR + RGB", () => {
    assert.equal(classifyGroundCell(0.28, 0.16, 0.1, [80, 95, 60], [72, 105, 52]), "lawn");
    assert.equal(classifyGroundCell(0.24, 0.04, 0.4, [82, 74, 62], [75, 98, 54]), "bed");
    assert.equal(classifyGroundCell(0.02, 0.01, 0.1, [142, 110, 78], [140, 108, 76]), "deck");
    assert.equal(classifyGroundCell(0.03, 0.02, 0.1, [126, 98, 84], [122, 95, 82]), "brick");
    assert.equal(classifyGroundCell(0.02, 0.01, 0.1, [120, 118, 115], [118, 117, 114]), "stone");
  });

  it("keeps conifers rare and avoids giant stacked conifers in Amsterdam gardens", () => {
    // Tall or broad winter-NDVI peak (e.g. ivy-clad elm or deciduous crown over grass) never turns into a conifer.
    assert.notEqual(pickYardTreeKind(16, 0.7, 0.3, 42), "conifer");
    for (let s = 0; s < 12; s++) assert.notEqual(pickYardTreeKind(6, 1.4, 0.35, s), "conifer");
    // Small garden trees include fruit/blossom and branching deciduous forms.
    const smallKinds = new Set(Array.from({ length: 20 }, (_, i) => pickYardTreeKind(5, 0.85, 0.04, i + 1)));
    assert.ok(smallKinds.has("blossom"));
  });
});
