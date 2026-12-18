import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { Surface } from "../../../shared/three/index.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { cityBackdrop } from "./city-backdrop.ts";

describe("cityBackdrop ancientMaterial isolation", () => {
  it("keeps separate material profiles for the three ancient cities and none for Amsterdam", () => {
    expect(cityBackdrop(cityMap("rome"), new Set()).ancientMaterial).toBe(1);
    expect(cityBackdrop(cityMap("athens"), new Set()).ancientMaterial).toBe(2);
    expect(cityBackdrop(cityMap("amsterdam"), new Set()).ancientMaterial).toBeUndefined();
    expect(cityBackdrop(cityMap("pompeii"), new Set()).ancientMaterial).toBe(3);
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
