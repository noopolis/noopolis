import { describe, expect, it } from "vitest";
import { ancientPaint, citySolids } from "../../../shared/layout/index.ts";
import { buildingFinishes, buildingPaint, ancientFinishes, withBuildingFinishes } from "./ancient-finishes.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

describe("building finishes", () => {
  it("looks up all 27 surveyed profiles by address and keeps material roles distinct", () => {
    const records = new Set(ancientFinishes("pompeii")?.buildings?.values());
    expect(records.size).toBe(27);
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

  it("replaces a brick pigment with tuff on the reticulate flank of Eumachia", () => {
    const m = citySolids();
    m.finishes = buildingFinishes("pompeii", "Building of Eumachia")?.palette;
    m.ground(0, 0, 1, 1, 0, C.brick);
    m.ground(0, 0, 1, 1, 0, C.tuff);
    expect(m.faces[0]!.paint.rgb).toEqual(m.faces[1]!.paint.rgb);
    expect(m.faces[0]!.paint.finish).toBe("reticulatum");
  });
});

it("scopes the Forum arches to their marble cladding inside the tuff temple model", () => {
  const m = citySolids();
  m.finishes = buildingFinishes("pompeii", "Temple of Jupiter")?.palette;
  const pier = () => m.ground(0, 0, 1, 1, 0, C.travertine);
  pier();
  withBuildingFinishes(m, "pompeii", "VII.8.arch-ne", pier);
  pier();
  expect(m.faces.map(f => f.paint.finish)).toEqual(["greyTuff", "whiteMarble", "greyTuff"]);
});
