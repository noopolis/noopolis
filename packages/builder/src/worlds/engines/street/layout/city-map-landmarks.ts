// The great buildings of a city's map drawn as themselves rather than as plain masses (docs/cities.md): its
// city.json names each landmark's builder, and its areas.geo.json the mapped name the builder is found by. A builder
// draws the exterior and, when the building is opened, lays its floors out by its own program, its great hall as the
// plan's spine (amsterdam-landmark-builders.ts).
import { landmarkBuilders } from "./city-landmark-builders.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";

export type { LandmarkPlan, MapLandmark } from "./city-landmark-types.ts";

/** The highest any landmark reaches over its mapped height: the backdrop's ceiling allows for it. */
export const LANDMARK_TOP = Math.max(0, ...Object.values(landmarkBuilders).map((landmark) => landmark.top ?? 0));

/** The highest any landmark of one city reaches over its mapped height. */
export const cityLandmarkTop = (id: string): number =>
  Math.max(0, ...[...cityLandmarks(id).values()].map((landmark) => landmark.top ?? 0));

// Each city's landmarks by the mapped name they are found by.
const byCity = new Map<string, ReadonlyMap<string, MapLandmark>>();
function cityLandmarks(id: string): ReadonlyMap<string, MapLandmark> {
  let found = byCity.get(id);
  if (found) return found;
  const city = cityById(id), named = new Map<string, MapLandmark>();
  for (const [area, builder] of Object.entries(city.definition.landmarks)) {
    const name = city.areas.find((a) => a.id === area && a.role === "landmark")?.name, landmark = landmarkBuilders[builder];
    if (!name || !landmark) throw Error(id + " names landmark " + area + " (" + builder + "), which its areas or the builders lack.");
    named.set(name, landmark);
  }
  byCity.set(id, found = named);
  return found;
}

/** The landmark a map building is, by its mapped name: an outline drawn by its parts, or a building of its own. */
export const mapLandmark = (map: CityMap, b: MapBuilding | undefined): MapLandmark | undefined =>
  b?.name && !b.hidden && b.partOf === undefined ? cityLandmarks(map.city).get(b.name) : undefined;
