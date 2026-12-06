import { describe, expect, it } from "vitest";
import { facadeFloats, FacadeStyle, unpackFacade } from "../../../shared/three/facade-shader.ts";
import type { CityBuildingProfile } from "../layout/city-streetscape.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";
import {
  drawChochinQuad,
  drawNeonSigns,
  drawTokyoKanban,
  drawTokyoRooftopBillboard,
  drawTokyoShopfront,
  SIGN_CODE,
} from "./city-backdrop-neon.ts";

const zakkyoProfile: CityBuildingProfile = {
  district: "ginza",
  kind: "pencil-zakkyo",
  area: 22,
  shortSide: 3.8,
  longSide: 5.8,
  narrow: true,
  pitchedRoof: false,
  commercialZone: true,
};

describe("city-backdrop-neon", () => {
  it("packs SIGN_CODE as blank + red emissive without custom shader changes", () => {
    const unpacked = unpackFacade(SIGN_CODE);
    expect(unpacked.style).toBe(FacadeStyle.blank);
    expect(unpacked.red).toBe(true);
  });

  it("draws shopfronts, stacked tate-kanban and rooftop billboards with valid SIGN_CODE quads", () => {
    const flats = new BackdropSink(1 << 10);
    const facades = new FacadeSink(1 << 10);
    drawTokyoShopfront(flats, facades, [0, 0], [5, 0], 0, 7.5, zakkyoProfile, 11, true);
    drawTokyoKanban(flats, facades, [0, 0], [5, 0], 0, 7.5, zakkyoProfile, 11, true);
    drawTokyoRooftopBillboard(flats, facades, [0, 0], [5, 0], 7.5, 11, true);

    const flatArr = flats.result();
    const facArr = facades.result();
    expect(flatArr.length).toBeGreaterThan(0);
    expect(flatArr.length % 18).toBe(0);
    expect(facArr.length).toBeGreaterThan(10 * facadeFloats);
    expect(facArr.length % (3 * facadeFloats)).toBe(0);
    for (let i = 0; i < facArr.length; i += facadeFloats) {
      expect(facArr[i + 9]).toBe(SIGN_CODE);
    }
  });

  it("draws crossed chochin lanterns and simple fallback neon fascias deterministically", () => {
    const facades = new FacadeSink(1 << 8);
    drawChochinQuad(facades, 1, 2, 1, 0, 0, 1, 1.2, 1.5, 0.1, [1, 0.6, 0.2]);
    drawNeonSigns(facades, [0, 0], [4, 0], 0, 5, 7);
    const arr = facades.result();
    // 12 verts for crossed chochin + 6 verts for single neon fascia = 18 verts.
    expect(arr.length / facadeFloats).toBe(18);
  });
});
