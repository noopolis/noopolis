import type { MapBox, MapRings } from "./city-map-buildings.ts";
import type { CityMapFile } from "./city-map-format.ts";

export interface CityMapPatches {
  file?(file: CityMapFile): CityMapFile;
  cover?(cover: { name?: string; rings: MapRings; box: MapBox }[]): void;
}
