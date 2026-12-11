// The roof style a real city's map building wears when its city.json declares `roofs` rules: its mapped shape, else
// the style of its era, its typology or its use. The backdrop (three/city-backdrop-roofs.ts) and the buildings drawn
// as places (city-map-places.ts) both read it, so a building looks the same from afar and close up.
import type { RoofStyle } from "@noopolis/model";
import type { MapBuilding } from "./city-map-data.ts";
import { typologyOf } from "./city-map-homes.ts";
import type { City } from "./city-registry.ts";

const POINTED = new Set(["pyramidal", "dome", "round"]);
const GABLED = new Set(["gabled", "gambrel", "skillion"]);

export const zincRise = (height: number) => Math.min(.32, height * .083);

export function mansardProfile(height: number) {
  const rise = Math.min(1.4, Math.max(.75, height * .24));
  return { rise, inset: Math.min(.95, Math.max(.55, rise * .65)) };
}

/** The roof style of `building` (a part of `outline`, or the outline itself) under `city`'s roof rules. */
export function cityRoofStyle(city: City, building: MapBuilding, outline: MapBuilding): RoofStyle | "spire" {
  const { roof } = building;
  if (roof !== "unknown") {
    if (roof === "flat") return "flat";
    if (POINTED.has(roof)) return "spire";
    if (roof === "mansard") return "berliner-dach";
    if (roof === "hipped") return "hipped";
    if (GABLED.has(roof)) return building.rings.length === 1 ? "gabled" : "hipped";
  }
  const rules = city.definition.roofs;
  if (!rules) return "flat";
  const year = outline.year >= 1200 ? outline.year : 0;
  if (rules.historicBefore !== undefined && rules.historicRoof && year > 0 && year < rules.historicBefore && building.use !== "church") {
    return rules.historicRoof;
  }
  if (rules.typologyUses?.includes(building.use)) {
    const typo = typologyOf(city, outline);
    if (typo?.roof) return typo.roof;
  }
  return rules.byUse?.[building.use] ?? "flat";
}
