import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import {
  cityDistrictAt,
  cityStreetscape,
  classifyCityBuilding,
  hasStreetscapeDetail,
  isBuriedCablePoint,
  streetscapePlaceLook,
  viaductShopCorridorAt,
} from "./city-streetscape.ts";

describe("city-streetscape", () => {
  const map = cityMap("tokyo");

  it("leaves cities without streetscape config untouched", () => {
    for (const id of ["amsterdam", "florence", "paris"]) {
      expect(cityStreetscape(id)).toBeUndefined();
      expect(hasStreetscapeDetail(id)).toBe(false);
    }
    expect(cityStreetscape("tokyo")?.buildingDressing).toBe("zakkyo");
    expect(hasStreetscapeDetail("tokyo")).toBe(true);
    // Berlin dresses its fronts and pavement only: no Tokyo poles, wires or vending machines.
    expect(cityStreetscape("berlin")?.utilityPoles).toBeUndefined();
    expect(hasStreetscapeDetail("berlin")).toBe(true);
  });

  it("resolves districts from areas.geo.json without hardcoded coordinates", () => {
    expect(cityDistrictAt("tokyo", -400, 0)).toBe("kokyo");
    expect(cityDistrictAt("tokyo", -110, 40)).toBe("marunouchi");
    expect(cityDistrictAt("tokyo", -78, 448)).toBe("ginza");
    expect(cityDistrictAt("tokyo", 50, -520)).toBe("kanda");
    expect(cityDistrictAt("tokyo", 160, -100)).toBe("nihonbashi");
    expect(cityDistrictAt("tokyo", 420, -100)).toBe("ningyocho");
  });

  it("buries overhead cables in corporate/quiet districts and declared boxes, keeping backstreets overhead", () => {
    expect(isBuriedCablePoint("tokyo", -400, 0)).toBe(true);
    expect(isBuriedCablePoint("tokyo", -110, 40)).toBe(true);
    expect(isBuriedCablePoint("tokyo", -50, 400)).toBe(true);
    expect(isBuriedCablePoint("tokyo", 50, -520)).toBe(false);
    expect(isBuriedCablePoint("tokyo", 420, -100)).toBe(false);
  });

  it("resolves viaduct shop corridors from city.json lat/lon bounds", () => {
    expect(viaductShopCorridorAt("tokyo", -180, 340)).toBe("yurakucho");
    expect(viaductShopCorridorAt("tokyo", 0, -450)).toBe("kanda");
    expect(viaductShopCorridorAt("tokyo", -400, 0)).toBeNull();
  });

  it("classifies real Tokyo buildings into corporate towers, zakkyo, manshon and wooden houses deterministically", () => {
    const counts = new Map<string, number>();
    for (const b of map.buildings) {
      if (b.outline || b.hidden) continue;
      const p = classifyCityBuilding("tokyo", b);
      counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
      expect(classifyCityBuilding("tokyo", b)).toBe(p);
    }
    expect(counts.get("office-tower") ?? 0).toBeGreaterThan(200);
    expect(counts.get("pencil-zakkyo") ?? 0).toBeGreaterThan(1500);
    expect(counts.get("wooden-house") ?? 0).toBeGreaterThan(300);
    expect(counts.get("manshon") ?? 0).toBeGreaterThan(500);
  });

  it("provides ceramic/wood place looks only for cities with buildingDressing", () => {
    const sample = map.buildings.find((b) => !b.outline && !b.hidden && b.use === "house")!;
    const tokyoLook = streetscapePlaceLook("tokyo", sample, 7);
    expect(tokyoLook).not.toBeNull();
    expect(tokyoLook!.wall).toMatch(/^#[0-9a-f]{6}$/);
    expect(streetscapePlaceLook("amsterdam", sample, 7)).toBeNull();
  });
});
