// Compact tiled street, parked vehicle, bicycle, moored boat and houseboat placements for a city
// (packages/registry/cities/<city>/street.json index + street/<col>_<row>.json per-tile files).
// Tile coordinates are stored as tile-local integer centimetres (0..11520 cm inside each 48-unit tile).
import { GROUND_Y } from "./city-map-levels.ts";
import type { CityYardsFile } from "./city-map-yards.ts";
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
  "quay-stoep",
  "quay-steps-left",
  "quay-steps-right",
  "quay-steps-front",
  "quay-bench",
  "quay-bench-teak",
  "quay-pots",
  "quay-tubs",
  "quay-shrub",
  "quay-charger",
  "quay-parking-machine",
  "quay-lantern",
] as const;

export type StreetAssetKind = (typeof STREET_ASSET_KINDS)[number];

/** Compact index file written to packages/registry/cities/<city>/street.json (version 2). */
export interface CityStreetIndexFile {
  readonly version: 2;
  readonly unit: number;
  readonly tileSize: number;
  readonly origin: readonly [left: number, near: number];
  /** Non-empty detail tile keys "<col>_<row>" present under street/<col>_<row>.json. */
  readonly tiles: readonly string[];
  readonly sources: readonly string[];
  /** Run-length encoded BGT road surface code per map.ways index (a=asphalt, b=brick, t=tiles, c=concrete, .=default). */
  readonly waySurfaces?: string;
  /** What the yards of the Detailed look have over the city's own file; their plants lie in the tiles. */
  readonly yards?: { readonly more: CityYardsFile; readonly houses: readonly HouseShape[] };
}

/** A house whose real outline and top differ from the map's: in units, the top over the ground. */
export interface HouseShape { readonly index: number; readonly ring: readonly Point2[]; readonly top: number }

/** Per-tile centimetre-quantized file written to packages/registry/cities/<city>/street/<col>_<row>.json. */
export interface CityStreetTileFile {
  /** Houseboats: [kindIdx, xCm, zCm, yawMrad, lenCm, widCm, litFlag] */
  readonly h?: readonly (readonly number[])[];
  /** Moored boats: [kindIdx, xCm, zCm, yawMrad] */
  readonly b?: readonly (readonly number[])[];
  /** Parked cars/vans: [kindIdx, xCm, zCm, yawMrad, groundMm, paintIdx?] */
  readonly c?: readonly (readonly number[])[];
  /** Bicycles: [kindIdx, xCm, zCm, yawMrad, groundMm] */
  readonly k?: readonly (readonly number[])[];
  /** Street furniture: [kindIdx, xCm, zCm, yawMrad, groundMm] */
  readonly f?: readonly (readonly number[])[];
  /** Racks, benches and bins of the map that stand in the way of a moving vehicle, so they are not drawn: [xCm, zCm] */
  readonly x?: readonly (readonly number[])[];
  /** Trees and bushes of the yards, packed (city-yard-codes.ts) */
  readonly y?: YardPlantCodes;
}

export type YardPlantCodes = readonly [trees: string, bushes: string];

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
  /** The height of the drawn ground it stands on, where the bake measured it. */
  readonly y?: number;
  /** Which of its kind's paints a car has, where the bake chose it. */
  readonly paint?: number;
}

export interface CityStreetTile {
  readonly houseboats: readonly StreetHouseboat[];
  readonly boats: readonly StreetPlacement[];
  readonly cars: readonly StreetPlacement[];
  readonly bikes: readonly StreetPlacement[];
  readonly furniture: readonly StreetPlacement[];
  /** Where the map's own racks, benches and bins are left out. */
  readonly cleared: readonly Point2[];
  readonly yard?: YardPlantCodes;
}

export interface CityStreetIndex {
  readonly unit: number;
  readonly tileSize: number;
  readonly origin: readonly [number, number];
  readonly tiles: ReadonlySet<string>;
  readonly waySurfaces?: string;
  readonly yards?: CityStreetIndexFile["yards"];
}

function kindOf(idx: number): StreetAssetKind {
  return STREET_ASSET_KINDS[idx] ?? "car-saloon-a";
}

/** Run-length encodes waySurfaces (e.g. "....aab" -> "4.2ab"). */
export function encodeWaySurfaces(raw: string): string {
  let out = "", i = 0;
  while (i < raw.length) {
    const ch = raw[i]!;
    let j = i + 1;
    while (j < raw.length && raw[j] === ch) j++;
    const n = j - i;
    out += n > 2 ? `${n}${ch}` : raw.slice(i, j);
    i = j;
  }
  return out;
}

/** Decodes run-length encoded waySurfaces back to one character per way. */
export function decodeWaySurfaces(rle: string): string {
  let out = "", count = 0;
  for (let i = 0; i < rle.length; i++) {
    const code = rle.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      count = count * 10 + (code - 48);
    } else {
      out += rle[i]!.repeat(count || 1);
      count = 0;
    }
  }
  return out;
}

/** Decodes a city's street.json index. */
export function decodeStreetIndex(file: CityStreetIndexFile): CityStreetIndex {
  const waySurfaces = file.waySurfaces ? decodeWaySurfaces(file.waySurfaces) : undefined;
  return {
    unit: file.unit,
    tileSize: file.tileSize,
    origin: file.origin,
    tiles: new Set(file.tiles),
    ...(waySurfaces && { waySurfaces }),
    ...(file.yards && { yards: file.yards }),
  };
}

/** Decodes a single centimetre-quantized street tile into world scene-unit placements. */
export function decodeStreetTile(
  file: CityStreetTileFile,
  origin: readonly [number, number],
  tileSize: number,
  col: number,
  row: number,
  unit: number,
): CityStreetTile {
  const cmToUnit = 1 / (unit * 100);
  const x0 = origin[0] + col * tileSize;
  const z0 = origin[1] + row * tileSize;
  const decodeList = (rows?: readonly (readonly number[])[]): StreetPlacement[] =>
    (rows ?? []).map(([k = 0, xCm = 0, zCm = 0, yaw = 0, groundMm, paint]) => ({
      kind: kindOf(k),
      at: [x0 + xCm * cmToUnit, z0 + zCm * cmToUnit],
      yaw: yaw / 1000,
      ...(groundMm !== undefined && { y: GROUND_Y + groundMm * cmToUnit / 10 }), ...(paint !== undefined && { paint }),
    }));
  return {
    houseboats: (file.h ?? []).map(([k = 0, xCm = 0, zCm = 0, yaw = 0, lenCm = 1600, widCm = 420, lit = 0]) => ({
      kind: kindOf(k),
      at: [x0 + xCm * cmToUnit, z0 + zCm * cmToUnit],
      yaw: yaw / 1000,
      lengthM: lenCm / 100,
      widthM: widCm / 100,
      lit: lit > 0,
    })),
    boats: decodeList(file.b),
    cars: decodeList(file.c),
    bikes: decodeList(file.k),
    furniture: decodeList(file.f),
    cleared: (file.x ?? []).map(([xCm = 0, zCm = 0]) => [x0 + xCm * cmToUnit, z0 + zCm * cmToUnit]),
    ...(file.y && { yard: file.y }),
  };
}

export const EMPTY_STREET_TILE: CityStreetTile = {
  houseboats: [], boats: [], cars: [], bikes: [], furniture: [], cleared: [],
};
