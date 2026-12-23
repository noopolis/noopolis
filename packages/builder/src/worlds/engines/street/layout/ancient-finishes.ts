import { cityProjection } from "@noopolis/model";
import type { AncientLook } from "./ancient-orders.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { ancientPaint, inFootprint, type CitySolids, type Point2, type AncientFinish, type AncientPaint, type GardenFinish, type AncientPalette, type AncientPart, type BuildingFinishes } from "../../../shared/layout/index.ts";
import { pompeiiBuildings, pompeiiFinishSites, pompeiiPalette } from "./skin-pompeii-materials.ts";
import { romeBuildings } from "./skin-rome-materials.ts";

export type { AncientPart, BuildingFinishes };

export interface AncientFinishes {
  profile: 1 | 2 | 3;
  cartGaugeM?: number;
  lavaFootStreets?: readonly string[];
  // The lanes through the city gates carry the paving of the roads they join, with a kerb along the piers.
  pavedGateLanes?: boolean;
  buildings?: ReadonlyMap<string, BuildingFinishes>;
  sites?: readonly (readonly [string, number, number])[];
  defaults?: BuildingFinishes;
  foundation?: AncientFinish;
  /** What the walls round gardens and yards are made of, one of these each. */
  gardenWalls?: readonly GardenFinish[];
}

const finishes: Readonly<Record<string, AncientFinishes>> = {
  rome: { profile: 1, buildings: romeBuildings, pavedGateLanes: true, gardenWalls: ["gardenPlaster", "gardenTufa", "gardenPlaster", "gardenBrick"] },
  athens: { profile: 2 },
  pompeii: {
    // Via del Foro has its own surveyed pedestrian kerb. Do not mirror it or add a second row.
    profile: 3, cartGaugeM: 1.35, lavaFootStreets: ["Via Marina", "Via dell'Abbondanza"],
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

// A single streamed model can include neighbouring monuments with different fabric.
export function withBuildingFinishes<T>(m: CitySolids, city: string, key: MapBuilding | string, draw: () => T): T {
  const previous = m.finishes;
  m.finishes = buildingFinishes(city, key)?.palette;
  try { return draw(); } finally { m.finishes = previous; }
}

// For new models that specify the use of a face directly, including two surfaces with the same pigment.
export function buildingPaint(city: string, key: string, part: AncientPart, pigment?: string): AncientPaint | undefined {
  const paint = buildingFinishes(city, key)?.parts?.[part];
  return paint && pigment ? ancientPaint(paint.finish, pigment) : paint;
}

// The general temple and house kits resolve their own pigments. Bind those same roles on both draw paths.
export function modelPalette(city: string, building: MapBuilding, look: AncientLook): AncientPalette | undefined {
  const local = buildingFinishes(city, building);
  if (!local) return undefined;
  const { parts } = local;
  return {
    ...local.palette, [look.brick]: "latericium", [look.marble]: parts?.column ?? "whiteMarble",
    [look.stone]: parts?.trim ?? "limestone", [look.trim]: parts?.column ?? "limestone",
    [look.timber]: "timber", [look.shutter]: "timber", [look.roofRib]: "terracotta",
    [look.roof]: parts?.roof ?? "terracotta", [look.wall]: parts?.facing ?? "plaster",
  };
}
