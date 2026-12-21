// Any building of the Amsterdam map opened for a look inside, the way a place opens: its floors laid out on its real
// footprint by the same footprint floor system (frame, storeys from its height, rooms cut from the outline) and
// furnished by what it is. Homes get flats, shops a shop floor with stock rooms above, offices offices, churches one
// tall nave, houseboats one small cabin floor, works a workshop or stores, stations a concourse (Centraal Station
// also its platform level). No one lives there: a visit is a view only and never reaches the simulation.
import { cabinFloor } from "./city-canal-level.ts";
import {
  citySolids, inFootprint, ringArea, footprintGrid, planFootprint, storeysOf, frameBox,
} from "../../../shared/layout/index.ts";
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "@noopolis/model";
import { buenosAiresHouseTitle } from "./buenos-aires-homes.ts";
import { homePlan, typologyOf } from "./city-map-homes.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { PEOPLE_SCALE, RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { pickMapBuilding, prismOf, type Vec3 } from "./city-map-pick.ts";
import { drawMapBuilding, eaveOf, windowColumns } from "./city-map-places.ts";
import { landmarkFootprint } from "./city-landmark-types.ts";
import { landmarkRings, mapLandmark, type MapLandmark } from "./city-map-landmarks.ts";
import { drawParts, partEave, standsOn } from "./city-map-parts.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { room, spareRoom } from "./city-map-rooms.ts";
import { isRomanCity, romanBuildingTitle, romanPlanOf } from "./roman-map-visit.ts";
import { grandStation, stationFixtures } from "./city-map-station.ts";
import { buildUndergroundStationVisit, findUndergroundStation, parseUndergroundStationId } from "./city-map-underground.ts";
import { cityById } from "./city-registry.ts";
import { homeFinish } from "./city-home-finishes.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetBuilding, StreetRoom } from "./street-scene.ts";
import { pompeiiSacredTitle } from "./pompeii-sacred-titles.ts";

const PREFIX = "map/", BASE = .34;

