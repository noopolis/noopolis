// City-agnostic registry connecting the shared ancient paintings kit to per-city painting datasets.
// Currently populated for Pompeii; Rome, Athens, and later cities register their own data here without changing controls.
import type { CityMap } from "./city-map-data.ts";
import type { CityPaintingsData, PaintingQuad } from "./ancient-paintings-types.ts";
import { POMPEII_PAINTINGS_DATA } from "./pompeii-paintings-rooms.ts";
import { resolvePompeiiPaintings, resolvePompeiiPaintingTier, type PlacedCityPaintings } from "./pompeii-paintings-placements.ts";
import { ROME_PAINTINGS_DATA } from "./rome-paintings-data.ts";
import { resolveRomePaintings, resolveRomePaintingTier } from "./rome-paintings-placements.ts";

const CITY_PAINTINGS: Readonly<Record<string, CityPaintingsData>> = {
  pompeii: POMPEII_PAINTINGS_DATA,
  rome: ROME_PAINTINGS_DATA,
};

/** Returns a city's registered painting dataset, or undefined when the city uses no ancient paintings. */
export function cityPaintingsData(cityId: string): CityPaintingsData | undefined {
  return CITY_PAINTINGS[cityId];
}

/** True when a city registers its own ancient paintings and inscriptions kit (replaces generic street signs). */
export function hasCityPaintings(cityId: string): boolean {
  return cityId in CITY_PAINTINGS;
}

/** Resolves all placed wall/floor paintings and inscriptions for `map`, or null if the city has none. */
export function resolveCityPaintings(map: CityMap): PlacedCityPaintings | null {
  if (map.city === "pompeii") return resolvePompeiiPaintings(map);
  if (map.city === "rome") return resolveRomePaintings(map);
  return null;
}

/** Resolves only one painting LOD tier ("street" or "room") on demand for lazy tile streaming. */
export function resolveCityPaintingTier(map: CityMap, tier: "street" | "room"): readonly PaintingQuad[] {
  if (map.city === "pompeii") return resolvePompeiiPaintingTier(map, tier);
  if (map.city === "rome") return resolveRomePaintingTier(map, tier);
  return [];
}
