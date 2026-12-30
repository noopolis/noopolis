// The great buildings of a city's map drawn as themselves rather than as plain masses (docs/cities.md): its
// city.json names each landmark's builder, and its areas.geo.json the mapped name the builder is found by. A builder
// draws the exterior and, when the building is opened, lays its floors out by its own program, its great hall as the
// plan's spine (amsterdam-landmark-builders.ts).
import { inFootprint } from "../../../shared/layout/index.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import type { MapLandmark, ShedFrame } from "./city-landmark-types.ts";
import { measuredCity } from "./city-data-choice.ts";
import { areasOn } from "./city-map-area.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { partsOutline } from "./city-map-parts-outline.ts";
import { cityById, type City } from "./city-registry.ts";
import { forumPoint } from "./pompeii-forum-frame.ts";
import type { Point2 } from "./street-path-types.ts";

export type { LandmarkPlan, MapLandmark } from "./city-landmark-types.ts";

/** The highest any landmark reaches over its mapped height: the backdrop's ceiling allows for it. */
export const LANDMARK_TOP = Math.max(0, ...Object.values(landmarkBuilders).map((landmark) => landmark.top ?? 0));

/** The highest any landmark of one city reaches over its mapped height. */
export const cityLandmarkTop = (id: string): number =>
  Math.max(0, ...[...cityLandmarks(id).values()].map((landmark) => landmark.top ?? 0));

// Each city's landmarks by the mapped name they are found by.
const byCity = new Map<City, ReadonlyMap<string, MapLandmark>>();
const builderOf = (id: string, builder: string): MapLandmark | undefined =>
  landmarkBuilders[builder] ?? measuredCity(id)?.landmarks[builder] as MapLandmark | undefined;
function cityLandmarks(id: string): ReadonlyMap<string, MapLandmark> {
  const city = cityById(id);
  let found = byCity.get(city);
  if (found) return found;
  const named = new Map<string, MapLandmark>();
  for (const [area, builder] of Object.entries(city.definition.landmarks)) {
    const name = city.areas.find((a) => a.id === area && a.role === "landmark")?.name, landmark = builderOf(id, builder);
    if (!name || !landmark) throw Error(id + " names landmark " + area + " (" + builder + "), which its areas or the builders lack.");
    named.set(name, landmark);
  }
  byCity.set(city, found = named);
  return found;
}

// The landmarks OpenStreetMap leaves unnamed (the NDSM wharf's Faralda crane), by map building index: the unnamed
// building their area's point stands in, when no building carries the area's name.
const unnamed = new WeakMap<CityMap, ReadonlyMap<number, MapLandmark>>();
function unnamedLandmarks(map: CityMap): ReadonlyMap<number, MapLandmark> {
  let found = unnamed.get(map);
  if (found) return found;
  // Only the areas this map holds count: a district left out of the map must not turn the ordinary block under its
  // point into one of its landmarks.
  const city = cityById(map.city), areas = areasOn(city, map), byIndex = new Map<number, MapLandmark>(), names = new Set(map.buildings.map((b) => b.name));
  for (const [area, builder] of Object.entries(city.definition.landmarks)) {
    const feature = areas.find((a) => a.id === area && a.role === "landmark"), landmark = builderOf(map.city, builder);
    if (!feature || !landmark || names.has(feature.name)) continue;
    const match = (b: MapBuilding) => !b.name && !b.hidden && b.partOf === undefined && inFootprint(feature.at, b.rings);
    const b = map.buildingsNear(...feature.at).find(match) ?? map.buildings.find(match);
    if (b) byIndex.set(b.index, landmark);
  }
  if (map.city === "pompeii") {
    const watchAt = forumPoint(-31.4, -62.9);
    const watch = map.buildings.find((b) => !b.name && !b.hidden && b.partOf === undefined && inFootprint(watchAt, b.rings));
    const watchLm = landmarkBuilders["pompeii/forum-watch"];
    if (watch && watchLm) byIndex.set(watch.index, watchLm);
  }
  unnamed.set(map, found = byIndex);
  return found;
}

