// Compact baked street, parked vehicle, bicycle, moored boat and houseboat placements for a city
// (packages/registry/cities/<city>/street.json). Positions come from open city registers: BAG ligplaatsen
// (houseboat berths), PDOK BGT parkeervlak/paal/straatmeubilair, canal quay geometry and bridge railings.
import type { Point2 } from "./street-path-types.ts";

export const STREET_ASSET_KINDS = [
  "car-saloon-a",
  "car-saloon-b",
  "car-suv-a",
  "car-saloon-c",
  "car-saloon-d",
  "car-hatch-a",
  "car-hatch-b",
  "car-city-a",
  "van-delivery-a",
  "van-compact-a",
  "bike-omafiets",
  "bike-vintage",
  "bike-road",
  "bike-cargo",
  "boat-tour",
  "boat-sloop-classic",
  "boat-sloop-open",
  "boat-open-wood",
  "houseboat-barge",
  "houseboat-box",
  "houseboat-ship",
  "street-lamp",
  "street-bollard",
  "street-bench",
  "street-bin",
  "street-bike-rack",
  "houseboat-woonark",
  "bike-omafiets-green",
  "bike-omafiets-red",
  "bike-vintage-blue",
  "bike-road-cream",
] as const;

export type StreetAssetKind = (typeof STREET_ASSET_KINDS)[number];

/** Quantised JSON file format written by scripts/city-map-bake-street.ts. */
export interface CityStreetFile {
  readonly version: number;
  readonly unit: number;
  readonly quant: number;
  readonly sources: readonly string[];
  /** [kindIdx, xQ, zQ, yawMrad, lenCm, widCm, litFlag] */
  readonly houseboats: readonly (readonly number[])[];
  /** [kindIdx, xQ, zQ, yawMrad] */
  readonly boats: readonly (readonly number[])[];
  /** [kindIdx, xQ, zQ, yawMrad] */
  readonly cars: readonly (readonly number[])[];
  /** [kindIdx, xQ, zQ, yawMrad] */
  readonly bikes: readonly (readonly number[])[];
  /** [kindIdx, xQ, zQ, yawMrad] */
  readonly furniture: readonly (readonly number[])[];
  /** Optional BGT road surface code per map.ways index: a=asphalt, b=fired brick, t=tiles, c=concrete pavers, .=default. */
  readonly waySurfaces?: string;
}

export interface StreetHouseboat {
  readonly kind: StreetAssetKind;
  readonly at: Point2;
  readonly yaw: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly lit: boolean;
}

export interface StreetPlacement {
  readonly kind: StreetAssetKind;
  readonly at: Point2;
  readonly yaw: number;
}

export interface CityStreet {
  readonly houseboats: readonly StreetHouseboat[];
  readonly boats: readonly StreetPlacement[];
  readonly cars: readonly StreetPlacement[];
  readonly bikes: readonly StreetPlacement[];
  readonly furniture: readonly StreetPlacement[];
  readonly waySurfaces?: string;
}

function kindOf(idx: number): StreetAssetKind {
  return STREET_ASSET_KINDS[idx] ?? "car-saloon-a";
}

/** Decodes a city's baked street.json into scene-unit placements. */
export function decodeStreet(file: CityStreetFile): CityStreet {
  const q = file.quant || 100;
  const decodeList = (rows: readonly (readonly number[])[]): StreetPlacement[] =>
    rows.map(([k = 0, x = 0, z = 0, yaw = 0]) => ({ kind: kindOf(k), at: [x / q, z / q], yaw: yaw / 1000 }));
  return {
    houseboats: file.houseboats.map(([k = 0, x = 0, z = 0, yaw = 0, lenCm = 1600, widCm = 420, lit = 0]) => ({
      kind: kindOf(k),
      at: [x / q, z / q],
      yaw: yaw / 1000,
      lengthM: lenCm / 100,
      widthM: widCm / 100,
      lit: lit > 0,
    })),
    boats: decodeList(file.boats),
    cars: decodeList(file.cars),
    bikes: decodeList(file.bikes),
    furniture: decodeList(file.furniture),
    ...(file.waySurfaces && { waySurfaces: file.waySurfaces }),
  };
}