export const mapBuildingId = (index: number): string => PREFIX + index;
export function mapBuildingIndex(id: string | null | undefined): number | undefined {
  if (!id?.startsWith(PREFIX)) return undefined;
  const index = Number(id.slice(PREFIX.length));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

// A building's walls and roof, as the view paints them.
export type ShellPaint = (b: MapBuilding) => [wall: Material, roof: Material];

export interface MapVisit {
  building: StreetBuilding;
  // The opened building's walls and roof, tagged with its id: what the cutaway lifts away floor by floor.
  shell: CitySolids;
}

export interface MapVisits {
  // The id of the building a view ray meets first, or null.
  pick(origin: Vec3, toward: Vec3): string | null;
  // What a building is called, for a tooltip.
  title(id: string): string | undefined;
  open(id: string): MapVisit | undefined;
}

/** The map's buildings, but for those in `skip` (the places), opened on demand. */
export function mapVisits(map: CityMap, skip: ReadonlySet<number>, paint: ShellPaint = plainPaint): MapVisits {
  const ruled = (b: MapBuilding): boolean => !!b.outline || skip.has(b.index) || (b.partOf !== undefined && skip.has(b.partOf));
  // A part opens as the whole it belongs to.
  const whole = (id: string): MapBuilding | undefined => {
    const b = map.buildings[mapBuildingIndex(id) ?? -1];
    return b?.partOf !== undefined ? map.buildings[b.partOf] : b;
  };
  const ringsOf = (b: MapBuilding): readonly (readonly Point2[])[] => mapLandmark(map, b)?.rings?.(map, b) ?? b.rings;
  return {
    pick(origin, toward) {
      const b = pickMapBuilding(map, origin, toward, ruled, ringsOf);
      return b ? mapBuildingId(b.partOf ?? b.index) : null;
    },
    title: (id) => {
      if (parseUndergroundStationId(id)) return findUndergroundStation(map.city, { stationId: id })?.name;
      const b = whole(id);
      return b && mapBuildingTitle(map, b);
    },
    open: (id) => {
      if (parseUndergroundStationId(id)) {
        const station = findUndergroundStation(map.city, { stationId: id });
        return station ? buildUndergroundStationVisit(map, station) : undefined;
      }
      const b = whole(id);
      return b && visit(map, b, paint);
    },
  };
}

const plainPaint: ShellPaint = (b) => [b.use === "church" ? "#5b3a32" : "#7a3529", b.use === "church" ? "#3f4a4c" : "#3b3f45"];

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((index) => map.buildings[index]!).filter(Boolean) : [b];

const isBuenosAires = (cityId: string): boolean => cityId === "buenos-aires" || cityId === "buenos-aires-almagro";

/** What a map building is called: its mapped name, else its local kind ("Canal house", "Casa chorizo", "Shop"). */
export function mapBuildingTitle(map: CityMap, b: MapBuilding): string {
  const disputed = pompeiiSacredTitle(map, b);
  if (disputed) return disputed;
  if (b.name) return b.name;
  const area = ringArea(b.rings[0] ?? []);
  if (isRomanCity(map.city)) return romanBuildingTitle(map.city, b, area);
  switch (b.use) {
    case "house":
      if (map.city === "florence") return area < 40 ? "Casa a schiera" : "Palazzo";
      if (isBuenosAires(map.city)) {
        const typology = typologyOf(cityById(map.city), b);
        return buenosAiresHouseTitle(typology?.id, area, (b.top - b.base) * CITY_UNIT);
      }
      if (map.city === "amsterdam") return area < 40 ? "Canal house" : "Apartment block";
      return area < 40 ? "Townhouse" : "Apartment block";
    case "shop": return "Shop";
    case "church": return "Church";
    case "civic": return "Office building";
    case "works": return area > 120 ? "Warehouse" : "Workshop";
    case "houseboat": return "Houseboat";
    case "station": return piecesOf(map, b).some((piece) => piece.name) ? "Station" : "Station building";
    default: return "Ruin";
  }
}

// One flat a floor, or the start of one on a small floor: living room, kitchen, bedroom and bathroom in turn. The
// footprint fills the rest of each floor with more (city-map-rooms.ts).
const flats = (count: number, cityId: string): StreetRoom[] => isBuenosAires(cityId)
  ? [room("living", "Living comedor"), room("kitchen", "Cocina"), room("bedroom", "Dormitorio"), room("bath", "Baño")].slice(0, count)
  : Array.from({ length: count }, (_, i) => spareRoom("house", "house", 0, i));

interface Plan { floors: StreetRoom[][]; storeys?: number; rows?: 1 | 2; eave?: number; fill?: boolean; what: string }

// The floors a building gets for what it is: the rooms it must have, in order; the footprint fills each floor out.
function planOf(b: MapBuilding, storeys: number, area: number, cityId: string): Plan {
  const perFloor = area < 10 ? 2 : area < 25 ? 3 : 4;
  const each = (make: (floor: number) => StreetRoom[]): StreetRoom[][] => Array.from({ length: storeys }, (_, floor) => make(floor));
  switch (b.use) {
    case "house": return { floors: each(() => flats(perFloor, cityId)), what: isBuenosAires(cityId) ? "Porteño flats" : "Flats" };
    case "shop": return {
      floors: each((floor) => floor === 0 ? [room("shop-floor", "Shop", 3), room("storage", "Stock room")]
        : floor === 1 ? [room("storage", "Stock room")] : flats(perFloor, cityId)),
      what: "A shop with stock rooms above",
    };
    case "civic": return {
      floors: each((floor) => floor === 0 ? [room("reception", "Reception"), room("spare-office", "Offices"), room("meeting", "Meeting room")]
        : [room("spare-office", "Offices"), room(floor % 2 ? "meeting" : "breakroom", floor % 2 ? "Meeting room" : "Break room")]),
      what: "Offices",
    };
    case "church": return { floors: [area < 20 ? [room("nave", "Nave")] : [room("nave", "Nave", 6), room("storage", "Sacristy")]], storeys: 1, rows: 1,
      what: "A church" };
    case "houseboat": return { floors: [[room("living", "Saloon"), room("bedroom", "Cabin")]], storeys: 1, what: "A houseboat" };
    case "works": return {
      floors: each((floor) => floor === 0 ? [room("workshop", "Workshop", 3), room("storage", "Stores")] : [room("storage", "Storage"), room("storage", "Storage")]),
      what: "A workshop and stores",
    };
    case "station": return grandStation(b) ? {
      floors: [[room("ticket-hall", "Ticket hall", 3), room("shop-floor", "Shops", 2), room("cafe", "Café"), room("waiting", "Waiting area", 2),
        room("passage", "West passage", 2), room("passage", "Middle passage", 2), room("passage", "East passage", 2), room("passage", "IJ passage", 2)], []],
      storeys: 2, rows: 1, eave: BASE + 5, fill: false, what: "The station concourse and platforms",
    } : {
      floors: [area < 30 ? [room("ticket-hall", "Ticket hall"), room("waiting", "Waiting area")]
        : [room("ticket-hall", "Ticket hall", 2), room("waiting", "Waiting area"), room("cafe", "Kiosk")],
      ...storeys > 1 ? [[room("spare-office", "Station offices"), room("breakroom", "Staff room")]] : []],
      storeys: Math.min(2, storeys), what: "A station",
    };
    default: return { floors: [[room("storage", "Ruins")]], storeys: 1, what: "A ruin" };
  }
}

// Where the street door is: the middle of the longest outer wall with no neighbour against it.
function streetDoor(map: CityMap, b: MapBuilding, pieces: readonly MapBuilding[]): Point2 {
  const ring = b.rings[0] ?? [], own = new Set([b.index, ...pieces.map((piece) => piece.index)]);
  let best: Point2 = ring[0] ?? [0, 0], longest = -1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (length < 1e-6) continue;
    const mid: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], nx = (c[1] - a[1]) / length, nz = -(c[0] - a[0]) / length;
    const out = inFootprint([mid[0] + nx * .2, mid[1] + nz * .2], b.rings) ? -1 : 1;
    const step: Point2 = [mid[0] + out * nx * .5, mid[1] + out * nz * .5];
    const free = !map.buildingsNear(step[0], step[1]).some((other) => !own.has(other.index) && !other.outline && inFootprint(step, other.rings));
    const score = length * (free ? 1 : .01);
    if (score > longest) [best, longest] = [mid, score];
  }
  return best;
}

