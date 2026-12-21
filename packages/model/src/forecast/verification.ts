// Forecasts against what happened: when rain began after a bulletin, whether each hour was wet, and over many days how
// good each method was (Brier score against a climatology baseline, how often each ancient call came true). One day
// can show what happened; only many days can judge a probability.
import type { AncientCall, AncientForecast } from "./ancient-method.ts";
import { BULLETIN_HOURS, type ModernForecast } from "./modern-method.ts";
import { raining, type WeatherObservation } from "./observations.ts";

/** Whether any reading in [from, to) local minutes was wet. Null when no reading falls in the span. */
export function wetBetween(day: readonly WeatherObservation[], from: number, to: number): boolean | null {
  const inside = day.filter((r) => r.minute > from && r.minute <= to);
  return inside.length ? inside.some(raining) : null;
}

/** Each bulletin hour wet or not: an hour is wet when a reading inside it (its end included) shows rain. */
export function hourlyOutcome(day: readonly WeatherObservation[]): { hour: number; wet: boolean | null }[] {
  return BULLETIN_HOURS.map((hour) => ({ hour, wet: wetBetween(day, hour * 60, hour * 60 + 60) }));
}

/** The first wet reading after `minute`, as a local minute; a station hour's rain began within the hour before it. */
export function firstRainAfter(day: readonly WeatherObservation[], minute: number, until = 24 * 60): number | null {
  return day.find((r) => r.minute > minute && r.minute <= until && raining(r))?.minute ?? null;
}

export interface DayVerdict {
  /** When rain was first seen after the issue time, or null when the day stayed dry until dusk. */
  rainAt: number | null;
  /** The ancient call held (rain before dusk when it said likely or possible, none when it said dry). */
  ancientHeld: boolean | null;
  /** Brier score of the modern bulletin on this day (0 best, 1 worst); null without every hour observed. */
  modernBrier: number | null;
  /** The plain verdict: "Both reports fit this day." or which one missed. */
  sentence: string;
}

export function judgeDay(day: readonly WeatherObservation[], ancient: AncientForecast | null, modern: ModernForecast | null, issue: number, dusk: number): DayVerdict {
  const rainAt = firstRainAfter(day, issue, dusk);
  const before = wetBetween(day, 12 * 60, dusk);
  const ancientHeld = ancient && before !== null ? (ancient.call === "dry") === !before : null;
  const hours = hourlyOutcome(day);
  const modernBrier = modern && hours.every((h) => h.wet !== null)
    ? modern.chances.reduce((sum, c, i) => sum + (c.chance - (hours[i]?.wet ? 1 : 0)) ** 2, 0) / modern.chances.length : null;
  const modernFit = modernBrier === null ? null : modernBrier < 0.25;
  // A report that was never made is named as missing, never credited or blamed.
  const modernPart = !modern ? "there was no bulletin" : modernFit === null ? "the bulletin could not be judged"
    : modernFit ? "the modern report fit this day" : "the modern report missed";
  const ancientPart = !ancient ? "there was no ancient call" : ancientHeld === null ? "the ancient call could not be judged"
    : ancientHeld ? "the ancient call fit this day" : "the ancient call missed";
  const either = `${modernPart}; ${ancientPart}.`;
  const sentence = modernFit === true && ancientHeld === true ? "Both reports fit this day."
    : modernFit === false && ancientHeld === false ? "Neither report fit this day."
    : !modern && !ancient ? "There were no reports to judge."
    : modernFit === false && ancientHeld === true ? "The ancient call fit this day; the modern report missed."
    : either.charAt(0).toUpperCase() + either.slice(1);
  return { rainAt, ancientHeld, modernBrier, sentence: sentence + " One day cannot validate a probability." };
}

export interface MethodSkill {
  days: number;
  /** Mean Brier score of the modern bulletin and of always forecasting each hour's training frequency. */
  brier: number;
  climatologyBrier: number;
  /** 1 - brier / climatology: above 0 beats climatology. */
  skill: number;
  /** For each ancient call: how many days it was made and how often it rained before dusk. */
  ancient: Record<AncientCall, { days: number; rained: number }>;
}

/** Skill over many days. `climatology` is each hour's chance of rain from the training years. */
export function methodSkill(days: readonly { modern: ModernForecast; hours: { wet: boolean | null }[]; ancient: AncientCall; rainedBeforeDusk: boolean }[], climatology: readonly number[]): MethodSkill {
  let brier = 0, base = 0, n = 0;
  const ancient: MethodSkill["ancient"] = { dry: { days: 0, rained: 0 }, possible: { days: 0, rained: 0 }, likely: { days: 0, rained: 0 } };
  for (const d of days) {
    d.hours.forEach((h, i) => {
      if (h.wet === null) return;
      const y = h.wet ? 1 : 0;
      brier += ((d.modern.chances[i]?.chance ?? 0) - y) ** 2;
      base += ((climatology[i] ?? 0) - y) ** 2;
      n += 1;
    });
    ancient[d.ancient].days += 1;
    if (d.rainedBeforeDusk) ancient[d.ancient].rained += 1;
  }
  return { days: days.length, brier: n ? brier / n : Number.NaN, climatologyBrier: n ? base / n : Number.NaN, skill: n ? 1 - brier / base : Number.NaN, ancient };
}
