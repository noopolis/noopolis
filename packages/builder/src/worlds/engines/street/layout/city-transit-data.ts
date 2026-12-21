// Cached decoded transit lines for a real city, read from its baked transit.json alongside map.json.
import { cityMapFiles } from "#city-maps";
import { decodeCityTransit, type CityTransit, type CityTransitFile } from "./city-transit-format.ts";

const cache = new Map<string, { file: CityTransitFile; decoded: CityTransit }>();

/** Decoded real transit lines for `id`, or undefined when the city has no baked transit.json yet. */
export function cityTransit(id: string): CityTransit | undefined {
  const file = cityMapFiles(id)?.transit;
  if (!Array.isArray(file?.lines)) return undefined;
  let known = cache.get(id);
  if (known?.file !== file) cache.set(id, (known = { file, decoded: decodeCityTransit(file) }));
  return known.decoded;
}
