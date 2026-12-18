import { CITY_UNIT } from "@noopolis/model";
import type { MapBox, MapHorizon } from "../layout/city-map-data.ts";

// Enough room to explore a small city at the same scale as a 3.6 by 3 km centre.
// The survey can extend much farther. Its edge must never be the zoom or pan stop.
export function cityRange([l, r, n, f]: MapBox): MapBox | undefined {
  const dx = Math.max(0, (3600 / CITY_UNIT - (r - l)) / 2);
  const dz = Math.max(0, (3000 / CITY_UNIT - (f - n)) / 2);
  return dx || dz ? [l - dx, r + dx, n - dz, f + dz] : undefined;
}

// A map with no regional survey continues its ground plane. Do not extrapolate streets or buildings.
export function plainHorizon([l, r, n, f]: MapBox): MapHorizon {
  const size = 33;
  return {
    bounds: [l - 500, r + 500, n - 500, f + 500], cols: size, rows: size,
    heights: new Float32Array(size * size), biomes: new Uint8Array(size * size),
  };
}
