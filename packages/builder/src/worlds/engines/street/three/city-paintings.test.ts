import { describe, expect, it } from "vitest";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { POMPEII_INSCRIPTIONS } from "../layout/pompeii-paintings-inscriptions.ts";
import { paintingFloats } from "../../../shared/three/index.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { ancientPaintingLevels, ancientPaintingSpec } from "./city-paintings.ts";

const pompeiiMap = cityMap("pompeii");

describe("city-paintings streamed tile levels", () => {
  it("builds separate street (48u, from=6) and near-room (16u, from=36) levels for Pompeii", () => {
    const spec = ancientPaintingSpec(pompeiiMap);
    expect(spec).toBeDefined();
    expect(spec!.inscriptions).toHaveLength(POMPEII_INSCRIPTIONS.length);
    // Inscription atlas indices must align 1-to-1 with POMPEII_INSCRIPTIONS slot indices.
    expect(spec!.inscriptions[9]!.text).toBe(POMPEII_INSCRIPTIONS[9]!.text);

    const index = new BackdropIndex(pompeiiMap, new Set());
    const levels = ancientPaintingLevels(pompeiiMap, index);
    expect(levels).toHaveLength(2);
    const [street, room] = levels;
    expect(street!.size).toBe(48);
    expect(street!.from).toBe(6);
    expect(room!.size).toBe(16);
    expect(room!.from).toBe(36);

    let streetNonEmpty = 0, roomNonEmpty = 0, streetFloats = 0, roomFloats = 0;
    const sCols = Math.ceil(index.width / street!.size), sRows = Math.ceil(index.depth / street!.size);
    for (let c = 0; c < sCols; c++) {
      for (let r = 0; r < sRows; r++) {
        if (!street!.box(c, r)) continue;
        streetNonEmpty++;
        const tile = street!.build(c, r);
        expect(tile.flats.length).toBe(0);
        streetFloats += (tile.paintings?.length ?? 0) + (tile.decals?.length ?? 0);
      }
    }
    const rCols = Math.ceil(index.width / room!.size), rRows = Math.ceil(index.depth / room!.size);
    for (let c = 0; c < rCols; c++) {
      for (let r = 0; r < rRows; r++) {
        if (!room!.box(c, r)) continue;
        roomNonEmpty++;
        const tile = room!.build(c, r);
        expect(tile.flats.length).toBe(0);
        roomFloats += (tile.paintings?.length ?? 0) + (tile.decals?.length ?? 0);
      }
    }
    expect(streetNonEmpty).toBeGreaterThan(0);
    expect(roomNonEmpty).toBeGreaterThan(0);
    expect(streetFloats % (paintingFloats * 3)).toBe(0);
    expect(roomFloats % (paintingFloats * 3)).toBe(0);
  });

  it("builds street inscriptions and room mosaic tiers for Rome Campus Martius while keeping Amsterdam as a zero-painting control", () => {
    const romeMap = cityMap("rome");
    const romeSpec = ancientPaintingSpec(romeMap);
    expect(romeSpec).toBeDefined();
    expect(romeSpec!.inscriptions.length).toBeGreaterThanOrEqual(10);
    expect(romeSpec!.credits?.filter((c) => /CC BY-SA/.test(c.licence)).length).toBe(5);
    const romeIndex = new BackdropIndex(romeMap, new Set());
    expect(ancientPaintingLevels(romeMap, romeIndex)).toHaveLength(2);

    const index = new BackdropIndex(pompeiiMap, new Set());
    const controlMap = { ...pompeiiMap, city: "amsterdam" } as CityMap;
    expect(ancientPaintingSpec(controlMap)).toBeUndefined();
    expect(ancientPaintingLevels(controlMap, index)).toEqual([]);
  });
});
