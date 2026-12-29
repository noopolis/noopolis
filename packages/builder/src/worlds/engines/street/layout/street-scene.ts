// The shapes of a built street scene, as metropolisScene, neighborhoodScene and cityMapScene return it.
// Every street file that reads a scene imports these names instead of declaring a private view.
import type { Steps } from "../../../core/index.ts";
import type { authoredPublicServices, MapArea, Person, RailService, Society, Team, TrainModel, TransportKindId, VehicleModel } from "@noopolis/model";
import type {
  CityDistrict, CityLayout, CityPlace, PlacePlan, ParcelShell, CitySolids, InteriorFinish, PlaceFrame, MetropolisLayout as LaidOutMetropolis,
} from "../../../shared/layout/index.ts";
import type { DistrictFootprint } from "./street-district-footprints.ts";
import type { Point2, Point3, StreetNetwork } from "./street-path-types.ts";
import type { SceneryTrain, StreetRoute } from "./street-router-types.ts";
import type { TransitHub } from "./street-transit-hub.ts";
import type { SessionTransitHubMeta, SessionTransitLineMeta } from "./city-transit-format.ts";

// [left, right, near, far] in the ground plane.
export type StreetBounds = [number, number, number, number];

// One room of a floor plan. Household and venue plans name a type; embedded building plans do not.
// A room; `closet`, `suite` and `set` as on a plan room (interior-types.ts PlanRoom).
export interface StreetRoom { type?: string; name: string; people: Person[]; child?: boolean; share?: number; closet?: boolean; suite?: boolean; set?: string }
// The floors of a place, bottom first. An apartment stack has floors only.
export interface StreetPlan { floors: StreetRoom[][]; rooms?: StreetRoom[]; bedrooms?: number }

// The size of one building shell and the span (first to end vertex) of its solids in the drawn mesh, which the
// cutaway renderer lifts as a unit.
export interface StreetShell extends ParcelShell { depth: number }
// A name the dressing letters into the solids: where it hangs, and the run of faces that draw it.
export interface StreetSign { name: string; at: Point3; width: number; height: number; firstFace: number; faceCount: number }

// A built building. The layout fixes the shell and entrance. The mesh adds anchors and cutaway spans.
export interface StreetBuilding {
  id: string;
  name: string;
  kind: string;
  use: string;
  members: Person[];
  plan: StreetPlan;
  district: string;
  x: number;
  z: number;
  side: number;
  // Metropolis only: the seeded look and the office tower rank.
  variant?: number;
  tower?: number;
  group?: Team;
  cityArchitecture?: string;
  childSkin?: string | null;
  shell: StreetShell;
  // Real-map buildings at an angle: the plan frame their floors are laid out in, and planning those floors in steps.
  frame?: PlaceFrame;
  planning?: () => Steps<void>;
  entrance: Point3;
  anchor: Point3;
  // Parks only: the standing place, the gravel branches and their tips.
  stay?: Point3;
  rest?: Point3[];
  // Exact walkable polygon for tilted ancient open plazas so crowds spread across the whole square.
  openRing?: readonly Point2[];
  // Open-front service places (thermopolium counters, lupanar): visitor stand and staff stop.
  serviceStops?: { stand: Point3; staff: Point3 };
  parkBenches?: { x: number; y: number; z: number; heading: number }[];
  parkPaths?: [Point3, Point3][];
  roofSign?: StreetSign;
  parkSign?: StreetSign;
  // A place inside a landmark drawn as itself, which letters no name of its own: its label shows at every zoom.
  unlettered?: boolean;
  // The regional city this building was composed into.
  cityId?: string;
  // A dressed civic building: the roof height the plain building would have had, which frames the camera.
  plainTop?: number | undefined;
  // The destinations inside: one per household of an apartment stack, otherwise one for the building.
  unitSites: StreetSite[];
  // A map building opened only to look inside, where no one lives or works: what it is.
  visit?: string;
  // What a home's interior is dressed in (skin-amsterdam-interiors.ts).
  finish?: InteriorFinish;
}

// A place a person can be sent to: a layout place with the building that holds it and its floor.
export interface StreetSite extends Omit<CityPlace, "plan"> {
  plan: StreetPlan;
  building: StreetBuilding;
  floor: number;
}

// The transport options a project saved, and the services its Simfile declares.
export type PublicTransport = NonNullable<Society["liveSession"]>["publicTransport"];
export type PublicServices = ReturnType<typeof authoredPublicServices>;

