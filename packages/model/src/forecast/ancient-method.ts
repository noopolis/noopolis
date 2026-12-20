// The ancient method: a town forecaster with a wind vane and a sky log, read at sunrise and at noon, and old sailors'
// weather lore as fixed rules. No instruments beyond the vane and the eye, so it gives words, not a probability.
//
// Rules (one point each, documented lore of the North Sea coast):
// - "Mackerel sky and mares' tails": the sky thickens between sunrise and noon (+1), and a sky overcast by noon (+1).
// - "Wind backing, weather breaking": the vane turns against the sun (counterclockwise) by 45 degrees or more (+1);
//   turning with the sun (veering) clears (-1).
// - A sea wind from south to west brings rain to the coast (+1); a land wind from north to east keeps it dry (-1).
// - A clear noon sky (a quarter or less) argues against rain (-2).
import { raining, type WeatherObservation } from "./observations.ts";

export type AncientCall = "dry" | "possible" | "likely";

export interface AncientForecast {
  call: AncientCall;
  /** The verdict, as the announcer says it: "Rain possible before dusk". */
  headline: string;
  /** What the vane and the sky showed at noon: "NE wind", "Clouds gathering". */
  wind: string;
  sky: string;
  /** What the log showed at sunrise: "Sunrise · Light wind". */
  earlier: string;
  /** The announcement in the announcer's words. */
  quote: string;
  /** The rules that fired, for the replay. */
  reasons: string[];
  score: number;
}

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
const NAMES: Record<(typeof POINTS)[number], string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
export const compassPoint = (from: number): (typeof POINTS)[number] | null => Number.isNaN(from) ? null : POINTS[Math.round(((from % 360) + 360) % 360 / 45) % 8] ?? null;

const windWord = (o: WeatherObservation): string => {
  const point = compassPoint(o.from);
  if (!point || o.wind < 0.5) return "Calm";
  return point + " wind";
};
const strength = (o: WeatherObservation): string => o.wind < 0.5 ? "Calm" : o.wind < 3.4 ? "Light wind" : o.wind < 8 ? "Fresh wind" : "Strong wind";
const skyWord = (cloud: number): string => cloud <= 0.25 ? "Clear sky" : cloud <= 0.6 ? "Broken cloud" : "Overcast";

/** The ancient forecast from the sunrise and noon readings. Throws when either is missing: no reading, no forecast. */
export function ancientForecast(sunrise: WeatherObservation | undefined, noon: WeatherObservation | undefined): AncientForecast {
  if (!sunrise || !noon) throw Error("The ancient method needs a sunrise and a noon reading.");
  const reasons: string[] = [];
  let score = 0;
  const thickening = noon.cloud - sunrise.cloud >= 0.25;
  if (thickening) { score += 1; reasons.push("Sky thickened since sunrise"); }
  if (noon.cloud >= 7 / 8) { score += 1; reasons.push("Overcast at noon"); }
  if (noon.cloud <= 0.25) { score -= 2; reasons.push("Clear at noon"); }
  if (!Number.isNaN(sunrise.from) && !Number.isNaN(noon.from)) {
    const turn = ((noon.from - sunrise.from + 540) % 360) - 180;
    if (turn <= -45) { score += 1; reasons.push("Wind backed"); }
    if (turn >= 45) { score -= 1; reasons.push("Wind veered"); }
  }
  if (!Number.isNaN(noon.from) && noon.wind >= 0.5) {
    if (noon.from >= 180 && noon.from <= 280) { score += 1; reasons.push("Sea wind"); }
    if (noon.from >= 340 || noon.from <= 100) { score -= 1; reasons.push("Land wind"); }
  }
  const now = raining(noon);
  const call: AncientCall = now || score >= 2 ? "likely" : score === 1 ? "possible" : "dry";
  const headline = now ? "Rain already falling" : call === "likely" ? "Rain likely before dusk" : call === "possible" ? "Rain possible before dusk" : "Dry until dusk";
  const sky = thickening ? "Clouds gathering" : skyWord(noon.cloud);
  const point = compassPoint(noon.from);
  const where = point && noon.wind >= 0.5 ? " in the " + NAMES[point] : "";
  const quote = (thickening ? `Clouds gather${where}.` : `${skyWord(noon.cloud)}${where ? ", wind from the " + NAMES[point ?? "N"] : ""}.`) + " " +
    (now ? "Rain is falling now." : call === "likely" ? "Rain is likely before dusk." : call === "possible" ? "Rain is possible before dusk." : "It stays dry until dusk.");
  return { call, headline, wind: windWord(noon), sky, earlier: "Sunrise · " + strength(sunrise), quote, reasons, score };
}

/** The sunrise reading: the first at or after sunrise (local minute), else the last before it. */
export function sunriseReading(day: readonly WeatherObservation[], sunrise: number): WeatherObservation | undefined {
  return day.find((r) => r.minute >= sunrise) ?? day.filter((r) => r.minute < sunrise).at(-1);
}