/** The landmark a map building is, by its mapped name (or, unnamed, by its area's point): an outline drawn by its
 *  parts, or a building of its own. */
export const mapLandmark = (map: CityMap, b: MapBuilding | undefined): MapLandmark | undefined =>
  !b || b.hidden || b.partOf !== undefined ? undefined
  : b.name ? cityLandmarks(map.city).get(b.name) : unnamedLandmarks(map).get(b.index);

/** The outline a landmark's floors stand on: the union of its parts on the ground when its walls are their masses,
 *  else its mapped outline. */
export function landmarkRings(map: CityMap, b: MapBuilding, landmark: MapLandmark): readonly (readonly Point2[])[] {
  const custom = landmark.rings?.(map, b);
  if (custom?.length) return custom;
  if (!landmark.onParts || !b.parts?.length) return b.rings;
  let rings = unions.get(b);
  if (!rings) {
    const ground = b.parts.map((i) => map.buildings[i]).filter((p): p is MapBuilding => !!p && !p.hidden && p.base < .3);
    unions.set(b, rings = partsOutline(ground.map((p) => p.rings)) ?? b.rings);
  }
  return rings;
}
const unions = new WeakMap<MapBuilding, readonly (readonly Point2[])[]>();

/** True when any landmark builder registered for `city` declares dynamic night effects. */
export function hasLandmarkNightEffects(city: string): boolean {
  for (const lm of cityLandmarks(city).values()) if (lm.nightEffect) return true;
  return false;
}

/** Extra glass train-shed vaults declared by landmarks on this map (e.g. curved elevated station halls). */
export function landmarkSheds(map: CityMap): ShedFrame[] {
  const named = cityLandmarks(map.city);
  let hasAny = false;
  for (const lm of named.values()) if (lm.sheds) { hasAny = true; break; }
  if (!hasAny) return [];
  const frames: ShedFrame[] = [];
  for (const b of map.buildings) {
    const lm = mapLandmark(map, b);
    if (lm?.sheds) frames.push(...lm.sheds(map, b));
  }
  return frames;
}

/** Combined rail-head elevation lookup from landmarks on this map, or null when none declare elevated tracks. */
export function landmarkTrackElevation(map: CityMap): ((x: number, z: number, baseY?: number) => number | undefined) | null {
  const named = cityLandmarks(map.city);
  let hasAny = false;
  for (const lm of named.values()) if (lm.trackElevation) { hasAny = true; break; }
  if (!hasAny) return null;
  const entries: { b: MapBuilding; fn: NonNullable<MapLandmark["trackElevation"]> }[] = [];
  for (const b of map.buildings) {
    const lm = mapLandmark(map, b);
    if (lm?.trackElevation) entries.push({ b, fn: lm.trackElevation });
  }
  if (!entries.length) return null;
  return (x: number, z: number, baseY?: number): number | undefined => {
    for (const { b, fn } of entries) {
      const y = fn(map, b, x, z, baseY);
      if (y !== undefined) return y;
    }
    return undefined;
  };
}

/** Combined lookup for points covered by a landmark's own drawn track deck, or null when none declare one. */
export function landmarkTrackDeck(map: CityMap): ((x: number, z: number) => boolean) | null {
  const named = cityLandmarks(map.city);
  let hasAny = false;
  for (const lm of named.values()) if (lm.trackDeck) { hasAny = true; break; }
  if (!hasAny) return null;
  const entries: { b: MapBuilding; fn: NonNullable<MapLandmark["trackDeck"]> }[] = [];
  for (const b of map.buildings) {
    const lm = mapLandmark(map, b);
    if (lm?.trackDeck) entries.push({ b, fn: lm.trackDeck });
  }
  if (!entries.length) return null;
  return (x: number, z: number): boolean => entries.some(({ b, fn }) => fn(map, b, x, z));
}
