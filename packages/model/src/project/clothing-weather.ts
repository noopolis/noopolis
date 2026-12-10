// How clothing meets the weather: what a body feels outdoors in what it wears, and the dress rule a body without a
// model follows (docs/weather-addon.md decision 5: a coat below a temperature, an umbrella from drizzle). Pure and
// seeded, so a replay with the same seed and the same weather dresses the same.
import { garmentById, seededDraw, wornGarments, type Clothes } from "./clothing.ts";

/** The weather where a body stands: air temperature in degrees Celsius, rain and wind levels 0 to 1. */
export interface WeatherNow { temperature?: number | undefined; rain: number; wind?: number | undefined }

/** Air temperature when the world's weather sets none (a scripted forecast without a climate). */
export const MILD_AIR_C = 15;

export const warmthWords = ["freezing", "cold", "mild", "warm", "hot"] as const;
export const wetWords = ["dry", "damp", "wet", "soaked"] as const;
export type WarmthBand = -2 | -1 | 0 | 1 | 2;
export type WetBand = 0 | 1 | 2 | 3;

/** The rain band of a 0 to 1 rain level: 0 dry, 1 drizzle, 2 rain, 3 pouring. */
export function rainBand(rain: number): WetBand {
  return rain < 0.05 ? 0 : rain < 0.25 ? 1 : rain < 0.6 ? 2 : 3;
}

// Felt temperature bands, in degrees Celsius with the clothes' warmth added: light clothes at 20 C feel mild.
const WARMTH_EDGES = [8, 16, 26, 32] as const;
const warmthBand = (felt: number): WarmthBand => (WARMTH_EDGES.filter((edge) => felt >= edge).length - 2) as WarmthBand;

export interface Felt {
  /** Air temperature plus the clothes' warmth, less wind and wet chill. */
  feltC: number;
  warmth: WarmthBand;
  /** The rain band less what the clothes keep off. */
  wet: WetBand;
}

/** What a body outdoors feels in `clothes`: warmth adds up over the garments, and so does rain protection. */
export function feltWeather(clothes: Clothes, now: WeatherNow): Felt {
  const worn = wornGarments(clothes);
  const insulation = worn.reduce((sum, entry) => sum + entry.warmth, 0);
  const protection = worn.reduce((sum, entry) => sum + entry.rain, 0);
  const wet = Math.max(0, rainBand(now.rain) - protection) as WetBand;
  const feltC = (now.temperature ?? MILD_AIR_C) + insulation - 6 * Math.max(0, Math.min(1, now.wind ?? 0)) - (wet >= 2 ? 3 : 0);
  return { feltC, warmth: warmthBand(feltC), wet };
}

/** The wake's line: "You feel cold and wet." */
export const feltText = (felt: Felt): string => "You feel " + warmthWords[felt.warmth + 2] + " and " + wetWords[felt.wet] + ".";

export interface DressRules {
  /** A coat goes on below this air temperature. */
  coatBelowC: number;
  /** An umbrella from this rain band. */
  umbrellaFrom: 1 | 2 | 3;
}
export const defaultDressRules: DressRules = { coatBelowC: 12, umbrellaFrom: 1 };

/** A body's own threshold shift on seeded rules: -3 to 3 degrees, drawn once from the seed and its id. */
export const dressJitter = (seed: string, agentId: string): number => Math.floor(seededDraw(seed, "dress:" + agentId) * 7) - 3;

export type DressChange = { wear: string } | { takeOff: string };

// Outerwear this warm counts as a coat.
const COAT_WARMTH = 6;
// Above the coat threshold by this much, a coat comes off.
const COAT_HYSTERESIS = 4;

/** The one change a body makes now, from the garments on offer where it stands, or none. A coat comes first, then
 * the umbrella; each comes off again once the weather no longer asks for it. `jitter` shifts the coat threshold. */
export function dressChange(clothes: Clothes, now: WeatherNow, rules: DressRules, offered: readonly string[], jitter = 0): DressChange | undefined {
  const air = now.temperature ?? MILD_AIR_C;
  const coldBelow = rules.coatBelowC + jitter;
  const band = rainBand(now.rain);
  const outer = garmentById(clothes.outerwear);
  const choices = offered.flatMap((id) => { const found = garmentById(id); return found ? [found] : []; });
  if (air < coldBelow && (outer?.warmth ?? 0) < COAT_WARMTH) {
    const coat = choices.filter((entry) => entry.slot === "outerwear" && entry.warmth >= COAT_WARMTH).sort((a, b) => b.warmth - a.warmth || b.rain - a.rain)[0];
    if (coat) return { wear: coat.id };
  }
  const offers = (id: string): boolean => choices.some((entry) => entry.id === id);
  const kept = wornGarments(clothes).reduce((sum, entry) => sum + entry.rain, 0);
  if (band >= rules.umbrellaFrom && kept < band && clothes.accessory !== "umbrella" && offers("umbrella")) return { wear: "umbrella" };
  if (outer && outer.warmth >= COAT_WARMTH && air >= coldBelow + COAT_HYSTERESIS && offers(outer.id)) return { takeOff: outer.id };
  if (band === 0 && clothes.accessory === "umbrella" && offers("umbrella")) return { takeOff: "umbrella" };
  return undefined;
}
