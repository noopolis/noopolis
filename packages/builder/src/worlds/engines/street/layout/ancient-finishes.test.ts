import { describe, expect, it } from "vitest";
import { ancientFinishId, ancientPaint, citySolids, illuminated, outlook, type Point } from "../../../shared/layout/index.ts";
import { asMesh, finishInk } from "../../../shared/three/index.ts";
import { FacadeSink } from "../three/city-backdrop-sink.ts";
import { buildingFinishes, buildingPaint, ancientFinishes } from "./ancient-finishes.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

describe("building finishes", () => {
  it("looks up all 25 surveyed profiles by address and keeps material roles distinct", () => {
    const records = new Set(ancientFinishes("pompeii")?.buildings?.values());
    expect(records.size).toBe(25);
    for (const record of records) {
      expect(buildingFinishes("pompeii", record.address)).toBe(record);
      for (const part of ["wall", "facing", "floor", "roof"] as const) expect(record.parts?.[part]?.finish).toBeTruthy();
    }
    expect(buildingPaint("pompeii", "VI.8.3", "wall")?.finish).toBe("greyTuff");
    expect(buildingPaint("pompeii", "VII.8.1a", "floor")?.finish).toBe("sectile");
    expect(buildingPaint("pompeii", "VII.9.1", "wall")?.finish).toBe("reticulatum");
    expect(buildingPaint("pompeii", "VII.9.1", "facing", "#eeeeee")).toEqual(ancientPaint("whiteMarble", "#eeeeee"));
    expect(buildingPaint("pompeii", "VII.12.18", "floor")?.finish).toBe("cocciopesto");
    expect(buildingPaint("pompeii", "Casa del lupanare", "wall")).toBeUndefined();
  });

  it("uses the mapped building to choose the surface before shading its pigment", () => {
    const m = citySolids();
    for (const name of ["Forum Baths", "Temple of Apollo", "Building of Eumachia", "Basilica of Pompeii"]) {
      m.finishes = buildingFinishes("pompeii", name)?.palette;
      m.ground(0, 0, 1, 1, 0, C.travertine);
      m.ground(0, 0, 1, 1, 0, C.marbleShade);
    }
    expect(m.faces.map(f => f.paint.finish)).toEqual([
      "limestone", "whiteMarble", "greyTuff", "plaster", "limestone", "whiteMarble", "plaster", "marbledStucco",
    ]);
    for (const city of ["amsterdam", "rome", "athens"]) expect(buildingFinishes(city, "Temple of Apollo")).toBeUndefined();
  });

  it("distinguishes every face override from plain paint, lamps and windows in both vertex layouts", () => {
    const m = citySolids(), sink = new FacadeSink(128);
    m.finishes = buildingFinishes("pompeii")?.palette;
    const points: Point[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
    const tags = Object.keys(ancientFinishId) as (keyof typeof ancientFinishId)[];
    for (const name of tags) {
      m.face(points, ancientPaint(name, C.marble), 1, [.5, .9, 1]);
      sink.vertex(0, 0, 0, [230 / 255, 0, 0], .5, 0, 0, 0, 0, name);
    }
    m.face(points, illuminated(C.marble));
    m.face(points, outlook(C.marble));
    m.finishes = undefined;
    m.face(points, C.marble);
    expect(m.faces.slice(0, tags.length).map(f => f.paint.finish)).toEqual(tags);
    const v = asMesh(m).vertices, walls = sink.result();
    const red = tags.map((tag, i) => {
      const expected = finishInk(115 / 255, tag);
      expect(v[i * 18 + 3]).toBeCloseTo(expected);
      expect(walls[i * 10 + 3]).toBeCloseTo(expected);
      expect(v[i * 18 + 15]).toBeCloseTo(expected + 115 / 255);
      expect(expected).toBeGreaterThan(16);
      return expected;
    });
    expect(new Set(red).size).toBe(tags.length);
    expect(v.at(-49)).toBeLessThan(0);
    expect(v.at(-32)).toBeLessThan(0);
    expect(v.at(-15)).toBeCloseTo(230 / 255);
  });
});
