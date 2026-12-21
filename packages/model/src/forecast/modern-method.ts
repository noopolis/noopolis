// The modern method: station readings every 15 minutes (cloud, humidity, wind, rain) at the issue time and three
// hours earlier, turned into a chance of rain for each hour from 11:00 to 16:00 by one logistic model per hour.
// The coefficients are fitted on real KNMI Schiphol records (scripts/fit-modern-forecast.ts) and kept in
// modern-coefficients.json, so the same readings always give the same bulletin.
import coefficients from "./modern-coefficients.json" with { type: "json" };
import { lastAt, raining, type WeatherObservation } from "./observations.ts";

/** The bulletin is issued at 11:00 from the readings up to 10:45. */
export const ISSUE_MINUTE = 11 * 60;
export const READINGS_MINUTE = ISSUE_MINUTE - 15;
/** The hours the bulletin covers: rain during the hour that starts at each. */
export const BULLETIN_HOURS = [11, 12, 13, 14, 15, 16] as const;

/** How both methods did on real held-out days, written by the fitting script beside the weights. */
export interface MethodEvidence {
  period: string; days: number; brier: number; climatologyBrier: number; skill: number; controlSkill: number;
  ancient: Record<"dry" | "possible" | "likely", { days: number; rained: number }>;
}
export interface ModernModel { hours: number[]; weights: number[][]; climatology: number[]; fitted: string; evidence: MethodEvidence }
export const MODERN_MODEL: ModernModel = coefficients;

export const FEATURES = ["bias", "cloud", "cloud change", "humidity", "humidity change", "raining", "wind from east", "wind from north", "wind", "season sine", "season cosine"];

/** The model's inputs from the 10:45 reading and the 07:45 one, or null when either is missing. */
export function modernFeatures(now: WeatherObservation | undefined, before: WeatherObservation | undefined, dayOfYear: number): number[] | null {
  if (!now || !before || [now.cloud, now.humidity, before.cloud, before.humidity].some(Number.isNaN)) return null;
  const calm = Number.isNaN(now.from), angle = (now.from * Math.PI) / 180, season = (2 * Math.PI * dayOfYear) / 365.25;
  return [1, now.cloud, now.cloud - before.cloud, now.humidity, now.humidity - before.humidity, raining(now) ? 1 : 0,
    calm ? 0 : Math.sin(angle), calm ? 0 : Math.cos(angle), now.wind / 10, Math.sin(season), Math.cos(season)];
}

const logistic = (weights: readonly number[], x: readonly number[]): number => 1 / (1 + Math.exp(-weights.reduce((sum, w, i) => sum + w * (x[i] ?? 0), 0)));

export interface ModernForecast {
  /** Chance of rain during each hour of BULLETIN_HOURS, 0 to 1. */
  chances: { hour: number; chance: number }[];
  /** When the readings were taken (local minute) and the earlier reading's minute. */
  readAt: number;
  earlierAt: number;
  peak: { hour: number; chance: number };
}

/** The two readings the bulletin reads: the latest at or before 10:45 and the latest at or before 07:45, each taken
 * within `window` minutes of its mark (60 for hourly station records, 15 for a run's quarter readings). Fixed cutoffs,
 * so nothing after a mark is read; an older reading counts as missing, never as the mark's. */
export function modernInputs(day: readonly WeatherObservation[], window = 60): { now: WeatherObservation | undefined; before: WeatherObservation | undefined } {
  const at = (mark: number): WeatherObservation | undefined => {
    const reading = lastAt(day, mark);
    return reading && reading.minute > mark - window ? reading : undefined;
  };
  return { now: at(READINGS_MINUTE), before: at(READINGS_MINUTE - 180) };
}

/** The 11:00 bulletin from one day's readings. Throws when the 10:45 readings are missing: no reading, no bulletin. */
export function modernForecast(day: readonly WeatherObservation[], dayOfYear: number, model: ModernModel = MODERN_MODEL, window = 60): ModernForecast {
  const { now, before } = modernInputs(day, window);
  const x = modernFeatures(now, before, dayOfYear);
  if (!x || !now || !before) throw Error("The modern method needs readings at 10:45 and 07:45.");
  const chances = model.hours.map((hour, i) => ({ hour, chance: logistic(model.weights[i] ?? [], x) }));
  const peak = chances.reduce((best, c) => c.chance > best.chance ? c : best, chances[0] ?? { hour: 11, chance: 0 });
  return { chances, readAt: now.minute, earlierAt: before.minute, peak };
}

/** Fits logistic weights by Newton steps with a small ridge, from rows of features and 0 or 1 outcomes. */
export function fitLogistic(rows: readonly number[][], outcomes: readonly number[], ridge = 1, steps = 25): number[] {
  const k = rows[0]?.length ?? 0;
  let w = new Array<number>(k).fill(0);
  for (let step = 0; step < steps; step++) {
    const grad = new Array<number>(k).fill(0), hess = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    rows.forEach((x, n) => {
      const p = logistic(w, x), y = outcomes[n] ?? 0, s = p * (1 - p);
      for (let i = 0; i < k; i++) {
        grad[i] = (grad[i] ?? 0) + ((x[i] ?? 0) * (p - y));
        const row = hess[i] ?? [];
        for (let j = 0; j < k; j++) row[j] = (row[j] ?? 0) + (x[i] ?? 0) * (x[j] ?? 0) * s;
      }
    });
    for (let i = 1; i < k; i++) { grad[i] = (grad[i] ?? 0) + ridge * (w[i] ?? 0); const row = hess[i] ?? []; row[i] = (row[i] ?? 0) + ridge; }
    const delta = solve(hess, grad);
    w = w.map((v, i) => v - (delta[i] ?? 0));
    if (delta.every((d) => Math.abs(d) < 1e-9)) break;
  }
  return w;
}

function solve(a: number[][], b: number[]): number[] {
  const n = b.length, m = a.map((row, i) => [...row, b[i] ?? 0]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]?.[c] ?? 0) > Math.abs(m[pivot]?.[c] ?? 0)) pivot = r;
    [m[c], m[pivot]] = [m[pivot] ?? [], m[c] ?? []];
    const top = m[c] ?? [], lead = top[c] ?? 1;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const row = m[r] ?? [], f = (row[c] ?? 0) / lead;
      for (let j = c; j <= n; j++) row[j] = (row[j] ?? 0) - f * (top[j] ?? 0);
    }
  }
  return m.map((row, i) => (row[n] ?? 0) / (row[i] ?? 1));
}
