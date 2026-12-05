// The Amsterdam layout: a world on the real map of the old centre. Each place takes a real building (or square or
// garden), its door opens on the nearest mapped way, and people walk, cycle, drive and ride on the real streets.
import { authoredPublicServices } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { cityPlaces } from "../../../shared/layout/city-layout.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { lazyFootprint } from "../../../shared/layout/footprint-plan.ts";
import { isBuildingLayout } from "../../../shared/layout/interior-types.ts";
import { amsterdamMap, type AmsterdamMap, type MapBuilding, type MapWay } from "./amsterdam-map-data.ts";
import { WAY_TUNNEL } from "./amsterdam-map-format.ts";
import { RESIDENT_SCALE, WALK_Y } from "./amsterdam-map-levels.ts";
import { mapNetwork, WayIndex, type MapAccess, type MapStopPin } from "./amsterdam-map-network.ts";
import { drawDoor, drawOpenGround, drawPlaceBuilding, eaveOf } from "./amsterdam-map-places.ts";
import { hull, innerBox, insidePoint, nearestOnRing, ringArea, ringCentre } from "./amsterdam-map-plane.ts";
import { spareRoom } from "./amsterdam-map-rooms.ts";
import { mainNetwork, simplifiedWays } from "./amsterdam-map-simplify.ts";
import { mapSites, stopGroups, type MapSite } from "./amsterdam-map-sites.ts";
import { STATIONSPLEIN } from "./amsterdam-map-station.ts";
import { passingTrains } from "./amsterdam-map-trains.ts";
import { tramLine } from "./amsterdam-map-trams.ts";
import type { DistrictFootprint } from "./street-district-footprints.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetBounds, StreetBuilding, StreetDistrict, StreetRoom, StreetScene, StreetSite } from "./street-scene.ts";
import { furnishTransit } from "./street-transit-world.ts";

const walkable = new Set(["main", "street", "service", "pedestrian", "footway", "steps"]);
const drivable = new Set(["main", "street", "service"]);
// Where visitors arrive.
const arrival = STATIONSPLEIN;

// A place's spot on the map: its site, door, curb and ride, and its floors, planned on first read.
interface PlacedSite {
  site: MapSite;
  centre: Point2;
  face: { at: Point2; normal: Point2 };
  entrance: Point3;
  curb: Point2;
  ride?: Point2 | undefined;
  stay?: Point2 | undefined;
  plan: StreetBuilding["plan"];
  footprint?: ReturnType<typeof lazyFootprint<StreetRoom>> | undefined;
}

// Everything a design's map layout works out that no drawing changes: the sites, doors, networks and floors.
export interface MapLayout { map: AmsterdamMap; districts: ReturnType<typeof cityPlaces>["districts"]; sites: Map<string, MapSite>;
  placed: PlacedSite[]; streetPaths: StreetScene["streetPaths"]; skip: Set<number>; landmarks: NonNullable<StreetScene["landmarks"]> }

