import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { cityById } from "../layout/city-registry.ts";
import { splatCityStreetLight } from "./city-street-light.ts";

describe("tokyo-light (splatCityStreetLight)", () => {
  const map = cityMap("tokyo");
  const config = cityById("tokyo").definition.night.streetLight!;

  it("splats street light in Ginza while keeping Kokyo moats and elevated rail ballast dark", () => {
    const hits: { x: number; z: number; channel: number }[] = [];
    const gen = splatCityStreetLight(map, config, (x, z, _r, _p, channel) => hits.push({ x, z, channel }));
    while (!gen.next().done);

    expect(hits.length).toBeGreaterThan(200);
    // Ginza Chuo-dori gets both lamp (0) and neon (1) spill.
    const nearGinza = hits.filter((h) => Math.hypot(h.x - -78, h.z - 448) < 25);
    expect(nearGinza.some((h) => h.channel === 0)).toBe(true);
    expect(nearGinza.some((h) => h.channel === 1)).toBe(true);

    // Kokyo palace/moats remain dark.
    const inKokyo = hits.filter((h) => h.x < -300 && h.z > -150 && h.z < 150);
    expect(inKokyo.length).toBe(0);

    // Elevated Yurakucho rail ballast (x ~ -185, z ~ 340) receives zero splats.
    const onYurakuchoTracks = hits.filter((h) => Math.hypot(h.x - -185, h.z - 340) < 3.0);
    expect(onYurakuchoTracks.length).toBe(0);
  });
});
