// Per-city colour palettes for the real-map backdrop (ground surfaces, buildings, trees, bridge parapets and street
// furniture). Amsterdam keeps its exact calibrated palette; Tokyo uses colours sampled from Wikimedia Commons
// reference photographs (docs/cities/tokyo/colours.md).
import type { CityPaletteConfig } from "@noopolis/model";
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { paletteRoofHex, paletteWallHex } from "../layout/city-place-looks.ts";
import { findCityById } from "../layout/city-registry.ts";
import { amsterdamElmColor } from "../layout/skin-amsterdam.ts";
import type { Point3 } from "../layout/street-path-types.ts";
import { rgb, type Rgb } from "./city-backdrop-sink.ts";
import { AMSTERDAM_GROUND, TOKYO_GROUND, groundPalette, type GroundPalette, type Look } from "./city-ground-layers.ts";
import { zakkyoRoofColor, zakkyoWallColor } from "./city-backdrop-zakkyo.ts";

export type GroundLook = Look;
export type { GroundPalette };
const palette = (...hexes: string[]): Rgb[] => hexes.map(rgb);
const pick = (colors: readonly Rgb[], seed: number): Rgb => colors[seed % colors.length]!;

export interface DetailPalette {
  style: "amsterdam" | "tokyo" | "classical";
  bollard: Rgb;
  bollardCap: Rgb;
  wood: Rgb;
  iron: Rgb;
  bin: Rgb;
  binLid: Rgb;
  hoop: Rgb;
  signalPole: Rgb;
  signalHead: Rgb;
  fence: Rgb;
  railing: Rgb;
  wall: Rgb;
  wallCap: Rgb;
  kerb: Rgb;
  kerbFace: Rgb;
  coping: Rgb;
  quayWall: Rgb;
  quayBollards: boolean;
  platform: Rgb;
  platformSide: Rgb;
  tactile: Rgb;
}

export interface CityBackdropPalette {
  ground: GroundPalette;
  parapet: Rgb;
  trunk: Rgb;
  treeColor: (seed: number) => Rgb;
  cypressColor?: (seed: number) => Rgb;
  treeStyle?: "broad" | "mediterranean";
  wallColor: (building: MapBuilding, seed: number) => Rgb;
  roofColor: (building: MapBuilding, seed: number, pitched: boolean) => Rgb;
  customWallRoof?: boolean;
  lowPitchRoofs?: boolean;
  roofPitchAreaLimit?: number;
  gableUnknownHouses: boolean;
  signatureRedWindows: boolean;
  lamp?: (solids: CitySolids, base: Point3, scale: number) => void;
  crossingStyle?: "zebra" | "stepping-stones";
  detail: DetailPalette;
}

// Amsterdam exact baseline palette.
const AMS_BRICKS = palette("#5e2622", "#7a3529", "#4b2d28", "#2a2726", "#6b3a2c", "#843f30", "#3a2c28", "#5a3226", "#4a3530");
const AMS_PLASTER = palette("#ddd3bf", "#cfc3aa", "#e6dfd0", "#c9bca2");
const AMS_STONE = palette("#b3a891", "#a39780");
const AMS_CHURCH = palette("#4a3f37", "#3b342f", "#57493e");
const AMS_WORKS = palette("#5c5450", "#6b5c52", "#4f4a47");
const AMS_BOATS = palette("#2c4a3c", "#24384c", "#1f332c", "#3b4c5e", "#4b2a28");
const AMS_STATION = palette("#86463a");
const AMS_RUIN = palette("#6e6862");
const AMS_SLATES = palette("#363a40", "#4a3833", "#2f353b", "#7a3b2e", "#5a3a30");
const AMS_FLATS = palette("#4a4744", "#55514c", "#3f3d3b");
const AMS_BOAT_ROOF = palette("#2b2f30", "#3a3330");

const AMSTERDAM_PALETTE: CityBackdropPalette = {
  ground: AMSTERDAM_GROUND,
  parapet: rgb("#3a3230"),
  trunk: rgb("#3b3029"),
  treeColor: (seed) => rgb(amsterdamElmColor(seed)),
  wallColor(building, seed) {
    const { use, year } = building;
    if (use === "houseboat") return pick(AMS_BOATS, seed);
    if (use === "church") return pick(AMS_CHURCH, seed);
    if (use === "station") return pick(AMS_STATION, seed);
    if (use === "ruin") return pick(AMS_RUIN, seed);
    if (use === "works") return pick(AMS_WORKS, seed);
    if (use === "civic") return year >= 1800 && year < 1930 ? pick(AMS_PLASTER, seed) : pick(seed % 2 ? AMS_STONE : AMS_PLASTER, seed >>> 1);
    return year >= 1820 && year < 1920 && seed % 7 === 0 ? pick(AMS_PLASTER, seed >>> 3) : pick(AMS_BRICKS, seed >>> 3);
  },
  roofColor(building, seed, pitched) {
    if (building.use === "houseboat") return pick(AMS_BOAT_ROOF, seed);
    return pitched ? pick(AMS_SLATES, seed >>> 5) : pick(AMS_FLATS, seed >>> 5);
  },
  gableUnknownHouses: true,
  signatureRedWindows: true,
  detail: {
    style: "amsterdam",
    bollard: rgb("#5e211b"), bollardCap: rgb("#6f2a22"), wood: rgb("#8c6a48"), iron: rgb("#2b2f2d"),
    bin: rgb("#34493c"), binLid: rgb("#25302a"), hoop: rgb("#a3a7a6"),
    signalPole: rgb("#2d302f"), signalHead: rgb("#1b1d1c"),
    fence: rgb("#2b302d"), railing: rgb("#3e4542"), wall: rgb("#7c4c3b"), wallCap: rgb("#9e988e"),
    kerb: rgb("#a7a39a"), kerbFace: rgb("#87837b"), coping: rgb("#8f8a81"), quayWall: rgb("#4b3930"),
    quayBollards: true,
    platform: rgb("#aea9a1"), platformSide: rgb("#bcb5ac"), tactile: rgb("#c9b56a"),
  },
};