// A great landmark opened: its own exterior as the shell, its own program inside.
function landmarkVisit(map: CityMap, b: MapBuilding, landmark: MapLandmark, door: Point2, floor: number, name: string): MapVisit {
  const id = mapBuildingId(b.index), own = landmark.plan(map, b, []), kind = b.use === "house" ? "house" : "office";
  const cityArchitecture = isRomanCity(map.city) ? "roman" : undefined;
  const rings = landmarkRings(map, b, landmark);
  const visitDoor = rings === b.rings || !rings[0]?.length ? door : nearestOnRing(door, rings[0]).at;
  const footprint = planFootprint({ rings, door: visitDoor, base: floor, eave: own.eave, kind, scale: RESIDENT_SCALE, body: PEOPLE_SCALE, rows: 2,
    ...landmarkFootprint(own) });
  const shell = citySolids();
  shell.tag(id);
  const top = landmark.draw(shell, map, b), { frame } = footprint, [l, r, n, f] = frameBox(frame), x = (l + r) / 2, z = (n + f) / 2;
  const building: StreetBuilding = {
    id, name, kind, use: b.use, members: [], plan: { floors: footprint.floors }, frame, district: "", x, z, side: 1, childSkin: null,
    ...(cityArchitecture && { cityArchitecture }),
    shell: { width: r - l, depth: f - n, base: floor, height: Math.max(1, top - floor), first: 0, end: 0 },
    entrance: [visitDoor[0], WALK_Y, visitDoor[1]], anchor: [x, top + .4, z], unitSites: [], visit: own.what, finish: own.finish,
  };
  return { building, shell };
}

