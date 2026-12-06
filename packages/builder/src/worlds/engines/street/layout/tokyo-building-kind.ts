// Deterministic Tokyo urban zoning and building archetype classification from mapped geometry and coordinates.
// Keeps Marunouchi/Otemachi corporate glass-and-stone towers where they really stand while classifying Ginza,
// Yurakucho, Kanda, Nihonbashi and Ningyocho into wooden backstreet houses, narrow pencil/zakkyo buildings,
// manshon apartment blocks and commercial mid-rises. Pure layout module: no three.js or DOM.
import type { MapBuilding } from "./city-map-data.ts";
import { ringArea } from "../../../shared/layout/footprint-geometry.ts";

export type TokyoZone = "kokyo" | "marunouchi" | "ginza" | "kanda" | "nihonbashi" | "ningyocho";

export type TokyoBuildingKind =
  | "office-tower"
  | "wooden-house"
  | "pencil-zakkyo"
  | "manshon"
  | "commercial"
  | "civic"
  | "shrine"
  | "works"
  | "station";

export interface TokyoBuildingProfile {
  zone: TokyoZone;
  kind: TokyoBuildingKind;
  area: number;
  shortSide: number;
  longSide: number;
  narrow: boolean;
  /** Whether a small backstreet wooden house wears a pitched kawara tiled roof. */
  pitchedKawara: boolean;
  /** Whether the building is in a dense neon/zakkyo commercial corridor. */
  neonZone: boolean;
}

const hashIndex = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** Maps a Tokyo scene point (units from Tokyo Station origin) to its real urban district zone. */
export function tokyoZoneAt(x: number, z: number): TokyoZone {
  if (z < -365) return "kanda";
  if (x < -220 && z < 365) return "kokyo";
  if (x > 350) return "ningyocho";
  if (z > 215 && x >= -240) return "ginza";
  if (x >= -230 && x <= 55 && z <= 255) return "marunouchi";
  return "nihonbashi";
}

/** True inside the Marunouchi / Otemachi / Imperial Palace buried-cable showcase area (no overhead poles). */
export function isBuriedCableZone(x: number, z: number): boolean {
  const zone = tokyoZoneAt(x, z);
  if (zone === "kokyo" || zone === "marunouchi") return true;
  // Ginza Chuo-dori showcase spine (between x = -110 and x = 25, z = 240..560) has buried cables on main avenues.
  return zone === "ginza" && x > -115 && x < 20 && z > 240 && z < 560;
}

/** True along the Yurakucho or Kanda elevated JR viaduct corridors (gado-shita arcade stretches). */
export function isViaductCorridor(x: number, z: number): "yurakucho" | "kanda" | null {
  if (z >= 130 && z <= 565 && x >= -335 && x <= -35) return "yurakucho";
  if (z <= -95 && z >= -855 && x >= -95 && x <= 115) return "kanda";
  return null;
}

const profileCache = new WeakMap<MapBuilding, TokyoBuildingProfile>();

/** Deterministic building profile from mapped footprint, height, use and location (cached per building). */
export function classifyTokyoBuilding(building: MapBuilding): TokyoBuildingProfile {
  const cached = profileCache.get(building);
  if (cached) return cached;
  const profile = computeTokyoProfile(building);
  profileCache.set(building, profile);
  return profile;
}

