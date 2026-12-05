// How each backdrop wall lays out its windows: the facade style by use and year, the window columns by wall
// length (canal houses two or three bays), and the packed code the facade shader reads.
import type { MapBuilding } from "../layout/amsterdam-map-data.ts";
import { FacadeStyle, packFacade, type FacadeStyleId } from "../../../shared/three/facade-shader.ts";

// The target bay width in units for each style, and the narrowest wall that gets windows at all.
const BAY: Record<FacadeStyleId, number> = { 0: 1, 1: 1.05, 2: 1.05, 3: 1.25, 4: 2.3, 5: 0.75, 6: 2.6 };
const NARROWEST = 0.7;
// Small houses (canal houses) get their bays from the house target; larger ones space them a little wider.
const SMALL_HOUSE = 140, LARGE_BAY = 1.25;

export function facadeStyle(building: MapBuilding): FacadeStyleId {
  if (building.shed) return FacadeStyle.blank;
  switch (building.use) {
    case "houseboat": return FacadeStyle.boat;
    case "church": return FacadeStyle.church;
    case "works": return FacadeStyle.works;
    case "ruin": return FacadeStyle.blank;
    case "shop": return FacadeStyle.shop;
    case "house": return building.year && building.year >= 1950 ? FacadeStyle.block : FacadeStyle.house;
    default: return FacadeStyle.block;
  }
}

export interface FacadeWall {
  // Units per window column, so `distance / bay` is the along coordinate.
  bay: number;
  code: number;
}

/** A wall's window columns and code; `area` is the footprint's area, `red` whether the wall fronts a red-light street. */
export function facadeWall(style: FacadeStyleId, seed: number, length: number, area: number, shade: number, red: boolean): FacadeWall {
  const target = style === FacadeStyle.house && area >= SMALL_HOUSE ? LARGE_BAY : BAY[style];
  const shown = length >= NARROWEST ? style : FacadeStyle.blank;
  const bay = length / Math.max(1, Math.round(length / target));
  return { bay, code: packFacade({ seed, style: shown, red, bay, shade }) };
}

export const blankWall = (seed: number, shade: number): FacadeWall =>
  ({ bay: 1, code: packFacade({ seed, style: FacadeStyle.blank, red: false, bay: 1, shade }) });
