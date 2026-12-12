// The shape a place's floors are planned in on a map building, and a household's home in it: in a landmark that
// houses flats (Palacio Raggio), the landmark's own axis and true storeys, so the flat stands behind its windows.
import { isBuildingLayout, type FootprintInput, type FootprintShape } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y, PEOPLE_SCALE, RESIDENT_SCALE } from "./city-map-levels.ts";
import { eaveOf } from "./city-map-places.ts";
import type { MapSite } from "./city-map-sites.ts";
import type { Point2 } from "./street-path-types.ts";

/** A household's place, laid out as the kind of house it stands in. */
export const homeSite = (place: MapSite["place"]): boolean => place.kind === "house" && !isBuildingLayout(place.plan);

/** A map building's footprint as a place's floors are planned in it, its door where the layout opens it. */
export const shapeOf = (building: MapBuilding, kind: string, door: Point2, map?: CityMap): FootprintShape => {
  const lift = map?.hasTerrain ? GROUND_Y : 0;
  return { rings: building.rings, door, base: .34 + (map?.hasTerrain ? building.base : 0), eave: eaveOf(building, map?.city) + lift, kind, scale: RESIDENT_SCALE,
    body: PEOPLE_SCALE };
};

/** A home's shape: the building's, or in a landmark with flats its own axis and storeys at their true heights. */
export function homeShape(building: MapBuilding, kind: string, door: Point2, map: CityMap): FootprintShape & Pick<FootprintInput<unknown>, "levels" | "party" | "fixtures"> {
  const shape = shapeOf(building, kind, door, map), flats = mapLandmark(map, building)?.home?.(map, building);
  if (!flats) return shape;
  const lift = shape.base - .34, levels = flats.levels.map((y) => y + lift);
  return { ...shape, ...(flats.stairHall && { stairHall: flats.stairHall }), ...(flats.fixtures && { fixtures: flats.fixtures }), ...(flats.rings && { rings: flats.rings }), ...(flats.party && { party: flats.party }), axis: flats.axis, storeys: levels.length - 1, eave: levels[levels.length - 1]!, levels };
}
