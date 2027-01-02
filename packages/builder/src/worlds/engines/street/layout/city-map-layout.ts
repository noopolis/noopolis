// A real city's layout (docs/cities.md): where each place stands on the map, its door, curb, ride, pruned networks and floors.
// Built in two parts (`layOutMap`, then floors) so a worker can pass typed arrays to `adoptMapLayoutPart` (`assemble`).
import type { Society } from "@noopolis/model";
import {
  cityPlaces, footprintGrid, lazyFootprint, type FootprintGrid, type FootprintPlan, type LazyFootprint, isBuildingLayout, type InteriorFinish,
} from "../../../shared/layout/index.ts";
import { homeFinish } from "./city-home-finishes.ts";
import { mapHouseholds, sharedHome, type Flat } from "./city-map-flats.ts";
import { homeShape, homeSite, shapeOf } from "./city-map-home-shape.ts";
import { typologyOf } from "./city-map-homes.ts";
import { servicePlace } from "./pompeii-house-plan.ts";
import { pompeiiVisitFixtures } from "#pompeii-visit-fixtures";
import { ancientCourtyardFixtures } from "./ancient-domus-fixtures.ts";
import { cityMapFor } from "./city-map-crop.ts";
import type { CityMap, MapBuilding, MapWay } from "./city-map-data.ts";
import { cityStreetscape } from "./city-streetscape.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { GROUND_Y, PEOPLE_SCALE, RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { groundSurfaceY } from "./city-ground-level.ts";
import { mapNetwork, WayIndex, type MapAccess, type MapStopPin } from "./city-map-network.ts";
import { windowColumns } from "./city-map-places.ts";
import { landmarkFootprint } from "./city-landmark-types.ts";
import { landmarkRings, mapLandmark } from "./city-map-landmarks.ts";
import { openGroundSpots } from "./city-map-square-spots.ts";
import { insidePoint, nearestOnRing, pointInRing, ringArea, ringCentre } from "./city-map-plane.ts";
import { romanStaffRooms, spareRoom } from "./city-map-rooms.ts";
import { isRomanCity } from "./roman-map-visit.ts";
import { mainNetwork, simplifiedWays, strongNetwork } from "./city-map-simplify.ts";
import { mapSites, stopGroups, type MapSite } from "./city-map-sites.ts";
import { tramLine } from "./city-map-trams.ts";
import { stopClearanceIndex, type PlacedStopBox } from "./city-stop-clearance.ts";
import { placeStopOnMap, type PlacedStop } from "./city-stop-placement.ts";
import { adoptRealTransitStops, isOldStopsProject, packRealTransitStops, resolveRealTransitStops, type RealTransitPlacement, type RealTransitPlacementData } from "./city-stop-real.ts";
import { cityTransit } from "./city-transit-data.ts";
import { resolveCityTransit, routedHubIds } from "./city-transit-hubs.ts";
import { cityOfProject, type City } from "./city-registry.ts";
import { packNetwork, unpackNetwork, type PackedNetwork } from "./street-network.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetBuilding, StreetRoom, StreetScene } from "./street-scene.ts";

const walkable = new Set(["main", "street", "service", "pedestrian", "footway", "steps"]);
const drivable = new Set(["main", "street", "service"]);

// A place's spot on the map: its site, door, curb and ride, and its floors, planned on first read.
export interface PlacedSite {
  site: MapSite; flats?: Flat[] | undefined; centre: Point2; face: { at: Point2; normal: Point2 };
  entrance: Point3; curb: Point2; ride?: Point2 | undefined; stay?: Point2 | undefined;
  rest?: Point3[] | undefined; plan: StreetBuilding["plan"];
  footprint?: LazyFootprint<StreetRoom> | undefined; finish?: InteriorFinish | undefined;
}

