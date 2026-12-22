import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { onWater } from "./city-bridge-arches.ts";
import { decodeCityMap, type CityMap } from "./city-map-data.ts";
import { files as amsterdamFiles } from "./city-map-files-amsterdam.ts";
import { CITY_UNIT, type WayKind } from "./city-map-format.ts";
import { decodeYards, encodeYards, packRgb } from "./city-map-yards.ts";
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

  it("blocks private yards and dividers for non-resident walking", () => {
    const yards = sampleYards();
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

  it("places zero Amsterdam yard objects in buildings, water, or public ways and blocks zero public ways", () => {
    const map = decodeCityMap("amsterdam", amsterdamFiles, "kept");
    const yards = map.yards;
    assert.ok(yards, "amsterdam map includes baked yards");

    const defWidth: Readonly<Record<WayKind, number>> = {
      main: 5.5 / CITY_UNIT, street: 4.0 / CITY_UNIT, busway: 4.5 / CITY_UNIT, pedestrian: 3.0 / CITY_UNIT,
      service: 2.6 / CITY_UNIT, cycleway: 2.0 / CITY_UNIT, footway: 1.8 / CITY_UNIT, steps: 1.8 / CITY_UNIT,
    };
    const ptToSeg = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
      return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
    };
    const cell = 24;
    const wayGrid = new Map<string, [number, number, number, number, number][]>();
    for (const w of map.ways) {
      const hw = Math.max((w.width ?? defWidth[w.kind] ?? 0.8) * 0.5, 0.55);
      for (let i = 0; i + 1 < w.points.length; i++) {
        const a = w.points[i]!, b = w.points[i + 1]!;
        const pad = hw + 0.5;
        for (let cx = Math.floor((Math.min(a[0], b[0]) - pad) / cell); cx <= Math.floor((Math.max(a[0], b[0]) + pad) / cell); cx++) {
          for (let cz = Math.floor((Math.min(a[1], b[1]) - pad) / cell); cz <= Math.floor((Math.max(a[1], b[1]) + pad) / cell); cz++) {
            const k = `${cx},${cz}`;
            const list = wayGrid.get(k);
            if (list) list.push([a[0], a[1], b[0], b[1], hw]);
            else wayGrid.set(k, [[a[0], a[1], b[0], b[1], hw]]);
          }
        }
      }
    }

    let treesInBuildings = 0, treesInWater = 0, treesOnWays = 0, shedsInWater = 0, shedsInBuildings = 0, blockedPublicWays = 0;
    for (const t of yards.trees) {
      const [x, z] = t.at;
      if (map.buildingsNear(x, z, 0.1).some((b) => !b.hidden && inFootprint([x, z], b.rings))) treesInBuildings++;
      if (onWater(map, x, z)) treesInWater++;
      for (const [ax, az, bx, bz, hw] of wayGrid.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
        if (ptToSeg(x, z, ax, az, bx, bz) < hw) { treesOnWays++; break; }
      }
    }
    for (const s of yards.sheds) {
      if ([s.centre, ...s.ring].some(([x, z]) => onWater(map, x, z))) shedsInWater++;
      if (map.buildingsNear(s.centre[0], s.centre[1], 0.1).some((b) => !b.hidden && inFootprint(s.centre, b.rings))) shedsInBuildings++;
    }
    for (const w of map.ways) {
      for (let i = 0; i < w.points.length; i++) {
        const p = w.points[i]!;
        if (yards.inPrivateYard(p[0], p[1])) { blockedPublicWays++; break; }
        if (i + 1 < w.points.length) {
          const q = w.points[i + 1]!;
          if (yards.inPrivateYard((p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5)) { blockedPublicWays++; break; }
        }
      }
    }

    assert.equal(treesInBuildings, 0, `trees in buildings: ${treesInBuildings}`);
    assert.equal(treesInWater, 0, `trees in water: ${treesInWater}`);
    assert.equal(shedsInWater, 0, `sheds in water: ${shedsInWater}`);
    assert.equal(shedsInBuildings, 0, `sheds in buildings: ${shedsInBuildings}`);
    assert.equal(treesOnWays, 0, `trees on public ways: ${treesOnWays}`);
    assert.equal(blockedPublicWays, 0, `blocked public ways: ${blockedPublicWays}`);
  });
});
