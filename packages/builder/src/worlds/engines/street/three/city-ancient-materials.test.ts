import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { drawPlaceBuilding } from "../layout/city-map-places.ts";
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { drawBuildings } from "./city-backdrop-buildings.ts";
import { SIGN_CODE } from "./city-backdrop-neon.ts";
import { BackdropSink, FacadeSink, GroundSink } from "./city-backdrop-sink.ts";
import { drawGroundWays } from "./city-ground-ways.ts";
import { groundPalette, Layer, LAYERS } from "./city-ground-layers.ts";
import { Surface, terrainGroundFloats } from "../../../shared/three/index.ts";
import { cityBackdrop } from "./city-backdrop.ts";

describe("cityBackdrop ancientMaterial isolation", () => {
  it("keeps separate material profiles for the three ancient cities and none for Amsterdam", () => {
    expect(cityBackdrop(cityMap("rome"), new Set()).ancientMaterial).toBe(1);
    expect(cityBackdrop(cityMap("athens"), new Set()).ancientMaterial).toBe(2);
    expect(cityBackdrop(cityMap("amsterdam"), new Set()).ancientMaterial).toBeUndefined();
    expect(cityBackdrop(cityMap("pompeii"), new Set()).ancientMaterial).toBe(3);
  });

  it.each(["pompeii", "rome", "athens"])("keeps modern neon off %s night-window streets", city => {
    const map = cityMap(city), facades = new FacadeSink(128);
    const shop = { index: -1, use: "shop", roof: "flat", base: 0, top: 3, year: 0, centre: [2, 3], box: [0, 4, 0, 6],
      rings: [[[0, 0], [4, 0], [4, 6], [0, 6]]] } satisfies (typeof map.buildings)[number];
    const red = new Map([[shop.index, new Set([0])]]);
    drawBuildings(new BackdropSink(128, city), { facades, red }, [shop], [], () => undefined, {}, map);
    const codes = facades.result().filter((_, i) => i % 10 === 9);
    expect(codes.length).toBeGreaterThan(0);
    expect(codes).not.toContain(Math.fround(SIGN_CODE));
  });

  it("places the Lupanar finish only at its source point, independent of the building index", () => {
    const hits = cityMap("pompeii").buildings.filter(b => buildingFinishes("pompeii", b)?.address === "VII.12.18");
    expect(hits.length).toBe(1);
    expect(buildingFinishes("pompeii", { ...hits[0]!, index: -1 })?.parts?.facing?.finish).toBe("plaster");
    expect(hits[0]!.box[0]).toBeLessThan(-63.44);
    expect(hits[0]!.box[1]).toBeGreaterThan(-63.44);
  });

  it("uses the named temple palette in the general place kit and restores the caller's finishes", () => {
    const map = cityMap("pompeii"), m = citySolids();
    const temple = map.buildings.find(b => b.name === "Temple of Fortuna Augusta")!;
    drawPlaceBuilding(m, map, temple, "fortuna");
    expect(m.faces.some(f => f.paint.finish === "whiteMarble")).toBe(true);
    expect(m.finishes).toBeUndefined();
  });

  it("cuts continuous 1.35 m tracks on road triangles and leaves the kerbed pedestrian approach untracked", () => {
    const map = cityMap("pompeii"), index = new DetailIndex(map);
    for (const kind of ["main", "street", "pedestrian"] as const) {
      const sink = new GroundSink(LAYERS, 256, map.groundNormal);
      const points = [[-108, 80], [-104, 80]] as [number, number][];
      drawGroundWays(sink, index, [{ kind, flags: 0, name: "Via Marina", layer: 0, width: 2, points }],
        () => undefined, groundPalette(map.city), map);
      const { ground, layers } = sink.result();
      const first = (layer: number): number => layers[layer]! * terrainGroundFloats;
      const road = first(kind === "main" ? Layer.main : Layer.minor);
      const code = ground[road + 6]!;
      expect(Math.floor(code)).toBe(kind === "pedestrian" ? Surface.basalt : Surface.ruttedBasalt);
      if (kind !== "pedestrian") {
        const opposite = ground[road + 2 * terrainGroundFloats + 6]!;
        expect(code + opposite).toBeCloseTo(2 * Surface.ruttedBasalt + 1);
        expect(2 * CITY_UNIT / ((code - opposite) * 16)).toBeCloseTo(1.35, 3);
      }
      const lift = (i: number): number => ground[i + 1]! - map.groundOffset(ground[i]!, ground[i + 2]!);
      expect(lift(first(Layer.sidewalk)) - lift(road)).toBeGreaterThan(.05);
      expect(lift(first(Layer.kerb))).toBeGreaterThan(lift(first(Layer.sidewalk)));
    }
  });

  it("uses basalt even on pedestrian streets, keeping pale slabs for squares", () => {
    const p = groundPalette("pompeii");
    expect([p.asphalt, p.clinker, p.service, p.pedestrian].map(l => l.surface)).toEqual(Array(4).fill(Surface.basalt));
    expect(p.cover.square.surface).toBe(Surface.ashlar);
    expect(p.raisedSidewalks).toBe(true);
    expect(p.kerb.surface).toBe(Surface.kerb);
    expect(p.sidewalk.surface).toBe(Surface.slabs);
    expect(groundPalette("rome").pedestrian.surface).toBe(Surface.ashlar);
    expect(groundPalette("athens").pedestrian.surface).toBe(Surface.gravel);
  });
});