// The drawing adds cutaway spans and anchors to the laid-out parcels.
export const drawn = (place: CityPlace): StreetBuilding => place as Omit<StreetBuilding, "plan"> & { plan: PlacePlan };

// A block of the metropolis grid with the buildings on its four lots.
export interface MetropolisBlock { district: string; sites: StreetBuilding[]; x: number; z: number; width: number; depth: number }

// What metropolisLayout returns: the grid of blocks, the buildings on it and who stays where.
export interface MetropolisLayout {
  id: string;
  places: Map<string, StreetSite>;
  buildings: Map<string, StreetBuilding>;
  memberships: Map<string, StreetSite[]>;
  districts: Map<string, CityDistrict>;
  blocks: MetropolisBlock[];
  canalX: number | null;
  canalWidth: number;
  streetWidth: number;
  bounds: StreetBounds;
  frame?: StreetBounds | undefined;
  hub?: TransitHub | null | undefined;
  publicTransport?: PublicTransport | undefined;
  authoredServices?: PublicServices | undefined;
  streetPaths?: StreetNetwork;
}
// What cityLayout returns once the neighborhood scene has added its transport and street paths.
export interface NeighborhoodLayout extends CityLayout {
  frame?: StreetBounds | undefined;
  hub?: TransitHub | null | undefined;
  publicTransport?: PublicTransport | undefined;
  authoredServices?: PublicServices | undefined;
  streetPaths?: StreetNetwork;
}

// A district of the scene. Regional scenes also carry the town it sits in.
export interface StreetDistrict { id: string; name: string; bounds: StreetBounds; places: (CityPlace | StreetSite)[]; parent?: string }

interface RegionBase {
  id: string;
  name: string;
  x: number;
  z: number;
  parent: string;
  pickId: string;
  bounds: StreetBounds;
  anchor: Point3;
  places: StreetSite[];
}
// A settlement placed on the empire map.
export interface TownRegion extends RegionBase {
  type: "capital" | "port" | "town";
  halfWidth: number;
  halfDepth: number;
  gate: Point2;
  settlements: never[];
}
// A group of towns ruled from one hub.
export interface ProvinceRegion extends RegionBase {
  type: "province";
  from: number;
  to: number;
  settlements: TownRegion[];
}
export type StreetRegion = TownRegion | ProvinceRegion;

// A stop furnished with its sign or shelter.
export interface TransitStation {
  at: Point3;
  walk: Point3;
  ride: Point3;
  name: string;
  mode: string;
  terminal: boolean;
  id: string;
  stop: string;
  line: string;
}
// The furnished public transport of a scene.
export interface StreetTransit {
  stations: Map<string, TransitStation>;
  names: Map<string, Map<string, string>>;
  physicalStops: Map<string, Map<string, string>>;
  managed: Set<string>;
  explicit: boolean;
  modes: Set<string>;
  odometer: boolean;
  /** Baked real-city line metadata keyed by Simfile service id (e.g. "line-s5"). */
  lines?: Map<string, SessionTransitLineMeta>;
  /** Baked real-city transfer hub poses keyed by Simfile place id (e.g. "hub-friedrichstrasse"). */
  hubs?: Map<string, SessionTransitHubMeta>;
  /** Baked real-city stop poses keyed by service id -> stop id -> [x, y, z]. */
  stopPoses?: Map<string, Map<string, Point3>>;
  /** Stable stop-obstacle poses for road traffic clearance, decoupled from display-only rail platform offsets. */
  obstacleStopPoses?: Map<string, Map<string, Point3>>;
  /** Synthetic boundary-portal stop ids keyed by service id for cropped map areas. */
  edgeStops?: Map<string, Set<string>>;
}

// What every street skin returns. Each skin fills the fields of its own layout. The view's scenes carry a
// drawn mesh (three/street-drawing.ts); the live session's carry solids alone.
/** The closed oval wall round a bowl of seats (view/venue-shell-cull.ts): its centre, long radius, top, the way of the long axis and how much longer that is. */
export type BowlShell = readonly [x: number, z: number, radius: number, top: number, ux: number, uz: number, stretch: number];
export interface BleacherSeat { readonly x: number; readonly y: number; readonly z: number; readonly heading?: number; readonly kind?: string; readonly shell?: BowlShell }

