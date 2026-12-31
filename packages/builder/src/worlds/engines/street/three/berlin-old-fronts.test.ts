import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { loadCityRoofFaces } from "#city-maps";
import { facadeDetailedFragmentShader, facadeFragmentShader, finishInk } from "../../../shared/three/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { Front, frontOf, hasPart, oldGrid, partFront, Stucco, stuccoOf } from "../layout/surveyed-fronts.ts";
import { frontKind } from "./city-backdrop-altbau.ts";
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
    for (const i of STREET) expect(roofed.buildings[i]!.stucco, String(i)).toBeDefined();
    expect(map.buildings.some((b) => b.stucco !== undefined)).toBe(false);
    expect(STREET.filter((i) => !hasPart(roofed.buildings[i]!.stucco!, Stucco.kept))).toEqual([1864, 1368]);
    // Flat hoods on the first floor, triangles on the second, round ones on the third.
    expect(roofed.buildings[1819]!.stucco).toBe(stuccoOf(Stucco.kept | Stucco.cornice | Stucco.bands, "flat", "triangle", "round"));
    for (const i of STREET) expect(mapLandmark(map, map.buildings[i]!), String(i)).toBeFalsy();
  });

  it("is known for every old house, as often as the photos show it, and on no landmark", () => {
    const old = roofed.buildings.filter((b) => b.stucco !== undefined && b.stucco !== Stucco.ashlar), kept = old.filter((b) => hasPart(b.stucco!, Stucco.kept));
    expect(old.length).toBeGreaterThan(2000);
    // Of the old houses with a photo, 99 of 165 have their stucco.
    expect(kept.length / old.length).toBeGreaterThan(0.55);
    expect(kept.length / old.length).toBeLessThan(0.65);
    for (const b of old) {
      expect(mapLandmark(map, map.buildings[b.index]!), String(b.index)).toBeFalsy();
      expect(b.outline || b.hidden, String(b.index)).toBeFalsy();
      const { grid, floor } = shellOf(b, b, "berlin");
      // Its storeys are as high as a storey, and end under the eave.
      if (!roofed.buildings[b.index]!.grid && grid && !b.arch) expect(grid.ground + grid.storey + floor, String(b.index)).toBeLessThan(b.top + 1);
    }
    // The first house of brick stands over a white ground floor.
    expect(old.filter((b) => hasPart(b.stucco!, Stucco.base)).map((b) => b.index)).toEqual([1283]);
  });

  it("has shops all along its ground floor only where a photo shows them, or where the map knows a shop but not its place", () => {
    const old = roofed.buildings.filter((b) => b.stucco !== undefined), long = (b: MapBuilding): boolean => hasPart(b.stucco!, Stucco.shops);
    // The photos show shops at 52 old houses, and the map knows some of these.
    expect(old.filter((b) => long(b) && b.use !== "shop").length).toBeLessThanOrEqual(52);
    // The other shops of the map stand at their own place on the front (shops.json).
    const { fronts } = JSON.parse(readFileSync(new URL("../../../../../../registry/cities/berlin/shops.json", import.meta.url), "utf8")) as { fronts: number[] };
    const places = Array.from({ length: fronts.length / 5 }, (_, i) => [(fronts[i * 5 + 1]! + fronts[i * 5 + 3]!) / 20, (fronts[i * 5 + 2]! + fronts[i * 5 + 4]!) / 20] as const);
    const placed = (b: MapBuilding): boolean => b.rings[0]!.some(([ax, az], i, ring) => {
      const [bx, bz] = ring[(i + 1) % ring.length]!, long2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
      return places.some(([x, z]) => {
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long2));
        return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < 0.2;
      });
    });
    const shops = old.filter((b) => b.use === "shop");
    expect(shops.length).toBeGreaterThan(100);
    expect(shops.filter((b) => !long(b) && !placed(b)).length).toBeLessThan(shops.length * 0.05);
  });

  it("puts no balcony on an old front that no photo has shown", () => {
    const seen = (b: MapBuilding): boolean => hasPart(b.front ?? 0, Front.balconies) || hasPart(b.front ?? 0, Front.bays) || frontOf(b.front ?? 0) === Front.slab;
    const guessed = roofed.buildings.filter((b) => frontKind("berlin", b) === "altbau" && !b.outline && !b.hidden && b.rings[0]!.length > 2 && b.front === undefined && b.stucco === undefined);
    expect(guessed.map((b) => b.index)).toEqual([]);
    const bareOnes = roofed.buildings.filter((b) => b.front === Front.none);
    expect(bareOnes.length).toBeGreaterThan(400);
    for (const b of bareOnes.slice(0, 60)) expect(drawn(b).solids, String(b.index)).toBeLessThanOrEqual(drawn({ ...b, stucco: 0 }).solids);
    expect(roofed.buildings.filter((b) => b.stucco !== undefined && seen(b)).length).toBeGreaterThan(15);
  });

  it("fits storeys of a common height under any eave", () => {
    for (const metres of [9, 12.5, 16, 19.2, 24]) {
      const grid = oldGrid(metres / 2.4)!, storeys = (metres / 2.4 - 0.9 / 2.4 - grid.ground) / grid.storey;
      expect(storeys).toBeCloseTo(Math.round(storeys));
      expect(grid.storey * 2.4).toBeGreaterThan(2.3);
      expect(grid.storey * 2.4).toBeLessThan(5.2);
    }
    expect(oldGrid(4 / 2.4)).toBeUndefined();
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
