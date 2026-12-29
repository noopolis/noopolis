// How each backdrop wall lays out its windows: the facade style and bays (layout/facade-bays.ts), and the packed code
// the facade shader reads.
import type { MapBuilding } from "../layout/city-map-data.ts";
import { NARROWEST, wallBay, wallStyle } from "../layout/facade-bays.ts";
import { FacadeStyle, packFacade, type FacadeStyleId } from "../../../shared/three/index.ts";

export const facadeStyle = (building: MapBuilding): FacadeStyleId => wallStyle(building);

export interface FacadeWall {
  // Units per window column, so `distance / bay` is the along coordinate.
  bay: number;
  code: number;
}

/** A wall's window columns and code; `area` is the footprint's area, `red` whether its ground-floor bays are red-light
 *  window doors. */
export function facadeWall(style: FacadeStyleId, seed: number, length: number, area: number, shade: number, red: boolean, measured?: number): FacadeWall {
  const shown = length >= NARROWEST ? style : FacadeStyle.blank;
  const bay = wallBay(style, length, area, measured);
  return { bay, code: packFacade({ seed, style: shown, red, bay, shade }) };
}

export const blankWall = (seed: number, shade: number, red = false): FacadeWall =>
  ({ bay: 1, code: packFacade({ seed, style: FacadeStyle.blank, red, bay: 1, shade }) });
