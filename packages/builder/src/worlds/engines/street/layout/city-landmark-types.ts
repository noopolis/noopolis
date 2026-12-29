// What a bespoke landmark builder is (city-map-landmarks.ts finds them, city-landmark-builders.ts lists them).
import type {
  CitySolids, FootprintInput, InteriorFinish, FloorFixtures, PlaceFrame, VerticalLink,
} from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import type { PlaceWindow } from "./city-map-windows.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

/** A shed's frame: along `u` from `from` to `to`, across `v` about `mid` by `half`, its eaves and crown heights. */
export interface ShedFrame { building: MapBuilding; u: Point2; v: Point2; from: number; to: number; mid: number; half: number; eave: number; crown: number }

/** A place to stand on a landmark's balcony before a lit window: feet `at`, facing out along `out`. */
export interface LandmarkBalcony { at: Point3; out: Point2 }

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
  // Halls open through several storeys (a chamber under its galleries) and each floor's own name.
  wells?: FootprintInput<StreetRoom>["wells"];
  openFloors?: readonly number[];
  noStubs?: boolean;
  levelNames?: readonly string[];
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
  // A tower that stands over the roofs from far away: the Detailed look shows it past an eye's usual reach.
  seenFar?: boolean;
  // When true, city-map-scene skips stamping a generic ground-level door box (e.g. podium temples with frontal steps).
  noDoor?: boolean;
  // Draws the exterior (tagged by the caller), the glass of the windows a household's `home` in it opens as figures a
  // view can leave out (city-map-windows.ts windowGlassFigure); returns the top of its highest point.
  draw(m: CitySolids, map: CityMap, b: MapBuilding, home?: string): number;
  // The windows a household's flat in it opens, as drawn (city-map-places.ts placeBuildingWindows).
  windows?(map: CityMap, b: MapBuilding): PlaceWindow[];
  // True when its walls are the masses of its mapped parts: its floors and its cut then stand on their union, not on
  // the outline mapped round them (city-map-parts-outline.ts).
  onParts?: boolean;
  // Where people may stand on this landmark (bleacher treads). Drawing only.
  seats?(b: MapBuilding): readonly { x: number; y: number; z: number; heading?: number; kind?: string }[];
  // Where someone can come out onto a balcony at one of its lit windows (a city's evening applause). Drawing only.
  balconies?(map: CityMap, b: MapBuilding): readonly LandmarkBalcony[];
  // Optional dynamic night lighting (hourly facade sparkles, rotating summit beacon) rendered after dusk.
  nightEffect?(map: CityMap, b: MapBuilding): LandmarkNightEffect | undefined;
  // Additional backdrop building indices this landmark replaces (e.g. separate OSM platform roof polygons).
  skip?(map: CityMap, b: MapBuilding): number[];
  // Optional expanded 2D bounding box [minX, maxX, minZ, maxZ] when a landmark extends beyond its anchor footprint.
  bounds?(map: CityMap, b: MapBuilding): readonly [number, number, number, number];
  // Optional surveyed 2D footprint rings when a landmark's true plan differs from its baked outline (picking, layout and cutaway).
  rings?(map: CityMap, b: MapBuilding): readonly (readonly Point2[])[] | undefined;
  // Optional preferred street-side entrance seed (for open-base monuments crossed by public footpaths).
  entry?(map: CityMap, b: MapBuilding): Point2 | undefined;
  // True when its door opens at the height of its floor, up drawn steps, and not at the ground before it.
  raisedDoor?: boolean;
  // Extra translucent glass train-shed vaults drawn by city-train-sheds.ts alongside mapped station sheds.
  sheds?(map: CityMap, b: MapBuilding): ShedFrame[];
  // Optional rail-head elevation override near an elevated station; `baseY` is the surrounding rail level (default TRACK_Y).
  trackElevation?(map: CityMap, b: MapBuilding, x: number, z: number, baseY?: number): number | undefined;
  // Returns true where this landmark draws its own elevated track deck, rails and platforms (avoiding duplicate generic viaducts).
  trackDeck?(map: CityMap, b: MapBuilding, x: number, z: number): boolean;
  // True when a landmark house (e.g. House of the Faun) uses its own landmark plan even when occupied by a household.
  wholeHome?: boolean;
  // `name`: the place that stands in it, when one does (a café in a tower names its counter after itself).
  plan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[], name?: string): LandmarkPlan;
  // How a household's flat stands in it, when it houses flats: the outline it is planned in when not the whole
  // building's, the plan's axis and each storey's floor (plus the top one's ceiling) at its true height. Without it a household lives in the landmark's own plan.
  home?(map: CityMap, b: MapBuilding): LandmarkHome;
}

export interface LandmarkHome {
  stairHall?: Point2[];
  fixtures?: (frame: PlaceFrame) => FloorFixtures[];
  rings?: readonly (readonly Point2[])[];
  // The stretches of that outline shared with the next flat, where no window opens.
  party?: readonly (readonly [Point2, Point2])[];
  axis: Point2;
  levels: readonly number[];
}

/** What a landmark's plan sets of its footprint's planning, beside the outline, door, height and scale. */
export const landmarkFootprint = (own: LandmarkPlan): Pick<FootprintInput<StreetRoom>, "floors" | "spare" | "storeys" | "fill" | "axis"
  | "hall" | "fixtures" | "levels" | "ceilings" | "lifts" | "guestFloor" | "wells" | "levelNames" | "openFloors" | "noStubs"> => ({
  floors: own.floors, spare: own.spare, storeys: own.storeys, ...(own.fill !== undefined && { fill: own.fill }),
  axis: own.axis, hall: own.hall, fixtures: own.fixtures,
  ...(own.levels && { levels: own.levels }), ...(own.ceilings && { ceilings: own.ceilings }),
  ...(own.lifts && { lifts: own.lifts }), ...(own.guestFloor !== undefined && { guestFloor: own.guestFloor }),
  ...(own.wells && { wells: own.wells }), ...(own.levelNames && { levelNames: own.levelNames }),
  ...(own.openFloors && { openFloors: own.openFloors }), ...(own.noStubs && { noStubs: true }),
});
