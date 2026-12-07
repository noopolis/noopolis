import { plainDressing, word } from "../../../contract/dressing.ts";
import type { WorldDressing } from "../../../contract/world-engine.ts";
import { HUB_STOP } from "./street-transit-hub.ts";
import { undergroundStationId, undergroundStationsOf } from "./city-map-underground.ts";
import { vehicleDescription, vehicleNames, type VehicleNames, type VehicleState } from "./vehicle-inspection.ts";

export type PlaceType = "region" | "neighborhood" | "building" | "park" | "transit" | "agent" | "vehicle";

export interface PlaceEntry {
  id: string;
  name: string;
  type: PlaceType;
  kind: string;
  x: number | null;
  z: number | null;
  detail: string;
  mode?: string;
  vehicleId?: string;
  terminal?: boolean;
  buildingId?: string;
  siteId?: string;
  floor?: number;
}

// The parts of a street scene the finder indexes.
type Bounds = readonly [number, number, number, number];
interface Area { id: string; name: string; parent?: string; bounds?: Bounds }
interface Region { x?: number; z?: number; type: string; name?: string }
interface Footprint { id: string; name: string; bounds: Bounds; loops: readonly (readonly (readonly [number, number])[])[]; anchor?: readonly number[] }
interface UnitSite { id: string; name: string; kind: string; floor: number }
interface Building {
  id: string; name: string; kind: string; x: number; z: number; use?: string; district?: string; cityId?: string;
  unitSites: readonly UnitSite[];
}
interface Station { id: string; name: string; at: readonly [number, number, number]; mode: string; terminal?: boolean; stop?: string }
interface Site { kind: string; id?: string; name?: string; building?: { id: string; x: number; z: number; district?: string } }
export interface IndexedCity {
  mapCity?: string;
  districts: ReadonlyMap<string, Area>;
  regions?: ReadonlyMap<string, Region>;
  districtFootprints?: ReadonlyMap<string, Footprint>;
  places: ReadonlyMap<string, unknown>;
  buildings: ReadonlyMap<string, Building>;
  transit?: { stations: ReadonlyMap<string, Station> } | null;
  memberships: ReadonlyMap<string, readonly Site[]>;
}
interface IndexedProject {
  id: string;
  name: string;
  people: readonly { id: string; name: string; role?: string }[];
  teams?: readonly { id: string; name: string }[];
}
export interface TrackedVehicle extends VehicleState { at: readonly number[] }

const order: Readonly<Record<PlaceType, number>> = { region: 1, neighborhood: 2, building: 3, park: 4, transit: 5, agent: 6, vehicle: 7 };
const alphabetic = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const fold = (text: unknown): string => String(text || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const detail = (...parts: (string | false | null | undefined)[]): string => [...new Set(parts.filter(Boolean))].join(" · ");
const label = (value: string | undefined): string => value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
const rank = (entry: PlaceEntry): number => entry.terminal ? 0 : order[entry.type];

// A transit hub stands beside the neighborhoods, so it borrows the nearest one's name.
function nearestArea(areas: readonly Footprint[], x: number, z: number): string | undefined {
  let best: string | undefined, distance = Infinity;
  for (const area of areas) {
    const [left, right, top, bottom] = area.bounds;
    const d = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - z, 0, z - bottom));
    if (d < distance) { distance = d; best = area.name; }
  }
  return best;
}

function districtAt(areas: readonly Footprint[], x: number, z: number): string | undefined {
  for (const area of areas) {
    const [left, right, top, bottom] = area.bounds;
    if (x < left || x > right || z < top || z > bottom) continue;
    // Crossing each ring covers islands and leaves courtyards or canals empty.
    let inside = false;
    for (const ring of area.loops) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j] ?? [0, 0], [bx, bz] = ring[i] ?? [0, 0];
        if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
      }
    }
    if (inside) return area.name;
  }
  return undefined;
}

const plurals: Readonly<Record<string, string>> = { bus: "buses", car: "cars", drive: "cars", bicycle: "bicycles", cycle: "bicycles", tram: "trams", train: "trains", cart: "carts" };

export function vehiclePlace(vehicle: TrackedVehicle, names: VehicleNames): PlaceEntry {
  const { name, kind } = vehicleDescription(vehicle, names);
  const vehicleId = vehicle.vehicleId;
  return { id: "@vehicle/" + vehicleId, ...(vehicleId === undefined ? {} : { vehicleId }), type: "vehicle", kind: kind.toLowerCase(),
    mode: vehicle.mode, name: vehicle.service ? name : name + "’s " + kind.toLowerCase(),
    detail: vehicle.service ? "Public " + kind.toLowerCase() + " service" : "Private vehicle",
    x: vehicle.at[0] ?? null, z: vehicle.at[2] ?? null };
}