function computeTokyoProfile(building: MapBuilding): TokyoBuildingProfile {
  const [cx, cz] = building.centre;
  const zone = tokyoZoneAt(cx, cz);
  const outer = building.rings[0] ?? [];
  const area = outer.length >= 3 ? Math.abs(ringArea(outer)) : 0;
  const dx = building.box[1] - building.box[0];
  const dz = building.box[3] - building.box[2];
  const shortSide = Math.min(dx, dz);
  const longSide = Math.max(dx, dz);
  const narrow = shortSide < 4.4 || (area > 0 && area < 28);
  const h = hashIndex(building.index);
  const { use, top } = building;
  const neonZone = zone === "ginza" || zone === "kanda" || zone === "nihonbashi";

  if (use === "station") {
    return { zone, kind: "station", area, shortSide, longSide, narrow, pitchedKawara: false, neonZone: false };
  }
  if (use === "church") {
    return { zone, kind: "shrine", area, shortSide, longSide, narrow, pitchedKawara: true, neonZone: false };
  }
  if (use === "works" || use === "ruin") {
    return { zone, kind: "works", area, shortSide, longSide, narrow, pitchedKawara: false, neonZone: false };
  }
  if (use === "civic") {
    return { zone, kind: "civic", area, shortSide, longSide, narrow, pitchedKawara: false, neonZone: false };
  }

  // Genuine high-rise towers (> 43 m) or large modern corporate offices in Marunouchi/Otemachi.
  if (top > 18 || (zone === "marunouchi" && (area >= 48 || top >= 11))) {
    return { zone, kind: "office-tower", area, shortSide, longSide, narrow, pitchedKawara: false, neonZone: false };
  }

  // Older two-storey wooden houses (machiya / ikkodate) in back streets of Kanda, Ningyocho, Nihonbashi and Higashi-Ginza.
  const backstreetZone = zone === "kanda" || zone === "ningyocho" || zone === "nihonbashi" || (zone === "ginza" && cx > 35);
  const smallLow = area > 1.2 && area < 18 && shortSide < 4.1 && top <= 5.4;
  if (backstreetZone && use === "house" && smallLow && (building.roof === "gabled" || building.roof === "hipped" || h % 10 < 5)) {
    return { zone, kind: "wooden-house", area, shortSide, longSide, narrow: true, pitchedKawara: true, neonZone: false };
  }

  // Narrow pencil buildings and mixed-use zakkyo commercial buildings.
  const zakkyoCandidate =
    use === "shop" ||
    (zone === "ginza" && area < 80) ||
    (zone === "kanda" && (narrow || (area < 55 && h % 3 !== 0))) ||
    (zone === "nihonbashi" && (narrow || (area < 60 && h % 2 === 0))) ||
    (zone === "ningyocho" && narrow && h % 3 === 0);
  if (zakkyoCandidate && area < 95) {
    return { zone, kind: "pencil-zakkyo", area, shortSide, longSide, narrow, pitchedKawara: false, neonZone };
  }

  // Larger mid-rise commercial/department blocks in Ginza, Nihonbashi, Kanda and Marunouchi fringes.
  if (area >= 55 && (zone === "ginza" || zone === "nihonbashi" || zone === "marunouchi" || use === "shop")) {
    return { zone, kind: "commercial", area, shortSide, longSide, narrow: false, pitchedKawara: false, neonZone };
  }

  // Residential and mixed-use concrete-tile manshon apartment mid-rises with balconies and laundry.
  return { zone, kind: "manshon", area, shortSide, longSide, narrow, pitchedKawara: false, neonZone: false };
}

const PLACE_CERAMIC = ["#e2ddd3", "#d4cbb9", "#c2c4c0", "#cfc9be", "#b5b8b4", "#a87964"];
const PLACE_WOOD = ["#4b3e33", "#5c4d3f", "#3e352d"];

/** Wall, roof and pitch style for a non-landmark placed building on the Tokyo map. */
export function tokyoPlaceLook(building: MapBuilding, seed: number): { wall: string; roof: string; pitched: boolean } {
  const profile = classifyTokyoBuilding(building);
  if (profile.kind === "wooden-house") {
    return { wall: PLACE_WOOD[seed % PLACE_WOOD.length]!, roof: "#363a3e", pitched: true };
  }
  if (profile.kind === "office-tower") {
    return { wall: seed % 2 === 0 ? "#536877" : "#c8c2b6", roof: "#6c7176", pitched: false };
  }
  if (profile.kind === "civic") {
    return { wall: "#bdb5a6", roof: "#6d7176", pitched: false };
  }
  if (profile.kind === "shrine") {
    return { wall: "#5b483a", roof: "#3b3f43", pitched: true };
  }
  return { wall: PLACE_CERAMIC[seed % PLACE_CERAMIC.length]!, roof: "#787c80", pitched: false };
}
