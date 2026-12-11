// Generic per-city visual look lookup for non-landmark placed buildings (layout layer, no three.js).
import type { CityPaletteConfig } from "@noopolis/model";
import type { MapBuilding } from "./city-map-data.ts";
import { findCityById } from "./city-registry.ts";

export interface CityPlaceLook {
  colors: (building: MapBuilding, seed: number) => { wall: string; roof: string; trim: string };
  lowPitch?: boolean;
  pitchAreaLimit?: number;
}

const pick = (items: readonly string[], seed: number): string => items[(seed >>> 0) % items.length]!;

/** Wall hex colour derived from a city's configured palette, building use and courtyard footprint. */
export function paletteWallHex(walls: CityPaletteConfig["walls"], building: MapBuilding, seed: number): string {
  const { use } = building;
  if (use === "church") return pick(walls.marble, seed);
  if (use === "civic") return pick(walls.stone, seed);
  if (use === "works") return pick(walls.brick, seed);
  if (use === "ruin") return pick(walls.ruin, seed);
  if (building.rings.length > 1) return seed % 3 === 0 ? pick(walls.stone, seed >>> 2) : pick(walls.plaster, seed >>> 2);
  if (walls.brickShare !== undefined) return seed % 100 < walls.brickShare * 100 ? pick(walls.brick, seed >>> 7) : pick(walls.plaster, seed >>> 7);
  if (use === "shop") return seed % 2 === 0 ? pick(walls.brick, seed >>> 2) : pick(walls.plaster, seed >>> 2);
  return seed % 5 < 3 ? pick(walls.brick, seed >>> 3) : pick(walls.plaster, seed >>> 3);
}

/** Roof hex colour derived from a city's configured palette. */
export function paletteRoofHex(roofs: CityPaletteConfig["roofs"], building: MapBuilding, seed: number, pitched: boolean): string {
  if (building.use === "church") return pick(roofs.temple ?? roofs.pitched, seed >>> 4);
  return pitched ? pick(roofs.pitched, seed >>> 5) : pick(roofs.flat, seed >>> 5);
}

const lookCache = new Map<string, CityPlaceLook | null>();

/** Optional custom look for placed buildings of `city`, derived from city.json `palette`, or undefined for defaults. */
export function cityPlaceLook(city: string): CityPlaceLook | undefined {
  if (lookCache.has(city)) return lookCache.get(city) ?? undefined;
  const palette = findCityById(city)?.definition.palette;
  if (!palette) {
    lookCache.set(city, null);
    return undefined;
  }
  const built: CityPlaceLook = {
    colors: (building, seed) => ({
      wall: paletteWallHex(palette.walls, building, seed),
      roof: paletteRoofHex(palette.roofs, building, seed, true),
      trim: palette.walls.trim,
    }),
    ...(palette.roofs.lowPitch !== undefined && { lowPitch: palette.roofs.lowPitch }),
    ...(palette.roofs.pitchAreaLimit !== undefined && { pitchAreaLimit: palette.roofs.pitchAreaLimit }),
  };
  lookCache.set(city, built);
  return built;
}
