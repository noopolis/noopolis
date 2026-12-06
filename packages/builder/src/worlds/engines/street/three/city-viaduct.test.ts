import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { facadeFloats } from "../../../shared/three/facade-shader.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";
import { DetailIndex, TILE } from "./city-detail-index.ts";
import { SIGN_CODE } from "./city-backdrop-neon.ts";
import { RAIL_VIADUCT_DECK_HALF } from "./city-rail-viaduct.ts";
import { drawTokyoViaducts, TOKYO_VIADUCT_WALL_OFF } from "./city-viaduct.ts";

describe("tokyo-viaduct", () => {
  const map = cityMap("tokyo");
  const index = new DetailIndex(map);
  const [left, , near] = map.bounds;

  const buildAt = (x: number, z: number) => {
    const col = Math.floor((x - left) / TILE);
    const row = Math.floor((z - near) / TILE);
    const flats = new BackdropSink(1 << 14);
    const facades = new FacadeSink(1 << 12);
    drawTokyoViaducts(flats, facades, index, index.items(col, row).rails);
    return { flats: flats.result(), facades: facades.result() };
  };

  it("draws brick viaduct walls and glowing gado-shita shop bays in Yurakucho and Kanda", () => {
    const yurakucho = buildAt(-205, 340);
    expect(yurakucho.flats.length / 6).toBeGreaterThan(200);
    expect(yurakucho.facades.length / facadeFloats).toBeGreaterThan(100);
    for (let i = 0; i < yurakucho.facades.length; i += facadeFloats) {
      expect(yurakucho.facades[i + 9]).toBe(SIGN_CODE);
    }

    const kanda = buildAt(111, -400);
    expect(kanda.flats.length / 6).toBeGreaterThan(100);
    expect(kanda.facades.length / facadeFloats).toBeGreaterThan(50);
  });

  it("draws nothing outside declared viaductShop corridors", () => {
    const palace = buildAt(-400, 0);
    expect(palace.flats.length).toBe(0);
    expect(palace.facades.length).toBe(0);
  });

  it("aligns gado-shita viaduct walls with the elevated viaduct deck edge and skips ground tracks at Ochanomizu", () => {
    expect(Math.abs(TOKYO_VIADUCT_WALL_OFF - RAIL_VIADUCT_DECK_HALF)).toBeLessThanOrEqual(0.05);
    const ochanomizu = buildAt(-79, -848);
    expect(ochanomizu.flats.length).toBe(0);
    expect(ochanomizu.facades.length).toBe(0);
  });
});
