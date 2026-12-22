import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { decodeYards, encodeYards, packRgb, shedBlocksPoint } from "./city-map-yards.ts";
import type { CityMap } from "./city-map-data.ts";
import { walkSpace } from "./first-person.ts";
import type { StreetScene } from "./street-scene.ts";

function sampleYards() {
  return decodeYards(
    encodeYards({
      attribution: "Yards: BGT, AHN, Beeldmateriaal Nederland (PDOK)",
      patches: [
        {
          surface: "lawn",
          color: packRgb(84, 106, 58),
          angleDeg: 32,
          role: 1,
          rings: [[[0, 0], [10, 0], [10, 10], [0, 10]]],
        },
        {
          surface: "deck",
          color: packRgb(132, 104, 76),
          angleDeg: 32,
          role: 2,
          rings: [[[1, 1], [5, 1], [5, 4], [1, 4]]],
        },
      ],
      dividers: [
        {
          kind: "brick-wall",
          heightDm: 20,
          color: packRgb(110, 72, 58),
          points: [[0, 0], [10, 0]],
        },
        {
          kind: "hedge-evergreen",
          heightDm: 16,
          color: packRgb(38, 60, 33),
          points: [[10, 0], [10, 10]],
        },
      ],
      sheds: [
        {
          heightDm: 26,
          roof: "flat",
          roofColor: packRgb(74, 72, 68),
          wallColor: packRgb(96, 68, 54),
          ring: [[6, 6], [9, 6], [9, 9], [6, 9]],
        },
      ],
      trees: [
        { at: [3, 7], kind: "linden", heightM: 12, widthTenths: 7 },
        { at: [8, 3], kind: "conifer", heightM: 6, widthTenths: 5 },
      ],
      shrubs: [
        { at: [2, 8], radiusDm: 10, heightDm: 14, evergreen: true, color: packRgb(36, 58, 32) },
      ],
      props: [
        { kind: "table", at: [3, 2.5], yawDeg: 32 },
        { kind: "bikes", at: [2, 2], yawDeg: 90 },
      ],
    }),
  );
}

describe("city-map-yards", () => {
  it("round-trips encoded yard data accurately", () => {
    const yards = sampleYards();
    assert.equal(yards.patches.length, 2);
    assert.equal(yards.patches[0]?.surface, "lawn");
    assert.equal(yards.patches[0]?.role, 1);
    assert.equal(yards.patches[1]?.surface, "deck");
    assert.equal(yards.patches[1]?.role, 2);
    assert.equal(yards.dividers.length, 2);
    assert.equal(yards.dividers[0]?.kind, "brick-wall");
    assert.equal(yards.dividers[1]?.kind, "hedge-evergreen");
    assert.equal(yards.sheds.length, 1);
    assert.equal(yards.sheds[0]?.roof, "flat");
    assert.equal(yards.trees.length, 2);
    assert.equal(yards.trees[0]?.kind, "linden");
    assert.equal(yards.trees[0]?.heightM, 12);
    assert.equal(yards.shrubs.length, 1);
    assert.equal(yards.props.length, 2);
  });

  it("blocks sheds and private yards for non-resident walking", () => {
    const yards = sampleYards();
    assert.equal(shedBlocksPoint(yards, 7.5, 0.5, 7.5, 0), true);
    assert.equal(shedBlocksPoint(yards, 2.0, 0.5, 2.0, 0), false);
    assert.equal(yards.inPrivateYard(2, 2), true);
    assert.equal(yards.inPrivateYard(-5, -5), false);

    const map = {
      bounds: [-20, 20, -20, 20],
      outline: [[-20, -20], [20, -20], [20, 20], [-20, 20]],
      buildings: [],
      water: [],
      ways: [],
      barriers: [],
      yards,
      groundOffset: () => 0,
      buildingsNear: () => [],
    } as unknown as CityMap;
    const city = { bounds: [-20, 20, -20, 20], buildings: new Map() } as unknown as StreetScene;
    const space = walkSpace(city, map, undefined, []);

    // Outside the private yard and away from fences is walkable.
    assert.equal(space.clear(-5, -5), true);
    // Inside the private yard is blocked to public walking.
    assert.equal(space.clear(3, 3), false);
    // Standing directly against the yard wall outside is blocked by the divider barrier.
    assert.equal(space.clear(5, -0.05), false);
    // Inside the backyard shed is blocked.
    assert.equal(space.clear(7.5, 7.5), false);
  });
});
