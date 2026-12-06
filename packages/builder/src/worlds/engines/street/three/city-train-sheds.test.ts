import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { shedFrames, shedLamps } from "../layout/city-map-sheds.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { skippedBuilding } from "./city-backdrop-buildings.ts";
import { bakeLight, LIGHT_TEXEL } from "./city-backdrop-light.ts";
import { GLASS_ALPHA, trainShedBodies } from "./city-train-sheds.ts";

const map = cityMap("amsterdam"), frames = shedFrames(map);

describe("trainShedBodies", () => {
  const [steel, glass] = trainShedBodies(map);

  it("draws the sheds as solid steel and translucent glass, two bodies for all of them", () => {
    expect(trainShedBodies(map)).toHaveLength(2);
    expect(steel!.alpha ?? 1).toBe(1);
    expect(glass!.alpha).toBe(GLASS_ALPHA);
    expect(GLASS_ALPHA).toBeLessThan(.35);
    // Their radius reaches every face, so neither is culled while a shed is on the canvas.
    for (const body of [steel!, glass!])
      for (const face of body.mesh.faces) for (const p of face.points) expect(Math.hypot(p[0]!, p[2]!)).toBeLessThanOrEqual(body.mesh.radius! + 1e-6);
  });

  it("keeps the glass up in the vault, over every train, wire and pantograph", () => {
    const eave = Math.min(...frames.map((frame) => frame.eave));
    for (const face of glass!.mesh.faces) for (const p of face.points) expect(p[1]).toBeGreaterThanOrEqual(eave - 1e-6);
    // The glass glows at night with the lamps under it.
    expect(glass!.mesh.faces.every((face) => face.paint.emissive)).toBe(true);
  });

  it("leaves the sheds out of the backdrop, which would draw them as solid buildings", () => {
    for (const frame of frames) expect(skippedBuilding(frame.building, new Set())).toBe(true);
  });

  it("bakes the shed lamps' light onto their platforms", () => {
    const light = bakeLight(map, new Map()), [l, n] = light.frame;
    const [lamp] = shedLamps(map, frames[0]!);
    const i = Math.round((lamp!.at[0] - l) / LIGHT_TEXEL - .5), j = Math.round((lamp!.at[1] - n) / LIGHT_TEXEL - .5);
    expect(light.data[(j * light.width + i) * 4]).toBeGreaterThan(100);
  });

  it("reads the platform canopy style from city streetscape config rather than hardcoding a city id", () => {
    expect(cityStreetscape("tokyo")?.shedStyle).toBe("butterfly");
    expect(cityStreetscape("amsterdam")?.shedStyle).toBeUndefined();
    const tokyo = cityMap("tokyo");
    const butterflyBodies = trainShedBodies(tokyo);
    expect(butterflyBodies).toHaveLength(1);
    expect(butterflyBodies[0]!.alpha ?? 1).toBe(1);
  });
});
