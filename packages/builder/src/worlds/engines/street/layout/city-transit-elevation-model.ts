// The rail elevation surface. Its own file so the crop can wrap a model without importing the
// builder that already calls the crop.
import type { MapCover } from "./city-map-data.ts";

export interface RailElevationModel {
  readonly hasElevated: boolean;
  readonly maxTrackY: number;
  isElevatedRail(railIndex: number): boolean;
  isRampRail(railIndex: number): boolean;
  isElevatedPoint(x: number, z: number, reach?: number): boolean;
  hasOtherElevatedRail(x: number, z: number, reach: number, excludeRailIndex: number): boolean;
  elevatedYAt(x: number, z: number): number;
  nearestRailY(x: number, z: number, reach?: number): number | undefined;
  trackYAt(x: number, z: number, baseY?: number): number;
  railYAt(railIndex: number, x: number, z: number): number;
  railYAtArc(railIndex: number, arc: number, x: number, z: number): number;
  platformYAt(cover: MapCover): number | undefined;
  inLandmarkDeck(x: number, z: number): boolean;
  buildingCap(buildingIndex: number): number | undefined;
}
