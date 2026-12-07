// Imperial Rome (AD 320) visual palette and street furniture: warm Roman brick (opus latericium),
// golden-ochre lime plaster, Tiburtine travertine, Carrara/Proconnesian marble, peperino tuff,
// low-pitched terracotta tegulae roofs, basalt selce paving, stone-pine/cypress foliage, and bronze fire braziers.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { MapBuilding } from "./city-map-data.ts";
import type { Point3 } from "./street-path-types.ts";

export const ROME_TRAVERTINE = ["#dfd5c0", "#d6cab2", "#e8e0cf", "#cfc2a8"] as const;
export const ROME_MARBLE = ["#f0eae0", "#e6dfd2", "#dcd4c4"] as const;
export const ROME_BRICK = ["#c47b59", "#b86c4b", "#d18f68", "#c8845e", "#b2694a", "#cf9972"] as const;
export const ROME_PLASTER = ["#dfcaa8", "#d6ba90", "#e2cfaf", "#cba87d", "#d4b48c", "#dfc59e"] as const;
export const ROME_TUFF = ["#8e8373", "#7d7365", "#9c907e"] as const;
export const ROME_TERRACOTTA = ["#b45d3f", "#a65236", "#9a4b32", "#c26a4a", "#8f4630"] as const;
export const ROME_TERRACOTTA_FLAT = ["#9c543a", "#8e4b34", "#a85c40"] as const;
export const ROME_PINE = ["#3d5b32", "#476539", "#34502b", "#506e40"] as const;
export const ROME_CYPRESS = ["#253f29", "#2e4931", "#1e3622"] as const;
export const ROME_WATER = "#5a6b54";
export const ROME_WATER_DEEP = "#344030";
export const ROME_SELCE = "#585450";
export const ROME_TORCH_GLOW = "#f6ab48";

const pick = <T>(items: readonly T[], seed: number): T => items[(seed >>> 0) % items.length]!;

/** Wall hex colour for a non-landmark Roman map building from its use and footprint. */
export function romeWallHex(building: MapBuilding, seed: number): string {
  const { use } = building;
  if (use === "church") return pick(ROME_MARBLE, seed);
  if (use === "civic") return pick(ROME_TRAVERTINE, seed);
  if (use === "works") return pick(ROME_BRICK, seed);
  if (use === "ruin") return pick(ROME_TUFF, seed);
  // Courtyard domus wear pale ochre plaster & travertine; multi-storey Subura insulae mix Roman brick and warm stucco.
  if (building.rings.length > 1) return seed % 3 === 0 ? pick(ROME_TRAVERTINE, seed >>> 2) : pick(ROME_PLASTER, seed >>> 2);
  if (use === "shop") return seed % 2 === 0 ? pick(ROME_BRICK, seed >>> 2) : pick(ROME_PLASTER, seed >>> 2);
  return seed % 5 < 3 ? pick(ROME_BRICK, seed >>> 3) : pick(ROME_PLASTER, seed >>> 3);
}

/** Roof hex colour for a non-landmark Roman map building. */
export function romeRoofHex(building: MapBuilding, seed: number, pitched: boolean): string {
  if (building.use === "church") return pick(ROME_TERRACOTTA, seed >>> 4);
  return pitched ? pick(ROME_TERRACOTTA, seed >>> 5) : pick(ROME_TERRACOTTA_FLAT, seed >>> 5);
}

/** Wall, roof and trim colours for placed Roman map buildings (places.ts). */
export function romePlaceColors(building: MapBuilding, seed: number): { wall: string; roof: string; trim: string } {
  return {
    wall: romeWallHex(building, seed),
    roof: romeRoofHex(building, seed, true),
    trim: ROME_TRAVERTINE[0],
  };
}

/** Roman bronze tripod fire-brazier street torch (illuminated after dusk). */
export function romeStreetTorch(m: CitySolids, [x, y, z]: Point3, scale: number): void {
  const s = scale * 0.92;
  // Travertine curb plinth, bronze fluted shaft and fire-bowl with glowing embers.
  m.box(x, y, z, 0.28 * s, 0.22 * s, 0.28 * s, "#cfc2a8");
  m.box(x, y + 0.22 * s, z, 0.1 * s, 1.85 * s, 0.1 * s, "#5a4938");
  m.box(x, y + 2.02 * s, z, 0.34 * s, 0.1 * s, 0.34 * s, "#6e5840");
  m.box(x, y + 2.12 * s, z, 0.38 * s, 0.16 * s, 0.38 * s, "#4d3e30");
  m.box(x, y + 2.26 * s, z, 0.28 * s, 0.24 * s, 0.28 * s, illuminated(ROME_TORCH_GLOW));
}