// One layout per design on each thread: the layout preview, the drawn view and anything else on the page share it,
// and with it each building's floors, planned once.
let kept: { key: string; layout: MapLayout } | undefined;
export function amsterdamMapLayout(project: Society): MapLayout {
  const key = JSON.stringify(project), map = amsterdamMap();
  if (kept?.key === key && kept.layout.map === map) return kept.layout;
  const { places, districts } = cityPlaces(project);
  const sites = mapSites(map, places.values(), (place) => place.group?.description ?? "");
  const ways = simplifiedWays(map), rideWays = simplifiedWays(map, .9);
  // Doors and stops open only on the connected network, never on a stray courtyard path or driveway.
  const walkNet = mainNetwork(ways, (way) => walkable.has(way.kind) && !(way.flags & WAY_TUNNEL));
  const driveNet = mainNetwork(rideWays, (way) => drivable.has(way.kind) && !(way.flags & WAY_TUNNEL));
  const walks = new WayIndex(ways, (_, i) => walkNet.has(i));
  const drives = new WayIndex(rideWays, (_, i) => driveNet.has(i));
  const walkPins: [number, number, number, Point2][] = [], roadPins: [number, number, number, Point2][] = [];
  const pinWalk = (p: Point2, from: readonly Point2[] = [p]) => {
    const hit = walks.nearest(p, from);
    if (hit) walkPins.push([hit.way, hit.segment, hit.t, hit.at]);
    return hit;
  };
  // Each door gets a curb of its own on the street, so two neighbours never share one (a trip of no length).
  const rideKeys = new Set<string>();
  const pinRoad = (p: Point2): Point2 | undefined => {
    const hit = drives.nearest(p);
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

  const placed: PlacedSite[] = [], doors: MapAccess[] = [], skip = new Set<number>();
  for (const site of sites.values()) {
    const { place, ring } = site;
    if (ring.length < 3) continue;
    // The door: where the footprint comes nearest a walkable way.
    const centre = ringCentre(ring), curb = pinWalk(centre, ring.length > 40 ? ring.filter((_, i) => i % 4 === 0) : ring);
    if (!curb) continue;
    const face = nearestOnRing(curb.at, ring);
    const outward = site.cover ? -1 : 1;
    const doorAt: Point2 = [face.at[0] + face.normal[0] * .12 * outward, face.at[1] + face.normal[1] * .12 * outward];
    const entrance: Point3 = [doorAt[0], WALK_Y, doorAt[1]];
    const courtyard = site.building?.rings[1];
    const open = place.kind === "park" || !!site.cover;
    const stay = open ? insidePoint(courtyard ?? ring) : undefined;
    const ride = pinRoad(curb.at);
    // A building's floors follow its footprint and fill its height; a church whose rooms fit one floor is one tall
    // nave with them alongside, and a city hall seats its clerks in its great hall.
    const plan = place.plan as StreetBuilding["plan"];
    const nave = (place.use === "temple" || place.use === "church" || site.building?.use === "church") && plan.floors.length === 1
      && (plan.floors[0]?.length ?? 0) <= 6;
    const floors = nave ? [[{ type: "nave", name: "Nave", people: [], share: 6 }, ...plan.floors[0] ?? []]]
      : place.use === "city-hall" ? plan.floors.map((rooms) => rooms.map(greatHall)) : plan.floors;
    // Its floors are planned when the building is opened or the session seats its people, not as the world lays out.
    const footprint = site.building && !open && !isBuildingLayout(place.plan) ? lazyFootprint({
      rings: site.building.rings, door: face.at, base: .34, eave: eaveOf(site.building), kind: place.kind, scale: RESIDENT_SCALE, floors,
      spare: (floor, slot) => spareRoom(place.use, place.kind, floor, slot), ...(nave && { storeys: 1, rows: 1 as const }),
    }) : undefined;
    if (site.building) {
      skip.add(site.building.index);
      for (const part of site.building.parts ?? []) skip.add(part);
    }
    placed.push({ site, centre, face, entrance, curb: curb.at, ride, stay, plan, footprint });
    doors.push({ id: place.id, door: entrance, curb: curb.at, ...(ride && { ride }), ...(stay && { stay: [stay[0], WALK_Y, stay[1]] as Point3 }) });
  }

  const trams = tramLine(map, [...sites.values()], walks, walkPins);
  const stops = [...busStops(map, rideWays, [...sites.values()], walks, drives, walkPins, roadPins), ...trams?.stops ?? []];
  const gateCurb = pinWalk(arrival)!, gateRide = pinRoad(arrival);
  const gate: MapAccess = { id: project.id, door: [gateCurb.at[0], WALK_Y, gateCurb.at[1]], curb: gateCurb.at, ...(gateRide && { ride: gateRide }) };
  const streetPaths = mapNetwork({ id: project.id, ways, rideWays, doors, stops, gate, walkPins, roadPins, ...(trams && { track: trams.track }) });
  const layout: MapLayout = { map, districts, sites, placed, streetPaths, skip,
    landmarks: landmarks(map, skip, new Set([...places.values()].map((place) => place.name))) };
  kept = { key, layout };
  return layout;
}

export function amsterdamMapScene(project: Society, furniture = true, includeDistricts = furniture, dressing?: StreetDressing): StreetScene {
  const { map, districts, sites, placed, streetPaths, skip, landmarks } = amsterdamMapLayout(project);
  const mesh = citySolids(), buildings = new Map<string, StreetBuilding>(), siteOf = new Map<string, StreetSite>();
  const memberships = new Map<string, StreetSite[]>();
  for (const { site, centre, face, entrance, stay, plan, footprint } of placed) {
    const { place, ring } = site;
    const first = mesh.vertexCount;
    let top = 1.2;
    if (site.building) {
      top = drawPlaceBuilding(mesh, map, site.building, place.id, footprint?.levels, face.at);
      drawDoor(mesh, face.at, face.normal, .31);
    } else drawOpenGround(mesh, ring, place.id, site.cover?.kind === "garden" ? "#93bd7f" : "#c2b8a4");
    const [width, depth] = innerBox(ring, stay ?? centre);
    const at = stay ?? centre;
    const building: StreetBuilding = {
      id: place.id, name: place.name, kind: place.kind, use: place.use, members: place.members,
      plan: footprint ? { ...plan, get floors() { return footprint.floors(); } } : plan, ...(footprint && { frame: footprint.frame }),
      district: place.district, x: at[0], z: at[1], side: 1, ...(place.group && { group: place.group }),
      ...(place.cityArchitecture && { cityArchitecture: place.cityArchitecture }), childSkin: place.childSkin ?? null,
      shell: { width, depth, base: .34, height: Math.max(1, top - .34), first, end: mesh.vertexCount },
      entrance, anchor: [at[0], top + .4, at[1]], unitSites: [],
      ...(stay && { stay: [stay[0], WALK_Y, stay[1]] as Point3, rest: [], parkPaths: [] }),
    };
    if (site.building) dressing?.roofName(mesh, building);
    building.shell.end = mesh.vertexCount;
    const streetSite: StreetSite = { ...building, building, floor: 0 };
    building.unitSites = [streetSite];
    buildings.set(place.id, building);
    siteOf.set(place.id, streetSite);
    for (const person of place.members) memberships.set(person.id, [...memberships.get(person.id) ?? [], streetSite]);
  }

  const streetDistricts = new Map<string, StreetDistrict>(), footprints = new Map<string, DistrictFootprint>();
  for (const [id, district] of districts) {
    const own = [...sites.values()].filter((site) => site.place.district === id);
    if (!own.length) continue;
    const loop = grown(hull(own.flatMap((site) => site.ring)), 10);
    const [l, r, n, f] = loop.reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)],
      [Infinity, -Infinity, Infinity, -Infinity]);
    const bounds: StreetBounds = [l, r, n, f];
    streetDistricts.set(id, { id, name: district.name, bounds, places: own.map((site) => siteOf.get(site.place.id)!).filter(Boolean) });
    footprints.set(id, { id, name: district.name, loops: [loop], bounds, labelBounds: bounds, anchor: ringCentre(loop), groundY: .3,
      roofY: Math.max(...own.map((site) => buildings.get(site.place.id)?.anchor[1] ?? 1)) });
  }

  const city: StreetScene = {
    id: project.id, mesh, bounds: map.bounds, height: 12, attribution: map.attribution, scenery: passingTrains(map), landmarks, residentScale: RESIDENT_SCALE, buildings, places: siteOf, memberships,
    districts: streetDistricts, streetPaths, mapSkip: skip, waterPolygons: map.water.map((rings) => rings[0] ?? []),
    publicTransport: project.liveSession?.publicTransport, authoredServices: authoredPublicServices(project),
  };
  if (includeDistricts) city.districtFootprints = footprints;
  return furniture ? furnishTransit(city, project, dressing) : city;
}

