// What a bespoke landmark builder is (city-map-landmarks.ts finds them, city-landmark-builders.ts lists them).
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { VerticalLink } from "../../../shared/layout/vertical-links.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

/** A shed's frame: along `u` from `from` to `to`, across `v` about `mid` by `half`, its eaves and crown heights. */
export interface ShedFrame { building: MapBuilding; u: Point2; v: Point2; from: number; to: number; mid: number; half: number; eave: number; crown: number }

/** Dynamic night-time light animation declared by a landmark (pure geometry, drawn by the view after dusk). */
export interface LandmarkNightEffect {
  /** World-space anchor [x, y, z] for the effect meshes. */
  at: Point3;
  /** Local-space twinkle phase meshes cycled during the hourly sparkle window after dusk. */
  sparklePhases?: readonly CitySolids[] | undefined;
  /** Duration in simulated minutes at the top of each hour during which sparkles flash (default 5). */
  sparkleMinutes?: number | undefined;
  /** Optional rotating summit beacon beam mesh (rotated around Y after dusk). */
  beacon?: { solids: CitySolids; rpm: number } | undefined;
}

/** A landmark's interior: its floors (the place's own rooms placed in its program), the rooms it leaves free, how
 *  many storeys under which eave, the plan's axis and great hall, and what its floors hold besides rooms. */
export interface LandmarkPlan {
  floors: StreetRoom[][];
  spare(floor: number, slot: number): StreetRoom;
  storeys: number;
  fill?: boolean;
  eave: number;
  levels?: readonly number[];
  ceilings?: readonly number[];
  lifts?: readonly VerticalLink[];
  guestFloor?: number;
  axis: Point2;
  hall: { width: number; through: Point2 };
  finish: InteriorFinish;
  fixtures(frame: PlaceFrame): FloorFixtures[];
  what: string;
}

export interface MapLandmark {
  // How high it reaches over the ground when that is above its mapped height (a spire's vane), in units.
  top?: number;
  // When true, the landmark's roof carries no painted rooftop title (it uses its own facade architecture/signage).
  noRoofName?: boolean;
  // Draws the exterior (tagged by the caller); returns the top of its highest point.
  draw(m: CitySolids, map: CityMap, b: MapBuilding): number;
  // Where people may stand on this landmark (bleacher treads). Drawing only.
  seats?(b: MapBuilding): readonly { x: number; y: number; z: number; heading?: number; kind?: string }[];
  // Optional dynamic night lighting (hourly facade sparkles, rotating summit beacon) rendered after dusk.
  nightEffect?(map: CityMap, b: MapBuilding): LandmarkNightEffect | undefined;
  // Additional backdrop building indices this landmark replaces (e.g. separate OSM platform roof polygons).
  skip?(map: CityMap, b: MapBuilding): number[];
  // Optional expanded 2D bounding box [minX, maxX, minZ, maxZ] when a landmark extends beyond its anchor footprint.
  bounds?(map: CityMap, b: MapBuilding): readonly [number, number, number, number];
  // Optional preferred street-side entrance seed (for open-base monuments crossed by public footpaths).
  entry?(map: CityMap, b: MapBuilding): Point2 | undefined;
  // Extra translucent glass train-shed vaults drawn by city-train-sheds.ts alongside mapped station sheds.
  sheds?(map: CityMap, b: MapBuilding): ShedFrame[];
  // Optional rail-head elevation override near an elevated station; `baseY` is the surrounding rail level (default TRACK_Y).
  trackElevation?(map: CityMap, b: MapBuilding, x: number, z: number, baseY?: number): number | undefined;
  // Returns true where this landmark draws its own elevated track deck, rails and platforms (avoiding duplicate generic viaducts).
  trackDeck?(map: CityMap, b: MapBuilding, x: number, z: number): boolean;
  plan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan;
}
