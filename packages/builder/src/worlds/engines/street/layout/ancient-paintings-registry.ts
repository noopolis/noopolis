// Access to the selected city's paintings, shared by map and renderer.
import { cityPaintingKit } from "#ancient-paintings";
import type { CityMap } from "./city-map-data.ts";
import type { CityPaintingsData, PaintingQuad, PlacedCityPaintings } from "./ancient-paintings-types.ts";

/** A city with its own paintings and inscriptions uses them in place of generic street signs. */
export function hasCityPaintings(cityId: string): boolean {
  return cityId === "rome" || cityId === "pompeii";
}

export function cityPaintingsData(cityId: string): CityPaintingsData | undefined {
  return cityPaintingKit(cityId)?.data;
}

export function resolveCityPaintings(map: CityMap): PlacedCityPaintings | null {
  return cityPaintingKit(map.city)?.resolve(map) ?? null;
}

/** Resolve one painting tier when the camera needs it. */
export function resolveCityPaintingTier(map: CityMap, tier: "street" | "room"): readonly PaintingQuad[] {
  return cityPaintingKit(map.city)?.tier(map, tier) ?? [];
}