// Tokyo tree palette from docs/cities/tokyo/colours.md; building wall/roof palettes live in tokyo-backdrop.ts.
const TYO_TREES = palette("#364b36", "#465c3a", "#3f5538", "#4e663e", "#384e35", "#607343", "#c89f36");

const TOKYO_PALETTE: CityBackdropPalette = {
  ground: TOKYO_GROUND,
  parapet: rgb("#7d7a76"),
  trunk: rgb("#3c352e"),
  treeColor: (seed) => pick(TYO_TREES, seed),
  wallColor: (building, seed) => zakkyoWallColor("tokyo", building, seed),
  roofColor: zakkyoRoofColor,
  gableUnknownHouses: false,
  signatureRedWindows: false,
  detail: {
    style: "tokyo",
    bollard: rgb("#cfd3d6"), bollardCap: rgb("#e8ecf0"), wood: rgb("#6e5c4c"), iron: rgb("#383d42"),
    bin: rgb("#586168"), binLid: rgb("#383e44"), hoop: rgb("#b8bec4"),
    signalPole: rgb("#9a9fa5"), signalHead: rgb("#5b6066"),
    fence: rgb("#6a7076"), railing: rgb("#cfd3d6"), wall: rgb("#696560"), wallCap: rgb("#8a8680"),
    kerb: rgb("#a8a7a4"), kerbFace: rgb("#7d7c7a"), coping: rgb("#78746f"), quayWall: rgb("#696560"),
    quayBollards: false,
    platform: rgb("#8d9196"), platformSide: rgb("#72767b"), tactile: rgb("#f2c900"),
  },
};

// Classical bronze tripod fire-brazier street torch (illuminated after dusk).
function classicalStreetTorch(m: CitySolids, [x, y, z]: Point3, scale: number): void {
  const s = scale * 0.92;
  m.box(x, y, z, 0.28 * s, 0.22 * s, 0.28 * s, "#cfc2a8");
  m.box(x, y + 0.22 * s, z, 0.1 * s, 1.85 * s, 0.1 * s, "#5a4938");
  m.box(x, y + 2.02 * s, z, 0.34 * s, 0.1 * s, 0.34 * s, "#6e5840");
  m.box(x, y + 2.12 * s, z, 0.38 * s, 0.16 * s, 0.38 * s, "#4d3e30");
  m.box(x, y + 2.26 * s, z, 0.28 * s, 0.24 * s, 0.28 * s, illuminated("#f6ab48"));
}

function buildCityPalette(cityId: string, config: CityPaletteConfig): CityBackdropPalette {
  const trees = config.trees.map(rgb);
  const cypress = config.cypress ? config.cypress.map(rgb) : undefined;
  const d = config.detail;
  return {
    ground: groundPalette(cityId),
    parapet: rgb(config.parapet),
    trunk: rgb(config.trunk),
    treeColor: (seed) => pick(trees, seed),
    ...(cypress && { cypressColor: (seed: number) => pick(cypress, seed) }),
    ...(config.treeStyle && { treeStyle: config.treeStyle }),
    wallColor: (building, seed) => rgb(paletteWallHex(config.walls, building, seed)),
    roofColor: (building, seed, pitched) => rgb(paletteRoofHex(config.roofs, building, seed, pitched)),
    customWallRoof: true,
    ...(config.roofs.lowPitch !== undefined && { lowPitchRoofs: config.roofs.lowPitch }),
    ...(config.roofs.pitchAreaLimit !== undefined && { roofPitchAreaLimit: config.roofs.pitchAreaLimit }),
    gableUnknownHouses: true,
    signatureRedWindows: false,
    ...(config.lampStyle === "torch" && { lamp: classicalStreetTorch }),
    ...(config.crossingStyle && { crossingStyle: config.crossingStyle }),
    detail: {
      style: d.style,
      bollard: rgb(d.bollard), bollardCap: rgb(d.bollardCap), wood: rgb(d.wood), iron: rgb(d.iron),
      bin: rgb(d.bin), binLid: rgb(d.binLid), hoop: rgb(d.hoop),
      signalPole: rgb(d.signalPole), signalHead: rgb(d.signalHead),
      fence: rgb(d.fence), railing: rgb(d.railing), wall: rgb(d.wall), wallCap: rgb(d.wallCap),
      kerb: rgb(d.kerb), kerbFace: rgb(d.kerbFace), coping: rgb(d.coping), quayWall: rgb(d.quayWall),
      quayBollards: d.quayBollards,
      platform: rgb(d.platform), platformSide: rgb(d.platformSide), tactile: rgb(d.tactile),
    },
  };
}

const PALETTES: Readonly<Record<string, CityBackdropPalette>> = {
  amsterdam: AMSTERDAM_PALETTE,
  tokyo: TOKYO_PALETTE,
};
const derivedPalettes = new Map<string, CityBackdropPalette>();

/** The backdrop palette for a city id, read from city.json `palette` when configured (defaults to Amsterdam). */
export function cityPalette(cityId?: string): CityBackdropPalette {
  if (!cityId) return AMSTERDAM_PALETTE;
  const fixed = PALETTES[cityId];
  if (fixed) return fixed;
  const cached = derivedPalettes.get(cityId);
  if (cached) return cached;
  const config = findCityById(cityId)?.definition.palette;
  if (!config) return AMSTERDAM_PALETTE;
  const built = buildCityPalette(cityId, config);
  derivedPalettes.set(cityId, built);
  return built;
}