// Everything a design's map layout works out that no drawing changes: the sites, doors, networks and floors.
export interface MapLayout {
  map: CityMap;
  districts: ReturnType<typeof cityPlaces>["districts"];
  sites: Map<string, MapSite>;
  placed: PlacedSite[];
  streetPaths: StreetScene["streetPaths"];
  skip: Set<number>;
  landmarks: NonNullable<StreetScene["landmarks"]>;
  realStops?: RealTransitPlacement | undefined;
  legacyStops?: Readonly<Record<string, PlacedStop>> | undefined;
}

// The layout as data: each site by its place and map building or cover (-1: none), in order; each placed site's door
// and, for a home, the grid its floors start from (the kind of house it is follows from it); the buildings the places
// take, the landmarks and the networks.
export interface MapLayoutData {
  sites: { place: string; building: number; cover: number }[];
  placed: (Pick<PlacedSite, "centre" | "face" | "entrance" | "curb" | "ride" | "stay" | "rest"> & { place: string; grid?: FootprintGrid | undefined })[];
  skip: number[];
  landmarks: MapLayout["landmarks"];
  network: PackedNetwork;
  realStops?: RealTransitPlacementData | undefined;
  legacyStops?: Record<string, PlacedStop> | undefined;
}
// What a worker hands the page: the layout, then each building's planned floors by place, both for the design as it was sent.
export type MapLayoutPart = { design: string } & ({ layout: MapLayoutData } | { floors: Record<string, FootprintPlan> });

let kept: { key: string; data: MapLayoutData; layout: MapLayout } | undefined;
export const releaseMapLayout = (keepCity?: string): void => { if (kept && (!keepCity || kept.layout.map.city !== keepCity)) kept = undefined; };
const keyOf = (project: Society, oldStops = isOldStopsProject(project.id)): string =>
  (oldStops ? "old:" : "") + JSON.stringify(project, (key, value: unknown) => key === "runtime" ? undefined : value);
const keptFor = (project: Society, oldStops = isOldStopsProject(project.id)): typeof kept =>
  kept?.key === keyOf(project, oldStops) && kept.layout.map === projectMap(project).map ? kept : undefined;

/** The city a design runs on and its decoded map; throws for a design that is not on a real map. */
export function projectMap(project: Society): { city: City; map: CityMap } {
  const city = cityOfProject(project);
  if (!city) throw Error(project.id + " is not laid out on a real city.");
  return { city, map: cityMapFor(city.id, project.mapArea) };
}
function laidOut(project: Society, oldStops = isOldStopsProject(project.id)): NonNullable<typeof kept> {
  const known = keptFor(project, oldStops);
  if (known) return known;
  const { city, map } = projectMap(project), data = layOutMap(project, city, map, oldStops);
  return kept = { key: keyOf(project, oldStops), data, layout: assemble(project, city, map, structuredClone(data), oldStops) };
}

/** A design's layout: the one kept for it, or worked out here. */
export const cityMapLayout = (project: Society, oldStops = isOldStopsProject(project.id)): MapLayout => laidOut(project, oldStops).layout;
/** Whether this thread holds a design's layout, so building its scene lays nothing out. */
export const cityMapLaidOut = (project: Society, oldStops = isOldStopsProject(project.id)): boolean => !!keptFor(project, oldStops);
const laidOutListeners = new Set<() => void>();
/** Calls `listener` each time a worker's layout arrives; returns what stops it. */
export function onMapLaidOut(listener: () => void): () => void {
  laidOutListeners.add(listener);
  return () => laidOutListeners.delete(listener);
}

/** The parts of a design's layout as a worker hands them over: the layout, then the floors it takes longer to plan. */
export function* cityMapLayoutParts(project: Society, oldStops = isOldStopsProject(project.id)): Generator<MapLayoutPart> {
  const { key: design, data, layout } = laidOut(project, oldStops);
  yield { design, layout: data };
  yield { design, floors: Object.fromEntries(layout.placed.flatMap(({ site, footprint }) => footprint ? [[site.place.id, footprint.plan()]] : [])) };
}

/** Keeps a part a worker worked out for a design: the layout, or its floors where nothing has planned them yet. A design
 *  is edited in place, so one that changed while the worker was at it takes nothing: the part lacks its new rooms. */
