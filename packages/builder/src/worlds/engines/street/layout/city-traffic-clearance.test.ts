import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { CityMap, MapRail } from "./city-map-data.ts";
import { WAY_BRIDGE } from "./city-map-format.ts";
import { FLAT_TERRAIN } from "./city-map-terrain.ts";
import { sweptLaneClearDirs } from "./city-traffic-clearance.ts";
import { EMPTY_STOP_OBSTACLES } from "./city-stop-obstacles.ts";

const crossedBy = (rail: MapRail): CityMap => ({
  hasTerrain: FLAT_TERRAIN.hasTerrain, maxGroundOffset: FLAT_TERRAIN.maxOffset,
  groundOffset: FLAT_TERRAIN.offsetAt, groundNormal: FLAT_TERRAIN.normalAt, terrainPlateaus: FLAT_TERRAIN.plateaus,
  city: "test", attribution: "", bounds: [-50, 50, -50, 50], outline: [],
  buildings: [], water: [], cover: [], ways: [], rails: [rail], canals: [],
  trees: [], stops: [], furniture: [], barriers: [], buildingsNear: () => [],
});

describe("road lanes and railways", () => {
  it("stops a road at a railway on the ground and lets it pass under a railway viaduct", () => {
    const rail: MapRail = { kind: "rail", flags: 0, points: [[0, -40], [0, 40]] };
    assert.deepEqual(sweptLaneClearDirs(crossedBy(rail), EMPTY_STOP_OBSTACLES, -20, 0, 20, 0, true, "left"), [false, false]);
    const viaduct = { ...rail, flags: WAY_BRIDGE };
    assert.deepEqual(sweptLaneClearDirs(crossedBy(viaduct), EMPTY_STOP_OBSTACLES, -20, 0, 20, 0, true, "left"), [true, true]);
  });
});
