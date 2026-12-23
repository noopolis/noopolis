// What a real roof is laid with (shared/three/roof-cover-chunks.ts draws the courses): each house's pitched slopes in
// red clay pantiles, glazed black pantiles or slate by its age and use, the steep slopes of a mansard in slate, low
// slopes (dormers, lean-tos) in zinc and flat stretches in bitumen, every colour a little off its neighbour's.
import type { MapBuilding } from "../layout/city-map-data.ts";
import type { RoofPaint } from "../layout/city-map-roof-model.ts";
import { RoofCover, type RoofCoverId } from "../../../shared/three/index.ts";
import { hashOf, rgb, type Rgb } from "./city-backdrop-sink.ts";

/** A cover and its colour. */
export interface Laid { color: Rgb; cover: RoofCoverId }
/** A roof's covers by the pitch of each plane, and its ridge caps' colour. */
export interface RoofCovers { pitched: Laid; steep: Laid; low: Laid; flat: Laid; ridge: Rgb }

const palette = (...hex: string[]): Rgb[] => hex.map(rgb);
const RED = palette("#7e3a28", "#874130", "#6f3324", "#8c4a35"), GLAZED = palette("#2b2d30", "#34353a", "#262729");
const SLATE = palette("#3e454d", "#444a52", "#3b4149", "#484e56"), ZINC = palette("#6a7075", "#74797d", "#5f6569");
const BITUMEN = palette("#44423f", "#4d4a46", "#3b3a38");
const RIDGES: Record<number, Rgb> = { [RoofCover.pantile]: rgb("#5e2a1c"), [RoofCover.glazed]: rgb("#1e1f21"), [RoofCover.slate]: rgb("#5b6064") };

// Rise over run: under LOW a plane is flat, under PITCHED low, past STEEP a mansard's side.
export const LOW = 0.2, PITCHED = 0.55, STEEP = 3;

// A colour from a palette, a few percent lighter or darker and warmer or cooler by the house.
function tinted(colors: readonly Rgb[], seed: number): Rgb {
  const [r, g, b] = colors[seed % colors.length]!, light = 0.94 + (seed >>> 4) % 13 / 100, warm = ((seed >>> 8) % 7 - 3) / 200;
  return [r * light + warm, g * light, b * light - warm];
}

// The pitched cover: older houses mostly in red pantiles, later ones more often glazed or slate, churches and civic
// buildings in slate.
function pitchedCover(building: MapBuilding, seed: number): RoofCoverId {
  if (building.use === "church" || building.use === "civic") return RoofCover.slate;
  const share = seed % 20, year = building.year >= 1200 ? building.year : 1950;
  const [red, glazed] = year < 1900 ? [9, 15] : year < 1960 ? [7, 12] : [5, 12];
  return share < red ? RoofCover.pantile : share < glazed ? RoofCover.glazed : RoofCover.slate;
}

const COLORS: Record<number, readonly Rgb[]> = { [RoofCover.pantile]: RED, [RoofCover.glazed]: GLAZED, [RoofCover.slate]: SLATE };

/** The covers of a building's real roof. */
export function roofCovers(building: MapBuilding): RoofCovers {
  const seed = hashOf(building.index * 7 + 3), main = pitchedCover(building, seed);
  return {
    pitched: { color: tinted(COLORS[main]!, seed), cover: main },
    steep: { color: tinted(SLATE, seed >>> 3), cover: RoofCover.slate },
    low: { color: tinted(ZINC, seed >>> 5), cover: RoofCover.zinc },
    flat: { color: tinted(BITUMEN, seed >>> 7), cover: RoofCover.bitumen },
    ridge: RIDGES[main]!,
  };
}

/** One cover over every plane (a city whose roofs keep their plain colours). */
export const plainCovers = (color: Rgb, flat: Rgb = color, cover: RoofCoverId = RoofCover.none): RoofCovers => {
  const laid = { color, cover };
  return { pitched: laid, steep: laid, low: laid, flat: { color: flat, cover }, ridge: color };
};

/** A surveyed cover as the backdrop lays it. */
export const laidAs = ({ cover, color: [r, g, b] }: RoofPaint): Laid => ({ color: [r, g, b], cover: cover as RoofCoverId });

/** The cover of a plane rising `slope` (rise over run). */
export const coverOf = (covers: RoofCovers, slope: number): Laid =>
  slope < LOW ? covers.flat : slope < PITCHED ? covers.low : slope > STEEP ? covers.steep : covers.pitched;
