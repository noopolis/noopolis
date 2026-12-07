// Generic per-city visual look lookup for non-landmark placed buildings (layout layer, no three.js).
import type { MapBuilding } from "./city-map-data.ts";
import { romePlaceColors } from "./skin-rome.ts";

export interface CityPlaceLook {
  colors: (building: MapBuilding, seed: number) => { wall: string; roof: string; trim: string };
  lowPitch?: boolean;
  pitchAreaLimit?: number;
}

const looks: Readonly<Record<string, CityPlaceLook>> = {
  rome: { colors: romePlaceColors, lowPitch: true, pitchAreaLimit: 360 },
};

/** Optional custom look for placed buildings of `city`, or undefined to use defaults. */
export const cityPlaceLook = (city: string): CityPlaceLook | undefined => looks[city];