export type StreetScene<M extends CitySolids = CitySolids> = {
  // The empire map has no id of its own, no block grid and no resident scale.
  id?: string;
  mesh: M;
  bounds: StreetBounds;
  // The box the sky and weather are laid over: a map whose district was added later keeps the sky it had.
  weatherBounds?: StreetBounds | undefined;
  frame?: StreetBounds | undefined;
  hub?: TransitHub | null | undefined;
  height: number;
  // The size of a person relative to a metropolis building: the street's scale for speeds, lanes and queues.
  residentScale?: number;
  // The size people, furniture and vehicles are drawn at, when it differs from the street's (a real map's true metre).
  bodyScale?: number;
  buildings: Map<string, StreetBuilding>;
  places: Map<string, StreetSite>;
  memberships: Map<string, StreetSite[]>;
  districts: Map<string, StreetDistrict>;
  streetPaths: StreetNetwork;
  // Painted carriageways in scene units, for keeping standing people off the road. Walk routing does not use these.
  carriageways?: readonly { points: readonly (readonly number[])[]; halfWidth: number }[];
  // Treads people may stand on, in scene units. Drawing only.
  bleachers?: readonly BleacherSeat[];
  districtFootprints?: Map<string, DistrictFootprint>;
  blocks?: MetropolisBlock[];
  publicTransport?: PublicTransport | undefined;
  authoredServices?: PublicServices | undefined;
  transit?: StreetTransit;
  streetRouter?: StreetRoute;
  // Metropolis: the canal's centre line (null without one) and the street width.
  canalX?: number | null;
  canalWidth?: number;
  streetWidth?: number;
  // The architecture a dressing skin paints over this layout (StreetDressing.architecture), for vehicles.
  dressedAs?: string;
  // The vehicle model the dressing skin draws each transport kind as, and what the drawn scene dressed ("lamp:torch").
  vehicleModels?: Readonly<Partial<Record<TransportKindId, VehicleModel>>>;
  // The train sets the dressing skin draws each rail service as.
  trainSets?: Readonly<Partial<Record<RailService, readonly TrainModel[]>>>;
  dressed?: ReadonlySet<string>;
  // Neighborhood: the grid of lots and its channel.
  architecture?: string;
  xs?: number[];
  zs?: number[];
  width?: number;
  depth?: number;
  gap?: number;
  channelX?: number;
  channelWidth?: number;
  canal?: boolean;
  // Roman empire: the settlements and provinces, the map scale and the sea.
  regions?: Map<string, StreetRegion>;
  scale?: number;
  waterPolygons?: Point2[][];
  // A real-map world: the city it is laid out on, and the map buildings the scene draws itself as places; the view
  // draws every other one.
  mapCity?: string;
  mapArea?: MapArea;
  mapSkip?: ReadonlySet<number>;
  mapInteriors?: ReadonlyMap<string, number>;
  // The churches and public buildings among its places (by map building), each with where the mesh holds it: a map with
  // surveyed roofs draws them itself.
  mapMonuments?: ReadonlyMap<string, { index: number; first: number }>;
  // The credit a real map's data asks for, shown over the view.
  attribution?: string;
  // Vehicles that only decorate the map (trains through a station), moved by the clock alone.
  scenery?: SceneryTrain[];
  // Named buildings of a real map that are not places (a station, churches), labelled where they stand.
  landmarks?: { name: string; at: Point3 }[];
  // Optional terrain surface height at (x, z) for label horizon occlusion on hilly maps.
  terrainHeight?: ((x: number, z: number) => number) | undefined;
};

// The metropolis layout hands its buildings over before any is built. The solid builders fill in each shell span,
// entrance and anchor on these same objects, so the layout is read as a drawn one from there on.
export const drawnMetropolis = (layout: LaidOutMetropolis): MetropolisLayout => layout as MetropolisLayout;

// The fields of a built street scene that routing reads. A scene fits.
export type RouterCity = Pick<StreetScene, "bounds" | "mesh" | "streetPaths"> &
  Partial<Pick<StreetScene, "id" | "residentScale" | "buildings" | "places" | "transit" | "mapCity" | "mapArea">>;

/** The scale people, pets, furniture and vehicles are drawn at in a scene: its body scale, else its street scale. */
export const drawScale = (city: Pick<StreetScene, "bodyScale" | "residentScale">): number => city.bodyScale ?? city.residentScale ?? 1;