function visit(map: CityMap, b: MapBuilding, paint: ShellPaint): MapVisit | undefined {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return undefined;
  const id = mapBuildingId(b.index), pieces = piecesOf(map, b), area = ringArea(outer);
  const top = b.use === "houseboat" ? prismOf(b, map.city)[1] : Math.max(...pieces.map((piece) => piece.top));
  const floor = b.use === "houseboat" ? cabinFloor(map.city) + .04 : BASE + Math.min(...pieces.map((piece) => piece.base));
  // Storeys fill the parts on the ground up to their eaves; a lantern or spire on the roof adds none.
  const grounded = pieces.filter((piece) => !standsOn(piece, pieces));
  const eave = b.use === "houseboat" ? top : b.parts?.length ? Math.max(...grounded.map(partEave)) : Math.max(...pieces.map((piece) => eaveOf(piece, map.city)));
  const city = cityById(map.city);
  const door = grandStation(b) ? nearestOnRing(city.arrival, outer).at : streetDoor(map, b, pieces), kind = b.use === "house" || b.use === "houseboat" ? "house" : "office";
  const landmark = mapLandmark(map, b);
  if (landmark) return landmarkVisit(map, b, landmark, door, floor, mapBuildingTitle(map, b));
  // A home is laid out as the kind of house it is (city-map-homes.ts), any other building by its use.
  const roman = isRomanCity(map.city);
  const home = b.use === "house" ? homePlan(city, b, footprintGrid({ rings: b.rings, door, base: floor, eave, kind, scale: RESIDENT_SCALE, body: PEOPLE_SCALE })) : undefined;
  const fallbackType = b.use === "house" ? typologyOf(city, b)?.id : undefined;
  const romanPlan = !home && roman ? romanPlanOf(b, storeysOf(floor, eave), area, map) : undefined;
  const plan: Plan = home ?? romanPlan ?? planOf(b, storeysOf(floor, eave), area, map.city);
  const finish = romanPlan?.finish ?? homeFinish(home?.type ?? fallbackType ?? "");
  const visitFixtures = home?.fixtures ?? romanPlan?.fixtures;
  const footprint = planFootprint({
    rings: b.rings, door, base: floor, eave: plan.eave ?? eave, kind, scale: RESIDENT_SCALE, body: PEOPLE_SCALE, floors: plan.floors,
    spare: home?.spare ?? romanPlan?.spare ?? ((level, slot) => spareRoom(b.use, kind, level, slot)), ...(plan.storeys && { storeys: plan.storeys }),
    ...(plan.rows && { rows: plan.rows }), ...(plan.fill === false && { fill: false }),
    ...(romanPlan?.openFloors && { openFloors: romanPlan.openFloors }),
    ...(romanPlan?.noStubs && { noStubs: true }),
    ...(visitFixtures && { fixtures: visitFixtures }), ...(home && { windows: windowColumns(map, b) }),
  });
  const { frame } = footprint;
  if (b.use === "station" && grandStation(b)) frame.fixtures = stationFixtures(map, b, frame, footprint.floors[0] ?? []);
  const shell = citySolids();
  shell.tag(id);
  // Walls reach at least the top floor's ceiling, so no roof lies across a floor (a train shed under the platforms).
  const roofline = frame.levels.at(-1) ?? top, raised = (piece: MapBuilding): number => Math.max(piece.top, roofline + .1);
  // A train shed is glass the view draws over the tracks (three/city-train-sheds.ts), not a part of the shell.
  if (b.parts?.length) drawParts(shell, b, pieces.filter((piece) => !piece.shed), roofline + .1, paint);
  else drawMapBuilding(shell, { ...b, top: b.use === "houseboat" ? top : raised(b) }, ...paint(b), map.city);
  const [l, r, n, f] = frameBox(frame), x = (l + r) / 2, z = (n + f) / 2;
  const name = mapBuildingTitle(map, b);
  const building: StreetBuilding = {
    id, name, kind, use: b.use, members: [], plan: { floors: footprint.floors }, frame, district: "", x, z, side: 1, childSkin: null,
    ...(roman && { cityArchitecture: "roman" }),
    shell: { width: r - l, depth: f - n, base: floor, height: Math.max(1, top - floor), first: 0, end: 0 },
    entrance: [door[0], WALK_Y, door[1]], anchor: [x, top + .4, z], unitSites: [], visit: plan.what,
    ...(finish && { finish }),
  };
  return { building, shell };
}
