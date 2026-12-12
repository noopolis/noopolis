// The OpenStreetMap tag rules the city map bake (city-map-bake.ts) reads: what a building is used for, its roof and
// heights, and which kind of cover, way, stop or street furniture an element is. Pure functions of an element's tags.
import {
  CITY_UNIT, FURNITURE_KINDS, ROOF_SHAPES, type BuildingUse, type CoverKind, type FurnitureKind, type StopKind, type WayKind,
} from "../src/worlds/engines/street/layout/city-map-format.ts";

export type Tags = Record<string, string>;

export const metres = (value: string | undefined): number | undefined => {
  const parsed = Number.parseFloat((value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
};

export function buildingUse(t: Tags): BuildingUse {
  const b = t["building"] ?? t["building:part"] ?? "";
  if (b === "houseboat" || b === "boat" || b === "ship") return "houseboat";
  if (["church", "chapel", "cathedral", "synagogue", "mosque"].includes(b) || t["amenity"] === "place_of_worship") return "church";
  if (b === "train_station" || b === "transportation") return "station";
  if (["ruins", "construction"].includes(b)) return "ruin";
  if (["public", "civic", "government", "school", "university", "college", "museum", "hospital", "kindergarten",
    "fire_station", "library", "theatre"].includes(b) || t["historic"] === "castle") return "civic";
  if (["commercial", "retail", "office", "hotel", "kiosk", "supermarket"].includes(b)) return "shop";
  if (["industrial", "service", "shed", "garage", "garages", "roof", "warehouse", "greenhouse", "parking"].includes(b)) return "works";
  return "house";
}
export function roofShape(t: Tags): number {
  const shape = (t["roof:shape"] ?? "").replace("half-hipped", "hipped").replace("quadruple_saltbox", "hipped");
  const index = ROOF_SHAPES.indexOf(shape as never);
  return index < 0 ? 0 : index;
}
export function heights(t: Tags, use: BuildingUse, areaUnits = 0, hasCourtyard = false, aspect = 1, seed = 0): [top: number, base: number] {
  const levels = metres(t["building:levels"]), roofLevels = metres(t["roof:levels"]) ?? 0;
  let fallback = use === "houseboat" ? 3 : use === "works" ? 5 : use === "church" ? 22 : use === "station" ? 15 : 12;
  if (metres(t["height"]) === undefined && levels === undefined && (use === "house" || use === "shop" || use === "civic")) {
    const sqm = areaUnits * CITY_UNIT * CITY_UNIT;
    const step = (seed % 5) * 0.9;
    if (use === "civic") fallback = 16 + (seed % 4) * 1.2;
    else if (sqm < 25) fallback = 4.5 + (seed % 3) * 0.8;
    else if (hasCourtyard || sqm >= 340) fallback = 17 + (seed % 5) * 1.2;
    else if (sqm <= 85 && aspect <= 1.6 && seed % 4 === 0) fallback = 16 + (seed % 5) * 1.4;
    else fallback = 11 + step;
  }
  const rawTop = metres(t["height"]) ?? (levels !== undefined ? (levels + roofLevels) * 3.1 + 1 : fallback);
  const top = Math.max(1, rawTop > 0 ? rawTop : fallback);
  const minLevel = metres(t["building:min_level"]);
  const rawBase = metres(t["min_height"]) ?? (minLevel !== undefined ? minLevel * 3.1 : t["building"] === "roof" ? Math.max(0, top - 1) : 0);
  const base = Math.max(0, Math.min(rawBase, top - .5));
  return [Math.round(top * 10), Math.round(base * 10)];
}
// A building under the street (a metro station's hall) is left out: drawn, it would stand over the houses above it.
// Above-ground buildings that also declare underground levels (like Firenze SMN) are kept.
export const underground = (t: Tags): boolean =>
  (t["location"] === "underground" && !((metres(t["building:levels"]) ?? 0) > 0)) || (Number.parseInt(t["layer"] ?? "0", 10) || 0) < 0;
export const skipBuilding = (t: Tags): boolean => underground(t) || ["pier", "pivot_pier", "abutment"].includes(t["bridge:support"] ?? "") ||
  t["man_made"] === "stele" || t["memorial"] === "stele";
// Water under a vault (a canal run underground, as the Canal Saint-Martin beneath Boulevard Richard-Lenoir) is not
// open water: the street or square over it is the ground.
export const isWater = (t: Tags): boolean =>
  (t["natural"] === "water" || t["waterway"] === "riverbank" || t["landuse"] === "basin" ||
    t["golf"] === "water_hazard" || t["golf"] === "lateral_water_hazard") &&
  !underground(t) && !(t["tunnel"] && t["tunnel"] !== "no") && t["covered"] !== "yes";
// A park laid in concrete or stone (a plazoleta) is a square to walk on, not a lawn.
const paved = (t: Tags): boolean =>
  /^(paved|asphalt|concrete(:\w+)?|paving_stones|sett|cobblestone|unhewn_cobblestone|bricks?|stone|tiles|granite)$/.test(t["surface"] ?? "");
export function coverKind(t: Tags): CoverKind | null {
  if (t["building"] || isWater(t)) return null;
  if (t["man_made"] === "bridge") return "bridge";
  if (t["man_made"] === "pier") return "pier";
  if ((t["railway"] === "platform" || t["public_transport"] === "platform") && !underground(t)) return "platform";
  if (t["place"] === "square" || t["area:highway"] || (t["highway"] === "pedestrian" && t["area"] === "yes")) return "square";
  if (t["amenity"] === "parking" && (t["parking"] ?? "surface") === "surface") return "parking";
  if (t["leisure"] === "playground" || t["golf"] === "bunker") return "playground";
  if (t["leisure"] === "pitch") return "pitch";
  if (t["landuse"] === "flowerbed" || t["man_made"] === "planter") return "flowerbed";
  if (t["landuse"] === "forest" || ["wood", "scrub", "shrubbery"].includes(t["natural"] ?? "")) return "trees";
  if (t["leisure"] === "garden" || ["green", "tee"].includes(t["golf"] ?? "")) return "garden";
  if (["park", "dog_park", "golf_course"].includes(t["leisure"] ?? "") ||
    ["fairway", "rough", "driving_range"].includes(t["golf"] ?? "") ||
    ["grass", "meadow", "village_green", "recreation_ground"].includes(t["landuse"] ?? "") ||
    t["natural"] === "grassland") return paved(t) ? "square" : "grass";
  if (t["landuse"] === "construction") return "construction";
  return null;
}
export function wayKind(t: Tags): WayKind | null {
  const h = t["highway"] ?? "";
  if (/^(motorway|trunk|primary|secondary|tertiary)(_link)?$/.test(h)) return "main";
  if (["residential", "unclassified", "living_street"].includes(h)) return "street";
  if (h === "service") return ["driveway", "parking_aisle", "emergency_access"].includes(t["service"] ?? "") ? null : "service";
  if (h === "pedestrian") return "pedestrian";
  if (["footway", "path", "track", "bridleway"].includes(h))
    return ["sidewalk", "crossing", "traffic_island"].includes(t["footway"] ?? "") ? null : "footway";
  if (h === "steps") return "steps";
  if (h === "cycleway") return "cycleway";
  if (h === "busway") return "busway";
  return null;
}
export const layered = (t: Tags): number => Math.max(-3, Math.min(3, Number.parseInt(t["layer"] ?? "0", 10) || 0));
export function stopKind(t: Tags): StopKind | null {
  if (t["railway"] === "station" && t["station"] === "subway") return "metro";
  if (t["railway"] === "station" || t["railway"] === "halt") return "station";
  if (t["railway"] === "tram_stop") return "tram";
  if (t["highway"] === "bus_stop") return "bus";
  if (t["amenity"] === "ferry_terminal") return "ferry";
  return null;
}
export function furnitureKind(t: Tags): number {
  const kind: FurnitureKind | null = t["highway"] === "street_lamp" ? "lamp" : t["amenity"] === "bench" ? "bench" :
    t["barrier"] === "bollard" ? "bollard" : t["amenity"] === "bicycle_parking" ? "bike-rack" : t["amenity"] === "waste_basket" ? "bin" :
    t["highway"] === "crossing" ? "crossing" : t["highway"] === "traffic_signals" ? "signals" : null;
  return kind ? FURNITURE_KINDS.indexOf(kind) : -1;
}
