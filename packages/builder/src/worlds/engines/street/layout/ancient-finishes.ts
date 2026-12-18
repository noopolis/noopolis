import { cityProjection } from "@noopolis/model";
import type { MapBuilding } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { ancientPaint, inFootprint, type Point2, type AncientFinish, type AncientPaint, type AncientPalette } from "../../../shared/layout/index.ts";
import { pompeiiBuildings, pompeiiFinishSites, pompeiiPalette } from "./skin-pompeii-materials.ts";

export type AncientPart = "wall" | "facing" | "column" | "floor" | "roof" | "dado" | "trim" | "door" | "fitting";
export interface BuildingFinishes {
  palette: AncientPalette;
  address?: string;
  parts?: Readonly<Partial<Record<AncientPart, AncientPaint>>>;
}

export interface AncientFinishes {
  profile: 1 | 2 | 3;
  cartGaugeM?: number;
  lavaFootStreets?: readonly string[];
  buildings?: ReadonlyMap<string, BuildingFinishes>;
  sites?: readonly (readonly [string, number, number])[];
  defaults?: BuildingFinishes;
  foundation?: AncientFinish;
}

const finishes: Readonly<Record<string, AncientFinishes>> = {
  rome: { profile: 1 },
  athens: { profile: 2 },
  pompeii: {
    profile: 3, cartGaugeM: 1.35, lavaFootStreets: ["Via Marina", "Via dell'Abbondanza", "Via del Foro"],
    buildings: pompeiiBuildings, sites: pompeiiFinishSites, defaults: { palette: pompeiiPalette }, foundation: "incertum",
  },
};

export const ancientFinishes = (city: string): AncientFinishes | undefined => finishes[city];

const positions = new Map<string, { key: string; at: Point2 }[]>();

export function buildingFinishes(city: string, building?: MapBuilding | string): BuildingFinishes | undefined {
  const local = ancientFinishes(city);
  if (!local?.buildings) return local?.defaults;
  const name = typeof building === "string" ? building : building?.name;
  if (name || !building || typeof building === "string" || !local.sites) return local.buildings.get(name ?? "") ?? local.defaults;
  let points = positions.get(city);
  if (!points) {
    const projection = cityProjection(cityById(city).definition.map.origin);
    points = local.sites.map(([key, lat, lon]) => ({ key, at: projection.project(lat, lon) }));
    positions.set(city, points);
  }
  const [x0, x1, z0, z1] = building.box;
  for (const { key, at } of points) {
    if (at[0] < x0 || at[0] > x1 || at[1] < z0 || at[1] > z1) continue;
    if (inFootprint(at, building.rings)) return local.buildings.get(key);
  }
  return local.defaults;
}

// For new models that specify the use of a face directly, including two surfaces with the same pigment.
export function buildingPaint(city: string, key: string, part: AncientPart, pigment?: string): AncientPaint | undefined {
  const paint = buildingFinishes(city, key)?.parts?.[part];
  return paint && pigment ? ancientPaint(paint.finish, pigment) : paint;
}
