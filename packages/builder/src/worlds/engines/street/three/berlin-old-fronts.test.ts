import { beforeAll, describe, expect, it } from "vitest";
import { loadCityRoofFaces } from "#city-maps";
import { facadeDetailedFragmentShader, facadeFragmentShader, finishInk } from "../../../shared/three/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { hasPart, partFront, Stucco, stuccoOf } from "../layout/surveyed-fronts.ts";
import { drawBuildings, shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";

// The pilot in Ackerstrasse: nine houses with their stucco, two that lost it, one of brick.
const STREET = [1860, 1820, 1819, 1630, 1853, 1864, 1283, 1893, 1875, 1368, 1369, 1370];
let map: CityMap, roofed: CityMap;
beforeAll(async () => {
  map = cityMap("berlin");
  roofed = withRealRoofs(map, await loadCityRoofFaces("berlin"));
});
function bare(building: MapBuilding): MapBuilding {
  const house = { ...building };
  delete house.stucco;
  delete house.grid;
  return house;
}

/** The triangles of the solid parts of a house alone, and the vertices of its walls, ten numbers each. */
function drawn(house: MapBuilding): { solids: number; walls: number[][] } {
  const flat = new BackdropSink(), facades = new FacadeSink();
  drawBuildings(flat, { facades, red: new Map() }, [house], [], (b) => b, {}, roofed);
  const floats = [...facades.result()];
  return { solids: flat.floats / 18, walls: Array.from({ length: floats.length / 10 }, (_, i) => floats.slice(i * 10, i * 10 + 10)) };
}

describe("the stucco of Berlin's old houses", () => {
  it("is what the photo shows, and only with the surveyed file", () => {
    expect(roofed.buildings.filter((b) => b.stucco !== undefined).map((b) => b.index).sort()).toEqual([...STREET].sort());
    expect(map.buildings.some((b) => b.stucco !== undefined)).toBe(false);
    expect(STREET.filter((i) => !hasPart(roofed.buildings[i]!.stucco!, Stucco.kept))).toEqual([1864, 1368]);
    // Flat hoods on the first floor, triangles on the second, round ones on the third.
    expect(roofed.buildings[1819]!.stucco).toBe(stuccoOf(Stucco.kept | Stucco.cornice | Stucco.bands, "flat", "triangle", "round"));
    for (const i of STREET) expect(mapLandmark(map, map.buildings[i]!), String(i)).toBeFalsy();
  });

  it("travels beside the colour of the wall, so the curtains and lit windows of the house stay its own", () => {
    for (const i of STREET) {
      const house = roofed.buildings[i]!, shell = shellOf(house, house, "berlin"), before = shellOf(bare(house), bare(house), "berlin"), { walls } = drawn(house);
      expect(shell.seed, String(i)).toBe(before.seed);
      expect(walls.length).toBeGreaterThan(0);
      for (const v of walls) expect(Math.floor(v[3]! / 2), String(i)).toBe(finishInk(0, house.stucco) / 2);
      for (const v of drawn(bare(house)).walls) expect(v[3]).toBeLessThan(2);
    }
    expect(new Set(STREET.map((i) => shellOf(roofed.buildings[i]!, roofed.buildings[i]!, "berlin").seed)).size).toBeGreaterThan(8);
  });

  it("draws no balcony that no photo has shown, and a cornice only where it is heavy", () => {
    const all = STREET.map((i) => roofed.buildings[i]!), sum = (list: readonly MapBuilding[]): number => list.reduce((n, b) => n + drawn(b).solids, 0);
    expect(sum(all)).toBeLessThan(sum(all.map(bare)) / 2);
    const house = roofed.buildings[1368]!;
    expect(drawn({ ...house, stucco: house.stucco! | Stucco.cornice }).solids).toBeGreaterThan(drawn(house).solids);
  });

  it("is on every part of a house from the street up, on no dome", () => {
    const stucco = stuccoOf(Stucco.kept, "flat");
    expect(partFront({ stucco }, { base: 0, roof: "flat" })).toEqual({ stucco, grid: undefined });
    expect(partFront({ stucco }, { base: 0, roof: "dome" })).toBeUndefined();
    expect(partFront({ stucco }, { base: 4, roof: "flat" })).toBeUndefined();
    // Taken off, with nothing else to tell, is a look too.
    expect(partFront({ stucco: 0 }, { base: 0, roof: "flat" })?.stucco).toBe(0);
  });

  it("is in the shader of the Detailed look, and only in that one", () => {
    expect(facadeDetailedFragmentShader).toContain("oldFront=true");
    expect(facadeFragmentShader).not.toContain("oldFront");
  });
});
