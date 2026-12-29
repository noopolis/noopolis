// How many road accidents a stretch of a real city has, at which hours and of which kinds. The numbers of the cities are
// in city-accident-rates.json, apart from their city.json, which every page loads. What most cities do not
// publish is taken from Berlin, whose police write down every accident they hear of: the hours (Amt fuer Statistik
// Berlin-Brandenburg, SB H I 2, 2024, table 2.6.1) and the kinds (Polizei Berlin, Verkehrssicherheitslage 2023, 1.1 and
// 1.3, the rest split as in SB H I 2, table 2.4).
import cities from "./city-accident-rates.json" with { type: "json" };

/** Road accidents a year over the ground they were counted on: every accident the police hear of, or only those with injured people. */
export interface AccidentRates {
  readonly perYear: number; readonly areaKm2: number; readonly onlyInjured?: boolean;
  readonly source: { readonly title: string; readonly url: string; readonly year: number };
}

const RATES: Readonly<Record<string, AccidentRates>> = cities;
/** How often accidents happen in a real city, or undefined where cars do not drive. */
export const cityAccidentRates = (cityId: string): AccidentRates | undefined => RATES[cityId];

export type AccidentKind = "rear" | "parked" | "side" | "crossing" | "single";

/** The share of each kind: into the car ahead, into a parked car, into the car beside, on a crossing, alone into a post. */
export const ACCIDENT_KINDS: Readonly<Record<AccidentKind, number>> = { rear: .41, parked: .25, side: .15, crossing: .12, single: .07 };

/** Accidents in each hour of the day, of 13,408. */
export const ACCIDENT_HOURS: readonly number[] = [174, 113, 68, 56, 73, 147, 299, 596, 733, 654, 676, 700, 858, 886, 1043, 1175, 1159, 1070, 955, 666, 418, 349, 290, 250];

/** All accidents for each one with injured people: 133,365 to 13,791 (Berlin 2024). */
export const ACCIDENTS_PER_INJURED = 133365 / 13791;

/** The accidents a day on `km2` of a city, on average. */
export const accidentsPerDay = (rates: AccidentRates, km2: number): number =>
  rates.perYear * (rates.onlyInjured ? ACCIDENTS_PER_INJURED : 1) / rates.areaKm2 / 365 * km2;

export interface AccidentWish { /** Second of the day. */ readonly second: number; readonly kind: AccidentKind; readonly seed: number }

/** A row of numbers from 0 to 1 that the same words always give again. */
export function accidentDice(...words: readonly (string | number)[]): () => number {
  let a = 2166136261;
  for (const c of words.join("|")) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const pick = (weights: readonly number[], at: number): number => {
  let left = at * weights.reduce((a, b) => a + b, 0);
  return Math.max(0, weights.findIndex((w) => (left -= w) < 0));
};

/** When accidents are due on a day and of which kind, in order. Their number varies from day to day as chance does. */
export function accidentWishes(perDay: number, seed: string, day: number): AccidentWish[] {
  const dice = accidentDice("accidents", seed, day), wishes: AccidentWish[] = [], kinds = Object.keys(ACCIDENT_KINDS) as AccidentKind[];
  for (let gone = -Math.log(1 - dice()); gone < perDay; gone -= Math.log(1 - dice())) {
    const hour = pick(ACCIDENT_HOURS, dice()), second = (hour + dice()) * 3600;
    wishes.push({ second, kind: kinds[pick(Object.values(ACCIDENT_KINDS), dice())]!, seed: Math.floor(dice() * 2 ** 31) });
  }
  return wishes.sort((a, b) => a.second - b.second);
}
