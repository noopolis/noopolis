// Where a real map's canals lie under its streets: a city whose configuration gives `canals.quayDropM` (city.json) has
// its water that many metres under the ground, between brick quay walls, as Amsterdam's grachten lie some two metres
// under their quays. A city without it keeps its water flush with the ground (WATER_Y).
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y, WATER_Y } from "./city-map-levels.ts";
import { findCityById } from "./city-registry.ts";

const drops = new Map<string, number>();

/** How far, in units, the city's canal water lies under its ground; 0 where it lies flush. */
export function canalDrop(city: string | undefined): number {
  if (!city) return 0;
  let drop = drops.get(city);
  if (drop === undefined) drops.set(city, (drop = (findCityById(city)?.definition.canals?.quayDropM ?? 0) / CITY_UNIT));
  return drop;
}

/** The height the city's canal water lies at. */
export const waterLevel = (city: string | undefined): number => {
  const drop = canalDrop(city);
  return drop > 0 ? GROUND_Y - drop : WATER_Y;
};

// How far a houseboat's hull stands out of sunken water; its cabin rises from the hull's deck.
export const HULL = 0.9 / CITY_UNIT;

/** The floor and roof a houseboat rises between on the city's water: the hull's foot and the cabin's roof. */
export function houseboatPrism(b: { readonly top: number; readonly base: number }, city: string | undefined): [floor: number, top: number] {
  const level = waterLevel(city);
  return [level, level + Math.min(1.3, Math.max(0.7, b.top - b.base))];
}

/** Where a houseboat's cabin walls start: on its hull's deck over sunken water, at the water where it lies flush. */
export const cabinFloor = (city: string | undefined): number => waterLevel(city) + (canalDrop(city) > 0 ? HULL : 0);