// A city hall's clerks work in its great hall, the Burgerzaal, which runs from the hall to the outer wall.
const greatHall = (room: StreetRoom): StreetRoom =>
  room.people.length && (room.type === undefined || room.type === "office") ? { ...room, type: "council", name: "Burgerzaal", share: 3 } : room;

// One bus stop per district: the mapped bus or tram stop nearest its places that stands by a drivable street.
function busStops(map: AmsterdamMap, ways: readonly MapWay[], sites: MapSite[], walks: WayIndex, drives: WayIndex,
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
    pins.push({ id: "bus/" + district, mode: "bus", walk: walk.at, ride: chosen.road.at, heading: [b[0] - a[0], b[1] - a[1]] });
  }
  return pins;
}

// A convex loop pushed out from its centre by `distance`.
function grown(loop: Point2[], distance: number): Point2[] {
  const [cx, cz] = ringCentre(loop);
  return loop.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    return [x + (x - cx) / d * distance, z + (z - cz) / d * distance];
  });
}

// The names Amsterdammers use where the map's differ: the Stopera holds the city hall beside the opera.
const aliases: Readonly<Record<string, string>> = { "Nationale Opera en Ballet": "Stopera · Stadhuis en Opera" };

// Names a visitor would look for, not a building number, a car park or a chain hotel.
const notable = (name: string): boolean => name.length > 3 && !/^(gebouw|parking|uva)\b|\d{3}|hilton|hotel/i.test(name);

// The named landmarks of the map that are not places: the station, churches, civic halls and other buildings
// mapped in parts. One label per name, on its largest building.
function landmarks(map: AmsterdamMap, skip: ReadonlySet<number>, placeNames: ReadonlySet<string>): { name: string; at: Point3 }[] {
  const best = new Map<string, MapBuilding>();
  for (const b of map.buildings) {
    if (!b.name || skip.has(b.index) || placeNames.has(b.name) || b.partOf !== undefined || !notable(b.name)) continue;
    if (!(b.outline || b.use === "church" || b.use === "station" || b.use === "civic")) continue;
    const area = ringArea(b.rings[0] ?? []), known = best.get(b.name);
    if (area < 60 || (known && ringArea(known.rings[0] ?? []) >= area)) continue;
    best.set(b.name, b);
  }
  return [...best.values()].sort((a, b) => a.index - b.index).map((b) => {
    const top = Math.max(b.top, ...(b.parts ?? []).map((part) => map.buildings[part]?.top ?? 0));
    return { name: aliases[b.name!] ?? b.name!, at: [b.centre[0], top + .5, b.centre[1]] };
  });
}
