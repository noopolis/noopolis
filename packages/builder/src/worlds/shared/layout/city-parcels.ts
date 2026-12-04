import { civicStyles } from "@noopolis/model";
import type { CityPlace } from "./city-layout-types.ts";
import { VENUE_EXTERIOR_STYLES } from "./city-venues.ts";
import type { Point3 } from "./street-turns.ts";

export function parcelSeed(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

export const canalHouseDepth = (id: string) => 4.8 + (parcelSeed(id) % 4) * .2;

export function civicWidth(place: CityPlace): number {
  if (place.kind === "park") return 6.8;
  return civicStyles[place.use]?.width ??
    VENUE_EXTERIOR_STYLES[place.use as keyof typeof VENUE_EXTERIOR_STYLES]?.width ??
    (place.kind === "school" ? 6.15 : place.use === "depot" ? 6.3 : 5.3);
}

export function placeParcel(place: CityPlace, canalFront = false): void {
  const { x, z, side, lotWidth } = place;
  const seed = parcelSeed(place.id);
  const front = -side;
  const house = place.kind === "house";
  const park = place.kind === "park";
  const townhouse = seed % 6 < 2;
  const bedrooms = "bedrooms" in place.plan ? place.plan.bedrooms : 0;
  const width = house ? lotWidth ?? (townhouse ? 2.65 : 2.75 + Math.min(bedrooms, 5) * .18) : civicWidth(place);
  const depth = house ? lotWidth ? canalHouseDepth(place.id) : townhouse ? 3.89 : 2.94 + (seed % 3) * .22
    : park ? 4.7 : place.kind === "school" ? 3.59 : 3.92;
  const base = house ? lotWidth ? .55 : .51 : park ? .34 : .52;
  const occupiedHeight = house ? lotWidth ? 3.8 + (seed % 4) / 6
    : 1.59 + Math.min(2, Math.floor(bedrooms / 3)) * .64 + (townhouse ? 1.06 : 0)
    : park ? 1.7 : 1.78 + (Math.max(1, place.plan.floors.length) - 1) * 1.43;
  // The canal skyline includes a roof storey and a taller public landmark.
  const height = canalFront && !house && !park
    ? Math.max(occupiedHeight+1.4, place.use === "temple" || place.use === "city-hall" ? 7.8 : 4.65)
    : occupiedHeight;
  const entrance: Point3 = [
    x + (house ? width * .2 : 0), base + (house || park ? 0 : .01),
    z + front * (depth / 2 + (house ? .018 : park ? 0 : .063)),
  ];
  place.shell = { width, depth, base, height, first: 0, end: 0 };
  place.entrance = entrance;
}