export function adoptMapLayoutPart(project: Society, part: MapLayoutPart, oldStops = isOldStopsProject(project.id)): void {
  const k = keyOf(project, oldStops);
  if (part.design !== k) return;
  if ("layout" in part) {
    if (keptFor(project, oldStops)) return;
    let arrived = (): void => {};
    const coming = new Promise<void>((done) => { arrived = done; setTimeout(done, FLOORS_WAIT); });
    floorsComing = { key: k, coming, arrived };
    const { city, map } = projectMap(project);
    kept = { key: k, data: part.layout, layout: assemble(project, city, map, part.layout, oldStops) };
    for (const listener of laidOutListeners) listener();
    return;
  }
  for (const { site, footprint } of keptFor(project, oldStops)?.layout.placed ?? []) {
    const plan = part.floors[site.place.id];
    if (plan) footprint?.adopt(plan);
  }
  if (floorsComing?.key === k) {
    floorsComing.arrived();
    floorsComing = undefined;
  }
}
// How long a page waits for a worker's floors before planning them itself, in ms.
const FLOORS_WAIT = 3000;
let floorsComing: { key: string; coming: Promise<void>; arrived(): void } | undefined;
const floorsOnTheWay = (): Promise<void> | undefined => floorsComing?.coming;

// The layout from its data: the places, their sites and floors (planned on first read) and the networks.
function assemble(project: Society, city: City, map: CityMap, data: MapLayoutData, oldStops: boolean): MapLayout {
  const { places, districts, flats } = mapHouseholds(project, city);
  const sites = new Map<string, MapSite>();
  for (const { place: id, building: b, cover: c } of data.sites) {
    const place = places.get(id), building = map.buildings[b], cover = map.cover[c];
    if (!place) continue;
    sites.set(id, { place, ...(building && { building }), ...(cover && { cover }), ring: (building ?? cover)?.rings[0] ?? [] });
  }
  const placed = data.placed.flatMap(({ place: id, grid, ...door }): PlacedSite[] => {
    const site = sites.get(id);
    if (!site) return [];
    const { place } = site, open = place.kind === "park" || !!site.cover;
    // Floors follow the footprint; a small temple gets one tall cella/nave and a city hall seats clerks in its great hall.
    const plan = place.plan as StreetBuilding["plan"];
    const rawLandmark = site.building && !open && !isBuildingLayout(place.plan) ? mapLandmark(map, site.building) : undefined;
    const landmark = rawLandmark && (!homeSite(place) || rawLandmark.wholeHome) ? rawLandmark : undefined;
    if (landmark && site.building) {
      const own = landmark.plan(map, site.building, plan.floors, place.name);
      const lift = map.hasTerrain ? site.building.base : 0;
      const footprint = lazyFootprint({ rings: landmarkRings(map, site.building, landmark), door: door.face.at, base: .34 + lift, eave: own.eave + lift, kind: place.kind,
        scale: RESIDENT_SCALE, body: PEOPLE_SCALE, rows: 2, ...landmarkFootprint(own) }, floorsOnTheWay);
      return [{ site, ...door, plan, footprint, finish: own.finish }];
    }
    const roman = isRomanCity(city.id);
    const nave = (place.use === "temple" || place.use === "church" || site.building?.use === "church") && plan.floors.length === 1
      && (plan.floors[0]?.length ?? 0) <= 6;
    const rawFloors = nave ? [[{ type: roman ? "chapel" : "nave", name: roman ? "Cella" : "Nave", people: [], share: 6 }, ...plan.floors[0] ?? []]]
      : place.use === "city-hall" ? plan.floors.map((rooms) => rooms.map((r) => greatHall(r, roman))) : plan.floors;
    const floors = roman && !homeSite(place) ? rawFloors.map((rooms) => romanStaffRooms([rooms], place.use === "temple" ? "Sanctuary Chamber" : "Tabularium")) : rawFloors;
    const shape = site.building && (homeSite(place) ? homeShape(site.building, place.kind, door.face.at, map) : shapeOf(site.building, place.kind, door.face.at, map));
    // A household's home is laid out as the kind of house it stands in, its bedrooms where that house keeps them.
    const home = shape && homeSite(place) && !nave ? sharedHome(city, site.building!, grid ?? footprintGrid(shape), floors.flat(),
      id, flats.get(id), oldStops) : undefined;
    // A flat with a separate stair hall puts its service rooms together by the entry.
    // The living room gets the wider, glazed end of the wedge.
    if (home && shape?.stairHall) for (const rooms of home.floors) {
      const living = rooms.findIndex(r => r.type === "living"), kitchen = rooms.findIndex(r => r.type === "kitchen");
      if (living >= 0 && kitchen > living) [rooms[living], rooms[kitchen]] = [rooms[kitchen]!, rooms[living]!];
    }
    const domusCut = map.city === "pompeii" ? pompeiiVisitFixtures().domusCutawayOverrides(map, site.building) : undefined;
    const fixtures = domusCut?.fixtures ?? (home && site.building && site.building.rings.length > 1
      && cityStreetscape(map.city)?.buildingDressing === "classical-masonry"
      ? ancientCourtyardFixtures(site.building.rings.slice(1)) : home?.fixtures);
    const footprint = shape && !open && !isBuildingLayout(place.plan) ? lazyFootprint({
      ...shape, floors: domusCut ? [(home?.floors ?? floors).flat()] : (home?.floors ?? floors), ...(home?.rows && { rows: home.rows }),
      spare: home?.spare ?? ((floor, slot) => spareRoom(place.use, place.kind, floor, slot, roman)),
      ...(home?.storeys !== undefined && { storeys: home.storeys }), ...(home?.storey && !domusCut && { guestFloor: home.storey }), ...(nave && { storeys: 1, rows: 1 as const }),
      ...(domusCut && { openFloors: domusCut.openFloors, storeys: domusCut.storeys, levels: domusCut.levels, fill: false }),
      ...(fixtures && { fixtures }), ...(home && site.building && { windows: windowColumns(map, site.building) }),
    }, floorsOnTheWay) : undefined;
    const finish = homeFinish(home?.type ?? (homeSite(place) && site.building ? typologyOf(city, site.building)?.id ?? "" : ""));
    return [{ site, flats: flats.get(id), ...door, plan, footprint, ...(finish && { finish }) }];
  });
  const realStops = data.realStops ? adoptRealTransitStops(map, data.realStops) : undefined;
  return {
    map, districts, sites, placed, streetPaths: unpackNetwork(data.network), skip: new Set(data.skip), landmarks: data.landmarks,
    ...(realStops && { realStops }),
    ...(data.legacyStops && { legacyStops: data.legacyStops }),
  };
}

