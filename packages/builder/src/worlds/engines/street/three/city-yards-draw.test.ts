import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { CityMap } from "../layout/city-map-data.ts";
import { decodeYards, encodeYards, packRgb } from "../layout/city-map-yards.ts";
import { BackdropSink, GroundSink } from "./city-backdrop-sink.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { cityYardTreeField } from "./city-yard-trees.ts";
import { drawYardGround, drawYardStructures } from "./city-yards-draw.ts";
import { drawYardProps } from "./city-yards-props.ts";

function fakeMapWithYards(): CityMap {
  const yards = decodeYards(
    encodeYards({
      attribution: "Yards: BGT, AHN, Beeldmateriaal Nederland (PDOK)",
      patches: [
        { surface: "lawn", color: packRgb(74, 90, 52), angleDeg: 25, role: 1, rings: [[[0, 0], [8, 0], [8, 8], [0, 8]]] },
        { surface: "deck", color: packRgb(124, 96, 68), angleDeg: 25, role: 2, rings: [[[1, 1], [4, 1], [4, 3], [1, 3]]] },
      ],
      dividers: [
        { kind: "brick-wall", heightDm: 20, color: packRgb(110, 72, 58), points: [[0, 0], [8, 0]] },
        { kind: "wood-fence", heightDm: 18, color: packRgb(102, 82, 62), points: [[8, 0], [8, 8]] },
        { kind: "hedge-evergreen", heightDm: 16, color: packRgb(36, 56, 30), points: [[0, 8], [8, 8]] },
      ],
      sheds: [
        { heightDm: 26, roof: "flat", roofColor: packRgb(74, 72, 68), wallColor: packRgb(96, 68, 54), ring: [[5, 5], [7, 5], [7, 7], [5, 7]] },
        { heightDm: 30, roof: "pitched", roofColor: packRgb(128, 76, 56), wallColor: packRgb(106, 70, 58), ring: [[1, 5], [3, 5], [3, 7], [1, 7]] },
      ],
      trees: [
        { at: [4, 6], kind: "linden", heightM: 12, widthTenths: 7 },
        { at: [2, 4], kind: "blossom", heightM: 5, widthTenths: 9 },
        { at: [6, 2], kind: "conifer", heightM: 6, widthTenths: 5 },
        { at: [7, 4], kind: "conifer", heightM: 7, widthTenths: 14 },
      ],
      shrubs: [
        { at: [2, 6], radiusDm: 9, heightDm: 10, evergreen: true, color: packRgb(34, 54, 30) },
      ],
      props: [
        { kind: "table", at: [2.5, 2], yawDeg: 25 },
        { kind: "bikes", at: [4.5, 2], yawDeg: 90 },
        { kind: "bins", at: [5.5, 4.5], yawDeg: 0 },
        { kind: "clothesline", at: [3.5, 4], yawDeg: 25 },
      ],
    }),
  );
  return {
    city: "amsterdam",
    bounds: [-20, 20, -20, 20],
    outline: [[-20, -20], [20, -20], [20, 20], [-20, 20]],
    buildings: [],
    water: [],
    cover: [],
    ways: [],
    rails: [],
    canals: [],
    trees: [],
    stops: [],
    furniture: [],
    barriers: [],
    yards,
    hasTerrain: false,
    maxGroundOffset: 0,
    groundOffset: () => 0,
    groundNormal: () => [0, 1, 0],
    terrainPlateaus: [],
    buildingsNear: () => [],
  } as unknown as CityMap;
}

describe("city-yards rendering and seasonal trees", () => {
  it("emits ground patches, 3D sheds/dividers/shrubs, and detail props cleanly", () => {
    const map = fakeMapWithYards();
    const ground = new GroundSink(LAYERS, 1 << 10);
    drawYardGround(ground, map, [0, 1]);
    const gRes = ground.result();
    assert.ok(gRes.ground.length > 0);

    const structures = new BackdropSink(1 << 10, "amsterdam");
    drawYardStructures(structures, map, [0, 1], [0, 1, 2], [0]);
    assert.ok(structures.floats > 0);

    const detail = new BackdropSink(1 << 10, "amsterdam");
    drawYardProps(detail, map, [0, 1, 2, 3]);
    assert.ok(detail.floats > 0);

    const phoneDetail = new BackdropSink(1 << 10, "amsterdam");
    drawYardProps(phoneDetail, map, [0, 1, 2, 3], true);
    assert.equal(phoneDetail.floats, 0);
  });

  it("changes backyard deciduous trees across winter and summer while keeping narrow evergreens full", () => {
    const map = fakeMapWithYards();
    const field = cityYardTreeField(map);
    assert.ok(field);
    assert.equal(field.count, 4);

    // Day 80 (late winter): deciduous linden (0), blossom (1), and misclassified broad conifer (3) are bare (stage 0);
    // genuine narrow conifer (2) stays full (stage 2).
    const winter = field.instances(80);
    const stageAt = (buf: Float32Array, idx: number): number => buf[idx * field.stride + 26]!;
    assert.equal(stageAt(winter, 0), 0);
    assert.equal(stageAt(winter, 1), 0);
    assert.equal(stageAt(winter, 2), 2);
    assert.equal(stageAt(winter, 3), 0);

    // Day 195 (mid-July): all four trees are full (stage 2).
    const summer = field.instances(195);
    assert.equal(stageAt(summer, 0), 2);
    assert.equal(stageAt(summer, 1), 2);
    assert.equal(stageAt(summer, 2), 2);
    assert.equal(stageAt(summer, 3), 2);
  });

  it("keeps shed yard walls clean without unframed dark window speck quads", () => {
    const map = fakeMapWithYards();
    const sink = new BackdropSink(1 << 10, "amsterdam");
    drawYardStructures(sink, map, [0], [], []);
    // 4-corner flat shed: 4 walls (24 vertices) + 1 flat roof (6 vertices) = 30 vertices = 180 floats.
    assert.equal(sink.floats, 180);
  });
});