// Every place, stop, agent and vehicle the finder can list, in the skin's words.
export function createPlaceIndex(city: IndexedCity, project: IndexedProject, vehicles?: ReadonlyMap<string, TrackedVehicle> | null,
  dressing: WorldDressing = plainDressing) {
  const entries: PlaceEntry[] = [], byId = new Map<string, PlaceEntry>();
  const districts = city.districts, regions = city.regions;
  const names = vehicleNames(project, null, dressing);
  // The skin's word for a district: a Roman Empire neighborhood is a province.
  const districtWord = word(dressing, "district", "neighborhood"), districtKind = districtWord.charAt(0).toUpperCase() + districtWord.slice(1);
  const areas = [...(city.districtFootprints?.values() || [])];
  // A regional city can contain smaller neighborhoods at the same point.
  if (regions) areas.sort((a, b) => Number(regions.has(a.id)) - Number(regions.has(b.id)));
  function add(entry: PlaceEntry) {
    if (byId.has(entry.id)) return;
    byId.set(entry.id, entry);
    entries.push(entry);
  }

  for (const area of districts.values()) {
    if (area.id === project.id || city.places.has(area.id)) continue;
    const region = regions?.get(area.id), footprint = city.districtFootprints?.get(area.id);
    const center = footprint?.anchor;
    const bounds = area.bounds;
    const x = region?.x ?? center?.[0] ?? (bounds && (bounds[0] + bounds[1]) / 2);
    const z = region?.z ?? center?.[1] ?? (bounds && (bounds[2] + bounds[3]) / 2);
    const parent = (area.parent && districts.get(area.parent)?.name) || project.name;
    add({ id: area.id, name: area.name, type: region ? "region" : "neighborhood", kind: region?.type || "district",
      x: Number.isFinite(x) ? x ?? null : null, z: Number.isFinite(z) ? z ?? null : null,
      detail: detail(region ? label(region.type) : districtKind, parent) });
  }

  for (const building of city.buildings.values()) {
    const { id, name, kind, x, z, unitSites, use } = building;
    const area = (building.district && districts.get(building.district)?.name) || (building.cityId && regions?.get(building.cityId)?.name);
    const type = kind === "park" ? "park" : "building";
    const useName = kind === "office" && use && use !== "office" ? label(use) : label(kind);
    const first = unitSites[0];
    const sameHome = unitSites.length === 1 && !!first && first.id !== id && first.name === name;
    if (!sameHome) add({ id, name, type, kind: use === "apartments" ? use : kind,
      x, z, buildingId: id, detail: detail(use === "apartments" ? "Apartments" : useName, area) });
    for (const site of unitSites) {
      if (site.id === id) continue;
      add({ id: site.id, name: site.name, type, kind: site.kind, x, z, buildingId: id, floor: site.floor,
        detail: detail(sameHome ? "Home" : name, !sameHome && "Floor " + (site.floor + 1), area) });
    }
  }

  for (const stop of city.transit?.stations.values() || []) {
    const [x, , z] = stop.at;
    const kind = stop.terminal ? "station" : stop.mode === "bus" ? "stop" : "platform";
    const role = stop.terminal ? "terminal" : kind;
    add({ id: stop.id, name: stop.name, type: "transit", kind, x, z, mode: stop.mode,
      ...(stop.terminal === undefined ? {} : { terminal: stop.terminal }),
      detail: detail(names.kind(stop.mode) + " " + role, districtAt(areas, x, z) || (stop.stop === HUB_STOP && nearestArea(areas, x, z))) });
  }

  if (city.mapCity) {
    for (const station of undergroundStationsOf(city.mapCity)) {
      const [x, z] = station.center;
      const lines = [...new Set(station.platforms.map((p) => p.lineRef))].join(", ");
      add({
        id: undergroundStationId(station.id),
        name: station.name,
        type: "transit",
        kind: "station",
        mode: "subway",
        terminal: true,
        x,
        z,
        detail: detail("Underground station", lines, districtAt(areas, x, z)),
      });
    }
  }

  for (const person of project.people) {
    const sites = city.memberships.get(person.id) || [];
    const site = sites.find((place) => place.kind === "house") || sites[0];
    const building = site?.building;
    // A static preview can locate a membership. A travelling or unplaced
    // agent needs an observed pose to put them elsewhere on the map.
    const x = building?.x ?? null, z = building?.z ?? null;
    add({ id: person.id, name: person.name, type: "agent", kind: "agent", x, z,
      ...(building ? { buildingId: building.id } : {}), ...(site?.id === undefined ? {} : { siteId: site.id }),
      detail: detail(person.role, site?.name, building?.district && districts.get(building.district)?.name) });
  }

  if (vehicles?.size) for (const vehicle of vehicles.values()) add(vehiclePlace(vehicle, names));

  entries.sort((a, b) => rank(a) - rank(b) || alphabetic.compare(a.name, b.name));
  return { entries, byId };
}

const synonyms: Readonly<Record<PlaceType, string>> = { region: "regions settlement settlements",
  neighborhood: "neighborhoods neighbourhood neighbourhoods district districts", building: "buildings",
  agent: "agents resident residents", park: "parks", transit: "public transport", vehicle: "vehicles" };

export function searchPlaces(entries: readonly PlaceEntry[], query = "", type = "all"): readonly PlaceEntry[] {
  const subset = !type || type === "all" ? entries : entries.filter((entry) => entry.type === type);
  const phrase = fold(query);
  if (!phrase) return subset;
  const words = phrase.split(" ");
  const matches: { entry: PlaceEntry; score: number }[] = [];
  for (const entry of subset) {
    const name = fold(entry.name);
    const vehicle = entry.type === "vehicle" && entry.mode && plurals[entry.mode];
    const rail = entry.mode === "train" || entry.mode === "tram" ? "rail railway" : "";
    const content = fold([name, entry.type, synonyms[entry.type], entry.kind, entry.mode, vehicle || "", rail, entry.detail, entry.id].join(" "));
    if (!words.every((word) => content.includes(word))) continue;
    const score = name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : 3;
    matches.push({ entry, score });
  }
  return matches.sort((a, b) => a.score - b.score).map((match) => match.entry);
}
