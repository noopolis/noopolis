// Generic data-driven urban streetscape zoning and building classification from city.json and areas.geo.json.
// Resolves districts from projected GeoJSON polygons (zero hardcoded coordinates), buried-cable zones and
// elevated rail viaduct shop corridors from lat/lon bounds in city.json, and deterministic building profiles.
// Pure layout module: no three.js or DOM.
import type { CityStreetscape } from "@noopolis/model";
import { inFootprint, ringArea } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { cityById, type City } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

export type CityBuildingKind =
  | "office-tower"
  | "wooden-house"
  | "pencil-zakkyo"
  | "manshon"
  | "commercial"
  | "civic"
  | "shrine"
  | "works"
  | "station";

export interface CityBuildingProfile {
  district: string;
  kind: CityBuildingKind;
  area: number;
  shortSide: number;
  longSide: number;
  narrow: boolean;
  /** Whether a small backstreet wooden house wears a pitched tiled roof. */
  pitchedRoof: boolean;
  /** Whether the building stands in a dense commercial signage district. */
  commercialZone: boolean;
}

interface DistrictPolygon {
  id: string;
  ring: readonly Point2[];
  box: readonly [number, number, number, number];
  centre: Point2;
}

interface ProjectedBox {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

interface CompiledStreetscape {
  config: CityStreetscape;
  districts: readonly DistrictPolygon[];
  corporate: ReadonlySet<string>;
  commercial: ReadonlySet<string>;
  backstreet: ReadonlySet<string>;
  quiet: ReadonlySet<string>;
  buriedDistricts: ReadonlySet<string>;
  buriedBoxes: readonly ProjectedBox[];
  viaducts: readonly ProjectedBox[];
  monuments: readonly CityMonument[];
}

/** A free-standing monument on the map: its id, the builder that draws it and where it stands. */
export interface CityMonument { id: string; builder: string; at: Point2 }

const compiledCache = new Map<string, CompiledStreetscape | null>();
const profileCache = new WeakMap<MapBuilding, CityBuildingProfile>();

const hashIndex = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

function projectBox(city: City, id: string, bounds: readonly [number, number, number, number]): ProjectedBox {
  const [south, west, north, east] = bounds;
  const [ax, az] = city.projection.point([south, west]);
  const [bx, bz] = city.projection.point([north, east]);
  return { id, x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
}

function compileCity(cityId: string): CompiledStreetscape | null {
  const cached = compiledCache.get(cityId);
  if (cached !== undefined) return cached;
  let city: City;
  try {
    city = cityById(cityId);
  } catch {
    compiledCache.set(cityId, null);
    return null;
  }
  const config = city.definition.streetscape;
  if (!config) {
    compiledCache.set(cityId, null);
    return null;
  }
  const districts: DistrictPolygon[] = [];
  for (const area of city.areas) {
    if (area.role !== "district" || !area.ring || area.ring.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, sx = 0, sz = 0;
    for (const [x, z] of area.ring) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
      sx += x; sz += z;
    }
    districts.push({ id: area.id, ring: area.ring, box: [x0, x1, z0, z1], centre: [sx / area.ring.length, sz / area.ring.length] });
  }
  const compiled: CompiledStreetscape = {
    config,
    districts,
    corporate: new Set(config.corporateDistricts ?? []),
    commercial: new Set(config.commercialDistricts ?? []),
    backstreet: new Set(config.backstreetDistricts ?? []),
    quiet: new Set(config.quietDistricts ?? []),
    buriedDistricts: new Set(config.buriedCableDistricts ?? []),
    buriedBoxes: (config.buriedCableBoxes ?? []).map((b, i) => projectBox(city, String(i), b)),
    viaducts: (config.viaductShops ?? []).map((v) => projectBox(city, v.id, v.bounds)),
    monuments: (config.monuments ?? []).map(({ id, builder, at }) => ({ id, builder, at: city.projection.point(at) })),
  };
  compiledCache.set(cityId, compiled);
  return compiled;
}

/** Optional streetscape feature configuration from a city's city.json, or undefined if none declared. */
export const cityStreetscape = (cityId: string): CityStreetscape | undefined => compileCity(cityId)?.config;

/** Whether a city enables any street-level detail features on near-camera detail tiles. */
export function hasStreetscapeDetail(cityId: string): boolean {
  const s = cityStreetscape(cityId);
  if (!s) return false;
  return !!(s.utilityPoles || s.vendingMachines || s.lanternAlleys || s.guardrails || s.bicycleClusters || s.viaductShops?.length ||
    s.litfassColumns || s.metroEntrances || s.portenoPavement || s.monuments?.length);
}

/** The city's free-standing monuments, placed on its map. */
export const cityMonuments = (cityId: string): readonly CityMonument[] => compileCity(cityId)?.monuments ?? [];

/** Resolves a scene point (x, z) to its district id from projected areas.geo.json polygons. */
export function cityDistrictAt(cityId: string, x: number, z: number): string {
  const compiled = compileCity(cityId);
  if (!compiled || !compiled.districts.length) return "";
  let hit = "", hitD2 = Infinity;
  for (const d of compiled.districts) {
    if (x >= d.box[0] && x <= d.box[1] && z >= d.box[2] && z <= d.box[3] && inFootprint([x, z], [d.ring])) {
      const dx = x - d.centre[0], dz = z - d.centre[1], d2 = dx * dx + dz * dz;
      if (d2 < hitD2) { hitD2 = d2; hit = d.id; }
    }
  }
  if (hit) return hit;
  // Fallback for buildings in outer map slivers outside district polygons: nearest district centroid.
  let best = compiled.districts[0]!.id, bestD2 = Infinity;
  for (const d of compiled.districts) {
    const dx = x - d.centre[0], dz = z - d.centre[1], d2 = dx * dx + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; best = d.id; }
  }
  return best;
}

/** Whether overhead cables are buried at (x, z) according to the city's streetscape config. */
export function isBuriedCablePoint(cityId: string, x: number, z: number): boolean {
  const compiled = compileCity(cityId);
  if (!compiled) return true;
  if (compiled.buriedDistricts.has(cityDistrictAt(cityId, x, z))) return true;
  for (const b of compiled.buriedBoxes) {
    if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return true;
  }
  return false;
}

/** Viaduct shop corridor id at (x, z) from projected city.json bounds, or null. */
export function viaductShopCorridorAt(cityId: string, x: number, z: number): string | null {
  const compiled = compileCity(cityId);
  if (!compiled) return null;
  for (const v of compiled.viaducts) {
    if (x >= v.x0 && x <= v.x1 && z >= v.z0 && z <= v.z1) return v.id;
  }
  return null;
}

/** Deterministic building profile from mapped footprint, height, use and city streetscape data (cached). */
export function classifyCityBuilding(cityId: string, building: MapBuilding): CityBuildingProfile {
  const cached = profileCache.get(building);
  if (cached) return cached;
  const profile = computeProfile(cityId, building);
  profileCache.set(building, profile);
  return profile;
}

function computeProfile(cityId: string, building: MapBuilding): CityBuildingProfile {
  const compiled = compileCity(cityId);
  const [cx, cz] = building.centre;
  const district = cityDistrictAt(cityId, cx, cz);
  const outer = building.rings[0] ?? [];
  const area = outer.length >= 3 ? Math.abs(ringArea(outer)) : 0;
  const dx = building.box[1] - building.box[0], dz = building.box[3] - building.box[2];
  const shortSide = Math.min(dx, dz), longSide = Math.max(dx, dz);
  const narrow = shortSide < 4.4 || (area > 0 && area < 28);
  const h = hashIndex(building.index);
  const { use, top } = building;
  const corporate = !!compiled?.corporate.has(district);
  const commercialZone = !!compiled?.commercial.has(district);
  const backstreet = !!compiled?.backstreet.has(district);

  if (use === "station") return { district, kind: "station", area, shortSide, longSide, narrow, pitchedRoof: false, commercialZone: false };
  if (use === "church") return { district, kind: "shrine", area, shortSide, longSide, narrow, pitchedRoof: true, commercialZone: false };
  if (use === "works" || use === "ruin") return { district, kind: "works", area, shortSide, longSide, narrow, pitchedRoof: false, commercialZone: false };
  if (use === "civic") return { district, kind: "civic", area, shortSide, longSide, narrow, pitchedRoof: false, commercialZone: false };

  // Genuine high-rise towers (> 43 m) or large corporate offices in declared corporate districts.
  if (top > 18 || (corporate && (area >= 48 || top >= 11))) {
    return { district, kind: "office-tower", area, shortSide, longSide, narrow, pitchedRoof: false, commercialZone: false };
  }

  // Older two-storey wooden houses in declared backstreet districts (avoiding buried-cable main showcase spines).
  const smallLow = area > 1.2 && area < 18 && shortSide < 4.1 && top <= 5.4;
  const inBuriedSpine = compiled ? compiled.buriedBoxes.some((b) => cx >= b.x0 && cx <= b.x1 && cz >= b.z0 && cz <= b.z1) : false;
  if (backstreet && !inBuriedSpine && use === "house" && smallLow && (building.roof === "gabled" || building.roof === "hipped" || h % 10 < 5)) {
    return { district, kind: "wooden-house", area, shortSide, longSide, narrow: true, pitchedRoof: true, commercialZone: false };
  }

  // Narrow pencil buildings and mixed-use zakkyo commercial buildings.
  const zakkyoCandidate =
    use === "shop" ||
    (commercialZone && (narrow || (area < 65 && h % 3 !== 0))) ||
    (backstreet && narrow && h % 3 === 0);
  if (zakkyoCandidate && area < 95) {
    return { district, kind: "pencil-zakkyo", area, shortSide, longSide, narrow, pitchedRoof: false, commercialZone };
  }

  // Larger mid-rise commercial/department blocks.
  if (area >= 55 && (commercialZone || corporate || use === "shop")) {
    return { district, kind: "commercial", area, shortSide, longSide, narrow: false, pitchedRoof: false, commercialZone };
  }

  // Residential concrete-tile apartment mid-rises with balconies and laundry.
  return { district, kind: "manshon", area, shortSide, longSide, narrow, pitchedRoof: false, commercialZone: false };
}

const PLACE_CERAMIC = ["#e2ddd3", "#d4cbb9", "#c2c4c0", "#cfc9be", "#b5b8b4", "#a87964"];
const PLACE_WOOD = ["#4b3e33", "#5c4d3f", "#3e352d"];

/** Wall, roof and pitch style for a non-landmark placed building when a city declares buildingDressing, else null. */
export function streetscapePlaceLook(
  cityId: string,
  building: MapBuilding,
  seed: number,
): { wall: string; roof: string; pitched: boolean } | null {
  if (!cityStreetscape(cityId)?.buildingDressing) return null;
  const profile = classifyCityBuilding(cityId, building);
  if (profile.kind === "wooden-house") return { wall: PLACE_WOOD[seed % PLACE_WOOD.length]!, roof: "#363a3e", pitched: true };
  if (profile.kind === "office-tower") return { wall: seed % 2 === 0 ? "#536877" : "#c8c2b6", roof: "#6c7176", pitched: false };
  if (profile.kind === "civic") return { wall: "#bdb5a6", roof: "#6d7176", pitched: false };
  if (profile.kind === "shrine") return { wall: "#5b483a", roof: "#3b3f43", pitched: true };
  return { wall: PLACE_CERAMIC[seed % PLACE_CERAMIC.length]!, roof: "#787c80", pitched: false };
}
