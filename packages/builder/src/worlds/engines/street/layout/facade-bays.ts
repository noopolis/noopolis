// How a backdrop wall lays out its window bays, shared by the facade shader's walls (three/city-backdrop-facades.ts)
// and the layout that puts things in those bays (the red-light window rooms): the facade style by use and year, the
// bay width by wall length (canal houses two or three bays), and the red window door's opening in its bay.
import type { MapBuilding } from "./city-map-data.ts";

// The facade shader's styles (shared/three/facade-shader.ts FacadeStyle), by the same numbers.
export const WallStyle = { blank: 0, house: 1, shop: 2, block: 3, church: 4, boat: 5, works: 6, curtain: 7 } as const;
export type WallStyleId = (typeof WallStyle)[keyof typeof WallStyle];

// The target bay width in units for each style, and the narrowest wall that gets windows at all.
const BAY: Record<WallStyleId, number> = { 0: 1, 1: 1.05, 2: 1.05, 3: 1.25, 4: 2.3, 5: 0.75, 6: 2.6, 7: 1.35 };
export const NARROWEST = 0.7;
// Small houses (canal houses) get their bays from the house target; larger ones space them a little wider.
const SMALL_HOUSE = 140, LARGE_BAY = 1.25;

export function wallStyle(building: MapBuilding): WallStyleId {
  switch (building.use) {
    case "houseboat": return WallStyle.boat;
    case "church": return WallStyle.church;
    case "works": return WallStyle.works;
    case "ruin": return WallStyle.blank;
    case "shop": return WallStyle.shop;
    case "house": return building.year && building.year >= 1950 ? WallStyle.block : WallStyle.house;
    default: return WallStyle.block;
  }
}

/** The width of one window column on a wall `length` units long, of a footprint `area` square units. */
export function wallBay(style: WallStyleId, length: number, area: number): number {
  const target = style === WallStyle.house && area >= SMALL_HOUSE ? LARGE_BAY : BAY[style];
  return length / Math.max(1, Math.round(length / target));
}

/** Whether a style's ground floor can hold a red window door (houses, shops and blocks). */
export const takesRedDoor = (style: number): boolean => style >= WallStyle.house && style <= WallStyle.block;

// The red window door in its ground-floor bay, in units over the building's floor: a step up from the pavement to
// just under the ground storey's head. The shader draws its frame and neon (facade-shader.ts); the room behind it is
// geometry (red-room-boxes.ts, red-room-furniture.ts).
export const RED_DOOR = { sill: 0.08, head: 1.42 } as const;
export const redDoorHalf = (bay: number): number => Math.min(0.36, 0.42 * bay);