// A city hall's clerks work in its great hall, the Burgerzaal, which runs from the hall to the outer wall.
const greatHall = (room: StreetRoom, ancient = false): StreetRoom =>
  room.people.length && (room.type === undefined || room.type === "office") ? { ...room, type: "council", name: ancient ? "Curia Hall" : "Burgerzaal", share: 3 } : room;

function layOutMap(project: Society, city: City, map: CityMap, oldStops = false): MapLayoutData {
  const { places, flats } = mapHouseholds(project, city);
  const sites = mapSites(city, map, places.values(), (place) => place.group?.description ?? "", project.mapArea,
    (place) => place.group?.mapBuilding, (place) => place.group?.mapAt);
  const ways = simplifiedWays(map), rideWays = simplifiedWays(map, .9);
  // Doors and stops open only on the connected network, never on a stray courtyard path or driveway.
  // When a map carries ferry lines across water, keep the connected street network on every ferry-served shore.
  const ferrySeeds: Point2[] = (cityTransit(city.id)?.lines ?? [])
    .filter((line) => line.mode === "ferry")
    .flatMap((line) => line.stops.map((stop) => stop.at));
  const walkNet = mainNetwork(ways, (way) => walkable.has(way.kind) && !(way.flags & WAY_TUNNEL), ferrySeeds);
  const driveNet = mainNetwork(rideWays, (way) => drivable.has(way.kind) && !(way.flags & WAY_TUNNEL), ferrySeeds);
  const busNet = strongNetwork(rideWays, (way) => drivable.has(way.kind) && !(way.flags & WAY_TUNNEL));
  const walks = new WayIndex(ways, (_, i) => walkNet.has(i));
  const drives = new WayIndex(rideWays, (_, i) => driveNet.has(i));
  const busDrives = busNet.size ? new WayIndex(rideWays, (_, i) => busNet.has(i)) : drives;
  const walkPins: [number, number, number, Point2][] = [], roadPins: [number, number, number, Point2][] = [];
  const pinWalk = (p: Point2, from: readonly Point2[] = [p]) => {
    const hit = walks.nearest(p, from);
    if (hit) walkPins.push([hit.way, hit.segment, hit.t, hit.at]);
    return hit;
  };
  // Each door gets a curb of its own on the street, so two neighbours never share one (a trip of no length).
  const rideKeys = new Set<string>();
  const pinRoad = (p: Point2): Point2 | undefined => {
    const hit = busDrives.nearest(p);
    if (!hit) return undefined;
    const [a, b] = [rideWays[hit.way]!.points[hit.segment]!, rideWays[hit.way]!.points[hit.segment + 1]!];
    const step = .6 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
    let t = hit.t, at = hit.at;
    for (let i = 1; rideKeys.has(at.join()) && i < 12; i++) {
      t = Math.min(.98, Math.max(.02, hit.t + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step));
      at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    rideKeys.add(at.join());
    roadPins.push([hit.way, hit.segment, t, at]);
    return at;
  };

  const placed: MapLayoutData["placed"] = [], doors: MapAccess[] = [], skip: number[] = [];
  for (const site of sites.values()) {
    const { place, ring } = site;
    if (ring.length < 3) continue;
    // The door: where the footprint comes nearest a walkable way (or a landmark's declared street-side entry).
    const centre = ringCentre(ring);
    const landmark = site.building ? mapLandmark(map, site.building) : undefined;
    const service = servicePlace(map.city,site.building,place.id);
    const houseDoor = map.city === "pompeii" && !service && !landmark?.entry ? pompeiiVisitFixtures().pompeiiStreetDoor(map, site.building) : undefined;
    const entry = service?.door ?? landmark?.entry?.(map, site.building!) ?? houseDoor;
    const curb = entry ? pinWalk(entry) : pinWalk(centre, ring.length > 40 ? ring.filter((_, i) => i % 4 === 0) : ring);
    if (!curb) continue;
    const customRing = landmark?.rings?.(map, site.building!)?.[0];
    const face = nearestOnRing(service?.door ?? houseDoor ?? (customRing ? entry : undefined) ?? curb.at, customRing ?? ring);
    const outward = site.cover ? -1 : 1;
    const doorAt: Point2 = [face.at[0] + face.normal[0] * .12 * outward, face.at[1] + face.normal[1] * .12 * outward];
    const doorY = !map.hasTerrain ? WALK_Y
      : landmark?.raisedDoor ? WALK_Y + Math.max(site.building!.base, map.groundOffset(doorAt[0], doorAt[1])) + 0.06
      : groundSurfaceY(map, doorAt[0], doorAt[1]);
    const entrance: Point3 = [doorAt[0], doorY, doorAt[1]];
    const courtyard = site.building?.rings[1];
    const stay = service?.stand ?? (place.kind === "park" || site.cover ? insidePoint(courtyard ?? ring) : undefined);
    const groundY = (at: Point2): number => (map.hasTerrain ? groundSurfaceY(map, at[0], at[1]) : WALK_Y);
    const stayY = service ? WALK_Y + site.building!.base + service.sill + .01 : stay ? groundY(stay) : WALK_Y;
    const spots = stay && !service ? openGroundSpots(courtyard ?? ring, stay, doorAt, PEOPLE_SCALE) : [];
    const rest = spots.map((at): Point3 => [at[0], groundY(at), at[1]]);
    const ride = pinRoad(curb.at);
    if (site.building) {
      skip.push(site.building.index, ...site.building.parts ?? []);
      const extra = landmark?.skip?.(map, site.building);
      if (extra) skip.push(...extra);
    }
    const grid = site.building && homeSite(place) ? footprintGrid(homeShape(site.building, place.kind, face.at, map)) : undefined;
    placed.push({ place: place.id, centre, face, entrance, curb: curb.at, ride, stay, ...(rest.length && { rest }), ...(grid && { grid }) });
    for (const unit of [place, ...flats.get(place.id)?.map(f => f.place) ?? []]) doors.push({ id: unit.id, door: entrance, curb: curb.at, ...(ride && { ride }), ...(stay && { stay: [stay[0], stayY, stay[1]] as Point3 }),
      ...(rest.length && { rest }) });
  }

  const { transport } = city.definition;
  const arrival = (project.mapArea?.crop || city.definition.map.pages) && !pointInRing(city.arrival, map.outline) ? insidePoint(map.outline) : city.arrival;
  const realTransit = resolveCityTransit(project);
  let trams: ReturnType<typeof tramLine> = null;
  let stops: MapStopPin[] = [];
  let realStops: RealTransitPlacementData | undefined;
  let legacyStops: Record<string, PlacedStop> | undefined;
  const piers: Point2[] = [];
  if (realTransit) {
    // Pin every routed station hub onto the walk network so every door connects to every active transit stop.
    const activeHubs = routedHubIds(realTransit);
    for (const hub of realTransit.hubs) if (activeHubs.has(hub.id)) pinWalk(hub.at);
    // A ferry pier is a walk terminal of its own: on a shore with no other door the pruned network still reaches it.
    for (const seed of ferrySeeds) { const pier = pinWalk(seed); if (pier) piers.push(pier.at); }
    const placeDoors: Point2[] = placed.map((p) => [p.entrance[0], p.entrance[2]]);
    realStops = packRealTransitStops(realTransit, RESIDENT_SCALE, resolveRealTransitStops(map, realTransit, RESIDENT_SCALE, oldStops, false, oldStops ? [] : placeDoors), oldStops);
  } else {
    trams = transport.tram ? tramLine(map, [...sites.values()], walks, walkPins) : null;
    const buses = transport.bus ? busStops(map, rideWays, [...sites.values()], walks, busDrives, walkPins, roadPins) : [];
    const index = stopClearanceIndex(map);
    const placedBoxes: PlacedStopBox[] = [];
    legacyStops = {};
    stops = [...buses, ...trams?.stops ?? []].map((stop) => {
      const toward = stop.toward ?? stop.walk;
      const placed = placeStopOnMap(map, {
        id: stop.id,
        mode: stop.mode === "bus" ? "bus" : "tram",
        ride: stop.ride,
        tangent: stop.heading,
        preferredSide: [toward[0] - stop.ride[0], toward[1] - stop.ride[1]],
        canConnect: (walkAt) => {
          const hit = walks.nearest(walkAt);
          return !!hit && !index.segmentHitsBuilding(hit.at, walkAt);
        },
        preferShelter: true,
        scale: RESIDENT_SCALE,
        y: WALK_Y,
      }, placedBoxes);
      if (!placed) return stop;
      placedBoxes.push(placed.box);
      legacyStops![stop.id] = placed;
      // Re-anchor the stop's curb onto the nearest walkable way to `placed.walkAt` so the connector stays clear of buildings.
      const reAnchored = pinWalk(placed.walkAt);
      return { ...stop, curb: reAnchored?.at ?? stop.walk, walk: placed.walkAt, toward: placed.walkAt };
    });
  }
  const gateCurb = pinWalk(arrival)!, gateRide = pinRoad(arrival);
  const gate: MapAccess = { id: project.id, door: [gateCurb.at[0], map.hasTerrain ? groundSurfaceY(map, gateCurb.at[0], gateCurb.at[1]) : WALK_Y, gateCurb.at[1]], curb: gateCurb.at, ...(gateRide && { ride: gateRide }) };
  const network = mapNetwork({
    id: project.id, ways, rideWays, doors, stops, piers, gate, walkPins, roadPins, map, ...(trams && { track: trams.track }), ...(transport.drive && { driveBetweenDoors: true }),
    ...(map.hasTerrain && { elevAt: map.groundOffset }),
  });
  return {
    sites: [...sites.values()].map(({ place, building, cover }) => ({ place: place.id, building: building?.index ?? -1, cover: cover ? map.cover.indexOf(cover) : -1 })),
    placed, skip, network: packNetwork(network),
    landmarks: landmarks(city, map, new Set(skip), new Set([...places.values()].map((place) => place.name))),
    ...(realStops && { realStops }),
    ...(legacyStops && { legacyStops }),
  };
}

// One bus stop per district: the mapped bus or tram stop nearest its places that stands by a drivable street.
function busStops(map: CityMap, ways: readonly MapWay[], sites: MapSite[], walks: WayIndex, drives: WayIndex,
  walkPins: [number, number, number, Point2][], roadPins: [number, number, number, Point2][]): MapStopPin[] {
  const pins: MapStopPin[] = [], used = new Set<string>();
  for (const [district, [x, z]] of stopGroups(sites)) {
    const candidates = map.stops.filter((stop) => (stop.kind === "bus" || stop.kind === "tram") && !used.has(stop.name))
      .map((stop) => ({ stop, road: drives.nearest(stop.at) }))
      .filter(({ road }) => road && road.distance < 6)
      .sort((a, b) => Math.hypot(a.stop.at[0] - x, a.stop.at[1] - z) - Math.hypot(b.stop.at[0] - x, b.stop.at[1] - z));
    const chosen = candidates[0];
    const walk = chosen && walks.nearest(chosen.stop.at);
    if (!chosen?.road || !walk) continue;
    used.add(chosen.stop.name);
    walkPins.push([walk.way, walk.segment, walk.t, walk.at]);
    roadPins.push([chosen.road.way, chosen.road.segment, chosen.road.t, chosen.road.at]);
    const way = ways[chosen.road.way]!, a = way.points[chosen.road.segment]!, b = way.points[chosen.road.segment + 1] ?? a;
    pins.push({ id: "bus/" + district, mode: "bus", walk: walk.at, toward: chosen.stop.at, ride: chosen.road.at, heading: [b[0] - a[0], b[1] - a[1]] });
  }
  return pins;
}

// Names a visitor would look for, not a building number, a car park or a chain hotel (the city's `labels.skip`).
const notable = (city: City, name: string): boolean => name.length > 3 && !city.skipLabel.test(name);

// The named landmarks of the map that are not places: the station, churches, civic halls and other buildings
// mapped in parts. One label per name, on its largest building.
function landmarks(city: City, map: CityMap, skip: ReadonlySet<number>, placeNames: ReadonlySet<string>): { name: string; at: Point3 }[] {
  const best = new Map<string, MapBuilding>();
  for (const b of map.buildings) {
    if (!b.name || b.hidden || skip.has(b.index) || placeNames.has(b.name) || b.partOf !== undefined || !notable(city, b.name)) continue;
    if (!(b.outline || b.use === "church" || b.use === "station" || b.use === "civic")) continue;
    const area = ringArea(b.rings[0] ?? []), known = best.get(b.name);
    if (area < 60 || (known && ringArea(known.rings[0] ?? []) >= area)) continue;
    best.set(b.name, b);
  }
  return [...best.values()].sort((a, b) => a.index - b.index).map((b) => {
    const top = Math.max(b.top, ...(b.parts ?? []).map((part) => map.buildings[part]?.top ?? 0)) + (map.hasTerrain ? GROUND_Y : 0);
    return { name: city.definition.labels.aliases[b.name!] ?? b.name!, at: [b.centre[0], top + .5, b.centre[1]] };
  });
}
